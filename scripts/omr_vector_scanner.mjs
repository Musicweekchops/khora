#!/usr/bin/env node
/**
 * Khora OMR Vector Scanner (Zero dependencies, pure Node.js)
 * ----------------------------------------------------------
 * Implements Arnaldo's horizontal-vector calibration method:
 * 1. Detects every 5-line drum staff inside each column (left / right).
 * 2. Computes exact pixel coordinates of all 5 staff lines (top -> bottom)
 *    and anchors the horizontal SNARE vector at Space 3 (between line 2 & 3).
 * 3. Sweeps horizontally across the measure detecting every notehead / X-cymbal
 *    by measuring its exact vertical distance in half-space units from y_snare.
 * 4. Writes an annotated PNG proof image with:
 *    - Faint cyan lines on the 5 detected staff lines
 *    - Solid RED horizontal vector on the SNARE space across the entire measure
 *    - Color-coded markers on every detected hit:
 *        VIOLET  = crash (×)      (Ledger above 5, -5 half-spaces)
 *        PURPLE  = hihat (×)      (Above 5,        -4 half-spaces)
 *        ORANGE  = ride (×)       (Line 5,         -3 half-spaces)
 *        YELLOW  = tom1           (Space 4,        -2 half-spaces)
 *        RED     = snare          (Space 3,         0 half-spaces)
 *        GREEN   = floor          (Space 2,        +2 half-spaces)
 *        CYAN    = kick           (Space 1,        +4 half-spaces)
 *        PINK    = hihat_pedal(×) (Below Line 1,   +6 half-spaces)
 *
 * Usage:
 *   node scripts/omr_vector_scanner.mjs <input.png> [output_annotated.png] [cols=2]
 */

import fs from "node:fs"
import zlib from "node:zlib"

// ----------------------------- Pure-Node PNG I/O -----------------------------
function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  if (pb <= pc) return b
  return c
}

function readPng(filePath) {
  const buf = fs.readFileSync(filePath)
  if (buf.readUInt32BE(0) !== 0x89504e47 || buf.readUInt32BE(4) !== 0x0d0a1a0a) {
    throw new Error("El archivo no es un PNG válido.")
  }

  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks = []

  while (offset < buf.length) {
    const len = buf.readUInt32BE(offset)
    const type = buf.toString("ascii", offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + len)
    offset += 12 + len

    if (type === "IHDR") {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === "IDAT") {
      idatChunks.push(data)
    } else if (type === "IEND") {
      break
    }
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6 && colorType !== 0)) {
    throw new Error(`Formato PNG no soportado (bitDepth=${bitDepth}, colorType=${colorType}).`)
  }

  const bpp = colorType === 6 ? 4 : colorType === 2 ? 3 : 1
  const stride = width * bpp
  const raw = zlib.inflateSync(Buffer.concat(idatChunks))
  const pixels = new Uint8Array(width * height * 4)

  const prev = new Uint8Array(stride)
  const curr = new Uint8Array(stride)

  let srcPos = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[srcPos++]
    for (let i = 0; i < stride; i++) {
      const val = raw[srcPos++]
      const left = i >= bpp ? curr[i - bpp] : 0
      const up = prev[i]
      const ul = i >= bpp ? prev[i - bpp] : 0
      let recon = val
      if (filter === 1) recon = (val + left) & 0xff
      else if (filter === 2) recon = (val + up) & 0xff
      else if (filter === 3) recon = (val + ((left + up) >> 1)) & 0xff
      else if (filter === 4) recon = (val + paeth(left, up, ul)) & 0xff
      curr[i] = recon
    }

    for (let x = 0; x < width; x++) {
      const di = (y * width + x) * 4
      if (bpp === 1) {
        const g = curr[x]
        pixels[di] = g
        pixels[di + 1] = g
        pixels[di + 2] = g
        pixels[di + 3] = 255
      } else {
        pixels[di] = curr[x * bpp]
        pixels[di + 1] = curr[x * bpp + 1]
        pixels[di + 2] = curr[x * bpp + 2]
        pixels[di + 3] = bpp === 4 ? curr[x * bpp + 3] : 255
      }
    }
    prev.set(curr)
  }

  return { width, height, pixels }
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const t = Buffer.from(type, "ascii")
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0)
  return Buffer.concat([len, t, data, crcBuf])
}

function writePng(filePath, { width, height, pixels }) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4))
  for (let y = 0; y < height; y++) {
    const rowOff = y * (1 + width * 4)
    raw[rowOff] = 0
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4
      const di = rowOff + 1 + x * 4
      raw[di] = pixels[si]
      raw[di + 1] = pixels[si + 1]
      raw[di + 2] = pixels[si + 2]
      raw[di + 3] = 255
    }
  }
  const idat = zlib.deflateSync(raw, { level: 6 })
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  fs.writeFileSync(
    filePath,
    Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))])
  )
}

function lum(pixels, width, x, y) {
  const i = (y * width + x) * 4
  return 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2]
}

function setPixel(pixels, width, height, x, y, r, g, b, alpha = 1) {
  const xi = Math.round(x)
  const yi = Math.round(y)
  if (xi < 0 || xi >= width || yi < 0 || yi >= height) return
  const i = (yi * width + xi) * 4
  pixels[i] = Math.round(pixels[i] * (1 - alpha) + r * alpha)
  pixels[i + 1] = Math.round(pixels[i + 1] * (1 - alpha) + g * alpha)
  pixels[i + 2] = Math.round(pixels[i + 2] * (1 - alpha) + b * alpha)
}

function drawDot(pixels, width, height, cx, cy, rad, r, g, b) {
  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      if (dx * dx + dy * dy <= rad * rad) setPixel(pixels, width, height, cx + dx, cy + dy, r, g, b, 0.9)
    }
  }
}

// ----------------------------- Staff Line Detection -----------------------------
function detectStaffsInColumn(img, xStart, xEnd, yMin, yMax) {
  const { width, pixels } = img
  const colW = xEnd - xStart
  const rowDark = new Float32Array(img.height)

  for (let y = yMin; y < yMax; y++) {
    let dark = 0
    for (let x = xStart; x < xEnd; x++) {
      if (lum(pixels, width, x, y) < 165) dark++
    }
    rowDark[y] = dark / colW
  }

  // Collapse contiguous rows > 0.52 darkness into horizontal line centers
  const lines = []
  let inLine = false
  let startY = 0
  for (let y = yMin; y < yMax; y++) {
    if (rowDark[y] > 0.52 && !inLine) {
      inLine = true
      startY = y
    } else if (rowDark[y] <= 0.52 && inLine) {
      inLine = false
      const endY = y - 1
      if (endY - startY <= 8) {
        lines.push((startY + endY) / 2)
      }
    }
  }

  // Group into exact 5-line staffs with consistent spacing (10..34px)
  const staffs = []
  for (let i = 0; i <= lines.length - 5; i++) {
    const g = lines.slice(i, i + 5)
    const gaps = [g[1] - g[0], g[2] - g[1], g[3] - g[2], g[4] - g[3]]
    const avg = gaps.reduce((a, b) => a + b, 0) / 4
    const consistent = avg >= 9 && avg <= 34 && gaps.every((d) => Math.abs(d - avg) <= 3.2)
    if (!consistent) continue

    // Find left & right horizontal bar bounds of this 5-line staff
    let bx0 = xStart
    let bx1 = xEnd - 1
    const isOnStaff = (x) => {
      let hit = 0
      for (const ly of g) {
        if (lum(pixels, width, x, Math.round(ly)) < 175) hit++
      }
      return hit >= 4
    }
    while (bx0 < xEnd && !isOnStaff(bx0)) bx0++
    while (bx1 > bx0 && !isOnStaff(bx1)) bx1--

    if (bx1 - bx0 > colW * 0.45) {
      staffs.push({ lines: g, avgGap: avg, halfStep: avg / 2, x0: bx0, x1: bx1 })
      i += 4
    }
  }

  return staffs
}

// ----------------------------- Notehead Vector Scanner -----------------------------
const PIECE_COLORS = {
  crash: [168, 85, 247],        // Violet
  hihat_closed: [20, 184, 166], // Teal (× above Line 5)
  ride: [249, 115, 22],         // Orange (× on Line 5)
  tom1: [234, 179, 8],          // Yellow
  tom2: [132, 204, 22],         // Lime
  snare: [239, 68, 68],         // Red (anchor vector!)
  floor: [34, 197, 94],         // Green
  kick: [14, 165, 233],         // Cyan
  hihat_pedal: [236, 72, 153],  // Hot Pink
}

function classifyVerticalStep(stepFromSnare) {
  // Counting DOWN positive (in half-space units) from SNARE (Space 3):
  //  -4 = Space above line 5 (Hi-Hat)
  //  -3 = Line 5 (Ride)
  //  -2 = Space 4 (Tom 1)
  //  -1 = Line 4 (Tom 2)
  //   0 = Space 3 (SNARE!)
  //  +2 = Space 2 (Floor Tom)
  //  +4 = Space 1 (Kick)
  if (stepFromSnare <= -3.5) return "hihat_closed"
  if (stepFromSnare <= -2.5) return "ride"
  if (stepFromSnare <= -1.4) return "tom1"
  if (stepFromSnare <= -0.6) return "tom2"
  if (stepFromSnare <= 1.0) return "snare"
  if (stepFromSnare <= 3.0) return "floor"
  return "kick"
}

/** Measures darkness inside an oval window around (cx, cy), subtracting horizontal staff lines */
function scoreNotehead(pixels, width, height, cx, cy, avgGap, staffLines) {
  const rx = Math.max(4, Math.round(avgGap * 0.56))
  const ry = Math.max(3, Math.round(avgGap * 0.38))
  let dark = 0
  let total = 0
  let centerDark = 0
  let centerTotal = 0

  for (let dy = -ry; dy <= ry; dy++) {
    const yy = Math.round(cy + dy)
    if (yy < 0 || yy >= height) continue
    // Ignore pixels sitting right on a thin horizontal staff line to prevent false positives
    const onLine = staffLines.some((ly) => Math.abs(yy - ly) <= 1.1)
    if (onLine) continue

    for (let dx = -rx; dx <= rx; dx++) {
      const xx = Math.round(cx + dx)
      if (xx < 0 || xx >= width) continue
      const norm = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
      if (norm <= 1.0) {
        const isDark = lum(pixels, width, xx, yy) < 135
        total++
        if (isDark) dark++
        if (norm <= 0.3) {
          centerTotal++
          if (isDark) centerDark++
        }
      }
    }
  }
  const density = total > 0 ? dark / total : 0
  const centerFill = centerTotal > 0 ? centerDark / centerTotal : 0
  return { density, centerFill }
}

function scanMeasureHits(img, staff) {
  const { width, height, pixels } = img
  const { lines, avgGap, halfStep, x0, x1 } = staff
  const ySnare = (lines[1] + lines[2]) / 2 // exact Space 3 anchor!

  // Candidate X centers: scan the fill/note area (skipping percussion clef at the far left)
  const scanX0 = x0 + Math.round(avgGap * 3.5)
  const scanX1 = x1 - Math.round(avgGap * 0.6)

  // First find vertical stem columns (full-staff stems for snare, tom1, floor, kick)
  const colStem = new Float32Array(width)
  const stemTop = Math.round(lines[0] - avgGap * 1.4)
  const stemBot = Math.round(lines[4] - avgGap * 0.2)
  for (let x = scanX0; x <= scanX1; x++) {
    let dark = 0
    for (let y = stemTop; y <= stemBot; y++) {
      if (y >= 0 && y < height && lum(pixels, width, x, y) < 135) dark++
    }
    colStem[x] = dark / Math.max(1, stemBot - stemTop + 1)
  }

  // Group stem X peaks spaced at least ~1.25 * avgGap apart
  const noteColumns = []
  let inPeak = false
  let peakStart = 0
  for (let x = scanX0; x <= scanX1; x++) {
    if (colStem[x] > 0.38 && !inPeak) {
      inPeak = true
      peakStart = x
    } else if (colStem[x] <= 0.38 && inPeak) {
      inPeak = false
      const stemX = (peakStart + x - 1) / 2
      if (x - peakStart <= Math.round(avgGap * 0.55)) {
        const prevX = noteColumns[noteColumns.length - 1]
        if (!prevX || stemX - prevX.stemX > avgGap * 1.25) {
          noteColumns.push({ stemX, noteX: stemX - avgGap * 0.48 })
        }
      }
    }
  }

  // For each note column, evaluate EVERY solid drum height along the vector from y_snare
  const drumCandidates = [
    { name: "tom1", offset: -2 },
    { name: "snare", offset: 0 },
    { name: "floor", offset: 2 },
    { name: "kick", offset: 4 },
  ]

  const detected = []
  for (const col of noteColumns) {
    let best = null
    for (const cand of drumCandidates) {
      const cy = ySnare + cand.offset * halfStep
      const { density, centerFill } = scoreNotehead(pixels, width, height, col.noteX, cy, avgGap, lines)
      if (density >= 0.46 && centerFill >= 0.45) {
        const score = density + centerFill * 0.2
        if (!best || score > best.score) {
          best = { piece: cand.name, x: col.noteX, y: cy, stepOffset: cand.offset, density, score }
        }
      }
    }
    if (best) detected.push(best)
  }

  // Second horizontal vector pass (multi-voice!): sweep Line 5 (yRide = ySnare - 3 * halfStep)
  // to find Ride (×) noteheads across the full measure (not just after groove),
  // skipping only X columns already occupied by a solid drumhead or another ride.
  const yRide = ySnare - 3 * halfStep
  for (let x = scanX0; x <= scanX1; x += 2) {
    // Skip any X column within 0.85 * avgGap of an already-detected ride or tom1/snare/floor right on this line
    if (detected.some((d) => d.piece === "ride" && Math.abs(d.x - x) < avgGap * 0.9)) continue
    if (detected.some((d) => d.piece === "tom1" && Math.abs(d.x - x) < avgGap * 0.7)) continue

    // Check dark cross-arms strictly inside the X bounding box above/below Line 5
    const halfBox = Math.round(avgGap * 0.45)
    let uDark = 0
    let uTotal = 0
    let lDark = 0
    let lTotal = 0
    for (let dy = -halfBox; dy <= halfBox; dy++) {
      const yy = Math.round(yRide + dy)
      if (yy < 0 || yy >= height) continue
      if (Math.abs(yy - lines[0]) <= 1.2) continue // skip top staff line itself
      for (let dx = -halfBox; dx <= halfBox; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        const dark = lum(pixels, width, xx, yy) < 155
        if (dy < 0) {
          uTotal++
          if (dark) uDark++
        } else {
          lTotal++
          if (dark) lDark++
        }
      }
    }
    const uRatio = uTotal > 0 ? uDark / uTotal : 0
    const lRatio = lTotal > 0 ? lDark / lTotal : 0
    // X noteheads have ink in both upper & lower halves (unlike stray stems/blank space)
    if (uRatio >= 0.16 && uRatio <= 0.55 && lRatio >= 0.16 && lRatio <= 0.55) {
      // Find local peak X inside next ~10px window
      let peakX = x
      let peakScore = uRatio + lRatio
      for (let kx = x + 1; kx <= Math.min(scanX1, x + Math.round(avgGap * 0.7)); kx++) {
        if (detected.some((d) => Math.abs(d.x - kx) < avgGap * 0.9)) break
        let ku = 0, kl = 0
        for (let dy = -halfBox; dy <= halfBox; dy++) {
          const yy = Math.round(yRide + dy)
          if (yy < 0 || yy >= height || Math.abs(yy - lines[0]) <= 1.2) continue
          for (let dx = -halfBox; dx <= halfBox; dx++) {
            const xx = kx + dx
            if (xx < 0 || xx >= width) continue
            if (lum(pixels, width, xx, yy) < 155) {
              if (dy < 0) ku++
              else kl++
            }
          }
        }
        const s = (uTotal ? ku / uTotal : 0) + (lTotal ? kl / lTotal : 0)
        if (s > peakScore) {
          peakScore = s
          peakX = kx
        }
      }
      // Also require that there is a thin vertical stem just to the right or middle connecting to the beam above
      let stemUp = false
      const stemCheckY = Math.round(lines[0] - avgGap * 0.65)
      for (let sx = peakX - 2; sx <= peakX + Math.round(avgGap * 0.65); sx++) {
        if (sx >= 0 && sx < width && stemCheckY >= 0 && lum(pixels, width, sx, stemCheckY) < 135) {
          stemUp = true
          break
        }
      }
      if (stemUp) {
        detected.push({ piece: "ride", x: peakX, y: yRide, stepOffset: -3, density: peakScore / 2, score: peakScore })
        x = peakX + Math.round(avgGap * 0.9)
      }
    }
  }

  // Third horizontal vector pass (multi-voice!): CRASH (×) on ledger line above Line 5
  // Sits at yCrash = lines[0] - avgGap (offset -5 half-spaces from ySnare).
  // Does NOT overwrite kick/snare below it!
  const yCrash = lines[0] - avgGap
  for (let x = scanX0; x <= scanX1; x += 2) {
    if (detected.some((d) => d.piece === "crash" && Math.abs(d.x - x) < avgGap * 1.1)) continue
    const halfBox = Math.round(avgGap * 0.48)
    // Crash has BOTH a short horizontal ledger line (~avgGap*1.2 wide) AND X-arms above & below it
    let ledgerDark = 0
    let ledgerTotal = 0
    for (let dx = -Math.round(avgGap * 0.55); dx <= Math.round(avgGap * 0.55); dx++) {
      const xx = x + dx
      if (xx < 0 || xx >= width) continue
      ledgerTotal++
      if (lum(pixels, width, xx, Math.round(yCrash)) < 145) ledgerDark++
    }
    if (ledgerTotal === 0 || ledgerDark / ledgerTotal < 0.72) continue

    let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
    for (let dy = -halfBox; dy <= halfBox; dy++) {
      if (Math.abs(dy) <= 2) continue // skip the ledger line itself
      const yy = Math.round(yCrash + dy)
      if (yy < 0 || yy >= height) continue
      for (let dx = -halfBox; dx <= halfBox; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        const isDark = lum(pixels, width, xx, yy) < 155
        if (dy < 0) {
          uTotal++
          if (isDark) uDark++
        } else {
          lTotal++
          if (isDark) lDark++
        }
      }
    }
    const uRatio = uTotal ? uDark / uTotal : 0
    const lRatio = lTotal ? lDark / lTotal : 0
    if (uRatio >= 0.14 && uRatio <= 0.5 && lRatio >= 0.14 && lRatio <= 0.5) {
      // Find peak X centered on the ledger line + X
      let bestX = x
      let bestScore = uRatio + lRatio + ledgerDark / ledgerTotal
      for (let kx = x + 1; kx <= Math.min(scanX1, x + Math.round(avgGap * 0.8)); kx++) {
        let lD = 0
        for (let dx = -Math.round(avgGap * 0.55); dx <= Math.round(avgGap * 0.55); dx++) {
          const xx = kx + dx
          if (xx >= 0 && xx < width && lum(pixels, width, xx, Math.round(yCrash)) < 145) lD++
        }
        const s = lD / ledgerTotal
        if (s >= bestScore - (uRatio + lRatio) && s > 0.72) {
          bestX = kx
        }
      }
      detected.push({ piece: "crash", x: bestX, y: yCrash, stepOffset: -5, density: (uRatio + lRatio) / 2, score: bestScore })
      x = bestX + Math.round(avgGap * 1.1)
    }
  }

  // Fourth horizontal vector pass (multi-voice!): HI-HAT PEDAL (×) directly below Line 1
  // Sits at yPedal = lines[4] + halfStep (offset +6 half-spaces from ySnare, in open white space).
  // Does NOT overwrite snare/tom hits above it!
  const yPedal = lines[4] + halfStep
  for (let x = scanX0; x <= scanX1; x += 2) {
    if (detected.some((d) => d.piece === "hihat_pedal" && Math.abs(d.x - x) < avgGap * 1.1)) continue
    const halfBox = Math.round(avgGap * 0.48)
    let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
    for (let dy = -halfBox; dy <= halfBox; dy++) {
      const yy = Math.round(yPedal + dy)
      if (yy < 0 || yy >= height) continue
      for (let dx = -halfBox; dx <= halfBox; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        const isDark = lum(pixels, width, xx, yy) < 155
        if (dy < 0) {
          uTotal++
          if (isDark) uDark++
        } else {
          lTotal++
          if (isDark) lDark++
        }
      }
    }
    const uRatio = uTotal ? uDark / uTotal : 0
    const lRatio = lTotal ? lDark / lTotal : 0
    if (uRatio >= 0.14 && uRatio <= 0.46 && lRatio >= 0.14 && lRatio <= 0.42) {
      // Confirm hollow V above & below crossing (rejects solid kick ovals sitting just below Line 1!)
      let centerDark = 0
      for (let dy = -2; dy <= 2; dy++) {
        const yy = Math.round(yPedal + dy)
        if (yy >= 0 && yy < height && lum(pixels, width, x, yy) < 145) centerDark++
      }
      if (centerDark < 2) continue
      const yAboveV = Math.round(yPedal - halfBox + 1)
      const yBelowV = Math.round(yPedal + halfBox - 1)
      if (yAboveV >= 0 && lum(pixels, width, x, yAboveV) < 130) continue
      if (yBelowV < height && lum(pixels, width, x, yBelowV) < 130) continue

      let peakX = x
      let peakScore = uRatio + lRatio
      for (let kx = x + 1; kx <= Math.min(scanX1, x + Math.round(avgGap * 0.65)); kx++) {
        let ku = 0, kl = 0
        for (let dy = -halfBox; dy <= halfBox; dy++) {
          const yy = Math.round(yPedal + dy)
          if (yy < 0 || yy >= height) continue
          for (let dx = -halfBox; dx <= halfBox; dx++) {
            const xx = kx + dx
            if (xx >= 0 && xx < width && lum(pixels, width, xx, yy) < 155) {
              if (dy < 0) ku++
              else kl++
            }
          }
        }
        const s = (uTotal ? ku / uTotal : 0) + (lTotal ? kl / lTotal : 0)
        if (s > peakScore) {
          peakScore = s
          peakX = kx
        }
      }
      // Require vertical stem connecting UP into Line 1 (avoids picking up R/L sticking text!)
      let stemToStaff = false
      const midStemY = Math.round(lines[4] - avgGap * 0.35)
      for (let sx = peakX - 2; sx <= peakX + Math.round(avgGap * 0.65); sx++) {
        if (sx >= 0 && sx < width && midStemY < height && lum(pixels, width, sx, midStemY) < 135) {
          stemToStaff = true
          break
        }
      }
      if (stemToStaff) {
        detected.push({ piece: "hihat_pedal", x: peakX, y: yPedal, stepOffset: 6, density: peakScore / 2, score: peakScore })
        x = peakX + Math.round(avgGap * 1.1)
      }
    }
  }

  // Fifth horizontal vector pass (multi-voice!): HI-HAT / CYMBAL (×) resting in the space above Line 5
  // Sits at yHH = lines[0] - halfStep (offset -4 half-spaces from ySnare).
  // Does NOT overwrite kick/snare below it, and skips columns with a Crash (×) directly above.
  const yHH = lines[0] - halfStep
  for (let x = scanX0; x <= scanX1; x += 2) {
    if (detected.some((d) => (d.piece === "hihat_closed" || d.piece === "crash") && Math.abs(d.x - x) < avgGap * 1.0)) continue
    if (detected.some((d) => d.piece === "ride" && Math.abs(d.x - x) < avgGap * 0.65)) continue
    const halfBox = Math.round(avgGap * 0.44)
    let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
    for (let dy = -halfBox; dy <= halfBox; dy++) {
      const yy = Math.round(yHH + dy)
      if (yy < 0 || yy >= height) continue
      if (Math.abs(yy - lines[0]) <= 1.2) continue // exclude top staff line itself
      for (let dx = -halfBox; dx <= halfBox; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        const isDark = lum(pixels, width, xx, yy) < 155
        if (dy < 0) {
          uTotal++
          if (isDark) uDark++
        } else {
          lTotal++
          if (isDark) lDark++
        }
      }
    }
    const uRatio = uTotal ? uDark / uTotal : 0
    const lRatio = lTotal ? lDark / lTotal : 0
    if (uRatio >= 0.16 && uRatio <= 0.55 && lRatio >= 0.16 && lRatio <= 0.55) {
      let peakX = x
      let peakScore = uRatio + lRatio
      for (let kx = x + 1; kx <= Math.min(scanX1, x + Math.round(avgGap * 0.65)); kx++) {
        if (detected.some((d) => (d.piece === "hihat_closed" || d.piece === "crash") && Math.abs(d.x - kx) < avgGap * 1.0)) break
        let ku = 0, kl = 0
        for (let dy = -halfBox; dy <= halfBox; dy++) {
          const yy = Math.round(yHH + dy)
          if (yy < 0 || yy >= height || Math.abs(yy - lines[0]) <= 1.2) continue
          for (let dx = -halfBox; dx <= halfBox; dx++) {
            const xx = kx + dx
            if (xx >= 0 && xx < width && lum(pixels, width, xx, yy) < 155) {
              if (dy < 0) ku++
              else kl++
            }
          }
        }
        const s = (uTotal ? ku / uTotal : 0) + (lTotal ? kl / lTotal : 0)
        if (s > peakScore) {
          peakScore = s
          peakX = kx
        }
      }
      // Require vertical stem going up into the beam above (rejects stray ink)
      let stemUp = false
      const stemCheckY = Math.round(lines[0] - avgGap * 1.05)
      for (let sx = peakX - 2; sx <= peakX + Math.round(avgGap * 0.65); sx++) {
        if (sx >= 0 && sx < width && stemCheckY >= 0 && lum(pixels, width, sx, stemCheckY) < 135) {
          stemUp = true
          break
        }
      }
      if (stemUp) {
        detected.push({ piece: "hihat_closed", x: peakX, y: yHH, stepOffset: -4, density: peakScore / 2, score: peakScore })
        x = peakX + Math.round(avgGap * 0.95)
      }
    }
  }

  // Keep hits strictly left -> right
  detected.sort((a, b) => a.x - b.x)

  return { ySnare, detected }
}

// ----------------------------- CLI Runner -----------------------------
const inputPath = process.argv[2]
const outPngPath = process.argv[3] || null
const cols = Number(process.argv[4] || 2)

if (!inputPath) {
  console.log("Uso: node scripts/omr_vector_scanner.mjs <input.png> [annotated_out.png] [cols=2]")
  process.exit(1)
}

const img = readPng(inputPath)
const annotated = outPngPath ? { width: img.width, height: img.height, pixels: new Uint8Array(img.pixels) } : null

const colWidth = Math.floor(img.width / cols)
const yMin = Math.floor(img.height * 0.18)
const yMax = Math.floor(img.height * 0.96)

const allStaffs = []
for (let c = 0; c < cols; c++) {
  const s = detectStaffsInColumn(img, c * colWidth + 10, (c + 1) * colWidth - 10, yMin, yMax)
  for (const st of s) allStaffs.push({ col: c, ...st })
}

// Sort row by row, left to right (same numbering as the PDF!)
allStaffs.sort((a, b) => {
  if (Math.abs(a.lines[0] - b.lines[0]) < 35) return a.col - b.col
  return a.lines[0] - b.lines[0]
})

const results = []
allStaffs.forEach((staff, idx) => {
  const { ySnare, detected } = scanMeasureHits(img, staff)

  // Focus summary on the LAST 8 (or 4) notes (the fill!)
  const fillNotes = detected.map((d) => d.piece)
  results.push({
    measureIndex: idx + 1,
    col: staff.col + 1,
    ySnare: Math.round(ySnare),
    detectedCount: detected.length,
    fillHits: fillNotes,
  })

  if (annotated) {
    // Draw subtle cyan lines over all 5 detected staff lines
    for (const ly of staff.lines) {
      for (let x = staff.x0; x <= staff.x1; x += 2) {
        setPixel(annotated.pixels, annotated.width, annotated.height, x, ly, 6, 182, 212, 0.35)
      }
    }
    // Draw SOLID RED horizontal SNARE reference vector across the entire measure!
    for (let x = staff.x0; x <= staff.x1; x++) {
      setPixel(annotated.pixels, annotated.width, annotated.height, x, ySnare - 1, 239, 68, 68, 0.55)
      setPixel(annotated.pixels, annotated.width, annotated.height, x, ySnare, 239, 68, 68, 0.9)
      setPixel(annotated.pixels, annotated.width, annotated.height, x, ySnare + 1, 239, 68, 68, 0.55)
    }
    // Draw color-coded dots on every detected hit
    for (const d of detected) {
      const [r, g, b] = PIECE_COLORS[d.piece] || [255, 255, 255]
      drawDot(annotated.pixels, annotated.width, annotated.height, d.x, d.y, 7, r, g, b)
    }
  }
})

if (annotated && outPngPath) {
  writePng(outPngPath, annotated)
}

console.log(JSON.stringify({ inputPath, staffsFound: allStaffs.length, outPngPath, results }, null, 2))
