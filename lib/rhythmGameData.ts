"use client"

import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"

export type GameMode =
  | "FIGURE_QUIZ"
  | "EAR_DICTATION"
  | "RHYTHM_TAP_1PAD"
  | "RHYTHM_TAP_2PAD"
  | "BOSS_MIX"

/**
 * Un compás de 4/4 representado en 16 subdivisiones (semicorcheas 0..15):
 * - snare: pasos donde suena caja / aplauso rítmico (0 = silencio, 1 = suave, 2 = normal/acento)
 * - kick: pasos donde suena bombo (para niveles de 2 manos o dictado de groove)
 * - sticking: R / L opcional
 */
export interface RhythmPattern16 {
  snare: number[] // largo 16
  kick?: number[] // largo 16
  hihat?: number[] // largo 16 (acompañamiento opcional)
  sticking?: string[] // largo 16
  countLabel?: string // ej: "1   2   3 & 4"
}

export interface QuizQuestion {
  id: string
  kind: "FIGURE" | "EAR"
  prompt: string
  subPrompt?: string
  bpm: number
  /** Patrón que se muestra (en FIGURE) o que suena oculto (en EAR) */
  targetPattern: RhythmPattern16
  /** Si es FIGURE y queremos preguntar por texto (ej. cómo se cuenta o qué figura es) */
  textOptions?: string[]
  /** Si es EAR (o FIGURE visual), opciones de partitura */
  patternOptions?: RhythmPattern16[]
  correctIndex: number
  explanation: string
}

export interface TapChallengeConfig {
  bpm: number
  /** Lista de compases (se tocan en secuencia continua sin parar, ej. 4 compases = 1 ronda) */
  bars: RhythmPattern16[]
  twoPads?: boolean
  backingHihat?: boolean
  backingKick?: boolean
  hint: string
}

export interface StageDefinition {
  id: string // ej: "1-1"
  worldId: number
  stageNum: number
  code: string // "1-1"
  title: string
  subtitle: string
  mode: GameMode
  isBoss?: boolean
  rewardCoins: number
  rewardXp: number
  unlocksTrophyId?: string
  questions?: QuizQuestion[]
  tapChallenge?: TapChallengeConfig
}

export interface WorldDefinition {
  id: number
  name: string
  subtitle: string
  themeGradient: string
  accentBg: string
  accentText: string
  badgeEmoji: string
  requiredStars: number
  stages: StageDefinition[]
}

export interface TrophyDefinition {
  id: string
  title: string
  description: string
  icon: string
  worldId: number
  kitUnlock?: {
    id: string
    label: string
    rightPiece: DrumPiece
    leftPiece: DrumPiece
  }
}

export interface PlayerProgress {
  xp: number
  coins: number
  streakDays: number
  lastPlayedDate: string | null
  /** Estrellas ganadas por stageId (1..3) */
  stageStars: Record<string, number>
  /** Mejor puntaje por stageId */
  stageBestScore: Record<string, number>
  /** Trofeos desbloqueados */
  trophies: string[]
  /** Kit seleccionado para los niveles Tap */
  selectedKitId: string
  /** Compensación de latencia audio Bluetooth en ms (-150 a +150) */
  latencyOffsetMs: number
}

export const TROPHIES: TrophyDefinition[] = [
  {
    id: "trophy-first-beat",
    title: "Primer Latido",
    description: "Completaste tu primera etapa en la Aventura Rítmica.",
    icon: "🥁",
    worldId: 1,
  },
  {
    id: "trophy-world-1",
    title: "Guardián del Tempo",
    description: "Derrotaste al Jefe del Mundo 1 dominando negras, silencios y corcheas.",
    icon: "⏱️",
    worldId: 1,
    kitUnlock: {
      id: "snare-tom",
      label: "Caja + Tom 1 Gretsch",
      rightPiece: "snare",
      leftPiece: "tom1",
    },
  },
  {
    id: "trophy-world-2",
    title: "Maestro del Contratiempo",
    description: "Conquistaste la Isla Contratiempo dominando el '&' y las síncopas.",
    icon: "🌊",
    worldId: 2,
    kitUnlock: {
      id: "ride-kick",
      label: "Ride + Bombo Estudio",
      rightPiece: "ride",
      leftPiece: "kick",
    },
  },
  {
    id: "trophy-world-3",
    title: "Manos Relámpago",
    description: "Superaste el Templo Semicorchea leyendo y percutiendo '1 e & a' y galopas.",
    icon: "⚡",
    worldId: 3,
    kitUnlock: {
      id: "tom-floor",
      label: "Toms de Concierto",
      rightPiece: "tom1",
      leftPiece: "floor",
    },
  },
  {
    id: "trophy-world-4",
    title: "Leyenda Gretsch Khora",
    description: "Venciste al Gran Jefe Final combinando oído, lectura y groove a dos manos.",
    icon: "👑",
    worldId: 4,
    kitUnlock: {
      id: "crash-snare",
      label: "Kit Épico Final",
      rightPiece: "snare",
      leftPiece: "kick",
    },
  },
  {
    id: "trophy-perfect-star",
    title: "Precisión Quirúrgica",
    description: "Conseguiste 3 estrellas doradas perfectas en una etapa de Tap.",
    icon: "🌟",
    worldId: 1,
  },
]

export const AVAILABLE_KITS: Array<{
  id: string
  label: string
  rightPiece: DrumPiece
  leftPiece: DrumPiece
  requiredTrophy?: string
}> = [
  {
    id: "default-gretsch",
    label: "Caja + Bombo Gretsch",
    rightPiece: "snare",
    leftPiece: "kick",
  },
  {
    id: "snare-tom",
    label: "Caja + Tom 1 Gretsch",
    rightPiece: "snare",
    leftPiece: "tom1",
    requiredTrophy: "trophy-world-1",
  },
  {
    id: "ride-kick",
    label: "Ride + Bombo Estudio",
    rightPiece: "ride",
    leftPiece: "kick",
    requiredTrophy: "trophy-world-2",
  },
  {
    id: "tom-floor",
    label: "Toms de Concierto",
    rightPiece: "tom1",
    leftPiece: "floor",
    requiredTrophy: "trophy-world-3",
  },
]

export function getPlayerRank(xp: number): {
  level: number
  title: string
  currentLevelXp: number
  nextLevelXp: number
} {
  const step = 250
  const level = Math.floor(xp / step) + 1
  const titles = [
    "Aprendiz del Pulso",
    "Explorador Rítmico",
    "Cazador de Corcheas",
    "Domador del Groove",
    "Arquitecto del Fill",
    "Virtuoso del Pocket",
    "Maestro Khora",
    "Leyenda de la Batería",
  ]
  const title = titles[Math.min(titles.length - 1, level - 1)]
  return {
    level,
    title,
    currentLevelXp: xp % step,
    nextLevelXp: step,
  }
}

/** Helper para construir un array de 16 pasos marcando los índices activos (0..15) */
function p16(activeIndices: number[], accentIndices: number[] = []): number[] {
  const arr = Array(16).fill(0)
  for (const idx of activeIndices) {
    if (idx >= 0 && idx < 16) {
      arr[idx] = accentIndices.includes(idx) ? 2 : 2
    }
  }
  return arr
}

function p16Vel(entries: Array<[number, 1 | 2]>): number[] {
  const arr = Array(16).fill(0)
  for (const [idx, vel] of entries) {
    if (idx >= 0 && idx < 16) arr[idx] = vel
  }
  return arr
}

// ============================================================================
// 4 MUNDOS × 4 NIVELES = 16 ETAPAS PROGRESIVAS
// ============================================================================
export const RHYTHM_WORLDS: WorldDefinition[] = [
  // --------------------------------------------------------------------------
  // MUNDO 1: VALLE DEL PULSO (Negras, Silencios y Corcheas)
  // --------------------------------------------------------------------------
  {
    id: 1,
    name: "Mundo 1 · Valle del Pulso",
    subtitle: "Negras, silencios de negra y tus primeras corcheas a tiempo",
    themeGradient: "from-emerald-500 via-teal-500 to-cyan-600",
    accentBg: "bg-emerald-500",
    accentText: "text-emerald-700",
    badgeEmoji: "🌿",
    requiredStars: 0,
    stages: [
      {
        id: "1-1",
        worldId: 1,
        stageNum: 1,
        code: "1-1",
        title: "El Latido del Compás",
        subtitle: "Reconoce negras, silencios y pares de corcheas",
        mode: "FIGURE_QUIZ",
        rewardCoins: 40,
        rewardXp: 80,
        unlocksTrophyId: "trophy-first-beat",
        questions: [
          {
            id: "q-1-1-a",
            kind: "FIGURE",
            prompt: "Mira este compás de 4/4. ¿Qué figuras aparecen y cuántos golpes suenan?",
            bpm: 75,
            targetPattern: { snare: p16([0, 4, 8, 12]) },
            textOptions: [
              "4 Negras (1 golpe en cada tiempo: 1, 2, 3, 4)",
              "8 Corcheas (2 golpes por tiempo)",
              "2 Blancas (golpes solo en 1 y 3)",
            ],
            correctIndex: 0,
            explanation: "Cada negra vale 1 tiempo completo: suenan 4 golpes parejos en 1, 2, 3 y 4.",
          },
          {
            id: "q-1-1-b",
            kind: "FIGURE",
            prompt: "¿En qué tiempo hay un silencio de negra (no debes tocar)?",
            bpm: 75,
            targetPattern: { snare: p16([0, 4, 12]) },
            textOptions: [
              "En el tiempo 2",
              "En el tiempo 3",
              "En el tiempo 4",
            ],
            correctIndex: 1,
            explanation: "El silencio está justo en el tiempo 3: tocas 1, 2, guardas silencio en 3 y tocas 4.",
          },
          {
            id: "q-1-1-c",
            kind: "FIGURE",
            prompt: "Observa el tiempo 3 (dos notas unidas por una barra). ¿Cómo se cuenta este compás?",
            bpm: 75,
            targetPattern: { snare: p16([0, 4, 8, 10, 12]) },
            textOptions: [
              "1  ·  2  ·  3 &  ·  4",
              "1 &  ·  2  ·  3  ·  4",
              "1  ·  2  ·  (silencio)  ·  4",
            ],
            correctIndex: 0,
            explanation: "Dos corcheas dividen el tiempo 3 en dos partes iguales: '3 &'.",
          },
          {
            id: "q-1-1-d",
            kind: "FIGURE",
            prompt: "¿Cuántos golpes en total tiene este compás con corcheas en los tiempos 2 y 4?",
            bpm: 78,
            targetPattern: { snare: p16([0, 4, 6, 8, 12, 14]) },
            textOptions: [
              "4 golpes",
              "6 golpes (1 · 2 & · 3 · 4 &)",
              "8 golpes",
            ],
            correctIndex: 1,
            explanation: "Tienes 1 golpe en el 1, 2 en el tiempo 2 (2 &), 1 en el 3 y 2 en el tiempo 4 (4 &) = 6 golpes.",
          },
        ],
      },
      {
        id: "1-2",
        worldId: 1,
        stageNum: 2,
        code: "1-2",
        title: "Oído de Baterista",
        subtitle: "Escucha la Gretsch y elige la partitura que sonó",
        mode: "EAR_DICTATION",
        rewardCoins: 50,
        rewardXp: 100,
        questions: [
          {
            id: "q-1-2-a",
            kind: "EAR",
            prompt: "Escucha con atención. ¿Cuál de estas 3 partituras acaba de sonar?",
            bpm: 76,
            targetPattern: { snare: p16([0, 8, 12]) },
            patternOptions: [
              { snare: p16([0, 4, 8, 12]) },
              { snare: p16([0, 8, 12]) },
              { snare: p16([0, 4, 12]) },
            ],
            correctIndex: 1,
            explanation: "El tiempo 2 quedó en silencio: sonó 1, (silencio), 3, 4.",
          },
          {
            id: "q-1-2-b",
            kind: "EAR",
            prompt: "Escucha dónde aparecen las dos corcheas rápidas:",
            bpm: 76,
            targetPattern: { snare: p16([0, 4, 6, 8, 12]) },
            patternOptions: [
              { snare: p16([0, 2, 4, 8, 12]) },
              { snare: p16([0, 4, 6, 8, 12]) },
              { snare: p16([0, 4, 8, 12, 14]) },
            ],
            correctIndex: 1,
            explanation: "Las dos corcheas sonaron en el tiempo 2 ('2 &').",
          },
          {
            id: "q-1-2-c",
            kind: "EAR",
            prompt: "Identifica qué compás combina silencios y corcheas igual al audio:",
            bpm: 78,
            targetPattern: { snare: p16([0, 2, 8, 10]) },
            patternOptions: [
              { snare: p16([0, 2, 8, 10]) },
              { snare: p16([0, 4, 8, 10]) },
              { snare: p16([4, 6, 12, 14]) },
            ],
            correctIndex: 0,
            explanation: "Sonaron dos corcheas en el tiempo 1 ('1 &'), silencio en el 2, corcheas en el 3 ('3 &') y silencio en el 4.",
          },
        ],
      },
      {
        id: "1-3",
        worldId: 1,
        stageNum: 3,
        code: "1-3",
        title: "Tus Primeros Taps",
        subtitle: "Percute con TAP en tu celular o barra espaciadora al ritmo",
        mode: "RHYTHM_TAP_1PAD",
        rewardCoins: 65,
        rewardXp: 120,
        tapChallenge: {
          bpm: 74,
          backingHihat: true,
          backingKick: true,
          hint: "Escucha la cuenta 1-2-3-4 y toca el PAD cuando cada nota cruce la línea violeta.",
          bars: [
            { snare: p16([0, 4, 8, 12]) },
            { snare: p16([0, 4, 8, 10, 12]) },
            { snare: p16([0, 8, 12, 14]) },
            { snare: p16([0, 2, 4, 8, 10, 12]) },
          ],
        },
      },
      {
        id: "1-4",
        worldId: 1,
        stageNum: 4,
        code: "1-4",
        title: "Jefe: Guardián del Tempo",
        subtitle: "Supera el examen de oído + 4 compases de ejecución firme",
        mode: "BOSS_MIX",
        isBoss: true,
        rewardCoins: 120,
        rewardXp: 200,
        unlocksTrophyId: "trophy-world-1",
        questions: [
          {
            id: "q-1-4-a",
            kind: "EAR",
            prompt: "Fase 1 del Jefe: Escucha el patrón de caja y descubre la partitura exacta",
            bpm: 82,
            targetPattern: { snare: p16([0, 2, 4, 12, 14]) },
            patternOptions: [
              { snare: p16([0, 2, 4, 8, 12]) },
              { snare: p16([0, 2, 4, 12, 14]) },
              { snare: p16([0, 4, 6, 8, 12]) },
            ],
            correctIndex: 1,
            explanation: "Sonó '1 & 2', silencio en el 3 y '4 &'. ¡Ahora prepárate para tocar!",
          },
        ],
        tapChallenge: {
          bpm: 82,
          backingHihat: true,
          backingKick: true,
          hint: "¡Fase Final del Jefe! Mantén el pulso firme durante los 4 compases sin perder tus vidas.",
          bars: [
            { snare: p16([0, 4, 6, 8, 12]) },
            { snare: p16([0, 2, 8, 10, 12]) },
            { snare: p16([0, 4, 12, 14]) },
            { snare: p16([0, 2, 4, 6, 8, 12]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 2: ISLA CONTRATIEMPO (El "&" y Síncopas de Corchea)
  // --------------------------------------------------------------------------
  {
    id: 2,
    name: "Mundo 2 · Isla Contratiempo",
    subtitle: "Domina el silencio a tierra y los golpes en el '&'",
    themeGradient: "from-sky-500 via-blue-600 to-indigo-600",
    accentBg: "bg-sky-500",
    accentText: "text-sky-700",
    badgeEmoji: "🌊",
    requiredStars: 6,
    stages: [
      {
        id: "2-1",
        worldId: 2,
        stageNum: 1,
        code: "2-1",
        title: "El Secreto del '&'",
        subtitle: "Aprende a leer silencios de corchea seguidos de contratiempo",
        mode: "FIGURE_QUIZ",
        rewardCoins: 55,
        rewardXp: 110,
        questions: [
          {
            id: "q-2-1-a",
            kind: "FIGURE",
            prompt: "En el tiempo 2 ves un pequeño silencio de corchea y luego una corchea. ¿Cuándo suena ese golpe?",
            bpm: 76,
            targetPattern: { snare: p16([0, 6, 8, 12]) },
            textOptions: [
              "Justo arriba del pulso 2",
              "En el contratiempo '&' del tiempo 2 (entre el 2 y el 3)",
              "En el tiempo 3",
            ],
            correctIndex: 1,
            explanation: "El silencio ocupa la primera mitad del tiempo 2, así que golpeas exactamente en el '&' del 2.",
          },
          {
            id: "q-2-1-b",
            kind: "FIGURE",
            prompt: "¿Cómo se cuenta en voz alta los golpes que suenan en este compás?",
            bpm: 76,
            targetPattern: { snare: p16([0, 4, 10, 14]) },
            textOptions: [
              "1  ·  2  ·  & (del 3)  ·  & (del 4)",
              "1  ·  2  ·  3  ·  4",
              "&  ·  2  ·  3  ·  4",
            ],
            correctIndex: 0,
            explanation: "Los tiempos 1 y 2 caen a tierra, mientras que 3 y 4 caen al aire en sus '&'.",
          },
          {
            id: "q-2-1-c",
            kind: "FIGURE",
            prompt: "Este ritmo estilo Reggae/Ska golpea solo en contratiempos. ¿Dónde caen sus 4 notas?",
            bpm: 76,
            targetPattern: { snare: p16([2, 6, 10, 14]) },
            textOptions: [
              "En 1, 2, 3 y 4",
              "En todos los '&' (1 [&] 2 [&] 3 [&] 4 [&])",
              "Solo en 2 y 4",
            ],
            correctIndex: 1,
            explanation: "Todos los pulsos fuertes están en silencio y solo suenan los cuatro '&'.",
          },
        ],
      },
      {
        id: "2-2",
        worldId: 2,
        stageNum: 2,
        code: "2-2",
        title: "Radar Sincopado",
        subtitle: "Detecta a oído cuándo un golpe cae a tierra o en el '&'",
        mode: "EAR_DICTATION",
        rewardCoins: 65,
        rewardXp: 125,
        questions: [
          {
            id: "q-2-2-a",
            kind: "EAR",
            prompt: "Escucha el click del pulso y descubre dónde cayó el contratiempo:",
            bpm: 76,
            targetPattern: { snare: p16([0, 4, 10, 12]) },
            patternOptions: [
              { snare: p16([0, 4, 8, 12]) },
              { snare: p16([0, 4, 10, 12]) },
              { snare: p16([0, 6, 8, 12]) },
            ],
            correctIndex: 1,
            explanation: "El tiempo 3 quedó vacío a tierra y la caja entró en el '&' del 3 antes de resolver en el 4.",
          },
          {
            id: "q-2-2-b",
            kind: "EAR",
            prompt: "¿Cuál de estas tres partituras coincide con la síncopa que escuchas?",
            bpm: 78,
            targetPattern: { snare: p16([0, 6, 10, 12]) },
            patternOptions: [
              { snare: p16([0, 6, 10, 12]) },
              { snare: p16([0, 4, 8, 14]) },
              { snare: p16([2, 4, 8, 12]) },
            ],
            correctIndex: 0,
            explanation: "Golpe en 1, seguido de dos contratiempos seguidos ('&' del 2 y '&' del 3) cerrando en 4.",
          },
          {
            id: "q-2-2-c",
            kind: "EAR",
            prompt: "Último radar: escucha el final del compás con cuidado:",
            bpm: 80,
            targetPattern: { snare: p16([0, 2, 6, 8, 14]) },
            patternOptions: [
              { snare: p16([0, 2, 4, 8, 12]) },
              { snare: p16([0, 2, 6, 8, 14]) },
              { snare: p16([0, 6, 8, 10, 12]) },
            ],
            correctIndex: 1,
            explanation: "Sonó '1 &', luego el '&' del 2, tierra en 3 y cerró arriba en el '&' del 4.",
          },
        ],
      },
      {
        id: "2-3",
        worldId: 2,
        stageNum: 3,
        code: "2-3",
        title: "Tap en Contratiempo",
        subtitle: "Siente el pulso y golpea en los espacios '&' sin apurarte",
        mode: "RHYTHM_TAP_1PAD",
        rewardCoins: 80,
        rewardXp: 140,
        tapChallenge: {
          bpm: 76,
          backingHihat: true,
          backingKick: true,
          hint: "Deja pasar el click del pulso en los silencios de corchea y contesta justo en el '&'.",
          bars: [
            { snare: p16([0, 4, 10, 12]) },
            { snare: p16([0, 6, 8, 12]) },
            { snare: p16([0, 6, 10, 12]) },
            { snare: p16([0, 2, 6, 8, 12, 14]) },
          ],
        },
      },
      {
        id: "2-4",
        worldId: 2,
        stageNum: 4,
        code: "2-4",
        title: "Jefe: Rey del Groove",
        subtitle: "Domina los contratiempos a 84 BPM para ganar el trofeo de la Isla",
        mode: "BOSS_MIX",
        isBoss: true,
        rewardCoins: 150,
        rewardXp: 240,
        unlocksTrophyId: "trophy-world-2",
        questions: [
          {
            id: "q-2-4-a",
            kind: "EAR",
            prompt: "Fase 1 del Jefe: Descifra este compás sincopado antes de pasar al tambor",
            bpm: 84,
            targetPattern: { snare: p16([0, 6, 10, 14]) },
            patternOptions: [
              { snare: p16([0, 4, 10, 14]) },
              { snare: p16([0, 6, 10, 14]) },
              { snare: p16([2, 6, 8, 12]) },
            ],
            correctIndex: 1,
            explanation: "Tierra en el 1 y luego tres contratiempos seguidos en los '&' de 2, 3 y 4.",
          },
        ],
        tapChallenge: {
          bpm: 84,
          backingHihat: true,
          backingKick: true,
          hint: "¡Batalla Final de Contratiempos! Mantén la calma entre golpe y golpe.",
          bars: [
            { snare: p16([0, 4, 10, 12]) },
            { snare: p16([2, 6, 8, 12]) },
            { snare: p16([0, 6, 10, 14]) },
            { snare: p16([0, 2, 6, 8, 10, 12]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 3: TEMPLO SEMICORCHEA (1 e & a, Galopas y Fills)
  // --------------------------------------------------------------------------
  {
    id: 3,
    name: "Mundo 3 · Templo Semicorchea",
    subtitle: "Cuartinas '1 e & a', galopas y fills reales de batería",
    themeGradient: "from-violet-600 via-purple-600 to-fuchsia-600",
    accentBg: "bg-violet-600",
    accentText: "text-violet-700",
    badgeEmoji: "⚡",
    requiredStars: 14,
    stages: [
      {
        id: "3-1",
        worldId: 3,
        stageNum: 1,
        code: "3-1",
        title: "Las 4 Subdivisiones",
        subtitle: "Cuartina (1 e & a), Galopa (1 & a) y Galopa Inversa (1 e &)",
        mode: "FIGURE_QUIZ",
        rewardCoins: 75,
        rewardXp: 140,
        questions: [
          {
            id: "q-3-1-a",
            kind: "FIGURE",
            prompt: "Mira el tiempo 4 con doble barra (4 notas en 1 pulso). ¿Cómo se llama y cómo se cuenta?",
            bpm: 72,
            targetPattern: { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
            textOptions: [
              "Cuartina de semicorcheas: '4 e & a'",
              "Par de corcheas: '4 &'",
              "Tresillo: '4 y a'",
            ],
            correctIndex: 0,
            explanation: "La doble barra une 4 semicorcheas dentro de un solo tiempo: '4 e & a'.",
          },
          {
            id: "q-3-1-b",
            kind: "FIGURE",
            prompt: "En los tiempos 1 y 3 hay una corchea seguida de dos semicorcheas (Galopa). ¿Qué sílabas suenan?",
            bpm: 72,
            targetPattern: { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
            textOptions: [
              "1 e &  (falta la 'a')",
              "1 & a  (la primera nota dura '1 e' y luego suenan '& a')",
              "1 e a  (falta el '&')",
            ],
            correctIndex: 1,
            explanation: "En la galopa clásica (♪ ♬) la corchea inicial ocupa '1 e' y luego rematas con '& a'.",
          },
          {
            id: "q-3-1-c",
            kind: "FIGURE",
            prompt: "Ahora al revés: dos semicorcheas y una corchea en el tiempo 2 (Galopa inversa). ¿Qué suena?",
            bpm: 72,
            targetPattern: { snare: p16([0, 4, 5, 6, 8, 12]) },
            textOptions: [
              "2 e &  (rápido al inicio del pulso y frena en el '&')",
              "2 & a",
              "Solo 2 &",
            ],
            correctIndex: 0,
            explanation: "En la galopa inversa (♬ ♪) tocas las dos primeras semicorcheas y la corchea en '&': '2 e &'.",
          },
        ],
      },
      {
        id: "3-2",
        worldId: 3,
        stageNum: 2,
        code: "3-2",
        title: "Cazador de Fills",
        subtitle: "Escucha el fill de caja y reconoce en qué tiempo están las semicorcheas",
        mode: "EAR_DICTATION",
        rewardCoins: 85,
        rewardXp: 160,
        questions: [
          {
            id: "q-3-2-a",
            kind: "EAR",
            prompt: "¿En qué tiempo estalla la cuartina de 4 semicorcheas?",
            bpm: 74,
            targetPattern: { snare: p16([0, 4, 8, 9, 10, 11, 12]) },
            patternOptions: [
              { snare: p16([0, 4, 5, 6, 7, 8, 12]) },
              { snare: p16([0, 4, 8, 9, 10, 11, 12]) },
              { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
            ],
            correctIndex: 1,
            explanation: "Sonaron negras en 1 y 2, cuartina '3 e & a' en el tiempo 3 y cierre firme en el 4.",
          },
          {
            id: "q-3-2-b",
            kind: "EAR",
            prompt: "Escucha con cuidado: ¿es Galopa ('& a') o Galopa Inversa ('e &')?",
            bpm: 74,
            targetPattern: { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
            patternOptions: [
              { snare: p16([0, 1, 2, 4, 8, 9, 10, 12]) },
              { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
              { snare: p16([0, 2, 4, 6, 8, 10, 12, 14]) },
            ],
            correctIndex: 1,
            explanation: "¡Galopa clásica! '1 & a · 2 · 3 & a · 4', empujando hacia el siguiente pulso.",
          },
          {
            id: "q-3-2-c",
            kind: "EAR",
            prompt: "Escucha este fill clásico de rock de mitad de compás:",
            bpm: 76,
            targetPattern: { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
            patternOptions: [
              { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
              { snare: p16([0, 4, 8, 9, 10, 11, 12, 14]) },
              { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
            ],
            correctIndex: 0,
            explanation: "Negras en 1 y 2, dos corcheas en el 3 ('3 &') y cuartina completa al final ('4 e & a').",
          },
        ],
      },
      {
        id: "3-3",
        worldId: 3,
        stageNum: 3,
        code: "3-3",
        title: "Ráfaga en Caja",
        subtitle: "Percute cuartinas y galopas con precisión de reloj",
        mode: "RHYTHM_TAP_1PAD",
        rewardCoins: 100,
        rewardXp: 180,
        tapChallenge: {
          bpm: 70,
          backingHihat: true,
          backingKick: true,
          hint: "En el celular puedes alternar dos dedos sobre el PAD para que las 4 semicorcheas salgan parejas.",
          bars: [
            { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
            { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
            { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
            { snare: p16([0, 1, 2, 4, 8, 9, 10, 11, 12]) },
          ],
        },
      },
      {
        id: "3-4",
        worldId: 3,
        stageNum: 4,
        code: "3-4",
        title: "Jefe: Coloso de 16 Notas",
        subtitle: "Supera el desafío completo de fills en semicorcheas",
        mode: "BOSS_MIX",
        isBoss: true,
        rewardCoins: 190,
        rewardXp: 280,
        unlocksTrophyId: "trophy-world-3",
        questions: [
          {
            id: "q-3-4-a",
            kind: "EAR",
            prompt: "Fase 1 del Jefe: Identifica la combinación exacta de galopa inversa y cuartina",
            bpm: 76,
            targetPattern: { snare: p16([0, 1, 2, 4, 8, 12, 13, 14, 15]) },
            patternOptions: [
              { snare: p16([0, 2, 3, 4, 8, 12, 13, 14, 15]) },
              { snare: p16([0, 1, 2, 4, 8, 12, 13, 14, 15]) },
              { snare: p16([0, 1, 2, 3, 4, 8, 12, 14]) },
            ],
            correctIndex: 1,
            explanation: "Arrancó con '1 e &' (galopa inversa), negras en 2 y 3, y remató con '4 e & a'.",
          },
        ],
        tapChallenge: {
          bpm: 76,
          backingHihat: true,
          backingKick: true,
          hint: "¡Jefe del Templo! Alterna tus dedos con fluidez en cada ráfaga de semicorcheas.",
          bars: [
            { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
            { snare: p16([0, 2, 3, 4, 8, 12, 13, 14, 15]) },
            { snare: p16([0, 1, 2, 4, 8, 9, 10, 12]) },
            { snare: p16([0, 2, 4, 6, 8, 9, 10, 11, 12]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 4: CASTILLO GROOVE & PARADIDDLE (2 Manos Bombo + Caja & Rudimentos)
  // --------------------------------------------------------------------------
  {
    id: 4,
    name: "Mundo 4 · Castillo Groove",
    subtitle: "Paradiddles, desplazamiento de bombo y Tap a 2 pulgares (Bombo + Caja)",
    themeGradient: "from-amber-500 via-orange-500 to-rose-600",
    accentBg: "bg-amber-500",
    accentText: "text-amber-700",
    badgeEmoji: "👑",
    requiredStars: 24,
    stages: [
      {
        id: "4-1",
        worldId: 4,
        stageNum: 1,
        code: "4-1",
        title: "Código Paradiddle",
        subtitle: "Domina digitaciones R/L, ghost notes y desplazamientos de bombo",
        mode: "FIGURE_QUIZ",
        rewardCoins: 95,
        rewardXp: 175,
        questions: [
          {
            id: "q-4-1-a",
            kind: "FIGURE",
            prompt: "El Paradiddle simple combina golpes simples y dobles. ¿Cuál es su digitación exacta?",
            bpm: 74,
            targetPattern: {
              snare: p16Vel([
                [0, 2], [1, 1], [2, 1], [3, 1],
                [4, 2], [5, 1], [6, 1], [7, 1],
                [8, 2], [9, 1], [10, 1], [11, 1],
                [12, 2], [13, 1], [14, 1], [15, 1],
              ]),
              sticking: [
                "R", "L", "R", "R",
                "L", "R", "L", "L",
                "R", "L", "R", "R",
                "L", "R", "L", "L",
              ],
            },
            textOptions: [
              "R L R L  ·  R L R L",
              "R L R R  ·  L R L L",
              "R R L L  ·  R R L L",
            ],
            correctIndex: 1,
            explanation: "El Paradiddle alterna 'Para' (R L) + 'Diddle' (R R), lo que cambia naturalmente de mano líder en el siguiente pulso (L R L L).",
          },
          {
            id: "q-4-1-b",
            kind: "FIGURE",
            prompt: "En esta partitura de dos voces (abajo Bombo, medio Caja), ¿dónde cae el segundo bombo?",
            bpm: 76,
            targetPattern: {
              snare: p16([4, 12]),
              kick: p16([0, 10]),
            },
            textOptions: [
              "En el tiempo 3 a tierra",
              "En el '&' del tiempo 3 (entre el 3 y la caja del 4)",
              "Junto con la caja del 2",
            ],
            correctIndex: 1,
            explanation: "El bombo golpea en el 1, la caja en el 2, el tiempo 3 pasa vacío y el bombo entra en el '&' del 3.",
          },
          {
            id: "q-4-1-c",
            kind: "FIGURE",
            prompt: "Desplazamiento de bombo en semicorchea (Etapa 5 del curso): ¿en qué subdivisión cae el bombo después de la caja del 2?",
            bpm: 74,
            targetPattern: {
              snare: p16([4, 12]),
              kick: p16([0, 7, 8]),
            },
            textOptions: [
              "En la 'a' del tiempo 2, empujando hacia el 3",
              "En la 'e' del tiempo 1",
              "En el '&' del tiempo 4",
            ],
            correctIndex: 0,
            explanation: "Cae en la última semicorchea del tiempo 2 ('a') y conecta directo con el bombo del tiempo 3.",
          },
        ],
      },
      {
        id: "4-2",
        worldId: 4,
        stageNum: 2,
        code: "4-2",
        title: "Oído de Estudio",
        subtitle: "Escucha grooves reales de Bombo + Caja y elige la partitura exacta",
        mode: "EAR_DICTATION",
        rewardCoins: 110,
        rewardXp: 195,
        questions: [
          {
            id: "q-4-2-a",
            kind: "EAR",
            prompt: "Escucha el groove completo (Bombo + Caja + Hi-Hat). ¿Dónde está tocando el Bombo?",
            bpm: 82,
            targetPattern: {
              hihat: p16([0, 2, 4, 6, 8, 10, 12, 14]),
              snare: p16([4, 12]),
              kick: p16([0, 8, 10]),
            },
            patternOptions: [
              { snare: p16([4, 12]), kick: p16([0, 8]) },
              { snare: p16([4, 12]), kick: p16([0, 8, 10]) },
              { snare: p16([4, 12]), kick: p16([0, 6, 8]) },
            ],
            correctIndex: 1,
            explanation: "Bombo en 1, Caja en 2, doble Bombo en '3 &' y Caja en 4: ¡el groove pilar del rock/pop!",
          },
          {
            id: "q-4-2-b",
            kind: "EAR",
            prompt: "Escucha este groove con desplazamiento de bombo:",
            bpm: 80,
            targetPattern: {
              hihat: p16([0, 2, 4, 6, 8, 10, 12, 14]),
              snare: p16([4, 12]),
              kick: p16([0, 6, 10]),
            },
            patternOptions: [
              { snare: p16([4, 12]), kick: p16([0, 6, 10]) },
              { snare: p16([4, 12]), kick: p16([0, 8, 12]) },
              { snare: p16([4, 12]), kick: p16([0, 2, 8]) },
            ],
            correctIndex: 0,
            explanation: "El tiempo 3 no tiene bombo a tierra: el bombo sonó en el '&' del 2 y en el '&' del 3.",
          },
        ],
      },
      {
        id: "4-3",
        worldId: 4,
        stageNum: 3,
        code: "4-3",
        title: "Groove a Dos Pulgares",
        subtitle: "Pad Izquierdo = BOMBO · Pad Derecho = CAJA (o teclas F y J)",
        mode: "RHYTHM_TAP_2PAD",
        rewardCoins: 130,
        rewardXp: 220,
        tapChallenge: {
          bpm: 76,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          hint: "Usa tus dos pulgares en el celular (o teclas F y J en computador): Izquierda = BOMBO, Derecha = CAJA.",
          bars: [
            { snare: p16([4, 12]), kick: p16([0, 8]) },
            { snare: p16([4, 12]), kick: p16([0, 8, 10]) },
            { snare: p16([4, 12]), kick: p16([0, 6, 8]) },
            { snare: p16([4, 12, 14]), kick: p16([0, 8, 10]) },
          ],
        },
      },
      {
        id: "4-4",
        worldId: 4,
        stageNum: 4,
        code: "4-4",
        title: "Jefe Final: Leyenda Khora",
        subtitle: "Grooves sincopados + Fill final a dos manos en la Gretsch real",
        mode: "BOSS_MIX",
        isBoss: true,
        rewardCoins: 250,
        rewardXp: 350,
        unlocksTrophyId: "trophy-world-4",
        questions: [
          {
            id: "q-4-4-a",
            kind: "EAR",
            prompt: "Fase 1 del Jefe Final: Reconoce este groove con bombo en semicorchea antes del duelo",
            bpm: 82,
            targetPattern: {
              hihat: p16([0, 2, 4, 6, 8, 10, 12, 14]),
              snare: p16([4, 12]),
              kick: p16([0, 7, 8, 10]),
            },
            patternOptions: [
              { snare: p16([4, 12]), kick: p16([0, 6, 8, 10]) },
              { snare: p16([4, 12]), kick: p16([0, 7, 8, 10]) },
              { snare: p16([4, 12]), kick: p16([0, 8, 11, 14]) },
            ],
            correctIndex: 1,
            explanation: "Ese empuje justo antes del tiempo 3 es la 'a' del tiempo 2 conectando con '3 &'. ¡A tocar!",
          },
        ],
        tapChallenge: {
          bpm: 82,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          hint: "¡Gran Final! Combina Bombo (Izquierda) y Caja (Derecha) cerrando con el fill del compás 4.",
          bars: [
            { snare: p16([4, 12]), kick: p16([0, 8, 10]) },
            { snare: p16([4, 12]), kick: p16([0, 6, 10]) },
            { snare: p16([4, 12]), kick: p16([0, 7, 8, 10]) },
            { snare: p16([4, 8, 10, 12, 13, 14, 15]), kick: p16([0]) },
          ],
        },
      },
    ],
  },
]

// ============================================================================
// PERSISTENCIA Y AUDIO SFX ARCADE (WebAudio puro, 0 KB extra)
// ============================================================================
const PROGRESS_KEY_PREFIX = "khora_rhythm_quest_v1_"

export function getDefaultProgress(): PlayerProgress {
  return {
    xp: 0,
    coins: 0,
    streakDays: 1,
    lastPlayedDate: null,
    stageStars: {},
    stageBestScore: {},
    trophies: [],
    selectedKitId: "default-gretsch",
    latencyOffsetMs: 0,
  }
}

export function loadPlayerProgress(userId?: string): PlayerProgress {
  if (typeof window === "undefined") return getDefaultProgress()
  try {
    const raw = window.localStorage.getItem(`${PROGRESS_KEY_PREFIX}${userId || "guest"}`)
    if (!raw) return getDefaultProgress()
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>
    return {
      ...getDefaultProgress(),
      ...parsed,
      stageStars: parsed.stageStars || {},
      stageBestScore: parsed.stageBestScore || {},
      trophies: Array.isArray(parsed.trophies) ? parsed.trophies : [],
    }
  } catch {
    return getDefaultProgress()
  }
}

export function savePlayerProgress(progress: PlayerProgress, userId?: string) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(
      `${PROGRESS_KEY_PREFIX}${userId || "guest"}`,
      JSON.stringify(progress)
    )
  } catch {
    // ignore
  }
}

export function getTotalStars(progress: PlayerProgress): number {
  return Object.values(progress.stageStars).reduce((acc, s) => acc + (s || 0), 0)
}

export function isStageUnlocked(stage: StageDefinition, progress: PlayerProgress): boolean {
  const world = RHYTHM_WORLDS.find((w) => w.id === stage.worldId)
  if (!world) return false
  if (getTotalStars(progress) < world.requiredStars) return false
  if (stage.stageNum === 1) return true
  const prevId = `${stage.worldId}-${stage.stageNum - 1}`
  return (progress.stageStars[prevId] || 0) >= 1
}

/** Efectos de sonido Arcade estilo Nintendo / Mario usando el AudioContext existente */
export function playArcadeSfx(
  type: "coin" | "correct" | "wrong" | "star" | "victory" | "combo"
) {
  try {
    const ctx = drumAudioEngine.ensureContext()
    const now = ctx.currentTime

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      wave: OscillatorType = "triangle",
      vol = 0.14
    ) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = wave
      osc.frequency.setValueAtTime(freq, now + startOffset)
      gain.gain.setValueAtTime(vol, now + startOffset)
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + startOffset)
      osc.stop(now + startOffset + duration + 0.02)
    }

    if (type === "coin") {
      // Clásico B5 -> E6 estilo moneda Mario
      tone(987.77, 0, 0.08, "square", 0.08)
      tone(1318.51, 0.075, 0.28, "square", 0.08)
    } else if (type === "correct") {
      tone(523.25, 0, 0.09, "triangle", 0.15)
      tone(659.25, 0.07, 0.09, "triangle", 0.15)
      tone(783.99, 0.14, 0.22, "triangle", 0.16)
    } else if (type === "combo") {
      tone(880, 0, 0.07, "sine", 0.11)
      tone(1174.66, 0.06, 0.16, "sine", 0.11)
    } else if (type === "wrong") {
      tone(220, 0, 0.14, "sawtooth", 0.09)
      tone(164.81, 0.12, 0.24, "sawtooth", 0.09)
    } else if (type === "star") {
      tone(659.25, 0, 0.1, "triangle", 0.15)
      tone(783.99, 0.09, 0.1, "triangle", 0.15)
      tone(1046.5, 0.18, 0.3, "triangle", 0.17)
    } else if (type === "victory") {
      // Fanfarria triunfal de etapa completada
      const notes: Array<[number, number, number]> = [
        [523.25, 0.0, 0.11],
        [659.25, 0.11, 0.11],
        [783.99, 0.22, 0.11],
        [1046.5, 0.33, 0.22],
        [783.99, 0.56, 0.11],
        [1046.5, 0.68, 0.45],
      ]
      for (const [f, s, d] of notes) {
        tone(f, s, d, "triangle", 0.16)
      }
    }
  } catch {
    // ignore audio errors
  }
}

/** Reproduce un patrón de 1 compás con samples reales Gretsch (para dictados y previews) */
export function previewPatternOnce(
  pattern: RhythmPattern16,
  bpm: number,
  onStep?: (step: number) => void,
  withClick = true
): () => void {
  const ctx = drumAudioEngine.ensureContext()
  drumAudioEngine.loadRealSamples().catch(() => {})
  const secPer16 = 60 / bpm / 4
  const startAt = ctx.currentTime + 0.08
  const timers: number[] = []

  // Click de pulso + golpes del patrón
  for (let step = 0; step < 16; step++) {
    const t = startAt + step * secPer16

    if (withClick && step % 4 === 0) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "sine"
      osc.frequency.value = step === 0 ? 1280 : 860
      g.gain.setValueAtTime(step === 0 ? 0.14 : 0.08, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.035)
    }

    const hh = pattern.hihat?.[step] || 0
    if (hh > 0) drumAudioEngine.triggerPiece("hihat_closed", t, 0.55)

    const kk = pattern.kick?.[step] || 0
    if (kk > 0) drumAudioEngine.triggerPiece("kick", t, kk >= 2 ? 0.98 : 0.65)

    const sn = pattern.snare?.[step] || 0
    if (sn > 0) drumAudioEngine.triggerPiece("snare", t, sn >= 2 ? 0.98 : 0.5)

    if (onStep) {
      const delayMs = Math.max(0, (t - ctx.currentTime) * 1000)
      timers.push(window.setTimeout(() => onStep(step), delayMs))
    }
  }

  if (onStep) {
    const endDelayMs = Math.max(0, (startAt + 16 * secPer16 - ctx.currentTime) * 1000)
    timers.push(window.setTimeout(() => onStep(-1), endDelayMs))
  }

  return () => {
    timers.forEach((id) => window.clearTimeout(id))
    onStep?.(-1)
  }
}
