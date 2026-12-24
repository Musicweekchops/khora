"use client"

import type { RhythmPattern16 } from "@/lib/rhythmGameData"

export type DrummerlingoDrill =
  | {
      id: string
      kind: "LISTEN_PICK_SCORE"
      prompt: string
      bpm: number
      target: RhythmPattern16
      options: [RhythmPattern16, RhythmPattern16, RhythmPattern16]
      correctIndex: 0 | 1 | 2
      explanation: string
    }
  | {
      id: string
      kind: "READ_PICK_AUDIO"
      prompt: string
      bpm: number
      /** Partitura escrita que el alumno debe leer mentalmente */
      writtenScore: RhythmPattern16
      /** Dos audios reales Gretsch: uno coincide con la partitura y el otro es un distractor cercano */
      audioOptions: [RhythmPattern16, RhythmPattern16]
      correctAudioIndex: 0 | 1
      explanation: string
    }
  | {
      id: string
      kind: "ECHO_TAP"
      prompt: string
      bpm: number
      target: RhythmPattern16
      explanation: string
    }

interface AnnotatedPattern {
  key: string
  pattern: RhythmPattern16
  desc: string
}

/** Construye un compás de 16 pasos a partir de 4 celdas de 4 pasos (1 por pulso) */
function makeBarFromBeats(
  snareBeats: [number[], number[], number[], number[]],
  kickBeats?: [number[], number[], number[], number[]],
  tomBeats?: [number[], number[], number[], number[]]
): RhythmPattern16 {
  const snare = snareBeats.flat()
  const pat: RhythmPattern16 = { snare }
  if (kickBeats) pat.kick = kickBeats.flat()
  if (tomBeats) pat.tom = tomBeats.flat()
  return pat
}

function describeBeatCell(cell: number[], beatNum: number): string {
  const mask =
    (cell[0] ? 8 : 0) | (cell[1] ? 4 : 0) | (cell[2] ? 2 : 0) | (cell[3] ? 1 : 0)
  switch (mask) {
    case 0b0000:
      return `(silencio en ${beatNum})`
    case 0b1000:
      return `${beatNum}`
    case 0b1010:
      return `${beatNum} &`
    case 0b0010:
      return `& del ${beatNum}`
    case 0b1111:
      return `${beatNum} e & a`
    case 0b1011:
      return `${beatNum} & a`
    case 0b1110:
      return `${beatNum} e &`
    case 0b0001:
      return `'a' del ${beatNum}`
    default:
      return `pulso ${beatNum}`
  }
}

const C_REST = [0, 0, 0, 0]
const C_Q = [2, 0, 0, 0] // Negra ♩
const C_88 = [2, 0, 2, 0] // Dos corcheas ♫
const C_UP = [0, 0, 2, 0] // Silencio de corchea + '&' (𝄾 ♪)
const C_16 = [2, 2, 2, 2] // Cuartina ♬♬
const C_GAL = [2, 0, 2, 2] // Galopa 1 & a (♪♬)
const C_RGAL = [2, 2, 2, 0] // Galopa inversa 1 e & (♬♪)

/**
 * Genera un banco rico (30 a 60 compases únicos y musicalmente válidos por mundo)
 * para que cada sesión Drummerlingo tenga ejercicios frescos y no se memoricen respuestas.
 */
function buildWorldPatternBank(worldId: number): AnnotatedPattern[] {
  const list: AnnotatedPattern[] = []
  const seen = new Set<string>()

  const pushUnique = (pat: RhythmPattern16, desc: string) => {
    const sig = `${(pat.snare || []).join("")}|${(pat.kick || []).join("")}|${(pat.tom || []).join("")}`
    // Evitar compases completamente vacíos
    const totalHits =
      (pat.snare || []).filter((x) => x > 0).length +
      (pat.kick || []).filter((x) => x > 0).length +
      (pat.tom || []).filter((x) => x > 0).length
    if (totalHits < 2 || seen.has(sig)) return
    seen.add(sig)
    list.push({ key: sig, pattern: pat, desc })
  }

  if (worldId === 1) {
    // Mundo 1: Todas las combinaciones musicales limpias de Negra (♩), Silencio (𝄽) y Par de Corcheas (♫)
    const cells = [C_Q, C_REST, C_88]
    for (const b1 of [C_Q, C_88]) {
      for (const b2 of cells) {
        for (const b3 of cells) {
          for (const b4 of cells) {
            const rests = [b1, b2, b3, b4].filter((c) => c === C_REST).length
            if (rests > 2) continue
            const pat = makeBarFromBeats([b1, b2, b3, b4])
            const desc = `Suena: ${[b1, b2, b3, b4]
              .map((c, i) => describeBeatCell(c, i + 1))
              .join(" · ")}.`
            pushUnique(pat, desc)
          }
        }
      }
    }
  } else if (worldId === 2) {
    // Mundo 2: Contratiempos '&' (𝄾 ♪) combinados con negras, corcheas y silencios
    const cells = [C_Q, C_UP, C_88, C_REST]
    for (const b1 of [C_Q, C_88, C_UP]) {
      for (const b2 of cells) {
        for (const b3 of cells) {
          for (const b4 of [C_Q, C_UP, C_88]) {
            const hasUp = [b1, b2, b3, b4].some((c) => c === C_UP)
            const rests = [b1, b2, b3, b4].filter((c) => c === C_REST).length
            if (!hasUp || rests > 1) continue
            const pat = makeBarFromBeats([b1, b2, b3, b4])
            const desc = `Contratiempo activo -> ${[b1, b2, b3, b4]
              .map((c, i) => describeBeatCell(c, i + 1))
              .join(" · ")}.`
            pushUnique(pat, desc)
          }
        }
      }
    }
  } else if (worldId === 3) {
    // Mundo 3: Cuartinas (1 e & a), Galopas (1 & a) y Galopas Inversas (1 e &)
    const cells = [C_Q, C_88, C_16, C_GAL, C_RGAL]
    for (const b1 of [C_Q, C_GAL, C_RGAL, C_88]) {
      for (const b2 of [C_Q, C_88, C_REST]) {
        for (const b3 of cells) {
          for (const b4 of [C_Q, C_16, C_GAL, C_88]) {
            const fastCount = [b1, b2, b3, b4].filter(
              (c) => c === C_16 || c === C_GAL || c === C_RGAL
            ).length
            if (fastCount < 1 || fastCount > 2) continue
            const pat = makeBarFromBeats([b1, b2, b3, b4])
            const desc = `Subdivisión de semicorcheas -> ${[b1, b2, b3, b4]
              .map((c, i) => describeBeatCell(c, i + 1))
              .join(" · ")}.`
            pushUnique(pat, desc)
          }
        }
      }
    }
  } else {
    // Mundo 4: Grooves reales de Bombo + Caja (incluyendo desplazamientos a '&' y 'a') + Fills con Tom
    const kickBeat1 = [C_Q, C_88]
    const kickBeat2 = [C_REST, [0, 0, 2, 0], [0, 0, 0, 2]] // silencio, '& del 2' o "'a' del 2"
    const kickBeat3 = [C_Q, C_88, C_UP, C_REST]
    const snareBeat4 = [C_Q, C_88, C_16]

    for (const k1 of kickBeat1) {
      for (const k2 of kickBeat2) {
        for (const k3 of kickBeat3) {
          for (const s4 of snareBeat4) {
            if (k2 === C_REST && k3 === C_REST) continue
            const pat = makeBarFromBeats(
              [C_REST, C_Q, C_REST, s4],
              [k1, k2, k3, C_REST]
            )
            const desc = `Bombo en (${describeBeatCell(k1, 1)}, ${describeBeatCell(
              k2,
              2
            )}, ${describeBeatCell(k3, 3)}) y Caja firme en 2 y ${describeBeatCell(s4, 4)}.`
            pushUnique(pat, desc)
          }
        }
      }
    }

    // Agregar variantes de Fill Caja -> Tom (3er carril verde)
    for (const s3 of [C_88, C_16, C_GAL]) {
      for (const t4 of [C_88, C_16]) {
        const pat = makeBarFromBeats(
          [C_REST, C_Q, s3, C_REST],
          [C_Q, C_REST, C_REST, C_REST],
          [C_REST, C_REST, C_REST, t4]
        )
        pushUnique(
          pat,
          `Groove en 1 y 2 seguido de Fill: Caja (${describeBeatCell(
            s3,
            3
          )}) bajando a Tom (${describeBeatCell(t4, 4)}).`
        )
      }
    }
  }

  return list
}

function shuffle<T>(arr: T[]): T[] {
  const copy = [...arr]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/**
 * Construye una sesión completa tipo Duolingo ("Drummerlingo") de `count` ejercicios
 * (por defecto 10 ejercicios variados = ~3.5 a 5 minutos de práctica real concentrada),
 * intercalando:
 * 1) Escucha -> Elige la partitura escrita
 * 2) Lee la partitura -> Elige cuál de los 2 audios suena igual
 * 3) Escucha -> Repite el compás con TAP (Eco en vivo)
 */
export function generateDrummerlingoSession(
  worldId: number,
  mode: "EAR_FOCUS" | "ECHO_FOCUS" | "BOSS_SHIELD",
  crownTier = 0
): DrummerlingoDrill[] {
  const bank = shuffle(buildWorldPatternBank(worldId))
  const baseBpm =
    (worldId === 1 ? 72 : worldId === 2 ? 72 : worldId === 3 ? 65 : 68) +
    Math.min(2, crownTier) * 4

  const totalCount =
    mode === "BOSS_SHIELD" ? 4 : mode === "ECHO_FOCUS" ? 8 : 10

  const drills: DrummerlingoDrill[] = []

  for (let i = 0; i < totalCount; i++) {
    const targetEntry = bank[i % bank.length]
    // Buscar 2 distractores cercanos en cantidad de golpes para que obligue a leer de verdad
    const targetHits =
      (targetEntry.pattern.snare || []).filter((v) => v > 0).length +
      (targetEntry.pattern.kick || []).filter((v) => v > 0).length

    const candidates = shuffle(
      bank.filter((x) => x.key !== targetEntry.key)
    ).sort((a, b) => {
      const ha =
        (a.pattern.snare || []).filter((v) => v > 0).length +
        (a.pattern.kick || []).filter((v) => v > 0).length
      const hb =
        (b.pattern.snare || []).filter((v) => v > 0).length +
        (b.pattern.kick || []).filter((v) => v > 0).length
      return Math.abs(ha - targetHits) - Math.abs(hb - targetHits)
    })

    const d1 = candidates[0] || bank[(i + 1) % bank.length]
    const d2 = candidates[1] || bank[(i + 2) % bank.length]

    // Determinar tipo de ejercicio intercalado estilo Duolingo
    const slotKind =
      mode === "ECHO_FOCUS"
        ? i % 3 === 1
          ? "READ_PICK_AUDIO"
          : "ECHO_TAP"
        : mode === "BOSS_SHIELD"
          ? i % 2 === 0
            ? "LISTEN_PICK_SCORE"
            : "READ_PICK_AUDIO"
          : i % 4 === 2
            ? "READ_PICK_AUDIO"
            : i % 4 === 3 && worldId <= 3
              ? "ECHO_TAP"
              : "LISTEN_PICK_SCORE"

    if (slotKind === "ECHO_TAP" && !targetEntry.pattern.kick && !targetEntry.pattern.tom) {
      drills.push({
        id: `dl-${worldId}-${i}-echo`,
        kind: "ECHO_TAP",
        prompt: "Escucha los 4 tiempos rojos y repítelo con TAP en el 1! verde:",
        bpm: baseBpm,
        target: targetEntry.pattern,
        explanation: targetEntry.desc,
      })
    } else if (slotKind === "READ_PICK_AUDIO") {
      const correctPos: 0 | 1 = Math.random() < 0.5 ? 0 : 1
      const audioOptions: [RhythmPattern16, RhythmPattern16] =
        correctPos === 0
          ? [targetEntry.pattern, d1.pattern]
          : [d1.pattern, targetEntry.pattern]

      drills.push({
        id: `dl-${worldId}-${i}-read`,
        kind: "READ_PICK_AUDIO",
        prompt: "Lee esta partitura y descubre cuál de los 2 audios suena igual:",
        bpm: baseBpm,
        writtenScore: targetEntry.pattern,
        audioOptions,
        correctAudioIndex: correctPos,
        explanation: targetEntry.desc,
      })
    } else {
      const mixed = shuffle([
        { pat: targetEntry.pattern, ok: true },
        { pat: d1.pattern, ok: false },
        { pat: d2.pattern, ok: false },
      ])
      const correctIdx = mixed.findIndex((m) => m.ok) as 0 | 1 | 2
      drills.push({
        id: `dl-${worldId}-${i}-listen`,
        kind: "LISTEN_PICK_SCORE",
        prompt: "Escucha la batería y selecciona la partitura escrita correcta:",
        bpm: baseBpm,
        target: targetEntry.pattern,
        options: [mixed[0].pat, mixed[1].pat, mixed[2].pat],
        correctIndex: correctIdx,
        explanation: targetEntry.desc,
      })
    }
  }

  return drills
}

/**
 * Extiende una pista Guitar Hero a 8 o 12 compases variados del vocabulario del mundo
 * para que cada partida dure un tiempo real de práctica (~1.5 a 2.5 min en pista continua)
 * y exija concentración sostenida.
 */
export function buildExtendedGuitarHeroBars(
  worldId: number,
  seedBars: RhythmPattern16[],
  targetBarCount = 10
): RhythmPattern16[] {
  if (seedBars.length >= targetBarCount) return seedBars
  const result: RhythmPattern16[] = [...seedBars]

  if (worldId === 4) {
    // Variar musicalmente los compases del mundo 4 (3 carriles) manteniendo coherencia de groove + fill
    while (result.length < targetBarCount) {
      const idx = result.length % seedBars.length
      result.push(seedBars[idx])
    }
    return result
  }

  const bank = shuffle(buildWorldPatternBank(worldId))
  const usesTwoLanes = seedBars.some((b) => b.kick && b.kick.some((v) => v > 0))

  let bIdx = 0
  while (result.length < targetBarCount && bIdx < bank.length) {
    const raw = bank[bIdx++].pattern
    if (usesTwoLanes) {
      // Convertir patrón del mundo en groove musical de 2 carriles (Bombo + Caja firme en 2 y 4)
      const kick: number[] = [...raw.snare]
      kick[4] = 0
      kick[12] = 0
      if (!kick.some((v) => v > 0)) kick[0] = 2
      const snare: number[] = Array(16).fill(0)
      snare[4] = 2
      snare[12] = 2
      if (raw.snare[14] > 0) snare[14] = 2
      if (raw.snare[13] > 0 && raw.snare[15] > 0) {
        snare[13] = 2
        snare[14] = 2
        snare[15] = 2
      }
      result.push({ kick, snare })
    } else {
      result.push(raw)
    }
  }

  while (result.length < targetBarCount) {
    result.push(seedBars[result.length % seedBars.length])
  }
  return result
}
