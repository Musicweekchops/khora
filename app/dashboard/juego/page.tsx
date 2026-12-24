"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useAuth } from "@/lib/context/AuthContext"
import {
  AVAILABLE_KITS,
  RHYTHM_WORLDS,
  STICK_TIERS,
  TROPHIES,
  getDefaultProgress,
  getPlayerRank,
  getTotalStars,
  isStageUnlocked,
  isWorldUnlocked,
  loadPlayerProgress,
  playArcadeSfx,
  savePlayerProgress,
  type PlayerProgress,
  type StageDefinition,
  type TrophyDefinition,
  type WorldDefinition,
} from "@/lib/rhythmGameData"
import {
  RhythmTapStage,
  type TapStageResult,
} from "@/components/rhythm-game/RhythmTapStage"
import { VoxelEchoDuelStage } from "@/components/rhythm-game/VoxelEchoDuelStage"
import { VoxelEarQuestStage } from "@/components/rhythm-game/VoxelEarQuestStage"
import {
  PixelEmerald,
  PixelStar,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
} from "@/components/rhythm-game/VoxelPixelArt"
import { toast } from "sonner"

const MAX_STARS_TOTAL = RHYTHM_WORLDS.reduce(
  (acc, w) => acc + w.stages.length * 3,
  0
)

function getModeDetailBadge(stage: StageDefinition): string {
  if (stage.mode === "EAR_QUEST") return "🎧 Elige la Partitura"
  if (stage.mode === "ECHO_DUEL") return "🦜 Escucha y Repite"
  const lanes = stage.actionConfig?.threePads
    ? "3 Carriles"
    : stage.actionConfig?.twoPads
      ? "2 Carriles"
      : "1 Carril"
  if (stage.isBoss) return `👑 Oído + Guitar Hero (${lanes})`
  return `🎸 Guitar Hero (${lanes})`
}

interface StageOutcome {
  passed: boolean
  starsEarned: 0 | 1 | 2 | 3
  accuracyPct: number
  score: number
  maxCombo: number
  coinsAwarded: number
  xpAwarded: number
  newTrophies: TrophyDefinition[]
  unlockedNextWorld: WorldDefinition | null
}

export default function RhythmQuestPage() {
  const { profile } = useAuth()
  const userId = profile?.id

  const [progress, setProgress] = useState<PlayerProgress>(getDefaultProgress)
  const [selectedWorldId, setSelectedWorldId] = useState<number>(1)
  const [selectedStageId, setSelectedStageId] = useState<string>("1-1")
  const [playingStage, setPlayingStage] = useState<StageDefinition | null>(null)
  const [bossPhase, setBossPhase] = useState<"ear_shield" | "guitar_hero">("ear_shield")

  const [outcome, setOutcome] = useState<StageOutcome | null>(null)
  const [showInventory, setShowInventory] = useState(false)
  const [showCalibration, setShowCalibration] = useState(false)

  useEffect(() => {
    const loaded = loadPlayerProgress(userId)
    const today = new Date().toISOString().slice(0, 10)
    if (loaded.lastPlayedDate && loaded.lastPlayedDate !== today) {
      const prev = new Date(loaded.lastPlayedDate + "T00:00:00")
      const curr = new Date(today + "T00:00:00")
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000)
      if (diffDays === 1) loaded.streakDays = (loaded.streakDays || 1) + 1
      else if (diffDays > 1) loaded.streakDays = 1
    }
    setProgress(loaded)

    for (const w of RHYTHM_WORLDS) {
      for (const st of w.stages) {
        if (isStageUnlocked(st, loaded) && !(loaded.stageStars[st.id] >= 1)) {
          setSelectedWorldId(w.id)
          setSelectedStageId(st.id)
          return
        }
      }
    }
  }, [userId])

  const totalStars = useMemo(() => getTotalStars(progress), [progress])
  const rank = useMemo(() => getPlayerRank(progress.xp), [progress.xp])

  const currentWorld = useMemo(
    () =>
      RHYTHM_WORLDS.find((w) => w.id === selectedWorldId) || RHYTHM_WORLDS[0],
    [selectedWorldId]
  )

  const selectedStage = useMemo(
    () =>
      currentWorld.stages.find((s) => s.id === selectedStageId) ||
      currentWorld.stages[0],
    [currentWorld, selectedStageId]
  )

  const selectedKit = useMemo(
    () =>
      AVAILABLE_KITS.find((k) => k.id === progress.selectedKitId) ||
      AVAILABLE_KITS[0],
    [progress.selectedKitId]
  )

  // Próxima etapa recomendada en toda la aventura para señalar "¡AQUÍ!"
  const nextActiveGoalId = useMemo(() => {
    for (const w of RHYTHM_WORLDS) {
      for (const st of w.stages) {
        if (isStageUnlocked(st, progress) && !(progress.stageStars[st.id] >= 1)) {
          return st.id
        }
      }
    }
    return null
  }, [progress])

  function persistProgress(updater: (prev: PlayerProgress) => PlayerProgress) {
    setProgress((prev) => {
      const next = updater(prev)
      savePlayerProgress(next, userId)
      return next
    })
  }

  function enterStage(stage: StageDefinition) {
    setOutcome(null)
    setBossPhase(stage.mode === "BOSS_BATTLE" && stage.earConfig ? "ear_shield" : "guitar_hero")
    setPlayingStage(stage)
  }

  function handleSelectWorldTab(world: WorldDefinition) {
    const unlocked = isWorldUnlocked(world, progress)
    if (!unlocked) {
      playArcadeSfx("wrong")
      toast.info(
        `Derrota primero al Jefe ${world.id - 1}-4 para abrir el Portal al ${world.shortName}.`
      )
      return
    }
    playArcadeSfx("portal")
    setSelectedWorldId(world.id)
    // Seleccionar la primera etapa pendiente de ese mundo o la primera
    const pending = world.stages.find((s) => !(progress.stageStars[s.id] >= 1))
    setSelectedStageId((pending || world.stages[0]).id)
  }

  function handleMapNodeClick(stage: StageDefinition) {
    const unlocked = isStageUnlocked(stage, progress)
    if (!unlocked) {
      playArcadeSfx("wrong")
      toast.info(
        `Supera primero el Paso ${stage.stageNum - 1} (${stage.worldId}-${stage.stageNum - 1}) para avanzar por este sendero.`
      )
      return
    }
    if (selectedStageId === stage.id) {
      enterStage(stage)
      return
    }
    playArcadeSfx("step")
    setSelectedStageId(stage.id)
  }

  function handleStageFinish(res: TapStageResult) {
    if (!playingStage) return
    const stage = playingStage

    // Si es la Fase 1 (Escudo Auditivo) del Jefe y la pasó -> pasa directo a Guitar Hero
    if (
      stage.mode === "BOSS_BATTLE" &&
      bossPhase === "ear_shield" &&
      res.passed &&
      stage.actionConfig
    ) {
      playArcadeSfx("star")
      setBossPhase("guitar_hero")
      return
    }

    if (!res.passed) {
      setOutcome({
        passed: false,
        starsEarned: 0,
        accuracyPct: res.accuracyPct,
        score: res.score,
        maxCombo: res.maxCombo,
        coinsAwarded: 0,
        xpAwarded: 15,
        newTrophies: [],
        unlockedNextWorld: null,
      })
      persistProgress((prev) => ({
        ...prev,
        xp: prev.xp + 15,
        lastPlayedDate: new Date().toISOString().slice(0, 10),
      }))
      return
    }

    const prevStars = progress.stageStars[stage.id] || 0
    const isFirstClear = prevStars === 0
    const factor =
      res.starsEarned === 3 ? 1.25 : res.starsEarned === 2 ? 1 : 0.85
    const coinsAwarded = isFirstClear
      ? Math.round(stage.rewardCoins * factor)
      : Math.round(stage.rewardCoins * 0.25)
    const xpAwarded = isFirstClear
      ? Math.round(stage.rewardXp * factor)
      : Math.round(stage.rewardXp * 0.35)

    const unlockedTrophies: TrophyDefinition[] = []
    const nextTrophyIds = new Set(progress.trophies)
    let autoEquipStick: PlayerProgress["selectedStickTier"] | null = null

    if (stage.unlocksTrophyId && !nextTrophyIds.has(stage.unlocksTrophyId)) {
      nextTrophyIds.add(stage.unlocksTrophyId)
      const def = TROPHIES.find((t) => t.id === stage.unlocksTrophyId)
      if (def) {
        unlockedTrophies.push(def)
        if (def.stickTierUnlock) autoEquipStick = def.stickTierUnlock
      }
    }

    if (res.starsEarned === 3 && !nextTrophyIds.has("trophy-perfect-star")) {
      nextTrophyIds.add("trophy-perfect-star")
      const def = TROPHIES.find((t) => t.id === "trophy-perfect-star")
      if (def) unlockedTrophies.push(def)
    }

    // ¿Acaba de desbloquear el siguiente Mundo al derrotar al Jefe X-4?
    const unlockedNextWorld =
      stage.isBoss && stage.worldId < RHYTHM_WORLDS.length
        ? RHYTHM_WORLDS.find((w) => w.id === stage.worldId + 1) || null
        : null

    const today = new Date().toISOString().slice(0, 10)
    persistProgress((prev) => ({
      ...prev,
      xp: prev.xp + xpAwarded,
      coins: prev.coins + coinsAwarded,
      lastPlayedDate: today,
      selectedStickTier: autoEquipStick || prev.selectedStickTier,
      stageStars: {
        ...prev.stageStars,
        [stage.id]: Math.max(prev.stageStars[stage.id] || 0, res.starsEarned),
      },
      stageBestScore: {
        ...prev.stageBestScore,
        [stage.id]: Math.max(prev.stageBestScore[stage.id] || 0, res.score),
      },
      trophies: Array.from(nextTrophyIds),
    }))

    window.setTimeout(() => {
      if (unlockedNextWorld) playArcadeSfx("portal")
      else playArcadeSfx("coin")
    }, 380)

    setOutcome({
      passed: true,
      starsEarned: res.starsEarned,
      accuracyPct: res.accuracyPct,
      score: res.score,
      maxCombo: res.maxCombo,
      coinsAwarded,
      xpAwarded,
      newTrophies: unlockedTrophies,
      unlockedNextWorld,
    })
  }

  function getNextStageInSameWorld(stage: StageDefinition): StageDefinition | null {
    const w = RHYTHM_WORLDS.find((x) => x.id === stage.worldId)
    if (!w) return null
    return w.stages.find((s) => s.stageNum === stage.stageNum + 1) || null
  }

  // ==========================================================================
  // PANTALLA DE JUEGO DE UNA ETAPA ACTIVA
  // ==========================================================================
  if (playingStage) {
    const stageWorld =
      RHYTHM_WORLDS.find((w) => w.id === playingStage.worldId) ||
      RHYTHM_WORLDS[0]
    const nextInSameWorld = getNextStageInSameWorld(playingStage)

    return (
      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-3 pb-28 space-y-4 font-mono">
        {/* Barra superior con ubicación exacta (Mundo -> Paso X de 4) */}
        <div className="bg-[#27272a] border-4 border-black shadow-[inset_2px_2px_0_#52525b,inset_-2px_-2px_0_#09090b] px-3.5 py-2.5 text-white flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setPlayingStage(null)
              setOutcome(null)
            }}
            className="px-3 py-1.5 bg-[#3f3f46] hover:bg-[#52525b] border-2 border-black text-xs font-black uppercase cursor-pointer"
          >
            ◀ Volver al Mapa
          </button>

          <div className="text-right min-w-0">
            <div className="text-[10px] font-black uppercase text-amber-300">
              {stageWorld.shortName} · {playingStage.stepLabel} (de 4)
            </div>
            <h1 className="text-xs sm:text-sm font-black truncate">
              {playingStage.title}
            </h1>
          </div>
        </div>

        {/* COFRE DE VICTORIA / TRANSICIÓN DE MUNDO */}
        {outcome ? (
          <div className="bg-[#18181b] border-4 border-black shadow-[inset_3px_3px_0_#3f3f46,inset_-3px_-3px_0_#09090b,0_6px_0_#000] p-6 text-white text-center space-y-5">
            <div className="flex items-center justify-center gap-3">
              {[1, 2, 3].map((n) => (
                <PixelStar
                  key={n}
                  filled={outcome.starsEarned >= n}
                  size={44}
                />
              ))}
            </div>

            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-black uppercase text-amber-300">
                {outcome.passed
                  ? outcome.unlockedNextWorld
                    ? `¡JEFE DERROTADO · PORTAL ABIERTO!`
                    : `¡${playingStage.stepLabel.toUpperCase()} SUPERADO!`
                  : "¡INTÉNTALO UNA VEZ MÁS!"}
              </h2>
              <p className="text-xs text-zinc-300">
                {outcome.passed
                  ? `Precisión: ${outcome.accuracyPct}% · Puntaje: ${outcome.score}`
                  : "Respira con el pulso 1-2-3-4 (o prueba el botón 🐢 Lento)."}
              </p>
            </div>

            {/* Banner especial cuando se desbloquea el siguiente Mundo */}
            {outcome.unlockedNextWorld && (
              <div className="bg-violet-950 border-4 border-fuchsia-400 p-4 max-w-md mx-auto space-y-1 shadow-[0_0_20px_rgba(217,70,239,0.3)]">
                <div className="text-xs font-black uppercase text-fuchsia-300">
                  🌀 ¡NUEVO MUNDO DESBLOQUEADO!
                </div>
                <p className="text-base font-black text-white">
                  {outcome.unlockedNextWorld.name}
                </p>
                <p className="text-xs text-violet-200">
                  {outcome.unlockedNextWorld.subtitle}
                </p>
              </div>
            )}

            {/* Botín */}
            <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
              <div className="bg-[#27272a] border-2 border-black p-3">
                <div className="text-[10px] font-black text-emerald-400 uppercase">
                  Esmeraldas
                </div>
                <div className="text-lg font-black flex items-center justify-center gap-1.5 mt-0.5">
                  <PixelEmerald size={18} />
                  <span>+{outcome.coinsAwarded}</span>
                </div>
              </div>
              <div className="bg-[#27272a] border-2 border-black p-3">
                <div className="text-[10px] font-black text-lime-400 uppercase">
                  Orbes XP
                </div>
                <div className="text-lg font-black text-lime-300 mt-0.5">
                  +{outcome.xpAwarded} XP
                </div>
              </div>
            </div>

            {outcome.newTrophies.length > 0 && (
              <div className="bg-[#422006] border-4 border-amber-400 p-4 max-w-md mx-auto text-left flex items-center gap-3.5">
                <VoxelHeroSprite
                  state="fever"
                  stickTier={progress.selectedStickTier}
                  scale={3}
                />
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[10px] font-black uppercase text-amber-300">
                    ¡PREMIO DESBLOQUEADO!
                  </span>
                  <p className="text-sm font-black text-white">
                    {outcome.newTrophies[0].title}
                  </p>
                  <p className="text-xs text-amber-100">
                    {outcome.newTrophies[0].description}
                  </p>
                </div>
              </div>
            )}

            {/* Botones claros de continuación (mismo mundo o cruce de portal al siguiente mundo) */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => enterStage(playingStage)}
                className="w-full sm:w-auto min-h-12 px-5 py-2.5 bg-[#3f3f46] hover:bg-[#52525b] border-2 border-black text-xs font-black uppercase cursor-pointer"
              >
                ↻ Repetir etapa
              </button>

              {outcome.passed && outcome.unlockedNextWorld ? (
                <button
                  type="button"
                  onClick={() => {
                    const nw = outcome.unlockedNextWorld!
                    playArcadeSfx("portal")
                    setPlayingStage(null)
                    setOutcome(null)
                    setSelectedWorldId(nw.id)
                    setSelectedStageId(nw.stages[0].id)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-2.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black border-2 border-black shadow-[inset_2px_2px_0_#f5d0fe] text-xs font-black uppercase cursor-pointer"
                >
                  🌀 Viajar al {outcome.unlockedNextWorld.shortName} ▶
                </button>
              ) : outcome.passed && nextInSameWorld ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedStageId(nextInSameWorld.id)
                    enterStage(nextInSameWorld)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-2.5 bg-[#22c55e] hover:bg-[#16a34a] text-black border-2 border-black shadow-[inset_2px_2px_0_#86efac] text-xs font-black uppercase cursor-pointer"
                >
                  Ir a {nextInSameWorld.stepLabel} ({nextInSameWorld.code}) ▶
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPlayingStage(null)
                    setOutcome(null)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black text-xs font-black uppercase cursor-pointer"
                >
                  Volver al Mapa
                </button>
              )}
            </div>
          </div>
        ) : (playingStage.mode === "EAR_QUEST" ||
            (playingStage.mode === "BOSS_BATTLE" && bossPhase === "ear_shield")) &&
          playingStage.earConfig ? (
          <VoxelEarQuestStage
            arenaImage={stageWorld.arenaImage}
            enemyName={playingStage.earConfig.enemyName}
            enemyKind={playingStage.earConfig.enemyKind}
            senseiTip={playingStage.earConfig.senseiTip}
            questions={playingStage.earConfig.questions}
            stickTier={progress.selectedStickTier}
            isBossShieldPhase={playingStage.mode === "BOSS_BATTLE"}
            onFinish={handleStageFinish}
          />
        ) : playingStage.mode === "ECHO_DUEL" && playingStage.echoConfig ? (
          <VoxelEchoDuelStage
            arenaImage={stageWorld.arenaImage}
            config={playingStage.echoConfig}
            rightPiece={selectedKit.rightPiece}
            stickTier={progress.selectedStickTier}
            latencyOffsetMs={progress.latencyOffsetMs}
            onFinish={handleStageFinish}
          />
        ) : playingStage.actionConfig ? (
          <RhythmTapStage
            mode={playingStage.mode}
            isBoss={playingStage.isBoss}
            arenaImage={stageWorld.arenaImage}
            config={playingStage.actionConfig}
            rightPiece={selectedKit.rightPiece}
            leftPiece={selectedKit.leftPiece}
            stickTier={progress.selectedStickTier}
            latencyOffsetMs={progress.latencyOffsetMs}
            onFinish={handleStageFinish}
          />
        ) : null}
      </div>
    )
  }

  // ==========================================================================
  // MAPA DE MUNDOS VOXEL CON RUTA CONECTADA 1 -> 2 -> 3 -> 4 Y PORTALES
  // ==========================================================================
  const worldUnlocked = isWorldUnlocked(currentWorld, progress)
  const stageUnlocked = isStageUnlocked(selectedStage, progress)
  const bossStageOfCurrentWorld = currentWorld.stages[3]
  const currentWorldBossBeaten =
    (progress.stageStars[bossStageOfCurrentWorld?.id] || 0) >= 1
  const nextWorldAfterCurrent = RHYTHM_WORLDS.find(
    (w) => w.id === currentWorld.id + 1
  )

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-28 space-y-4 font-mono">
      {/* Barra superior: Switch Drum Studio <-> KhoraCraft + Inventario + Audio */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center bg-[#18181b] border-2 border-black p-1 text-xs font-black">
          <Link
            href="/dashboard/practica"
            className="px-3 py-1.5 text-zinc-400 hover:text-white transition-colors"
          >
            🎛️ Drum Studio
          </Link>
          <span className="px-3 py-1.5 bg-[#22c55e] text-black border border-black">
            ⛏️ KhoraCraft Rítmico
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInventory(true)}
            className="min-h-10 px-3.5 py-1.5 bg-[#854d0e] hover:bg-[#a16207] text-amber-100 border-2 border-black shadow-[inset_2px_2px_0_#ca8a04] text-xs font-black uppercase cursor-pointer"
          >
            🎒 Inventario ({progress.trophies.length}/{TROPHIES.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            aria-label="Calibrar audio Bluetooth"
            className="min-h-10 px-3 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-zinc-200 border-2 border-black text-xs font-black uppercase cursor-pointer"
          >
            ⚙️ Audio
          </button>
        </div>
      </div>

      {/* HOTBAR HUD DEL JUGADOR */}
      <section className="bg-[#18181b] border-4 border-black shadow-[inset_3px_3px_0_#3f3f46,inset_-3px_-3px_0_#09090b,0_5px_0_#000] p-4 text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="bg-[#27272a] border-2 border-black p-1.5 flex-shrink-0">
              <VoxelHeroSprite
                state="idle"
                stickTier={progress.selectedStickTier}
                scale={2.6}
              />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-lime-400 text-black border border-black text-[11px] font-black">
                  LV.{rank.level}
                </span>
                <span className="text-sm sm:text-base font-black uppercase tracking-tight truncate">
                  {rank.title}
                </span>
              </div>
              <div className="w-52 sm:w-64 h-3 bg-black border-2 border-zinc-600 p-0.5">
                <div
                  className="h-full bg-lime-400 transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((rank.currentLevelXp / rank.nextLevelXp) * 100)
                    )}%`,
                  }}
                />
              </div>
              <div className="text-[10px] text-zinc-400 font-bold">
                XP {rank.currentLevelXp}/{rank.nextLevelXp} ·{" "}
                {
                  STICK_TIERS.find((s) => s.id === progress.selectedStickTier)
                    ?.label
                }
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="bg-[#27272a] border-2 border-black px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-amber-300">
                <PixelStar filled size={16} />
                <span>
                  {totalStars}/{MAX_STARS_TOTAL}
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Estrellas
              </div>
            </div>
            <div className="bg-[#27272a] border-2 border-black px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-emerald-400">
                <PixelEmerald size={16} />
                <span>{progress.coins}</span>
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Esmeraldas
              </div>
            </div>
            <div className="bg-[#27272a] border-2 border-black px-3 py-2 text-center">
              <div className="text-sm sm:text-base font-black text-orange-400">
                🔥 {progress.streakDays}D
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Racha
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* RUTA LINEAL CLARA DE LOS 4 MUNDOS (Mundo 1 -> Mundo 2 -> Mundo 3 -> Mundo 4) */}
      <section className="bg-[#18181b] border-4 border-black p-3 space-y-2 text-white">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-black uppercase text-zinc-400 px-1">
          <span>🗺️ RUTA DE MUNDOS (VENCE AL JEFE 4 DE CADA MUNDO PARA PASAR AL SIGUIENTE)</span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
          {RHYTHM_WORLDS.map((w) => {
            const unlocked = isWorldUnlocked(w, progress)
            const active = w.id === currentWorld.id
            const bossDone = (progress.stageStars[`${w.id}-4`] || 0) >= 1
            const completedCount = w.stages.filter(
              (s) => (progress.stageStars[s.id] || 0) >= 1
            ).length

            return (
              <button
                key={w.id}
                type="button"
                onClick={() => handleSelectWorldTab(w)}
                className={`min-h-14 px-3 py-2 border-4 border-black text-left transition-transform cursor-pointer ${
                  active
                    ? "bg-amber-400 text-black -translate-y-0.5 shadow-[inset_2px_2px_0_#fef08a,0_3px_0_#000]"
                    : unlocked
                      ? "bg-[#27272a] hover:bg-[#3f3f46] text-white"
                      : "bg-zinc-900 text-zinc-500"
                }`}
              >
                <div className="flex items-center justify-between gap-1 text-xs font-black uppercase">
                  <span className="truncate">{w.shortName}</span>
                  <span>
                    {!unlocked ? "🔒" : bossDone ? "✅" : "📍"}
                  </span>
                </div>
                <div
                  className={`text-[10px] font-bold mt-0.5 ${
                    active ? "text-zinc-900" : "text-zinc-400"
                  }`}
                >
                  {unlocked
                    ? `${completedCount}/4 etapas listas`
                    : `Vence al Jefe ${w.id - 1}-4`}
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* MAPA VOXEL CON CAMINO CONECTADO PASO 1 -> PASO 2 -> PASO 3 -> PASO 4 -> PORTAL */}
      <section className="bg-[#18181b] border-4 border-black shadow-[0_7px_0_#000] overflow-hidden">
        <div className="px-4 py-2.5 bg-[#09090b] border-b-4 border-black flex flex-wrap items-center justify-between gap-2 text-white">
          <div>
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-300">
              {currentWorld.name}
            </h2>
            <p className="text-xs text-zinc-300">{currentWorld.subtitle}</p>
          </div>
          <div className="text-[11px] font-black text-emerald-400 uppercase">
            1. Oído ➔ 2. Eco ➔ 3. Guitar Hero ➔ 4. Jefe
          </div>
        </div>

        <div
          className="relative w-full aspect-[16/10] sm:aspect-video bg-zinc-950 overflow-hidden select-none"
          style={{
            backgroundImage: `url(${currentWorld.mapImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            imageRendering: "pixelated",
          }}
        >
          {!worldUnlocked && (
            <div className="absolute inset-0 bg-black/55 z-10 pointer-events-none" />
          )}

          {/* SENDERO DORADO PUNTEADO CONECTANDO EN ORDEN LAS 4 ETAPAS SOBRE EL MAPA */}
          <svg
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            className="absolute inset-0 w-full h-full z-10 pointer-events-none"
          >
            {currentWorld.stages.slice(0, -1).map((st, idx) => {
              const nxt = currentWorld.stages[idx + 1]
              const pathActive = (progress.stageStars[st.id] || 0) >= 1
              return (
                <g key={`path-${st.id}`}>
                  <line
                    x1={st.mapPos.xPct}
                    y1={st.mapPos.yPct}
                    x2={nxt.mapPos.xPct}
                    y2={nxt.mapPos.yPct}
                    stroke="#000000"
                    strokeWidth={1.6}
                  />
                  <line
                    x1={st.mapPos.xPct}
                    y1={st.mapPos.yPct}
                    x2={nxt.mapPos.xPct}
                    y2={nxt.mapPos.yPct}
                    stroke={pathActive ? "#4ade80" : "#facc15"}
                    strokeWidth={0.9}
                    strokeDasharray="2.2 1.8"
                  />
                </g>
              )
            })}
          </svg>

          {/* 4 Nodos Numerados Paso 1 -> Paso 4 */}
          {currentWorld.stages.map((st) => {
            const unlocked = isStageUnlocked(st, progress)
            const stars = progress.stageStars[st.id] || 0
            const isSelected = selectedStage.id === st.id
            const isNextHere = nextActiveGoalId === st.id

            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleMapNodeClick(st)}
                style={{
                  left: `${st.mapPos.xPct}%`,
                  top: `${st.mapPos.yPct}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center cursor-pointer transition-transform ${
                  isSelected ? "scale-110 z-30" : "hover:scale-105"
                }`}
              >
                {isNextHere && (
                  <span className="mb-1 px-2 py-0.5 bg-lime-400 text-black border-2 border-black text-[9px] font-black uppercase shadow animate-bounce">
                    ¡SIGUE AQUÍ!
                  </span>
                )}

                {st.isBoss && (
                  <div className="mb-1 pointer-events-none">
                    <VoxelEnemySprite kind={currentWorld.bossKind} scale={2.4} />
                  </div>
                )}

                <div
                  className={`min-w-[68px] min-h-[46px] px-2 py-1 border-3 border-black flex flex-col items-center justify-center font-black shadow-[0_4px_0_#000] ${
                    !unlocked
                      ? "bg-zinc-800/95 text-zinc-400"
                      : st.isBoss
                        ? "bg-rose-600 text-white"
                        : isSelected
                          ? "bg-amber-400 text-black"
                          : stars > 0
                            ? "bg-emerald-600 text-white"
                            : "bg-violet-600 text-white"
                  }`}
                >
                  <span className="text-[10px] leading-tight whitespace-nowrap">
                    {!unlocked ? `🔒 ${st.code}` : st.stepLabel}
                  </span>
                  <div className="flex items-center gap-0.5 mt-0.5">
                    {[1, 2, 3].map((n) => (
                      <span
                        key={n}
                        className={`text-[10px] leading-none ${
                          stars >= n ? "text-yellow-300" : "text-black/40"
                        }`}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            )
          })}

          {/* PORTAL VISIBLE AL SIGUIENTE MUNDO APENAS DERROTAS AL JEFE X-4 */}
          {currentWorldBossBeaten && nextWorldAfterCurrent && (
            <button
              type="button"
              onClick={() => handleSelectWorldTab(nextWorldAfterCurrent)}
              style={{ left: "90%", top: "24%" }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-30 px-3 py-2 bg-fuchsia-500 hover:bg-fuchsia-400 text-black border-4 border-black shadow-[0_0_18px_#e879f9,0_4px_0_#000] font-black text-xs uppercase animate-pulse cursor-pointer"
            >
              🌀 Ir a {nextWorldAfterCurrent.shortName} ▶
            </button>
          )}

          {/* AVATAR DEL JUGADOR SOBRE LA PLATAFORMA SELECCIONADA */}
          {worldUnlocked && (
            <div
              className="absolute z-30 pointer-events-none transition-all duration-500 ease-out"
              style={{
                left: `${selectedStage.mapPos.xPct}%`,
                top: `${Math.max(14, selectedStage.mapPos.yPct - 14)}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <VoxelHeroSprite
                state="idle"
                stickTier={progress.selectedStickTier}
                scale={2.9}
              />
            </div>
          )}
        </div>

        {/* PANEL CLARO DE LA ETAPA SELECCIONADA */}
        <div className="p-4 bg-[#27272a] border-t-4 border-black text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0 hidden sm:block">
              <SenseiArnaldoPixelAvatar size={46} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 bg-amber-400 text-black border border-black text-[11px] font-black uppercase">
                  {selectedStage.stepLabel} (Etapa {selectedStage.code})
                </span>
                <span className="px-2 py-0.5 bg-violet-950 border border-violet-400 text-[11px] font-black text-violet-200 uppercase">
                  {getModeDetailBadge(selectedStage)}
                </span>
                <span className="text-[11px] font-black text-emerald-400">
                  +{selectedStage.rewardCoins} 💎
                </span>
              </div>
              <h3 className="text-base font-black text-white">
                {selectedStage.title}
              </h3>
              <p className="text-xs text-zinc-300 text-pretty">
                {selectedStage.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!stageUnlocked}
            onClick={() => {
              if (!stageUnlocked) return
              enterStage(selectedStage)
            }}
            className={`w-full sm:w-auto min-h-14 px-6 py-3 border-4 border-black font-black text-sm uppercase whitespace-nowrap transition-transform ${
              stageUnlocked
                ? "bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#000] cursor-pointer"
                : "bg-zinc-800 text-zinc-500 cursor-not-allowed"
            }`}
          >
            {stageUnlocked
              ? `▶ Jugar ${selectedStage.stepLabel}`
              : "🔒 Completa el paso anterior"}
          </button>
        </div>
      </section>

      {/* MODAL INVENTARIO */}
      {showInventory && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowInventory(false)}
        >
          <div
            className="w-full max-w-xl bg-[#27272a] border-4 border-black shadow-[0_10px_0_#000] text-white max-h-[86vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#18181b] border-b-4 border-black flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-black uppercase text-amber-300">
                🎒 Cofre de Inventario y Premios
              </h2>
              <button
                type="button"
                onClick={() => setShowInventory(false)}
                aria-label="Cerrar inventario"
                className="px-2.5 py-1 bg-rose-600 border-2 border-black text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6">
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  1. Baquetas de tu Personaje
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {STICK_TIERS.map((st) => {
                    const unlocked =
                      !st.requiredTrophy ||
                      progress.trophies.includes(st.requiredTrophy)
                    const active = progress.selectedStickTier === st.id
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return
                          persistProgress((prev) => ({
                            ...prev,
                            selectedStickTier: st.id,
                          }))
                          playArcadeSfx("coin")
                          toast.success(`Equipado: ${st.label}`)
                        }}
                        className={`p-3 border-2 border-black text-left flex items-center justify-between gap-2 ${
                          !unlocked
                            ? "bg-zinc-900 text-zinc-600 cursor-not-allowed"
                            : active
                              ? "bg-amber-400 text-black cursor-pointer"
                              : "bg-[#18181b] hover:bg-zinc-800 text-white cursor-pointer"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-black">{st.label}</div>
                          <div className="text-[10px] opacity-80">
                            {!unlocked
                              ? "🔒 Derrota al Jefe"
                              : active
                                ? "Equipado"
                                : "Equipar"}
                          </div>
                        </div>
                        <span
                          className="w-4 h-4 border border-black inline-block flex-shrink-0"
                          style={{ backgroundColor: st.colorHex }}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  2. Sonidos de Batería Gretsch
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {AVAILABLE_KITS.map((kit) => {
                    const unlocked =
                      !kit.requiredTrophy ||
                      progress.trophies.includes(kit.requiredTrophy)
                    const active = selectedKit.id === kit.id
                    return (
                      <button
                        key={kit.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return
                          persistProgress((prev) => ({
                            ...prev,
                            selectedKitId: kit.id,
                          }))
                          playArcadeSfx("coin")
                          toast.success(`Sonido activo: ${kit.label}`)
                        }}
                        className={`p-3 border-2 border-black text-left ${
                          !unlocked
                            ? "bg-zinc-900 text-zinc-600 cursor-not-allowed"
                            : active
                              ? "bg-emerald-400 text-black cursor-pointer"
                              : "bg-[#18181b] hover:bg-zinc-800 text-white cursor-pointer"
                        }`}
                      >
                        <div className="text-xs font-black">{kit.label}</div>
                        <div className="text-[10px] opacity-80">
                          {!unlocked
                            ? "🔒 Recompensa de Jefe"
                            : active
                              ? "Activo ahora"
                              : "Usar este kit"}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  3. Reliquias y Trofeos ({progress.trophies.length}/
                  {TROPHIES.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TROPHIES.map((tr) => {
                    const owned = progress.trophies.includes(tr.id)
                    return (
                      <div
                        key={tr.id}
                        className={`p-3 border-2 border-black ${
                          owned
                            ? "bg-[#18181b] text-white"
                            : "bg-zinc-900/70 text-zinc-500"
                        }`}
                      >
                        <div className="text-xs font-black text-amber-300">
                          {owned ? "🏆 " : "🔒 "}
                          {tr.title}
                        </div>
                        <div className="text-[11px] mt-0.5 leading-snug">
                          {tr.description}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CALIBRACIÓN BLUETOOTH */}
      {showCalibration && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowCalibration(false)}
        >
          <div
            className="w-full max-w-md bg-[#27272a] border-4 border-black shadow-[0_10px_0_#000] p-5 text-white space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-amber-300">
                ⚙️ Calibración Bluetooth
              </h2>
              <button
                type="button"
                onClick={() => setShowCalibration(false)}
                aria-label="Cerrar calibración"
                className="px-2.5 py-1 bg-rose-600 border-2 border-black text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Con parlante del celular o audífonos con cable déjalo en{" "}
              <strong>0 ms</strong>. Si usas AirPods / Bluetooth, súbelo a{" "}
              <strong>+80 ms</strong>.
            </p>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-black">
                <span>Compensación</span>
                <span className="text-lime-400">
                  {progress.latencyOffsetMs > 0
                    ? `+${progress.latencyOffsetMs}`
                    : progress.latencyOffsetMs}{" "}
                  ms
                </span>
              </div>
              <input
                type="range"
                min={-80}
                max={180}
                step={10}
                value={progress.latencyOffsetMs}
                onChange={(e) =>
                  persistProgress((prev) => ({
                    ...prev,
                    latencyOffsetMs: Number(e.target.value),
                  }))
                }
                className="w-full accent-lime-400 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-black text-zinc-400">
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 0 }))
                  }
                  className="hover:text-white cursor-pointer"
                >
                  [ 0 ms Cable / Parlante ]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 85 }))
                  }
                  className="hover:text-lime-300 cursor-pointer"
                >
                  [ +85 ms Bluetooth ]
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
