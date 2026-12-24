"use client"

import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import type { VoxelEnemyKind } from "@/components/rhythm-game/VoxelPixelArt"

export type GameMode =
  | "FIGURE_MINE"
  | "ECHO_DUEL"
  | "VOXEL_COMBAT"
  | "BOSS_BATTLE"

export interface RhythmPattern16 {
  snare: number[] // 16 pasos: Carril Caja (Ámbar/Rojo)
  kick?: number[] // 16 pasos: Carril Bombo (Azul)
  tom?: number[] // 16 pasos: Carril Tom/Plato (Verde en modo 3 carriles Guitar Hero)
  hihat?: number[] // 16 pasos: acompañamiento
  /** Pasos (0..15) con Mina TNT en silencio (¡no tocar!) */
  tntRests?: number[]
  sticking?: string[]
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
  stageNum: number
  code: string
  title: string
  subtitle: string
  mode: GameMode
  isBoss?: boolean
  mapPos: { xPct: number; yPct: number }
  rewardCoins: number
  rewardXp: number
  unlocksTrophyId?: string
  actionConfig?: ActionStageConfig
  echoConfig?: EchoDuelConfig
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
  requiredStars: number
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
  stageBestScore: Record<string, number>
  trophies: string[]
  selectedKitId: string
  selectedStickTier: "wood" | "iron" | "diamond" | "netherite"
  latencyOffsetMs: number
}

export const TROPHIES: TrophyDefinition[] = [
  {
    id: "trophy-first-beat",
    title: "Minero del Pulso",
    description: "Superaste tu primera pista Guitar Hero respetando los silencios TNT.",
    worldId: 1,
  },
  {
    id: "trophy-world-1",
    title: "Núcleo de Redstone",
    description: "Derrotaste al Golem de Redstone. ¡Desbloquea Baquetas de Hierro y Tom Gretsch!",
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
    description: "Venciste al Guardián Abisal dominando los golpes sincopados en el '&'.",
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
    description: "Derrotaste al Rey Blaze con semicorcheas y galopas. ¡Desbloquea Baquetas de Diamante!",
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
    description: "Conquistaste los 3 carriles Guitar Hero del Dragón del Groove. ¡Baquetas Netherite!",
    worldId: 4,
    stickTierUnlock: "netherite",
  },
  {
    id: "trophy-perfect-star",
    title: "Encantamiento Perfecto",
    description: "Lograste 3 estrellas doradas perfectas en una pista.",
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
// LECTURAS AUDITADAS PEDAGÓGICAMENTE: PROGRESIÓN FLUIDA EN LOS 4 MUNDOS
// ============================================================================
export const RHYTHM_WORLDS: WorldDefinition[] = [
  // --------------------------------------------------------------------------
  // MUNDO 1: BOSQUE DEL PULSO (Negras, Silencios de Negra y Pares de Corcheas)
  // --------------------------------------------------------------------------
  {
    id: 1,
    name: "Mundo 1 · Bosque del Pulso",
    shortName: "1 · Bosque",
    subtitle: "Negras (♩), Silencios TNT (𝄽) y Corcheas (♫)",
    mapImage: "/images/game/world1-forest.jpg",
    arenaImage: "/images/game/world1-forest.jpg",
    borderHex: "#22c55e",
    accentHex: "#4ade80",
    requiredStars: 0,
    bossKind: "golem",
    stages: [
      {
        id: "1-1",
        worldId: 1,
        stageNum: 1,
        code: "1-1",
        title: "Pista del Pulso y TNT",
        subtitle: "1 Carril Guitar Hero: Toca las negras (♩) y NO toques en los silencios TNT (𝄽)",
        mode: "FIGURE_MINE",
        mapPos: { xPct: 17, yPct: 50 },
        rewardCoins: 45,
        rewardXp: 90,
        unlocksTrophyId: "trophy-first-beat",
        actionConfig: {
          bpm: 70,
          backingHihat: true,
          backingKick: true,
          enemyKind: "slime",
          enemyName: "Slime del Bosque",
          senseiTip:
            "Arriba tienes los 4 compases en cinta continua (nunca cambia de golpe). Toca las gemas doradas al llegar abajo y deja pasar sin tocar las minas TNT de silencio (𝄽).",
          bars: [
            { snare: p16([0, 4, 8, 12]) }, // 1 2 3 4
            { snare: p16([0, 4, 12]), tntRests: [8] }, // 1 2 (𝄽) 4
            { snare: p16([0, 8, 12]), tntRests: [4] }, // 1 (𝄽) 3 4
            { snare: p16([0, 4, 8, 10]), tntRests: [12] }, // 1 2 3& (𝄽)
          ],
        },
      },
      {
        id: "1-2",
        worldId: 1,
        stageNum: 2,
        code: "1-2",
        title: "Duelo de Eco: El Slime",
        subtitle: "Escucha el compás del Slime y repítelo con TAP en el compás siguiente",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 42, yPct: 48 },
        rewardCoins: 55,
        rewardXp: 110,
        echoConfig: {
          bpm: 72,
          enemyKind: "slime",
          enemyName: "Slime Rítmico",
          senseiTip:
            "Escucha los 4 tiempos del Slime mirando encenderse las lámparas 1-2-3-4. ¡Apenas termine, entra tú al tiro y devuélvele el mismo ritmo!",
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
        title: "Guitar Hero: Bombo y Caja",
        subtitle: "2 Carriles: Azul = Bombo (1 y 3) · Ámbar = Caja (2 y 4) con corcheas",
        mode: "VOXEL_COMBAT",
        mapPos: { xPct: 62, yPct: 69 },
        rewardCoins: 70,
        rewardXp: 130,
        actionConfig: {
          bpm: 72,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "slime",
          enemyName: "Doble Slime",
          senseiTip:
            "¡Tu primer groove real estilo Guitar Hero! Carril Azul (Izquierda / F) = Bombo. Carril Ámbar (Derecha / J) = Caja.",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12]) }, // 1 2 3 4 básico
            { kick: p16([0, 2, 8]), snare: p16([4, 12]) }, // 1& 2 3 4
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) }, // 1 2 3& 4
            { kick: p16([0, 8]), snare: p16([4, 12, 14]) }, // 1 2 3 4&
          ],
        },
      },
      {
        id: "1-4",
        worldId: 1,
        stageNum: 4,
        code: "1-4",
        title: "Jefe: Golem de Redstone",
        subtitle: "2 Carriles Guitar Hero: Grooves en corcheas + pausas TNT del Golem",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 77, yPct: 44 },
        rewardCoins: 130,
        rewardXp: 210,
        unlocksTrophyId: "trophy-world-1",
        actionConfig: {
          bpm: 76,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "golem",
          enemyName: "Golem de Redstone",
          senseiTip:
            "Revisa la cinta arriba antes de partir: en los compases 2 y 3 el Golem deja un silencio TNT en el tiempo 3. ¡Frena tus manos ahí!",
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
  // MUNDO 2: BAHÍA CONTRATIEMPO (Silencio de Corchea a Tierra + Golpe en '&')
  // --------------------------------------------------------------------------
  {
    id: 2,
    name: "Mundo 2 · Bahía Contratiempo",
    shortName: "2 · Océano",
    subtitle: "Silencios de corchea (𝄾) y golpes sincopados en el '&'",
    mapImage: "/images/game/world2-ocean.jpg",
    arenaImage: "/images/game/world2-ocean.jpg",
    borderHex: "#06b6d4",
    accentHex: "#22d3ee",
    requiredStars: 6,
    bossKind: "guardian",
    stages: [
      {
        id: "2-1",
        worldId: 2,
        stageNum: 1,
        code: "2-1",
        title: "El Secreto del '&'",
        subtitle: "1 Carril: Lee el silencio de corchea (𝄾) y golpea justo en el '&'",
        mode: "FIGURE_MINE",
        mapPos: { xPct: 18, yPct: 65 },
        rewardCoins: 65,
        rewardXp: 120,
        actionConfig: {
          bpm: 70,
          backingHihat: true,
          backingKick: true,
          enemyKind: "drowned",
          enemyName: "Centinela Coral",
          senseiTip:
            "Mira la partitura: cuando ves el ganchito de silencio de corchea (𝄾) al inicio de un pulso, dejas pasar el click y golpeas arriba en el '&'.",
          bars: [
            { snare: p16([0, 4, 10, 12]) }, // 1, 2, (& del 3), 4
            { snare: p16([0, 6, 8, 12]) }, // 1, (& del 2), 3, 4
            { snare: p16([0, 6, 10, 12]) }, // 1, (& del 2), (& del 3), 4
            { snare: p16([0, 2, 6, 12]), tntRests: [8] }, // 1&, (& del 2), TNT en 3, 4
          ],
        },
      },
      {
        id: "2-2",
        worldId: 2,
        stageNum: 2,
        code: "2-2",
        title: "Duelo de Eco Abisal",
        subtitle: "Escucha los contratiempos del Centinela y repítelos de oído",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 40, yPct: 48 },
        rewardCoins: 75,
        rewardXp: 135,
        echoConfig: {
          bpm: 72,
          enemyKind: "drowned",
          enemyName: "Centinela Coral",
          senseiTip:
            "Apóyate en los 4 destellos del pulso para sentir qué nota cae a tierra y cuál entra en el '&'.",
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
        title: "Bombo en Contratiempo",
        subtitle: "2 Carriles Guitar Hero: Caja firme en 2 y 4 mientras el Bombo entra en '&'",
        mode: "VOXEL_COMBAT",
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
            "Tal como en la Etapa 2 del curso: eliminamos el bombo a tierra en el tiempo 3 y lo metemos en el '&' del 2 o del 3.",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 8]), snare: p16([4, 12]) }, // & del 2 -> 3
            { kick: p16([0, 10]), snare: p16([4, 12]) }, // sin 3, entra en & del 3
            { kick: p16([0, 6, 10]), snare: p16([4, 12]) }, // & del 2 y & del 3
          ],
        },
      },
      {
        id: "2-4",
        worldId: 2,
        stageNum: 4,
        code: "2-4",
        title: "Jefe: Guardián Abisal",
        subtitle: "Domina grooves sincopados de 2 carriles y esquiva las minas TNT",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 77, yPct: 47 },
        rewardCoins: 160,
        rewardXp: 250,
        unlocksTrophyId: "trophy-world-2",
        actionConfig: {
          bpm: 76,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "guardian",
          enemyName: "Guardián Abisal",
          senseiTip:
            "¡Jefe del Océano! Mantén tu mano derecha clavada en 2 y 4 mientras tu pulgar izquierdo baila en los '&' del bombo.",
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
  // MUNDO 3: VOLCÁN SEMICORCHEA (Cuartinas 1 e & a y Galopas 1 & a / 1 e &)
  // --------------------------------------------------------------------------
  {
    id: 3,
    name: "Mundo 3 · Volcán Semicorchea",
    shortName: "3 · Volcán",
    subtitle: "Cuartinas (1 e & a), Galopas (1 & a) y Fills a velocidad cómoda",
    mapImage: "/images/game/world3-volcano.jpg",
    arenaImage: "/images/game/world3-volcano.jpg",
    borderHex: "#f97316",
    accentHex: "#fb923c",
    requiredStars: 14,
    bossKind: "blaze",
    stages: [
      {
        id: "3-1",
        worldId: 3,
        stageNum: 1,
        code: "3-1",
        title: "Forja de Cuartinas",
        subtitle: "Lee negras seguidas de 1 cuartina clara (4 e & a) por compás",
        mode: "FIGURE_MINE",
        mapPos: { xPct: 13, yPct: 48 },
        rewardCoins: 85,
        rewardXp: 155,
        actionConfig: {
          bpm: 64,
          backingHihat: true,
          backingKick: true,
          enemyKind: "magma",
          enemyName: "Cubo de Magma",
          senseiTip:
            "A 64 BPM tienes tiempo de sobra para leer la doble barra de las 4 semicorcheas ('4 e & a'). Alterna dos dedos sobre el botón para que suene parejito.",
          bars: [
            { snare: p16([0, 4, 8, 12, 13, 14, 15]) }, // 1, 2, 3, 4e&a
            { snare: p16([0, 4, 8, 9, 10, 11, 12]) }, // 1, 2, 3e&a, 4
            { snare: p16([0, 8, 12, 13, 14, 15]), tntRests: [4] }, // 1, TNT, 3, 4e&a
            { snare: p16([0, 4, 8, 10, 12, 13, 14, 15]) }, // 1, 2, 3&, 4e&a
          ],
        },
      },
      {
        id: "3-2",
        worldId: 3,
        stageNum: 2,
        code: "3-2",
        title: "Duelo de Fills en Lava",
        subtitle: "Escucha dónde cae la cuartina o galopa del Magma y devuélvesela",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 40, yPct: 50 },
        rewardCoins: 95,
        rewardXp: 170,
        echoConfig: {
          bpm: 64,
          enemyKind: "magma",
          enemyName: "Señor del Magma",
          senseiTip:
            "Escucha la diferencia entre 4 notas parejas ('4 e & a') y la Galopa de 3 notas ('3 & a').",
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
        title: "Galopas en el Puente",
        subtitle: "Domina la Galopa (1 & a) y la Galopa Inversa (1 e &) en Guitar Hero",
        mode: "VOXEL_COMBAT",
        mapPos: { xPct: 60, yPct: 69 },
        rewardCoins: 110,
        rewardXp: 190,
        actionConfig: {
          bpm: 66,
          backingHihat: true,
          backingKick: true,
          enemyKind: "magma",
          enemyName: "Horda Volcánica",
          senseiTip:
            "Fíjate en la media barra secundaria: a la derecha (♪♬) se lee '1 & a'; a la izquierda (♬♪) se lee '1 e &'.",
          bars: [
            { snare: p16([0, 2, 3, 4, 8, 10, 11, 12]) }, // 1&a 2 3&a 4
            { snare: p16([0, 1, 2, 4, 8, 9, 10, 12]) }, // 1e& 2 3e& 4
            { snare: p16([0, 2, 3, 4, 8, 12, 13, 14, 15]) }, // 1&a 2 3 4e&a
            { snare: p16([0, 1, 2, 4, 8, 10, 12, 13, 14, 15]) }, // 1e& 2 3& 4e&a
          ],
        },
      },
      {
        id: "3-4",
        worldId: 3,
        stageNum: 4,
        code: "3-4",
        title: "Jefe: Rey Blaze Cuartina",
        subtitle: "2 Carriles Guitar Hero: Grooves de Bombo/Caja rematando con Fills de semicorchea",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 79, yPct: 51 },
        rewardCoins: 200,
        rewardXp: 290,
        unlocksTrophyId: "trophy-world-3",
        actionConfig: {
          bpm: 68,
          twoPads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "blaze",
          enemyName: "Rey Blaze Cuartina",
          senseiTip:
            "¡Groove + Fill real! Lleva el ritmo con Bombo y Caja en los primeros tiempos y desata el fill en Caja al final del compás.",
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
  // MUNDO 4: CIUDADELA END GRETSCH (3 Carriles Guitar Hero Pro: Bombo + Caja + Tom)
  // --------------------------------------------------------------------------
  {
    id: 4,
    name: "Mundo 4 · Ciudadela End Gretsch",
    shortName: "4 · Ciudadela",
    subtitle: "3 Carriles Guitar Hero Pro: Bombo (Azul) · Caja (Ámbar) · Tom (Verde)",
    mapImage: "/images/game/world4-citadel.jpg",
    arenaImage: "/images/game/world4-citadel.jpg",
    borderHex: "#a855f7",
    accentHex: "#c084fc",
    requiredStars: 24,
    bossKind: "dragon",
    stages: [
      {
        id: "4-1",
        worldId: 4,
        stageNum: 1,
        code: "4-1",
        title: "Estreno de 3 Carriles",
        subtitle: "Azul = Bombo [F] · Ámbar = Caja [J] · Verde = Tom [K] en Fills limpios",
        mode: "FIGURE_MINE",
        mapPos: { xPct: 14, yPct: 63 },
        rewardCoins: 110,
        rewardXp: 190,
        actionConfig: {
          bpm: 68,
          threePads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "enderman",
          enemyName: "Espectro del Vacío",
          senseiTip:
            "¡Modo Rock Band / Guitar Hero Pro de 3 carriles! Toca el groove en Azul (Bombo) y Ámbar (Caja), y baja al carril Verde (Tom) en los fills.",
          bars: [
            { kick: p16([0, 8]), snare: p16([4, 12]) },
            { kick: p16([0]), snare: p16([4, 8, 10]), tom: p16([12, 14]) },
            { kick: p16([0, 8, 10]), snare: p16([4]), tntRests: [12] },
            { kick: p16([0]), snare: p16([4, 8, 9, 10, 11]), tom: p16([12, 14]) },
          ],
        },
      },
      {
        id: "4-2",
        worldId: 4,
        stageNum: 2,
        code: "4-2",
        title: "Eco del Vacío",
        subtitle: "Duelo auditivo de frases con galopas y síncopas",
        mode: "ECHO_DUEL",
        mapPos: { xPct: 34, yPct: 48 },
        rewardCoins: 120,
        rewardXp: 210,
        echoConfig: {
          bpm: 68,
          enemyKind: "enderman",
          enemyName: "Espectro Ender",
          senseiTip:
            "Escucha la frase completa del Espectro y cántala mentalmente antes de tocarla.",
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
        title: "Desplazamiento del Bombo",
        subtitle: "3 Carriles: Bombo en la 'a' del tiempo 2 + Fill de Caja a Tom",
        mode: "VOXEL_COMBAT",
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
            "En el compás 3 aparece el puntillo (2 . . a): tocas Caja en el 2 y el Bombo empuja justo en la 'a' antes del 3.",
          bars: [
            { kick: p16([0, 8, 10]), snare: p16([4, 12]) },
            { kick: p16([0, 6, 8]), snare: p16([4, 12]) },
            { kick: p16([0, 7, 8]), snare: p16([4, 12]) }, // 2..(a) -> 3!
            { kick: p16([0]), snare: p16([4, 8, 9, 10, 11]), tom: p16([12, 13, 14, 15]) },
          ],
        },
      },
      {
        id: "4-4",
        worldId: 4,
        stageNum: 4,
        code: "4-4",
        title: "Jefe Final: Dragón del Groove",
        subtitle: "El concierto supremo Guitar Hero en 3 carriles con tu batería Gretsch",
        mode: "BOSS_BATTLE",
        isBoss: true,
        mapPos: { xPct: 82, yPct: 40 },
        rewardCoins: 300,
        rewardXp: 400,
        unlocksTrophyId: "trophy-world-4",
        actionConfig: {
          bpm: 72,
          threePads: true,
          backingHihat: true,
          backingKick: false,
          enemyKind: "dragon",
          enemyName: "Dragón Ender del Groove",
          senseiTip:
            "¡Gran Final! Grooves desplazados en los primeros 3 compases y fill completo bajando de Caja a Tom en el compás 4.",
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
    stageBestScore: {},
    trophies: [],
    selectedKitId: "default-gretsch",
    selectedStickTier: "wood",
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

export function playArcadeSfx(
  type: "coin" | "correct" | "wrong" | "explosion" | "star" | "victory" | "combo" | "step"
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

/** Reproduce todos los compases de una etapa para escuchar la lectura antes de jugar */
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
