"use client"

export type OmrPiece =
  | "crash"
  | "hihat_closed"
  | "ride"
  | "tom1"
  | "snare"
  | "floor"
  | "kick"
  | "hihat_pedal"

export interface OmrVectorHit {
  piece: OmrPiece
  x: number
  y: number
  xNorm: number
  stepOffset: number
}

export interface OmrVectorHints {
  staffDetected: boolean
  staffBounds?: { x0: number; x1: number; ySnare: number; avgGap: number }
  hits: Array<{ piece: OmrPiece; xNorm: number }>
  summaryText: string
}

export interface OmrBrowserResult {
  annotatedBase64: string | null
  vectorHints: OmrVectorHints
}

const PIECE_COLORS: Record<OmrPiece, [number, number, number]> = {
  crash: [168, 85, 247],        // Violet
  hihat_closed: [20, 184, 166], // Teal
  ride: [249, 115, 22],         // Orange
  tom1: [234, 179, 8],          // Yellow
  snare: [239, 68, 68],         // Red (anchor vector!)
  floor: [34, 197, 94],         // Green
  kick: [14, 165, 233],         // Cyan
  hihat_pedal: [236, 72, 153],  // Hot Pink
}

function lum(data: Uint8ClampedArray, width: number, x: number, y: number): number {
  const i = (y * width + x) * 4
  return 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]
}

interface DetectedStaff {
  lines: number[]
  avgGap: number
  halfStep: number
  x0: number
  x1: number
}

function detectSingleStaff(data: Uint8ClampedArray, width: number, height: number): DetectedStaff | null {
  const rowDark = new Float32Array(height)
  for (let y = 0; y < height; y++) {
    let dark = 0
    for (let x = 0; x < width; x++) {
      if (lum(data, width, x, y) < 165) dark++
    }
    rowDark[y] = dark / Math.max(1, width)
  }

  const lines: number[] = []
  let inLine = false
  let startY = 0
  for (let y = 0; y < height; y++) {
    if (rowDark[y] > 0.45 && !inLine) {
      inLine = true
      startY = y
    } else if (rowDark[y] <= 0.45 && inLine) {
      inLine = false
      const endY = y - 1
      if (endY - startY <= Math.max(8, Math.round(height * 0.06))) {
        lines.push((startY + endY) / 2)
      }
    }
  }

  // Find the best 5-line evenly spaced group
  let best: DetectedStaff | null = null
  let bestSpread = Infinity
  for (let i = 0; i <= lines.length - 5; i++) {
    const g = lines.slice(i, i + 5)
    const gaps = [g[1] - g[0], g[2] - g[1], g[3] - g[2], g[4] - g[3]]
    const avg = (gaps[0] + gaps[1] + gaps[2] + gaps[3]) / 4
    if (avg < 6 || avg > height * 0.25) continue
    const maxDev = Math.max(...gaps.map((d) => Math.abs(d - avg)))
    if (maxDev > Math.max(3.5, avg * 0.22)) continue

    const isOnStaff = (x: number) => {
      let hit = 0
      for (const ly of g) {
        if (lum(data, width, x, Math.round(ly)) < 175) hit++
      }
      return hit >= 4
    }
    let bx0 = 0
    let bx1 = width - 1
    while (bx0 < width && !isOnStaff(bx0)) bx0++
    while (bx1 > bx0 && !isOnStaff(bx1)) bx1--

    if (bx1 - bx0 > width * 0.4 && maxDev < bestSpread) {
      bestSpread = maxDev
      best = { lines: g, avgGap: avg, halfStep: avg / 2, x0: bx0, x1: bx1 }
    }
  }

  return best
}

function scoreNotehead(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  avgGap: number,
  staffLines: number[]
) {
  const rx = Math.max(4, Math.round(avgGap * 0.56))
  const ry = Math.max(3, Math.round(avgGap * 0.38))
  let dark = 0
  let total = 0
  let centerDark = 0
  let centerTotal = 0

  for (let dy = -ry; dy <= ry; dy++) {
    const yy = Math.round(cy + dy)
    if (yy < 0 || yy >= height) continue
    if (staffLines.some((ly) => Math.abs(yy - ly) <= 1.2)) continue

    for (let dx = -rx; dx <= rx; dx++) {
      const xx = Math.round(cx + dx)
      if (xx < 0 || xx >= width) continue
      const norm = (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry)
      if (norm <= 1.0) {
        const isDark = lum(data, width, xx, yy) < 135
        total++
        if (isDark) dark++
        if (norm <= 0.3) {
          centerTotal++
          if (isDark) centerDark++
        }
      }
    }
  }
  return {
    density: total > 0 ? dark / total : 0,
    centerFill: centerTotal > 0 ? centerDark / centerTotal : 0,
  }
}

/**
 * Executes Khora's 5-vector horizontal OMR calibration directly in the browser
 * on a cropped single-measure canvas before calling Gemini (`parse-drum-exercise`).
 */
export function analyzeMeasureCanvas(sourceCanvas: HTMLCanvasElement): OmrBrowserResult {
  const width = sourceCanvas.width
  const height = sourceCanvas.height
  const workCanvas = document.createElement("canvas")
  workCanvas.width = width
  workCanvas.height = height
  const ctx = workCanvas.getContext("2d")
  if (!ctx || width < 40 || height < 40) {
    return {
      annotatedBase64: null,
      vectorHints: { staffDetected: false, hits: [], summaryText: "" },
    }
  }

  ctx.drawImage(sourceCanvas, 0, 0)
  const imgData = ctx.getImageData(0, 0, width, height)
  const data = imgData.data

  const staff = detectSingleStaff(data, width, height)
  if (!staff) {
    return {
      annotatedBase64: null,
      vectorHints: { staffDetected: false, hits: [], summaryText: "" },
    }
  }

  const { lines, avgGap, halfStep, x0, x1 } = staff
  const ySnare = (lines[1] + lines[2]) / 2
  const scanX0 = Math.min(x1, x0 + Math.round(avgGap * 1.6))
  const scanX1 = Math.max(scanX0, x1 - Math.round(avgGap * 0.4))
  const span = Math.max(1, scanX1 - scanX0)

  // 1. Solid drumheads (tom1, snare, floor, kick) via vertical stem detection
  const colStem = new Float32Array(width)
  const stemTop = Math.max(0, Math.round(lines[0] - avgGap * 1.4))
  const stemBot = Math.min(height - 1, Math.round(lines[4] - avgGap * 0.2))
  for (let x = scanX0; x <= scanX1; x++) {
    let dark = 0
    for (let y = stemTop; y <= stemBot; y++) {
      if (lum(data, width, x, y) < 135) dark++
    }
    colStem[x] = dark / Math.max(1, stemBot - stemTop + 1)
  }

  const noteColumns: Array<{ stemX: number; noteX: number }> = []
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
        const prev = noteColumns[noteColumns.length - 1]
        if (!prev || stemX - prev.stemX > avgGap * 1.25) {
          noteColumns.push({ stemX, noteX: stemX - avgGap * 0.48 })
        }
      }
    }
  }

  const drumCandidates: Array<{ name: OmrPiece; offset: number }> = [
    { name: "tom1", offset: -2 },
    { name: "snare", offset: 0 },
    { name: "floor", offset: 2 },
    { name: "kick", offset: 4 },
  ]

  const detected: OmrVectorHit[] = []
  for (const col of noteColumns) {
    let best: { piece: OmrPiece; x: number; y: number; stepOffset: number; score: number } | null = null
    for (const cand of drumCandidates) {
      const cy = ySnare + cand.offset * halfStep
      const { density, centerFill } = scoreNotehead(data, width, height, col.noteX, cy, avgGap, lines)
      if (density >= 0.46 && centerFill >= 0.45) {
        const score = density + centerFill * 0.2
        if (!best || score > best.score) {
          best = { piece: cand.name, x: col.noteX, y: cy, stepOffset: cand.offset, score }
        }
      }
    }
    if (best) {
      detected.push({
        piece: best.piece,
        x: best.x,
        y: best.y,
        xNorm: Number(((best.x - scanX0) / span).toFixed(3)),
        stepOffset: best.stepOffset,
      })
    }
  }

  // 2. Multi-voice horizontal vector: RIDE (×) on Line 5
  const yRide = ySnare - 3 * halfStep
  for (let x = scanX0; x <= scanX1; x += 2) {
    if (detected.some((d) => d.piece === "ride" && Math.abs(d.x - x) < avgGap * 0.9)) continue
    if (detected.some((d) => d.piece === "tom1" && Math.abs(d.x - x) < avgGap * 0.7)) continue
    const halfBox = Math.round(avgGap * 0.45)
    let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
    for (let dy = -halfBox; dy <= halfBox; dy++) {
      const yy = Math.round(yRide + dy)
      if (yy < 0 || yy >= height || Math.abs(yy - lines[0]) <= 1.2) continue
      for (let dx = -halfBox; dx <= halfBox; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        const isDark = lum(data, width, xx, yy) < 155
        if (dy < 0) { uTotal++; if (isDark) uDark++ } else { lTotal++; if (isDark) lDark++ }
      }
    }
    const uRatio = uTotal ? uDark / uTotal : 0
    const lRatio = lTotal ? lDark / lTotal : 0
    if (uRatio >= 0.16 && uRatio <= 0.55 && lRatio >= 0.16 && lRatio <= 0.55) {
      let peakX = x
      let peakScore = uRatio + lRatio
      for (let kx = x + 1; kx <= Math.min(scanX1, x + Math.round(avgGap * 0.7)); kx++) {
        if (detected.some((d) => d.piece === "ride" && Math.abs(d.x - kx) < avgGap * 0.9)) break
        let ku = 0, kl = 0
        for (let dy = -halfBox; dy <= halfBox; dy++) {
          const yy = Math.round(yRide + dy)
          if (yy < 0 || yy >= height || Math.abs(yy - lines[0]) <= 1.2) continue
          for (let dx = -halfBox; dx <= halfBox; dx++) {
            const xx = kx + dx
            if (xx >= 0 && xx < width && lum(data, width, xx, yy) < 155) {
              if (dy < 0) ku++; else kl++
            }
          }
        }
        const s = (uTotal ? ku / uTotal : 0) + (lTotal ? kl / lTotal : 0)
        if (s > peakScore) { peakScore = s; peakX = kx }
      }
      let stemUp = false
      const stemCheckY = Math.round(lines[0] - avgGap * 0.65)
      for (let sx = peakX - 2; sx <= peakX + Math.round(avgGap * 0.65); sx++) {
        if (sx >= 0 && sx < width && stemCheckY >= 0 && lum(data, width, sx, stemCheckY) < 135) {
          stemUp = true
          break
        }
      }
      if (stemUp) {
        detected.push({
          piece: "ride",
          x: peakX,
          y: yRide,
          xNorm: Number(((peakX - scanX0) / span).toFixed(3)),
          stepOffset: -3,
        })
        x = peakX + Math.round(avgGap * 0.9)
      }
    }
  }

  // 3. Multi-voice horizontal vector: CRASH (×) on ledger line above Line 5
  const yCrash = lines[0] - avgGap
  if (yCrash >= 3) {
    for (let x = scanX0; x <= scanX1; x += 2) {
      if (detected.some((d) => d.piece === "crash" && Math.abs(d.x - x) < avgGap * 1.1)) continue
      const halfBox = Math.round(avgGap * 0.48)
      let ledgerDark = 0, ledgerTotal = 0
      for (let dx = -Math.round(avgGap * 0.55); dx <= Math.round(avgGap * 0.55); dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= width) continue
        ledgerTotal++
        if (lum(data, width, xx, Math.round(yCrash)) < 145) ledgerDark++
      }
      if (!ledgerTotal || ledgerDark / ledgerTotal < 0.72) continue
      let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
      for (let dy = -halfBox; dy <= halfBox; dy++) {
        if (Math.abs(dy) <= 2) continue
        const yy = Math.round(yCrash + dy)
        if (yy < 0 || yy >= height) continue
        for (let dx = -halfBox; dx <= halfBox; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= width) continue
          const isDark = lum(data, width, xx, yy) < 155
          if (dy < 0) { uTotal++; if (isDark) uDark++ } else { lTotal++; if (isDark) lDark++ }
        }
      }
      const uRatio = uTotal ? uDark / uTotal : 0
      const lRatio = lTotal ? lDark / lTotal : 0
      if (uRatio >= 0.14 && uRatio <= 0.5 && lRatio >= 0.14 && lRatio <= 0.5) {
        detected.push({
          piece: "crash",
          x,
          y: yCrash,
          xNorm: Number(((x - scanX0) / span).toFixed(3)),
          stepOffset: -5,
        })
        x += Math.round(avgGap * 1.1)
      }
    }
  }

  // 4. Multi-voice horizontal vector: HI-HAT PEDAL (×) directly below Line 1
  const yPedal = lines[4] + halfStep
  if (yPedal < height - 3) {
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
          const isDark = lum(data, width, xx, yy) < 155
          if (dy < 0) { uTotal++; if (isDark) uDark++ } else { lTotal++; if (isDark) lDark++ }
        }
      }
      const uRatio = uTotal ? uDark / uTotal : 0
      const lRatio = lTotal ? lDark / lTotal : 0
      if (uRatio >= 0.14 && uRatio <= 0.46 && lRatio >= 0.14 && lRatio <= 0.42) {
        let centerDark = 0
        for (let dy = -2; dy <= 2; dy++) {
          const yy = Math.round(yPedal + dy)
          if (yy >= 0 && yy < height && lum(data, width, x, yy) < 145) centerDark++
        }
        if (centerDark < 2) continue
        const yAboveV = Math.round(yPedal - halfBox + 1)
        const yBelowV = Math.round(yPedal + halfBox - 1)
        if (yAboveV >= 0 && lum(data, width, x, yAboveV) < 130) continue
        if (yBelowV < height && lum(data, width, x, yBelowV) < 130) continue
        let stemToStaff = false
        const midStemY = Math.round(lines[4] - avgGap * 0.35)
        for (let sx = x - 2; sx <= x + Math.round(avgGap * 0.65); sx++) {
          if (sx >= 0 && sx < width && midStemY >= 0 && lum(data, width, sx, midStemY) < 135) {
            stemToStaff = true
            break
          }
        }
        if (stemToStaff) {
          detected.push({
            piece: "hihat_pedal",
            x,
            y: yPedal,
            xNorm: Number(((x - scanX0) / span).toFixed(3)),
            stepOffset: 6,
          })
          x += Math.round(avgGap * 1.1)
        }
      }
    }
  }

  // 5. Multi-voice horizontal vector: HI-HAT / TOP CYMBAL (×) above Line 5
  const yHH = lines[0] - halfStep
  if (yHH >= 3) {
    for (let x = scanX0; x <= scanX1; x += 2) {
      if (detected.some((d) => (d.piece === "hihat_closed" || d.piece === "crash") && Math.abs(d.x - x) < avgGap * 1.0)) continue
      if (detected.some((d) => d.piece === "ride" && Math.abs(d.x - x) < avgGap * 0.65)) continue
      const halfBox = Math.round(avgGap * 0.44)
      let uDark = 0, uTotal = 0, lDark = 0, lTotal = 0
      for (let dy = -halfBox; dy <= halfBox; dy++) {
        const yy = Math.round(yHH + dy)
        if (yy < 0 || yy >= height || Math.abs(yy - lines[0]) <= 1.2) continue
        for (let dx = -halfBox; dx <= halfBox; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= width) continue
          const isDark = lum(data, width, xx, yy) < 155
          if (dy < 0) { uTotal++; if (isDark) uDark++ } else { lTotal++; if (isDark) lDark++ }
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
              if (xx >= 0 && xx < width && lum(data, width, xx, yy) < 155) {
                if (dy < 0) ku++; else kl++
              }
            }
          }
          const s = (uTotal ? ku / uTotal : 0) + (lTotal ? kl / lTotal : 0)
          if (s > peakScore) { peakScore = s; peakX = kx }
        }
        let stemUp = false
        const stemCheckY = Math.round(lines[0] - avgGap * 1.05)
        for (let sx = peakX - 2; sx <= peakX + Math.round(avgGap * 0.65); sx++) {
          if (sx >= 0 && sx < width && stemCheckY >= 0 && lum(data, width, sx, stemCheckY) < 135) {
            stemUp = true
            break
          }
        }
        if (stemUp) {
          detected.push({
            piece: "hihat_closed",
            x: peakX,
            y: yHH,
            xNorm: Number(((peakX - scanX0) / span).toFixed(3)),
            stepOffset: -4,
          })
          x = peakX + Math.round(avgGap * 0.95)
        }
      }
    }
  }

  detected.sort((a, b) => a.x - b.x || a.stepOffset - b.stepOffset)

  // Draw visual calibration guides (red snare vector + color-coded hit dots)
  ctx.save()
  // Subtle cyan guide on the 5 detected staff lines
  ctx.strokeStyle = "rgba(6, 182, 212, 0.35)"
  ctx.lineWidth = 1
  for (const ly of lines) {
    ctx.beginPath()
    ctx.moveTo(x0, ly)
    ctx.lineTo(x1, ly)
    ctx.stroke()
  }
  // Solid red horizontal SNARE reference vector across the entire measure
  ctx.strokeStyle = "rgba(239, 68, 68, 0.85)"
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.moveTo(x0, ySnare)
  ctx.lineTo(x1, ySnare)
  ctx.stroke()

  // Color-coded hit markers
  const dotRadius = Math.max(4, Math.round(avgGap * 0.34))
  for (const d of detected) {
    const [r, g, b] = PIECE_COLORS[d.piece]
    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.92)`
    ctx.beginPath()
    ctx.arc(d.x, d.y, dotRadius, 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.restore()

  const summaryText = detected
    .map((d) => `${d.piece}@${Math.round(d.xNorm * 100)}%`)
    .join(", ")

  const annotatedBase64 = workCanvas.toDataURL("image/png").split(",")[1] || null

  return {
    annotatedBase64,
    vectorHints: {
      staffDetected: true,
      staffBounds: {
        x0,
        x1,
        ySnare: Math.round(ySnare),
        avgGap: Number(avgGap.toFixed(1)),
      },
      hits: detected.map((d) => ({ piece: d.piece, xNorm: d.xNorm })),
      summaryText,
    },
  }
}
