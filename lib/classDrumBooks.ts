"use client"

import type { DrumExercise } from "@/lib/drumAudioEngine"

export interface DrumBookCollection {
  id: string
  libraryContentId: string
  title: string
  subtitle: string
  level: string
  sourceUrl: string
  sourceType: "pdf" | "image"
  tempoRange: string
  defaultBpm: number
  notes: string
  exercises: DrumExercise[]
}

const HH8 = [2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0, 2, 0]
const S24 = [0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 3, 0, 0, 0]
const PARA_STICK = ["", "", "", "", "", "", "", "", "R", "L", "R", "R", "L", "R", "L", "L"]
const PARA_INV_STICK = ["", "", "", "", "", "", "", "", "L", "R", "L", "L", "R", "L", "R", "R"]
const SINGLE_1_STICK = ["", "", "", "", "", "", "", "", "", "", "", "", "R", "L", "R", "L"]
const SINGLE_2_STICK = ["", "", "", "", "", "", "", "", "R", "L", "R", "L", "R", "L", "R", "L"]
const DOUBLE_1_STICK = ["", "", "", "", "", "", "", "", "", "", "", "", "R", "R", "L", "L"]
const DOUBLE_2_STICK = ["", "", "", "", "", "", "", "", "R", "R", "L", "L", "R", "R", "L", "L"]

function k16(indices: number[]): number[] {
  const arr = Array(16).fill(0)
  for (const i of indices) arr[i] = 3
  return arr
}

function makeIndices(indices: number[], vel = 2): number[] {
  const arr = Array(16).fill(0)
  for (const i of indices) arr[i] = vel
  return arr
}

const GROOVE_1BEAT_FILL = {
  crash: k16([0]),
  hihat_closed: makeIndices([2, 4, 6, 8, 10], 2),
  snare: k16([4]),
  kick: k16([0, 8, 10]),
}

const GROOVE_2BEAT_FILL = {
  crash: k16([0]),
  hihat_closed: makeIndices([2, 4, 6], 2),
  snare: k16([4]),
  kick: k16([0, 6]),
}

/** Merge de la base de groove con el fill de cada ejercicio */
function mergeSteps(
  base: Partial<Record<keyof DrumExercise["steps"], number[]>>,
  overlay: Partial<Record<keyof DrumExercise["steps"], number[]>>
): DrumExercise["steps"] {
  const out: DrumExercise["steps"] = {}
  const keys = new Set([
    ...Object.keys(base),
    ...Object.keys(overlay),
  ]) as Set<keyof DrumExercise["steps"]>
  for (const key of keys) {
    const b = base[key] || Array(16).fill(0)
    const o = overlay[key] || Array(16).fill(0)
    out[key] = Array.from({ length: 16 }, (_, i) => Math.max(b[i] || 0, o[i] || 0))
  }
  return out
}

export const CLASS_DRUM_BOOKS: DrumBookCollection[] = [
  // =========================================================================
  // CLASE 1 · RITMOS BÁSICOS (INICIACIÓN) — 18 ejercicios (#2 al #19)
  // =========================================================================
  {
    id: "clase-1",
    libraryContentId: "d57043a5-f79c-462b-8d7e-f5025cb788a7",
    title: "Clase 1 · Ritmos Básicos",
    subtitle: "Nomenclatura y desarrollo de la cuenta en corcheas",
    level: "Iniciación",
    sourceUrl:
      "https://ljazboprejtdrfsisfxu.supabase.co/storage/v1/object/public/materials/c11c7098-758d-45e2-84cf-f6552af6c5db/0.163897677425223.pdf",
    sourceType: "pdf",
    tempoRange: "60 – 90 BPM",
    defaultBpm: 72,
    notes:
      "El ejercicio #1 de la hoja es la leyenda del pentagrama. Practica cada groove contando en voz alta '1 y 2 y 3 y 4 y' antes de subir el tempo.",
    exercises: [
      { id: "c1-2", number: 2, page: 1, title: "Ej. 2 · Hi-Hat en corcheas (1-2-3-4)", bpm: 72, steps: { hihat_closed: HH8 } },
      { id: "c1-3", number: 3, page: 1, title: "Ej. 3 · Hi-Hat + Caja en 2 y 4", bpm: 72, steps: { hihat_closed: HH8, snare: S24 } },
      { id: "c1-4", number: 4, page: 1, title: "Ej. 4 · Groove pilar (Bombo 1 y 3)", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 8]) } },
      { id: "c1-5", number: 5, page: 1, title: "Ej. 5 · Doble bombo en 3 &", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 8, 10]) } },
      { id: "c1-6", number: 6, page: 1, title: "Ej. 6 · Doble bombo en 1 &", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 8]) } },
      { id: "c1-7", number: 7, page: 1, title: "Ej. 7 · Bombo en 1, 2& y 3", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 6, 8]) } },
      { id: "c1-8", number: 8, page: 1, title: "Ej. 8 · Bombo en 1 y contratiempo 3&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 10]) } },
      { id: "c1-9", number: 9, page: 1, title: "Ej. 9 · Bombo en 1, 1&, 2& y 3", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 6, 8]) } },
      { id: "c1-10", number: 10, page: 1, title: "Ej. 10 · Bombo en 1, 1& y 3&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 10]) } },
      { id: "c1-11", number: 11, page: 1, title: "Ej. 11 · Bombo en 1, 1&, 3 y 3&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 8, 10]) } },
      { id: "c1-12", number: 12, page: 1, title: "Ej. 12 · Bombo continuo (sin 2 y 4)", bpm: 72, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 6, 8, 10, 14]) } },
      { id: "c1-13", number: 13, page: 1, title: "Ej. 13 · Variación 1, 1&, 2& y 3", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 6, 8]) } },
      { id: "c1-14", number: 14, page: 1, title: "Ej. 14 · Variación 1, 1&, 3& y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 10, 14]) } },
      { id: "c1-15", number: 15, page: 1, title: "Ej. 15 · Variación 1, 1& y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 14]) } },
      { id: "c1-16", number: 16, page: 1, title: "Ej. 16 · Variación 1 y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 14]) } },
      { id: "c1-17", number: 17, page: 1, title: "Ej. 17 · Variación 1, 3, 3& y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 8, 10, 14]) } },
      { id: "c1-18", number: 18, page: 1, title: "Ej. 18 · Variación 1, 2&, 3& y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 6, 10, 14]) } },
      { id: "c1-19", number: 19, page: 1, title: "Ej. 19 · Variación 1, 1&, 2&, 3& y 4&", bpm: 74, steps: { hihat_closed: HH8, snare: S24, kick: k16([0, 2, 6, 10, 14]) } },
    ],
  },

  // =========================================================================
  // CLASE 6 Y 7 · FILLS SINGLE STROKE (VERIFICADOS CON ZOOM 2600px)
  // =========================================================================
  {
    id: "clase-6-7",
    libraryContentId: "2d3c4968-d4bd-407b-a982-4bf1d46485cf",
    title: "Clase 6 y 7 · Fills (Single Stroke)",
    subtitle: "Fills de 1 y 2 tiempos alternando golpes simples (R L R L)",
    level: "Iniciación",
    sourceUrl:
      "https://ljazboprejtdrfsisfxu.supabase.co/storage/v1/object/public/materials/c11c7098-758d-45e2-84cf-f6552af6c5db/0.3136539558547258.pdf",
    sourceType: "pdf",
    tempoRange: "65 – 100 BPM",
    defaultBpm: 76,
    notes:
      "Comienza con los ejercicios 1 y 2 de coordinación en semicorcheas (Caja + Hi-Hat pie y Caja + Bombo), luego aplica fills de 1 y 2 tiempos sin perder el pulso.",
    exercises: [
      {
        id: "c67-1",
        number: 1,
        page: 1,
        title: "Ej. 1 · Coordinación Caja + Hi-Hat pie",
        bpm: 72,
        steps: {
          snare: makeIndices([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 2),
          hihat_pedal: k16([0, 4, 8, 12]),
        },
        sticking: ["R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L"],
      },
      {
        id: "c67-2",
        number: 2,
        page: 1,
        title: "Ej. 2 · Coordinación Caja + Bombo",
        bpm: 72,
        steps: {
          snare: makeIndices([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15], 2),
          kick: k16([0, 4, 8, 12]),
        },
        sticking: ["R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L", "R", "L"],
      },
      {
        id: "c67-3",
        number: 3,
        page: 1,
        title: "Ej. 3 · Fill 1 tiempo en Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, { snare: makeIndices([12, 13, 14, 15], 2) }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-4",
        number: 4,
        page: 1,
        title: "Ej. 4 · Fill 1 tiempo (Caja → Tom 1)",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          snare: makeIndices([12, 13], 2),
          tom1: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-5",
        number: 5,
        page: 1,
        title: "Ej. 5 · Fill 1 tiempo (Tom 1 → Caja)",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12, 13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-6",
        number: 6,
        page: 1,
        title: "Ej. 6 · Fill 1 tiempo (Caja → Timbal)",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          snare: makeIndices([12, 13], 2),
          floor: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-7",
        number: 7,
        page: 1,
        title: "Ej. 7 · Fill alternado Tom 1 y Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12, 14], 2),
          snare: makeIndices([13, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-8",
        number: 8,
        page: 1,
        title: "Ej. 8 · Fill alternado Timbal y Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          floor: makeIndices([12, 14], 2),
          snare: makeIndices([13, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-9",
        number: 9,
        page: 1,
        title: "Ej. 9 · Fill 1 tiempo (Tom 1 → Timbal)",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12, 13], 2),
          floor: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-10",
        number: 10,
        page: 1,
        title: "Ej. 10 · Fill 1 tiempo (Timbal → Caja)",
        bpm: 76,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          floor: makeIndices([12, 13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_1_STICK,
      },
      {
        id: "c67-11",
        number: 11,
        page: 1,
        title: "Ej. 11 · Fill 2 tiempos (Caja → T1 → Piso)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11], 2),
          tom1: makeIndices([12, 13], 2),
          floor: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
      {
        id: "c67-12",
        number: 12,
        page: 1,
        title: "Ej. 12 · Fill 2 tiempos (Caja → Piso)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11], 2),
          floor: makeIndices([12, 13, 14, 15], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
      {
        id: "c67-13",
        number: 13,
        page: 1,
        title: "Ej. 13 · Fill 2 tiempos (T1 → Caja → Piso)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8, 9], 2),
          snare: makeIndices([10, 11, 12, 13], 2),
          floor: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
      {
        id: "c67-14",
        number: 14,
        page: 1,
        title: "Ej. 14 · Fill 2 tiempos (T1/Caja → T1/Caja/Piso)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8, 12], 2),
          snare: makeIndices([9, 10, 11, 13], 2),
          floor: makeIndices([14, 15], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
      {
        id: "c67-15",
        number: 15,
        page: 1,
        title: "Ej. 15 · Fill 2 tiempos (T1/Caja/T1 → T1/Caja)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8, 11, 12], 2),
          snare: makeIndices([9, 10, 13, 14, 15], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
      {
        id: "c67-16",
        number: 16,
        page: 1,
        title: "Ej. 16 · Fill 2 tiempos (T1/Caja/T1 → Piso/Caja)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8, 11], 2),
          snare: makeIndices([9, 10, 13, 14, 15], 2),
          floor: makeIndices([12], 2),
        }),
        sticking: SINGLE_2_STICK,
      },
    ],
  },

  // =========================================================================
  // CLASE 8 Y 9 · FILLS GOLPES DOBLES R R L L (VERIFICADOS CON ZOOM 2600px)
  // =========================================================================
  {
    id: "clase-8-9",
    libraryContentId: "e3a56335-3b94-42bb-b1cf-dab037e77340",
    title: "Clase 8 y 9 · Fills (Golpes Dobles)",
    subtitle: "Coordinación y fills usando Double Stroke Roll (R R L L)",
    level: "Iniciación",
    sourceUrl:
      "https://ljazboprejtdrfsisfxu.supabase.co/storage/v1/object/public/materials/c11c7098-758d-45e2-84cf-f6552af6c5db/0.4639425359704117.pdf",
    sourceType: "pdf",
    tempoRange: "65 – 95 BPM",
    defaultBpm: 74,
    notes:
      "Cuida el rebote de los golpes dobles (R R L L) manteniendo el mismo volumen entre el primer y segundo golpe de cada mano. Aunque en el PDF algunas × aparecen en la línea 5, en Khora se reproducen en Hi-Hat para trabajar todo el ejercicio en Hi-Hat.",
    exercises: [
      {
        id: "c89-1",
        number: 1,
        page: 1,
        title: "Ej. 1 · Double Stroke en Caja",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, { snare: makeIndices([12, 13, 14, 15], 2) }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-2",
        number: 2,
        page: 1,
        title: "Ej. 2 · Dobles Timbal → Caja",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          floor: makeIndices([12, 13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-3",
        number: 3,
        page: 1,
        title: "Ej. 3 · Dobles Tom 1 → Caja",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12, 13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-4",
        number: 4,
        page: 1,
        title: "Ej. 4 · Dobles Hi-Hat → Caja",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          hihat_closed: makeIndices([12, 13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-5",
        number: 5,
        page: 1,
        title: "Ej. 5 · Dobles Caja → Hi-Hat",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          snare: makeIndices([12, 13], 2),
          hihat_closed: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-6",
        number: 6,
        page: 1,
        title: "Ej. 6 · Dobles T1/Timbal → Caja",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12], 2),
          floor: makeIndices([13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-7",
        number: 7,
        page: 1,
        title: "Ej. 7 · Dobles T1/Timbal → Caja (repaso)",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12], 2),
          floor: makeIndices([13], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-8",
        number: 8,
        page: 1,
        title: "Ej. 8 · Dobles alternado T1 / Timbal",
        bpm: 74,
        steps: mergeSteps(GROOVE_1BEAT_FILL, {
          tom1: makeIndices([12, 14], 2),
          floor: makeIndices([13, 15], 2),
        }),
        sticking: DOUBLE_1_STICK,
      },
      {
        id: "c89-9",
        number: 9,
        page: 1,
        title: "Ej. 9 · Dobles 2 tiempos (Caja → Piso/Caja)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 14, 15], 2),
          floor: makeIndices([12, 13], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
      {
        id: "c89-10",
        number: 10,
        page: 1,
        title: "Ej. 10 · Dobles 2 tiempos (Caja → T1/Piso/Caja)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 14, 15], 2),
          tom1: makeIndices([12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
      {
        id: "c89-11",
        number: 11,
        page: 1,
        title: "Ej. 11 · Dobles 2 tiempos (Caja → Piso/T1/Caja)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 14, 15], 2),
          floor: makeIndices([12], 2),
          tom1: makeIndices([13], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
      {
        id: "c89-12",
        number: 12,
        page: 1,
        title: "Ej. 12 · Dobles 2 tiempos (Caja/Hi-Hat → T1/Piso/Caja)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 14, 15], 2),
          hihat_closed: makeIndices([10, 11], 2),
          tom1: makeIndices([12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
      {
        id: "c89-13",
        number: 13,
        page: 1,
        title: "Ej. 13 · Dobles 2 tiempos (T1/Piso/Hi-Hat → T1/Piso/Caja)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8, 12], 2),
          floor: makeIndices([9, 13], 2),
          hihat_closed: makeIndices([10, 11], 2),
          snare: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
      {
        id: "c89-14",
        number: 14,
        page: 1,
        title: "Ej. 14 · Dobles 2 tiempos (T1/Piso/Caja → Caja/Hi-Hat)",
        bpm: 74,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          tom1: makeIndices([8], 2),
          floor: makeIndices([9], 2),
          snare: makeIndices([10, 11, 12, 13], 2),
          hihat_closed: makeIndices([14, 15], 2),
        }),
        sticking: DOUBLE_2_STICK,
      },
    ],
  },

  // =========================================================================
  // CLASE 10 Y 11 · PARADIDDLE (VERIFICADOS CON ZOOM 2600px)
  // =========================================================================
  {
    id: "clase-10-11",
    libraryContentId: "8c91f2a1-9095-44cc-b67b-bd01e8cc549f",
    title: "Clase 10 y 11 · Fills (Paradiddle)",
    subtitle: "Fills de 2 tiempos aplicando Paradiddle (R L R R L R L L)",
    level: "Iniciación",
    sourceUrl:
      "https://ljazboprejtdrfsisfxu.supabase.co/storage/v1/object/public/materials/c11c7098-758d-45e2-84cf-f6552af6c5db/0.5545842940085337.jpg",
    sourceType: "image",
    tempoRange: "65 – 95 BPM",
    defaultBpm: 76,
    notes:
      "Aplica la digitación R L R R L R L L en los tiempos 3 y 4. El ejercicio #2 parte con izquierda (L R L L R L R R). Aunque en el PDF algunas × aparecen en la línea 5, en Khora se reproducen en Hi-Hat para trabajar todo el ejercicio en Hi-Hat.",
    exercises: [
      {
        id: "c1011-1",
        number: 1,
        page: 1,
        title: "Ej. 1 · Paradiddle en Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 12, 13, 14, 15], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-2",
        number: 2,
        page: 1,
        title: "Ej. 2 · Paradiddle invertido (L R L L)",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 10, 11, 13], 2),
          tom1: makeIndices([9], 2),
          floor: makeIndices([12, 14, 15], 2),
        }),
        sticking: PARA_INV_STICK,
      },
      {
        id: "c1011-3",
        number: 3,
        page: 1,
        title: "Ej. 3 · Paradiddle Piso/Caja → Caja/Piso",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          floor: makeIndices([8, 10, 11, 13], 2),
          snare: makeIndices([9, 12, 14, 15], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-4",
        number: 4,
        page: 1,
        title: "Ej. 4 · Paradiddle Piso/Caja/T1 → Caja/Piso",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          floor: makeIndices([8, 11, 13], 2),
          snare: makeIndices([9, 12, 14, 15], 2),
          tom1: makeIndices([10], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-5",
        number: 5,
        page: 1,
        title: "Ej. 5 · Paradiddle Caja → T1/Piso/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 14, 15], 2),
          tom1: makeIndices([12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-6",
        number: 6,
        page: 1,
        title: "Ej. 6 · Paradiddle Caja/T1 → T1/Piso/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 10, 11, 14, 15], 2),
          tom1: makeIndices([9, 12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-7",
        number: 7,
        page: 1,
        title: "Ej. 7 · Paradiddle Caja → Hi-Hat/Caja/Hi-Hat",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11, 13], 2),
          hihat_closed: makeIndices([12, 14, 15], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-8",
        number: 8,
        page: 1,
        title: "Ej. 8 · Paradiddle Caja → Hi-Hat/Piso/Hi-Hat",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 10, 11], 2),
          hihat_closed: makeIndices([12, 14, 15], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-9",
        number: 9,
        page: 1,
        title: "Ej. 9 · Paradiddle Caja/Piso → Hi-Hat/Piso/Hi-Hat",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9], 2),
          floor: makeIndices([10, 11, 13], 2),
          hihat_closed: makeIndices([12, 14, 15], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-10",
        number: 10,
        page: 1,
        title: "Ej. 10 · Paradiddle Caja/Hi-Hat → Hi-Hat/Piso/Hi-Hat",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9], 2),
          hihat_closed: makeIndices([10, 11, 12, 14, 15], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-11",
        number: 11,
        page: 1,
        title: "Ej. 11 · Paradiddle Caja/Hi-Hat → Hi-Hat/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 13, 14, 15], 2),
          hihat_closed: makeIndices([10, 11, 12], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-12",
        number: 12,
        page: 1,
        title: "Ej. 12 · Paradiddle Caja/Hi-Hat → Hi-Hat/Piso/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 9, 14, 15], 2),
          hihat_closed: makeIndices([10, 11, 12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-13",
        number: 13,
        page: 1,
        title: "Ej. 13 · Paradiddle Caja/Hi-Hat/Caja → Hi-Hat/Piso/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          snare: makeIndices([8, 10, 11, 14, 15], 2),
          hihat_closed: makeIndices([9, 12], 2),
          floor: makeIndices([13], 2),
        }),
        sticking: PARA_STICK,
      },
      {
        id: "c1011-14",
        number: 14,
        page: 1,
        title: "Ej. 14 · Paradiddle Hi-Hat/Caja/Hi-Hat → Caja/Hi-Hat/Caja",
        bpm: 76,
        steps: mergeSteps(GROOVE_2BEAT_FILL, {
          hihat_closed: makeIndices([8, 10, 11, 13], 2),
          snare: makeIndices([9, 12, 14, 15], 2),
        }),
        sticking: PARA_STICK,
      },
    ],
  },
]
