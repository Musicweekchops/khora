"use client"

import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import type { VoxelEnemyKind } from "@/components/rhythm-game/VoxelPixelArt"

/**
 * ESTRUCTURA PEDAGÓGICA CLARA DE 4 PASOS EN CADA MUNDO:
 * - Paso 1 (X-1): EAR_QUEST -> Escucha el ritmo y elige la partitura escrita correcta (3 pergaminos)
 * - Paso 2 (X-2): ECHO_DUEL -> Línea visual de 8 tiempos (Escucha 4 tiempos rojos -> Repite 4 tiempos verdes)
 * - Paso 3 (X-3): GUITAR_HERO -> Pista 3D Guitar Hero con cinta de partitura continua arriba
 * - Paso 4 (X-4): BOSS_BATTLE -> Rompe el escudo a oído + Duelo Guitar Hero -> ¡Abre el Portal al siguiente Mundo!
 */
export type GameMode =
  | "EAR_QUEST"
  | "ECHO_DUEL"
  | "GUITAR_HERO"
  | "BOSS_BATTLE"

export interface RhythmPattern16 {
  snare: number[]
  kick?: number[]
  tom?: number[]
  hihat?: number[]
  tntRests?: number[]
  sticking?: string[]
}

export interface EarQuestQuestion {
  id: string
  prompt: string
  bpm: number
  targetPattern: RhythmPattern16
  options: [RhythmPattern16, RhythmPattern16, RhythmPattern16]
  correctIndex: 0 | 1 | 2
  explanation: string
}

export interface ActionStageConfig {
  bpm: number
  bars: RhythmPattern16[]
  twoPads?: boolean
  threePads?: boolean
  backingHihat?: boolean
  backingKick?: boolean
  enemyKind: VoxelEnemyKind
  enemyName: string
  senseiTip: string
}

export interface EchoDuelConfig {
  bpm: number
  rounds: RhythmPattern16[]
  enemyKind: VoxelEnemyKind
  enemyName: string
  senseiTip: string
}

export interface StageDefinition {
  id: string
  worldId: number
  stageNum: number // 1, 2, 3, 4
  code: string
  stepLabel: string // ej: "Paso 1 · Oído"
  title: string
  subtitle: string
  mode: GameMode
  isBoss?: boolean
  mapPos: { xPct: number; yPct: number }
  rewardCoins: number
  rewardXp: number
  unlocksTrophyId?: string
  earConfig?: {
    enemyKind: VoxelEnemyKind
    enemyName: string
    senseiTip: string
    questions: EarQuestQuestion[]
  }
  echoConfig?: EchoDuelConfig
  actionConfig?: ActionStageConfig
}

export interface WorldDefinition {
  id: number
  name: string
  shortName: string
  subtitle: string
  mapImage: string
  arenaImage: string
  borderHex: string
  accentHex: string
  /** Si es > 1, se desbloquea automáticamente apenas vences al Jefe del mundo anterior */
  unlockAfterBossStageId: string | null
  bossKind: VoxelEnemyKind
  stages: StageDefinition[]
}

export interface TrophyDefinition {
  id: string
  title: string
  description: string
  stickTierUnlock?: "wood" | "iron" | "diamond" | "netherite"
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
  stageStars: Record<string, number>
  /** Coronas de Dominio estilo Duolingo por etapa (0..3) */
  stageCrowns: Record<string, number>
  stageBestScore: Record<string, number>
  trophies: string[]
  selectedKitId: string
  selectedStickTier: "wood" | "iron" | "diamond" | "netherite"
  latencyOffsetMs: number
  /** Segundos reales practicados hoy para la Meta Diaria (ej. 600s = 10 min) */
  dailyPracticeSec: number
  dailyPracticeDate: string | null
}

export const TROPHIES: TrophyDefinition[] = [
  {
    id: "trophy-first-beat",
    title: "Oído de Bronce",
    description: "Completaste tu primer desafío auditivo reconociendo partituras reales.",
    worldId: 1,
  },
  {
    id: "trophy-world-1",
    title: "Núcleo de Redstone",
    description: "Derrotaste al Golem del Mundo 1. ¡Desbloquea Mundo 2, Baquetas de Hierro y Tom Gretsch!",
    worldId: 1,
    stickTierUnlock: "iron",
    kitUnlock: {
      id: "snare-tom",
      label: "Caja + Tom 1 Gretsch",
      rightPiece: "snare",
      leftPiece: "tom1",
    },
  },
  {
    id: "trophy-world-2",
    title: "Tridente del Contratiempo",
    description: "Venciste al Guardián Abisal del Mundo 2. ¡Desbloquea Mundo 3 y Ride Gretsch!",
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
    title: "Llama de Diamante",
    description: "Derrotaste al Rey Blaze del Mundo 3. ¡Desbloquea Mundo 4 y Baquetas de Diamante!",
    worldId: 3,
    stickTierUnlock: "diamond",
    kitUnlock: {
      id: "tom-floor",
      label: "Toms de Concierto",
      rightPiece: "tom1",
      leftPiece: "floor",
    },
  },
  {
    id: "trophy-world-4",
    title: "Corona Ender Gretsch",
    description: "Conquistaste los 4 Mundos de KhoraCraft. ¡Desbloquea Baquetas Netherite!",
    worldId: 4,
    stickTierUnlock: "netherite",
  },
  {
    id: "trophy-perfect-star",
    title: "Encantamiento Perfecto",
    description: "Lograste 3 estrellas doradas perfectas en una etapa.",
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

export const STICK_TIERS: Array<{
  id: "wood" | "iron" | "diamond" | "netherite"
  label: string
  colorHex: string
  requiredTrophy?: string
}> = [
  { id: "wood", label: "Baquetas de Roble", colorHex: "#facc15" },
  {
    id: "iron",
    label: "Baquetas de Hierro",
    colorHex: "#e2e8f0",
    requiredTrophy: "trophy-world-1",
  },
  {
    id: "diamond",
    label: "Baquetas de Diamante",
    colorHex: "#22d3ee",
    requiredTrophy: "trophy-world-3",
  },
  {
    id: "netherite",
    label: "Baquetas Netherite",
    colorHex: "#f43f5e",
    requiredTrophy: "trophy-world-4",
  },
]

export function getPlayerRank(xp: number) {
  const step = 250
  const level = Math.floor(xp / step) + 1
  const titles = [
    "Novato de Madera",
    "Minero del Pulso",
    "Guerrero de Hierro",
    "Cazador Sincopado",
    "Caballero Diamante",
    "Maestro Redstone",
    "Héroe Netherite",
    "Leyenda KhoraCraft",
  ]
  return {
    level,
    title: titles[Math.min(titles.length - 1, level - 1)],
    currentLevelXp: xp % step,
    nextLevelXp: step,
  }
}

function p16(activeIndices: number[]): number[] {
  const arr = Array(16).fill(0)
  for (const idx of activeIndices) {
    if (idx >= 0 && idx < 16) arr[idx] = 2
  }
  return arr
}

// ============================================================================
// 4 MUNDOS CON LA MISMA RUTA INTUITIVA DE 4 PASOS:
// 1. Oído (Elige partitura) -> 2. Duelo Eco -> 3. Guitar Hero -> 4. Jefe Final
// ============================================================================
export const RHYTHM_WORLDS: WorldDefinition[] = [
  // --------------------------------------------------------------------------
  // MUNDO 1: BOSQUE DEL PULSO (Negras, Silencios y Corcheas)
  // --------------------------------------------------------------------------
  {
    id: 1,
    name: "Mundo 1 · Bosque del Pulso",
    shortName: "Mundo 1 · Bosque",
    subtitle: "Negras (♩), Silencios de negra (𝄽) y Pares de Corcheas (♫)",
    mapImage: "/images/game/world1-forest.jpg",
    arenaImage: "/images/game/world1-forest.jpg",
    borderHex: "#22c55e",
    accentHex: "#4ade80",
    unlockAfterBossStageId: null,
    bossKind: "golem",
    stages: [
      {
        id: "1-1",
        worldId: 1,
        stageNum: 1,
        code: "1-1",
        stepLabel: "Paso 1 · Oído",
        title: "Reconoce la Partitura",
        subtitle: "Escucha 1 compás en la Gretsch y selecciona cuál de las 3 partituras sonó",
        mode: "EAR_QUEST",
        mapPos: { xPct: 17, yPct: 50 },
        rewardCoins: 45,
        rewardXp: 90,
        unlocksTrophyId: "trophy-first-beat",
        earConfig: {
          enemyKind: "slime",
          enemyName: "Slime del Bosque",
          senseiTip:
            "Cuenta los 4 tiempos (1-2-3-4) mientras escuchas. Fíjate en qué tiempo hay silencio (𝄽) o dónde suenan 2 corcheas juntas (♫).",
          questions: [
            {
              id: "ear-1-1-a",
              prompt: "Escucha dónde queda el silencio de negra (𝄽). ¿Qué pergamino sonó?",
              bpm: 74,
              targetPattern: { snare: p16([0, 4, 12]) },
              options: [
                { snare: p16([0, 4, 8, 12]) },
                { snare: p16([0, 4, 12]) },
                { snare: p16([0, 8, 12]) },
              ],
              correctIndex: 1,
              explanation: "El tiempo 3 quedó en silencio: sonó 1, 2, (silencio), 4.",
            },
            {
              id: "ear-1-1-b",
              prompt: "Ahora aparecen dos corcheas rápidas (♫). ¿En qué tiempo suenan?",
              bpm: 74,
              targetPattern: { snare: p16([0, 4, 8, 10, 12]) },
              options: [
                { snare: p16([0, 2, 4, 8, 12]) },
                { snare: p16([0, 4, 6, 8, 12]) },
                { snare: p16([0, 4, 8, 10, 12]) },
              ],
              correctIndex: 2,
              explanation: "Las dos corcheas unidas por una barra sonaron en el tiempo 3 ('3 &').",
            },
            {
              id: "ear-1-1-c",
              prompt: "Último pergamino: combina silencio y corcheas:",
              bpm: 74,
              targetPattern: { snare: p16([0, 2, 8, 12]) },
              options: [
                { snare: p16([0, 2, 8, 12]) },
                { snare: p16([0, 4, 8, 10]) },
                { snare: p16([0, 2, 4, 12]) },
              ],
              correctIndex: 0,
              explanation: "Sonó '1 &' al inicio, silencio de negra en el tiempo 2, y negras en 3 y 4.",
            },
          ],
        },
      },
      {
        id: "1-2",
        worldId: 1,
        stageNum: 2,
        code: "1-2",
        stepLabel: "Paso 2 · Eco",
        title: "Duelo de Eco Rítmico",
        subtitle: "Escucha los 4 tiempos rojos del Slime y repítelos al entrar al 1! verde",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 42, yPct: 48 },
        rewardCoins: 55,
        rewardXp: 110,
        echoConfig: {
          bpm: 72,
          enemyKind: "slime",
          enemyName: "Slime Rítmico",
          senseiTip:
            "Mira el semáforo de 8 casillas: deja que el Slime toque sus 4 casillas rojas y entra tú justo cuando se encienda la casilla verde '1!'.",
          rounds: [
            { snare: p16([0, 4, 8, 12]) },
            { snare: p16([0, 4, 12]) },
            { snare: p16([0, 4, 8, 10, 12]) },
          ],
        },
      },
      {
        id: "1-3",
        worldId: 1,
        stageNum: 3,
        code: "1-3",
        stepLabel: "Paso 3 · Guitar Hero",
        title: "Pista Guitar Hero: Bombo y Caja",
        subtitle: "Lee la cinta continua arriba y toca Azul (Bombo) + Ámbar (Caja)",
        mode: "GUITAR_HERO",
        mapPos: { xPct: 62, yPct: 69 },
        rewardCoins: 70,
        rewardXp: 130,
        actionConfig: {
          bpm: 70,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "slime",
          enemyName: "Doble Slime",
          senseiTip:
            "Lee tranquilo los 4 compases antes de partir. Carril Azul (Izquierda / F) = Bombo en 1 y 3. Carril Ámbar (Derecha / J) = Caja en 2 y 4.",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 2, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 8]), snare: p16([4, 12, 14]) },
          ],
        },
      },
      {
        id: "1-4",
        worldId: 1,
        stageNum: 4,
        code: "1-4",
        stepLabel: "Paso 4 · Jefe",
        title: "Jefe: Golem de Redstone",
        subtitle: "Rompe su escudo a oído y véncelo en Guitar Hero para abrir el Mundo 2",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 77, yPct: 44 },
        rewardCoins: 130,
        rewardXp: 210,
        unlocksTrophyId: "trophy-world-1",
        earConfig: {
          enemyKind: "golem",
          enemyName: "Golem de Redstone",
          senseiTip:
            "Acierta este pergamino para romper el escudo de hierro del Golem y pasar a la pista Guitar Hero.",
          questions: [
            {
              id: "boss-ear-1",
              prompt: "Escucha el groove completo del Golem (Bombo abajo, Caja arriba). ¿Cuál es?",
              bpm: 74,
              targetPattern: { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
              options: [
                { kick: p16([0, 8]), snare: p16([4, 12]) },
                { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 2, 8]), snare: p16([4, 12]) },
              ],
              correctIndex: 1,
              explanation: "Bombo en 1, Caja en 2, doble Bombo en '3 &' y Caja en 4. ¡Escudo roto!",
            },
          ],
        },
        actionConfig: {
          bpm: 74,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "golem",
          enemyName: "Golem de Redstone",
          senseiTip:
            "¡Ahora remátalo en Guitar Hero! Ojo en los compases 2 y 3: deja pasar sin tocar las minas rojas TNT del tiempo 3.",
          bars: [
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 2]), snare: p16([4, 12]), tntRests: [8] },
            { kick: p16([0]), snare: p16([4, 12, 14]), tntRests: [8] },
            { kick: p16([0, 2, 8, 10]), snare: p16([4, 12]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 2: BAHÍA CONTRATIEMPO (Silencios de Corchea y Golpes en '&')
  // --------------------------------------------------------------------------
  {
    id: 2,
    name: "Mundo 2 · Bahía Contratiempo",
    shortName: "Mundo 2 · Océano",
    subtitle: "Silencios de corchea (𝄾) y golpes sincopados en el '&'",
    mapImage: "/images/game/world2-ocean.jpg",
    arenaImage: "/images/game/world2-ocean.jpg",
    borderHex: "#06b6d4",
    accentHex: "#22d3ee",
    unlockAfterBossStageId: "1-4",
    bossKind: "guardian",
    stages: [
      {
        id: "2-1",
        worldId: 2,
        stageNum: 1,
        code: "2-1",
        stepLabel: "Paso 1 · Oído",
        title: "Detecta el Contratiempo '&'",
        subtitle: "Escucha cuándo un golpe cae a tierra y cuándo entra después de un silencio (𝄾)",
        mode: "EAR_QUEST",
        mapPos: { xPct: 18, yPct: 65 },
        rewardCoins: 65,
        rewardXp: 120,
        earConfig: {
          enemyKind: "drowned",
          enemyName: "Centinela Coral",
          senseiTip:
            "Cuando el golpe suena ENTRE dos clicks del pulso, se escribe con un silencio de corchea (𝄾) seguido de una corchea con corchete en el '&'.",
          questions: [
            {
              id: "ear-2-1-a",
              prompt: "Escucha el tiempo 3: ¿cae a tierra o entra en el contratiempo '&'?",
              bpm: 72,
              targetPattern: { snare: p16([0, 4, 10, 12]) },
              options: [
                { snare: p16([0, 4, 8, 12]) },
                { snare: p16([0, 4, 10, 12]) },
                { snare: p16([0, 6, 8, 12]) },
              ],
              correctIndex: 1,
              explanation: "El pulso 3 sonó vacío y la caja contestó arriba en el '&' del 3.",
            },
            {
              id: "ear-2-1-b",
              prompt: "Ahora hay dos contratiempos seguidos. ¿Qué pergamino los escribe bien?",
              bpm: 72,
              targetPattern: { snare: p16([0, 6, 10, 12]) },
              options: [
                { snare: p16([0, 6, 10, 12]) },
                { snare: p16([0, 4, 8, 14]) },
                { snare: p16([2, 6, 8, 12]) },
              ],
              correctIndex: 0,
              explanation: "Golpe en 1, luego '&' del 2, '&' del 3 y cierra firme a tierra en el 4.",
            },
            {
              id: "ear-2-1-c",
              prompt: "Escucha este groove de Bombo + Caja sin bombo en el tiempo 3:",
              bpm: 74,
              targetPattern: { kick: p16([0, 6, 10]), snare: p16([4, 12]) },
              options: [
                { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 6, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 2, 8]), snare: p16([4, 12]) },
              ],
              correctIndex: 1,
              explanation: "Tal como en la Etapa 2 del curso: el bombo evita el 3 a tierra y toca en los '&' de 2 y 3.",
            },
          ],
        },
      },
      {
        id: "2-2",
        worldId: 2,
        stageNum: 2,
        code: "2-2",
        stepLabel: "Paso 2 · Eco",
        title: "Duelo de Eco Abisal",
        subtitle: "Sigue las 8 casillas y devuelve los contratiempos del Centinela",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 40, yPct: 48 },
        rewardCoins: 75,
        rewardXp: 135,
        echoConfig: {
          bpm: 72,
          enemyKind: "drowned",
          enemyName: "Centinela Coral",
          senseiTip:
            "No te apures cuando haya silencio a tierra: deja caer el pulso y toca justo a mitad de camino ('&').",
          rounds: [
            { snare: p16([0, 4, 10, 12]) },
            { snare: p16([0, 6, 8, 12]) },
            { snare: p16([0, 6, 10, 12]) },
          ],
        },
      },
      {
        id: "2-3",
        worldId: 2,
        stageNum: 3,
        code: "2-3",
        stepLabel: "Paso 3 · Guitar Hero",
        title: "Pista Guitar Hero: Contratiempos",
        subtitle: "2 Carriles: Caja firme en 2 y 4 mientras tu Bombo entra en los '&'",
        mode: "GUITAR_HERO",
        mapPos: { xPct: 58, yPct: 64 },
        rewardCoins: 85,
        rewardXp: 150,
        actionConfig: {
          bpm: 72,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "drowned",
          enemyName: "Escuadrón Abisal",
          senseiTip:
            "Tu mano derecha cae siempre firme en 2 y 4; tu mano izquierda hace bailar al Bombo en los '&'.",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 10]), snare: p16([4, 12]) },
          ],
        },
      },
      {
        id: "2-4",
        worldId: 2,
        stageNum: 4,
        code: "2-4",
        stepLabel: "Paso 4 · Jefe",
        title: "Jefe: Guardián Abisal",
        subtitle: "Vence al Guardián para abrir el Portal al Mundo 3 (Volcán)",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 77, yPct: 47 },
        rewardCoins: 160,
        rewardXp: 250,
        unlocksTrophyId: "trophy-world-2",
        earConfig: {
          enemyKind: "guardian",
          enemyName: "Guardián Abisal",
          senseiTip:
            "Identifica la partitura sincopada del Guardián para desactivar su escudo acuático.",
          questions: [
            {
              id: "boss-ear-2",
              prompt: "Escucha el patrón del Guardián. ¿Cuál de las 3 partituras sonó?",
              bpm: 74,
              targetPattern: { kick: p16([0, 6, 8]), snare: p16([4, 12, 14]) },
              options: [
                { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 6, 8]), snare: p16([4, 12, 14]) },
                { kick: p16([0, 10]), snare: p16([4, 6, 12]) },
              ],
              correctIndex: 1,
              explanation: "Bombo en 1 y '& 3', más Caja cerrando con '4 &'. ¡A la pista Guitar Hero!",
            },
          ],
        },
        actionConfig: {
          bpm: 74,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "guardian",
          enemyName: "Guardián Abisal",
          senseiTip:
            "¡Duelo final del Océano! Cuidado con la mina TNT del compás 3.",
          bars: [
            { kick: p16([0, 6, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 6]), snare: p16([4, 12]), tntRests: [8] },
            { kick: p16([0, 6, 10]), snare: p16([4, 12, 14]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 3: VOLCÁN SEMICORCHEA (Cuartinas 1 e & a y Galopas)
  // --------------------------------------------------------------------------
  {
    id: 3,
    name: "Mundo 3 · Volcán Semicorchea",
    shortName: "Mundo 3 · Volcán",
    subtitle: "Cuartinas (1 e & a), Galopas (1 & a) y Galopas Inversas (1 e &)",
    mapImage: "/images/game/world3-volcano.jpg",
    arenaImage: "/images/game/world3-volcano.jpg",
    borderHex: "#f97316",
    accentHex: "#fb923c",
    unlockAfterBossStageId: "2-4",
    bossKind: "blaze",
    stages: [
      {
        id: "3-1",
        worldId: 3,
        stageNum: 1,
        code: "3-1",
        stepLabel: "Paso 1 · Oído",
        title: "Reconoce Cuartinas y Galopas",
        subtitle: "Distingue a oído 4 semicorcheas (♬♬) vs Galopa (♪♬) vs Galopa Inversa (♬♪)",
        mode: "EAR_QUEST",
        mapPos: { xPct: 13, yPct: 48 },
        rewardCoins: 85,
        rewardXp: 155,
        earConfig: {
          enemyKind: "magma",
          enemyName: "Cubo de Magma",
          senseiTip:
            "Cuartina = 4 golpes parejos ('e & a'). Galopa (♪♬) = espera y remata ('1 & a'). Galopa inversa (♬♪) = arranca rápido y frena ('1 e &').",
          questions: [
            {
              id: "ear-3-1-a",
              prompt: "¿En qué tiempo estalla la cuartina de 4 semicorcheas?",
              bpm: 66,
              targetPattern: { snare: p16([0, 4, 8, 9, 10, 11, 12]) },
              options: [
                { snare: p16([0, 4, 5, 6, 7, 8, 12]) },
                { snare: p16([0, 4, 8, 9, 10, 11, 12]) },
                { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
              ],
              correctIndex: 1,
              explanation: "Negras en 1 y 2, cuartina '3 e & a' en el tiempo 3 y negra final en 4.",
            },
            {
              id: "ear-3-1-b",
              prompt: "Escucha los tiempos 1 y 3: ¿es Galopa ('1 & a') o Galopa Inversa ('1 e &')?",
              bpm: 66,
              targetPattern: { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
              options: [
                { snare: p16([0, 1, 2, 4, 8, 9, 10, 12]) },
                { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
                { snare: p16([0, 2, 4, 8, 10, 12]) },
              ],
              correctIndex: 1,
              explanation: "Es Galopa clásica (♪♬): media barra a la derecha ('1 & a · 2 · 3 & a · 4').",
            },
            {
              id: "ear-3-1-c",
              prompt: "Ahora escucha este fill de cierre de compás:",
              bpm: 68,
              targetPattern: { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
              options: [
                { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
                { snare: p16([0, 4, 8, 9, 10, 11, 12, 14]) },
                { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
              ],
              correctIndex: 0,
              explanation: "Dos corcheas en el 3 ('3 &') preparando la cuartina completa en el 4 ('4 e & a').",
            },
          ],
        },
      },
      {
        id: "3-2",
        worldId: 3,
        stageNum: 2,
        code: "3-2",
        stepLabel: "Paso 2 · Eco",
        title: "Duelo de Fills en Lava",
        subtitle: "Escucha las ráfagas del Señor del Magma y devuélvelas en tu turno verde",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 40, yPct: 50 },
        rewardCoins: 95,
        rewardXp: 170,
        echoConfig: {
          bpm: 64,
          enemyKind: "magma",
          enemyName: "Señor del Magma",
          senseiTip:
            "En el celular puedes usar dos dedos sobre el botón verde para que las 4 semicorcheas salgan rápidas y relajadas.",
          rounds: [
            { snare: p16([0, 4, 8, 12, 13, 14, 15]) },
            { snare: p16([0, 4, 8, 10, 11, 12]) },
            { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) },
          ],
        },
      },
      {
        id: "3-3",
        worldId: 3,
        stageNum: 3,
        code: "3-3",
        stepLabel: "Paso 3 · Guitar Hero",
        title: "Pista Guitar Hero: Galopas y Cuartinas",
        subtitle: "Lee la cinta continua y encadena galopas con cuartinas",
        mode: "GUITAR_HERO",
        mapPos: { xPct: 60, yPct: 69 },
        rewardCoins: 110,
        rewardXp: 190,
        actionConfig: {
          bpm: 65,
          backingHihat: true,
          backingKick: true,
          enemyKind: "magma",
          enemyName: "Horda Volcánica",
          senseiTip:
            "Recuerda que puedes activar 🐢 Práctica arriba antes de empezar si quieres leer las galopas aún más lento.",
          bars: [
            { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) },
            { snare: p16([0, 1, 2, 4, 8, 9, 10, 12]) },
            { snare: p16([0, 2, 3, 4, 8, 12, 13, 14, 15]) },
            { snare: p16([0, 1, 2, 4, 8, 10, 12, 13, 14, 15]) },
          ],
        },
      },
      {
        id: "3-4",
        worldId: 3,
        stageNum: 4,
        code: "3-4",
        stepLabel: "Paso 4 · Jefe",
        title: "Jefe: Rey Blaze Cuartina",
        subtitle: "Gana las Baquetas de Diamante y abre el Portal al Mundo 4 Final",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 79, yPct: 51 },
        rewardCoins: 200,
        rewardXp: 290,
        unlocksTrophyId: "trophy-world-3",
        earConfig: {
          enemyKind: "blaze",
          enemyName: "Rey Blaze Cuartina",
          senseiTip:
            "Rompe el escudo de fuego del Rey Blaze reconociendo su combinación de groove y fill.",
          questions: [
            {
              id: "boss-ear-3",
              prompt: "Escucha el groove + fill del Rey Blaze. ¿Qué pergamino es exacto?",
              bpm: 68,
              targetPattern: { kick: p16([0, 8]), snare: p16([4, 12, 13, 14, 15]) },
              options: [
                { kick: p16([0, 8]), snare: p16([4, 12, 14]) },
                { kick: p16([0, 8]), snare: p16([4, 12, 13, 14, 15]) },
                { kick: p16([0]), snare: p16([4, 8, 9, 10, 11, 12]) },
              ],
              correctIndex: 1,
              explanation: "Groove firme en 1, 2 y 3 cerrando con cuartina de Caja en '4 e & a'.",
            },
          ],
        },
        actionConfig: {
          bpm: 68,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "blaze",
          enemyName: "Rey Blaze Cuartina",
          senseiTip:
            "¡Combina Bombo (Izquierda) y Caja (Derecha) rematando los fills del tiempo 4!",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12, 13, 14, 15]) },
            { kick: p16([0, 8, 10]), snare: p16([4, 12, 14]) },
            { kick: p16([0]), snare: p16([4, 12, 13, 14, 15]), tntRests: [8] },
            { kick: p16([0]), snare: p16([4, 8, 10, 12, 13, 14, 15]) },
          ],
        },
      },
    ],
  },

  // --------------------------------------------------------------------------
  // MUNDO 4: CIUDADELA END GRETSCH (Grooves Desplazados y 3 Carriles Guitar Hero)
  // --------------------------------------------------------------------------
  {
    id: 4,
    name: "Mundo 4 · Ciudadela End Gretsch",
    shortName: "Mundo 4 · Ciudadela",
    subtitle: "Desplazamiento de Bombo y 3 Carriles Guitar Hero (Bombo · Caja · Tom)",
    mapImage: "/images/game/world4-citadel.jpg",
    arenaImage: "/images/game/world4-citadel.jpg",
    borderHex: "#a855f7",
    accentHex: "#c084fc",
    unlockAfterBossStageId: "3-4",
    bossKind: "dragon",
    stages: [
      {
        id: "4-1",
        worldId: 4,
        stageNum: 1,
        code: "4-1",
        stepLabel: "Paso 1 · Oído",
        title: "Oído de Estudio: Bombo Desplazado",
        subtitle: "Reconoce grooves con bombo en semicorchea ('a' del 2) y fills en Toms",
        mode: "EAR_QUEST",
        mapPos: { xPct: 14, yPct: 63 },
        rewardCoins: 110,
        rewardXp: 190,
        earConfig: {
          enemyKind: "enderman",
          enemyName: "Espectro del Vacío",
          senseiTip:
            "En la Etapa 5 del curso desplazamos el bombo a la última semicorchea del tiempo 2 ('a'), escrito como corchea con puntillo + semicorchea (2 . . a).",
          questions: [
            {
              id: "ear-4-1-a",
              prompt: "Escucha cómo el bombo empuja justo antes del tiempo 3 ('a' del 2 -> 3):",
              bpm: 68,
              targetPattern: { kick: p16([0, 7, 8]), snare: p16([4, 12]) },
              options: [
                { kick: p16([0, 6, 8]), snare: p16([4, 12]) },
                { kick: p16([0, 7, 8]), snare: p16([4, 12]) },
                { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
              ],
              correctIndex: 1,
              explanation: "El puntillo en el tiempo 2 espera hasta la 'a' para conectar pegadito al tiempo 3.",
            },
            {
              id: "ear-4-1-b",
              prompt: "Escucha este fill que baja de Caja (negro) a Tom (verde):",
              bpm: 68,
              targetPattern: { kick: p16([0]), snare: p16([4, 8, 10]), tom: p16([12, 14]) },
              options: [
                { kick: p16([0]), snare: p16([4, 8, 10, 12, 14]) },
                { kick: p16([0]), snare: p16([4, 8, 10]), tom: p16([12, 14]) },
                { kick: p16([0, 8]), snare: p16([4]), tom: p16([12]) },
              ],
              correctIndex: 1,
              explanation: "Caja toca '3 &' y luego el Tom responde más grave en '4 &'.",
            },
          ],
        },
      },
      {
        id: "4-2",
        worldId: 4,
        stageNum: 2,
        code: "4-2",
        stepLabel: "Paso 2 · Eco",
        title: "Eco del Vacío",
        subtitle: "Memoriza y repite frases mixtas de síncopa y cuartina",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 34, yPct: 48 },
        rewardCoins: 120,
        rewardXp: 210,
        echoConfig: {
          bpm: 68,
          enemyKind: "enderman",
          enemyName: "Espectro Ender",
          senseiTip:
            "Sigue la cuenta roja 1-2-3-4 y entra con decisión en el 1! verde.",
          rounds: [
            { snare: p16([0, 6, 8, 12, 14]) },
            { snare: p16([0, 4, 10, 12, 13, 14, 15]) },
            { snare: p16([0, 2, 3, 4, 8, 10, 12]) },
          ],
        },
      },
      {
        id: "4-3",
        worldId: 4,
        stageNum: 3,
        code: "4-3",
        stepLabel: "Paso 3 · Guitar Hero",
        title: "Guitar Hero Pro: 3 Carriles",
        subtitle: "Azul = Bombo [F] · Ámbar = Caja [J] · Verde = Tom [K]",
        mode: "GUITAR_HERO",
        mapPos: { xPct: 57, yPct: 66 },
        rewardCoins: 140,
        rewardXp: 235,
        actionConfig: {
          bpm: 68,
          threePads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "enderman",
          enemyName: "Guardia Real Ender",
          senseiTip:
            "¡3 carriles como Rock Band Pro! Toca los grooves en Azul + Ámbar y baja al carril Verde para rematar el fill en Tom.",
          bars: [
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 7, 8]), snare: p16([4, 12]) },
            { kick: p16([0]), snare: p16([4, 8, 9, 10, 11]), tom: p16([12, 13, 14, 15]) },
          ],
        },
      },
      {
        id: "4-4",
        worldId: 4,
        stageNum: 4,
        code: "4-4",
        stepLabel: "Paso 4 · Jefe Final",
        title: "Jefe Final: Dragón del Groove",
        subtitle: "Supera el examen supremo de oído y Guitar Hero en 3 carriles",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 82, yPct: 40 },
        rewardCoins: 300,
        rewardXp: 400,
        unlocksTrophyId: "trophy-world-4",
        earConfig: {
          enemyKind: "dragon",
          enemyName: "Dragón Ender del Groove",
          senseiTip:
            "Último escudo de todo KhoraCraft: identifica el groove desplazado del Dragón.",
          questions: [
            {
              id: "boss-ear-4",
              prompt: "Escucha el groove real del Dragón. ¿Qué partitura es exacta?",
              bpm: 70,
              targetPattern: { kick: p16([0, 7, 8, 10]), snare: p16([4, 12]) },
              options: [
                { kick: p16([0, 6, 8, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 7, 8, 10]), snare: p16([4, 12]) },
                { kick: p16([0, 8, 10]), snare: p16([4, 12, 14]) },
              ],
              correctIndex: 1,
              explanation: "Empuje en la 'a' del 2 conectando directo con doble bombo '3 &'. ¡A la batalla final!",
            },
          ],
        },
        actionConfig: {
          bpm: 70,
          threePads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "dragon",
          enemyName: "Dragón Ender del Groove",
          senseiTip:
            "¡El Gran Concierto Final! Grooves desplazados y fill épico de Caja a Tom para ganar las Baquetas Netherite.",
          bars: [
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 7, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0]), snare: p16([4, 8, 9, 10, 11]), tom: p16([12, 13, 14, 15]) },
          ],
        },
      },
    ],
  },
]

const PROGRESS_KEY_PREFIX = "khora_rhythm_quest_v2_"

export function getDefaultProgress(): PlayerProgress {
  return {
    xp: 0,
    coins: 0,
    streakDays: 1,
    lastPlayedDate: null,
    stageStars: {},
    stageCrowns: {},
    stageBestScore: {},
    trophies: [],
    selectedKitId: "default-gretsch",
    selectedStickTier: "wood",
    latencyOffsetMs: 0,
    dailyPracticeSec: 0,
    dailyPracticeDate: null,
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
      stageCrowns: parsed.stageCrowns || {},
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

/** Un mundo se desbloquea de forma natural apenas vences al Jefe (X-4) del mundo anterior */
export function isWorldUnlocked(world: WorldDefinition, progress: PlayerProgress): boolean {
  if (!world.unlockAfterBossStageId) return true
  return (progress.stageStars[world.unlockAfterBossStageId] || 0) >= 1
}

export function isStageUnlocked(stage: StageDefinition, progress: PlayerProgress): boolean {
  const world = RHYTHM_WORLDS.find((w) => w.id === stage.worldId)
  if (!world) return false
  if (!isWorldUnlocked(world, progress)) return false
  if (stage.stageNum === 1) return true
  const prevId = `${stage.worldId}-${stage.stageNum - 1}`
  return (progress.stageStars[prevId] || 0) >= 1
}

export function playArcadeSfx(
  type: "coin" | "correct" | "wrong" | "explosion" | "star" | "victory" | "combo" | "step" | "portal"
) {
  try {
    const ctx = drumAudioEngine.ensureContext()
    const now = ctx.currentTime

    const tone = (
      freq: number,
      startOffset: number,
      duration: number,
      wave: OscillatorType = "square",
      vol = 0.09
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

    if (type === "step") {
      tone(330, 0, 0.045, "square", 0.06)
      tone(440, 0.045, 0.055, "square", 0.06)
    } else if (type === "portal") {
      tone(440, 0, 0.09, "sine", 0.11)
      tone(554.37, 0.08, 0.09, "sine", 0.11)
      tone(659.25, 0.16, 0.09, "sine", 0.11)
      tone(880, 0.24, 0.28, "triangle", 0.13)
    } else if (type === "coin") {
      tone(987.77, 0, 0.075, "square", 0.08)
      tone(1318.51, 0.075, 0.25, "square", 0.08)
    } else if (type === "correct") {
      tone(523.25, 0, 0.08, "square", 0.08)
      tone(659.25, 0.07, 0.08, "square", 0.08)
      tone(783.99, 0.14, 0.18, "square", 0.09)
    } else if (type === "combo") {
      tone(880, 0, 0.06, "square", 0.08)
      tone(1174.66, 0.06, 0.14, "square", 0.08)
    } else if (type === "wrong") {
      tone(196, 0, 0.12, "sawtooth", 0.09)
      tone(146.83, 0.11, 0.22, "sawtooth", 0.09)
    } else if (type === "explosion") {
      tone(110, 0, 0.18, "sawtooth", 0.16)
      tone(65, 0.06, 0.32, "square", 0.15)
    } else if (type === "star") {
      tone(659.25, 0, 0.09, "square", 0.09)
      tone(783.99, 0.09, 0.09, "square", 0.09)
      tone(1046.5, 0.18, 0.25, "square", 0.1)
    } else if (type === "victory") {
      const notes: Array<[number, number, number]> = [
        [523.25, 0.0, 0.1],
        [659.25, 0.1, 0.1],
        [783.99, 0.2, 0.1],
        [1046.5, 0.3, 0.2],
        [783.99, 0.52, 0.1],
        [1046.5, 0.64, 0.42],
      ]
      for (const [f, s, d] of notes) {
        tone(f, s, d, "square", 0.09)
      }
    }
  } catch {
    // ignore
  }
}

export function previewMultiBarSequence(
  bars: RhythmPattern16[],
  bpm: number,
  onProgress?: (continuousStepFloat: number | null) => void
): () => void {
  const ctx = drumAudioEngine.ensureContext()
  drumAudioEngine.loadRealSamples().catch(() => {})
  const secPer16 = 60 / bpm / 4
  const totalSteps = bars.length * 16
  const startAt = ctx.currentTime + 0.08
  let stopped = false
  let rafId = 0

  for (let globalStep = 0; globalStep < totalSteps; globalStep++) {
    const t = startAt + globalStep * secPer16
    const bar = bars[Math.floor(globalStep / 16)]
    const s = globalStep % 16

    if (s % 4 === 0) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "square"
      osc.frequency.value = s === 0 ? 1100 : 740
      g.gain.setValueAtTime(0.06, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.035)
    }

    if ((bar.kick?.[s] || 0) > 0) drumAudioEngine.triggerPiece("kick", t, 0.95)
    if ((bar.snare?.[s] || 0) > 0) drumAudioEngine.triggerPiece("snare", t, 0.95)
    if ((bar.tom?.[s] || 0) > 0) drumAudioEngine.triggerPiece("tom1", t, 0.95)
  }

  if (onProgress) {
    const tick = () => {
      if (stopped) return
      const elapsed = ctx.currentTime - startAt
      const stepFloat = elapsed / secPer16
      if (stepFloat >= totalSteps) {
        onProgress(null)
        return
      }
      onProgress(Math.max(0, stepFloat))
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
  }

  return () => {
    stopped = true
    if (rafId) cancelAnimationFrame(rafId)
    onProgress?.(null)
  }
}
