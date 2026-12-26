"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useAuth } from "@/lib/context/AuthContext"
import { supabase } from "@/lib/supabase"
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
  type ActionStageConfig,
  type PlayerProgress,
  type StageDefinition,
  type TrophyDefinition,
  type WorldDefinition,
} from "@/lib/rhythmGameData"
import { buildExtendedGuitarHeroBars } from "@/lib/drummerlingoPool"
import { DrummerlingoSession } from "@/components/rhythm-game/DrummerlingoSession"
import { PulseTourStage } from "@/components/rhythm-game/PulseTourStage"
import { GameAccessModal } from "@/components/rhythm-game/GameAccessModal"
import {
  RhythmTapStage,
  type TapStageResult,
} from "@/components/rhythm-game/RhythmTapStage"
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
const DAILY_GOAL_SEC = 600 // Meta diaria estilo Duolingo: 10 minutos reales de práctica

function getModeDetailBadge(stage: StageDefinition): string {
  if (stage.mode === "EAR_QUEST") return "🎧 10 Ejercicios Drummerlingo"
  if (stage.mode === "ECHO_DUEL") return "🦜 8 Frases Eco + Lectura"
  const lanes = stage.actionConfig?.threePads
    ? "3 Carriles"
    : stage.actionConfig?.twoPads
      ? "2 Carriles"
      : "1 Carril"
  if (stage.isBoss) return `👑 Dominio + Guitar Hero (${lanes})`
  return `🎸 Guitar Hero 10 Compases (${lanes})`
}

interface StageOutcome {
  passed: boolean
  starsEarned: 0 | 1 | 2 | 3
  newCrownLevel: number
  accuracyPct: number
  score: number
  maxCombo: number
  coinsAwarded: number
  xpAwarded: number
  practiceMinutesAdded: string
  newTrophies: TrophyDefinition[]
  unlockedNextWorld: WorldDefinition | null
}

export default function RhythmQuestPage() {
  const { profile } = useAuth()
  const userId = profile?.id

  const [progress, setProgress] = useState<PlayerProgress>(getDefaultProgress)
  const [hubMode, setHubMode] = useState<"story" | "arcade">("story")
  const [selectedWorldId, setSelectedWorldId] = useState<number>(1)
  const [selectedStageId, setSelectedStageId] = useState<string>("1-1")
  const [playingStage, setPlayingStage] = useState<StageDefinition | null>(null)
  const [bossPhase, setBossPhase] = useState<"ear_shield" | "guitar_hero">("ear_shield")

  const [outcome, setOutcome] = useState<StageOutcome | null>(null)
  const [showInventory, setShowInventory] = useState(false)
  const [showCalibration, setShowCalibration] = useState(false)
  const [showAccessModal, setShowAccessModal] = useState(false)
  const [studentAccessChecked, setStudentAccessChecked] = useState(false)
  const [canPlayStory, setCanPlayStory] = useState(true)
  const [canPlayArcade, setCanPlayArcade] = useState(true)

  const canManageAccess = Boolean(
    profile?.is_admin || profile?.email === "arnaldoallende@hotmail.com"
  )

  useEffect(() => {
    if (!profile) return
    if (canManageAccess || profile.role !== "STUDENT" || !profile.studentProfileId) {
      setCanPlayStory(true)
      setCanPlayArcade(true)
      setStudentAccessChecked(true)
      return
    }
    supabase
      .from("StudentProfile")
      .select("story_game_enabled, arcade_game_enabled")
      .eq("id", profile.studentProfileId)
      .single()
      .then(({ data }) => {
        const story = Boolean(data?.story_game_enabled)
        const arcade = Boolean(data?.arcade_game_enabled)
        setCanPlayStory(story)
        setCanPlayArcade(arcade)
        // Auto-select the enabled game if student only has one
        if (!story && arcade) setHubMode("arcade")
        else if (story && !arcade) setHubMode("story")
        setStudentAccessChecked(true)
      })
  }, [profile, canManageAccess])

  const stageEnterTimeRef = useRef<number>(Date.now())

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
    if (loaded.dailyPracticeDate !== today) {
      loaded.dailyPracticeSec = 0
      loaded.dailyPracticeDate = today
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

  // Construir pista Guitar Hero extendida (10 compases variados) al entrar a etapa X-3 o X-4
  const extendedActionConfig = useMemo<ActionStageConfig | null>(() => {
    if (!playingStage?.actionConfig) return null
    const crown = progress.stageCrowns[playingStage.id] || 0
    const targetBars = playingStage.isBoss ? 8 : 10
    return {
      ...playingStage.actionConfig,
      bpm: playingStage.actionConfig.bpm + Math.min(2, crown) * 3,
      bars: buildExtendedGuitarHeroBars(
        playingStage.worldId,
        playingStage.actionConfig.bars,
        targetBars
      ),
    }
  }, [playingStage, progress.stageCrowns])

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
    stageEnterTimeRef.current = Date.now()
    setOutcome(null)
    setBossPhase(stage.mode === "BOSS_BATTLE" ? "ear_shield" : "guitar_hero")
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
    const pending = world.stages.find((s) => !(progress.stageStars[s.id] >= 1))
    setSelectedStageId((pending || world.stages[0]).id)
  }

  function handleMapNodeClick(stage: StageDefinition) {
    const unlocked = isStageUnlocked(stage, progress)
    if (!unlocked) {
      playArcadeSfx("wrong")
      toast.info(
        `Supera primero el Paso ${stage.stageNum - 1} (${stage.worldId}-${stage.stageNum - 1}) para avanzar.`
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

  function handleStageFinish(
    res: TapStageResult & { practiceSeconds?: number }
  ) {
    if (!playingStage) return
    const stage = playingStage

    const elapsedSec =
      res.practiceSeconds ??
      Math.max(20, Math.round((Date.now() - stageEnterTimeRef.current) / 1000))
    const today = new Date().toISOString().slice(0, 10)

    // Si es Fase 1 del Jefe (Escudo Drummerlingo de 4 retos) y la superó -> pasar a Guitar Hero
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
      persistProgress((prev) => ({
        ...prev,
        xp: prev.xp + 20,
        lastPlayedDate: today,
        dailyPracticeDate: today,
        dailyPracticeSec:
          (prev.dailyPracticeDate === today ? prev.dailyPracticeSec : 0) +
          elapsedSec,
      }))
      setOutcome({
        passed: false,
        starsEarned: 0,
        newCrownLevel: progress.stageCrowns[stage.id] || 0,
        accuracyPct: res.accuracyPct,
        score: res.score,
        maxCombo: res.maxCombo,
        coinsAwarded: 0,
        xpAwarded: 20,
        practiceMinutesAdded: (elapsedSec / 60).toFixed(1),
        newTrophies: [],
        unlockedNextWorld: null,
      })
      return
    }

    const prevCrowns = progress.stageCrowns[stage.id] || 0
    const nextCrown = Math.min(3, prevCrowns + 1)
    const isCrownUpgrade = nextCrown > prevCrowns
    const factor =
      res.starsEarned === 3 ? 1.25 : res.starsEarned === 2 ? 1 : 0.85
    const coinsAwarded = isCrownUpgrade
      ? Math.round(stage.rewardCoins * factor)
      : Math.round(stage.rewardCoins * 0.35)
    const xpAwarded = isCrownUpgrade
      ? Math.round(stage.rewardXp * factor)
      : Math.round(stage.rewardXp * 0.45)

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

    const unlockedNextWorld =
      stage.isBoss && stage.worldId < RHYTHM_WORLDS.length
        ? RHYTHM_WORLDS.find((w) => w.id === stage.worldId + 1) || null
        : null

    persistProgress((prev) => ({
      ...prev,
      xp: prev.xp + xpAwarded,
      coins: prev.coins + coinsAwarded,
      lastPlayedDate: today,
      dailyPracticeDate: today,
      dailyPracticeSec:
        (prev.dailyPracticeDate === today ? prev.dailyPracticeSec : 0) +
        elapsedSec,
      selectedStickTier: autoEquipStick || prev.selectedStickTier,
      stageStars: {
        ...prev.stageStars,
        [stage.id]: Math.max(prev.stageStars[stage.id] || 0, res.starsEarned),
      },
      stageCrowns: {
        ...prev.stageCrowns,
        [stage.id]: nextCrown,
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
      newCrownLevel: nextCrown,
      accuracyPct: res.accuracyPct,
      score: res.score,
      maxCombo: res.maxCombo,
      coinsAwarded,
      xpAwarded,
      practiceMinutesAdded: Math.max(0.5, elapsedSec / 60).toFixed(1),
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
  // PANTALLA DE SESIÓN DRUMMERLINGO O PISTA GUITAR HERO (MOBILE-FIRST)
  // ==========================================================================
  if (playingStage) {
    const stageWorld =
      RHYTHM_WORLDS.find((w) => w.id === playingStage.worldId) ||
      RHYTHM_WORLDS[0]
    const nextInSameWorld = getNextStageInSameWorld(playingStage)
    const stageCrown = progress.stageCrowns[playingStage.id] || 0

    return (
      <div className="max-w-3xl mx-auto px-1 sm:px-4 pt-1 sm:pt-3 pb-28 space-y-3 font-mono">
        {/* COFRE DE VICTORIA / SUBIDA DE CORONA DRUMMERLINGO */}
        {outcome ? (
          <div className="bg-[#18181b] border-4 border-black shadow-[0_6px_0_#000] p-5 sm:p-6 text-white text-center space-y-4">
            <div className="flex items-center justify-center gap-3">
              {[1, 2, 3].map((n) => (
                <PixelStar
                  key={n}
                  filled={outcome.starsEarned >= n}
                  size={40}
                />
              ))}
            </div>

            <div className="space-y-1">
              {outcome.passed && (
                <span className="inline-block px-2.5 py-0.5 bg-amber-400 text-black border border-black text-[11px] font-black uppercase">
                  👑 DOMINIO NIVEL {outcome.newCrownLevel}/3
                </span>
              )}
              <h2 className="text-lg sm:text-2xl font-black uppercase text-lime-400 pt-1">
                {outcome.passed
                  ? outcome.unlockedNextWorld
                    ? "¡JEFE DERROTADO · PORTAL ABIERTO!"
                    : "¡DOMINIO DEMOSTRADO!"
                  : "¡BUEN ENTRENAMIENTO!"}
              </h2>
              <p className="text-xs text-zinc-300">
                Precisión: {outcome.accuracyPct}% · +{outcome.practiceMinutesAdded} min sumados a tu meta de hoy
              </p>
            </div>

            {outcome.unlockedNextWorld && (
              <div className="bg-violet-950 border-4 border-fuchsia-400 p-3.5 max-w-md mx-auto space-y-1">
                <div className="text-xs font-black uppercase text-fuchsia-300">
                  🌀 ¡NUEVO MUNDO DESBLOQUEADO!
                </div>
                <p className="text-sm sm:text-base font-black text-white">
                  {outcome.unlockedNextWorld.name}
                </p>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5 max-w-sm mx-auto">
              <div className="bg-[#27272a] border-2 border-black p-2.5">
                <div className="text-[10px] font-black text-emerald-400 uppercase">
                  Esmeraldas
                </div>
                <div className="text-base sm:text-lg font-black flex items-center justify-center gap-1 mt-0.5">
                  <PixelEmerald size={16} />
                  <span>+{outcome.coinsAwarded}</span>
                </div>
              </div>
              <div className="bg-[#27272a] border-2 border-black p-2.5">
                <div className="text-[10px] font-black text-lime-400 uppercase">
                  Experiencia
                </div>
                <div className="text-base sm:text-lg font-black text-lime-300 mt-0.5">
                  +{outcome.xpAwarded} XP
                </div>
              </div>
            </div>

            {outcome.newTrophies.length > 0 && (
              <div className="bg-[#422006] border-4 border-amber-400 p-3.5 max-w-md mx-auto text-left flex items-center gap-3">
                <VoxelHeroSprite
                  state="fever"
                  stickTier={progress.selectedStickTier}
                  scale={2.6}
                />
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[10px] font-black uppercase text-amber-300">
                    ¡PREMIO DESBLOQUEADO!
                  </span>
                  <p className="text-xs sm:text-sm font-black text-white">
                    {outcome.newTrophies[0].title}
                  </p>
                  <p className="text-[11px] text-amber-100">
                    {outcome.newTrophies[0].description}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => enterStage(playingStage)}
                className="w-full sm:w-auto min-h-12 px-4 py-2.5 bg-[#3f3f46] hover:bg-[#52525b] border-2 border-black text-xs font-black uppercase cursor-pointer"
              >
                {outcome.passed && outcome.newCrownLevel < 3
                  ? `👑 Subir a Dominio ${outcome.newCrownLevel + 1}/3`
                  : "↻ Practicar otra serie nueva"}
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
                  className="w-full sm:w-auto min-h-12 px-5 py-2.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black border-2 border-black text-xs font-black uppercase cursor-pointer"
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
                  className="w-full sm:w-auto min-h-12 px-5 py-2.5 bg-[#22c55e] hover:bg-[#16a34a] text-black border-2 border-black text-xs font-black uppercase cursor-pointer"
                >
                  Siguiente: {nextInSameWorld.stepLabel} ▶
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPlayingStage(null)
                    setOutcome(null)
                  }}
                  className="w-full sm:w-auto min-h-12 px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black text-xs font-black uppercase cursor-pointer"
                >
                  Volver al Mapa
                </button>
              )}
            </div>
          </div>
        ) : playingStage.mode === "EAR_QUEST" ||
          playingStage.mode === "ECHO_DUEL" ||
          (playingStage.mode === "BOSS_BATTLE" && bossPhase === "ear_shield") ? (
          <DrummerlingoSession
            worldId={playingStage.worldId}
            sessionMode={
              playingStage.mode === "BOSS_BATTLE"
                ? "BOSS_SHIELD"
                : playingStage.mode === "ECHO_DUEL"
                  ? "ECHO_FOCUS"
                  : "EAR_FOCUS"
            }
            crownTier={stageCrown}
            arenaImage={stageWorld.arenaImage}
            enemyName={
              playingStage.earConfig?.enemyName ||
              playingStage.echoConfig?.enemyName ||
              stageWorld.name
            }
            enemyKind={
              playingStage.earConfig?.enemyKind ||
              playingStage.echoConfig?.enemyKind ||
              stageWorld.bossKind
            }
            rightPiece={selectedKit.rightPiece}
            stickTier={progress.selectedStickTier}
            latencyOffsetMs={progress.latencyOffsetMs}
            onCancel={() => {
              setPlayingStage(null)
              setOutcome(null)
            }}
            onFinish={handleStageFinish}
          />
        ) : extendedActionConfig ? (
          <div className="space-y-3">
            <div className="bg-[#27272a] border-4 border-black px-3 py-2 text-white flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlayingStage(null)
                  setOutcome(null)
                }}
                className="px-2.5 py-1 bg-[#3f3f46] border-2 border-black text-xs font-black uppercase cursor-pointer"
              >
                ◀ Mapa
              </button>
              <span className="text-xs font-black text-amber-300 truncate">
                {playingStage.title} ({extendedActionConfig.bars.length} compases)
              </span>
            </div>

            <RhythmTapStage
              mode={playingStage.mode}
              isBoss={playingStage.isBoss}
              arenaImage={stageWorld.arenaImage}
              config={extendedActionConfig}
              rightPiece={selectedKit.rightPiece}
              leftPiece={selectedKit.leftPiece}
              stickTier={progress.selectedStickTier}
              latencyOffsetMs={progress.latencyOffsetMs}
              onFinish={handleStageFinish}
            />
          </div>
        ) : null}
      </div>
    )
  }

  // ==========================================================================
  // MAPA MOBILE-FIRST DRUMMERLINGO / KHORACRAFT
  // ==========================================================================
  const worldUnlocked = isWorldUnlocked(currentWorld, progress)
  const stageUnlocked = isStageUnlocked(selectedStage, progress)
  const bossStageOfCurrentWorld = currentWorld.stages[3]
  const currentWorldBossBeaten =
    (progress.stageStars[bossStageOfCurrentWorld?.id] || 0) >= 1
  const nextWorldAfterCurrent = RHYTHM_WORLDS.find(
    (w) => w.id === currentWorld.id + 1
  )
  const dailyMinDone = Math.min(10, Math.floor((progress.dailyPracticeSec || 0) / 60))
  const dailyGoalPct = Math.min(
    100,
    Math.round(((progress.dailyPracticeSec || 0) / DAILY_GOAL_SEC) * 100)
  )
  const selectedCrown = progress.stageCrowns[selectedStage.id] || 0

  if (studentAccessChecked && !canPlayStory && !canPlayArcade) {
    return (
      <div className="max-w-lg mx-auto my-16 rounded-3xl bg-white border border-neutral-200 p-8 text-center space-y-3 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-neutral-100 text-neutral-500 flex items-center justify-center mx-auto text-2xl">
          🔒
        </div>
        <h2 className="text-lg font-black text-neutral-950">Juego aún no habilitado</h2>
        <p className="text-xs sm:text-sm text-neutral-500 font-medium">
          Esta sección se encuentra apagada para tu cuenta. Pídele a tu profesor que la habilite desde su panel.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center px-5 py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-black"
        >
          Volver al inicio
        </Link>
      </div>
    )
  }

  if (hubMode === "story") {
    return (
      <div className="max-w-5xl mx-auto px-1 sm:px-4 pt-1 sm:pt-4 pb-20 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center bg-neutral-950 border border-neutral-800 rounded-2xl p-1 text-xs font-black">
            <Link
              href="/dashboard/practica"
              className="px-3 py-1.5 rounded-xl text-neutral-400 hover:text-white transition-colors"
            >
              🎛️ Studio
            </Link>
            <span className="px-3 py-1.5 rounded-xl bg-amber-500 text-neutral-950">
              📖 Modo Historia
            </span>
            {canPlayArcade && (
              <button
                type="button"
                onClick={() => setHubMode("arcade")}
                className="px-3 py-1.5 rounded-xl text-emerald-300 hover:text-white transition-colors cursor-pointer"
              >
                🥁 Drummerlingo / Arcade
              </button>
            )}
          </div>
          {canManageAccess && (
            <button
              type="button"
              onClick={() => setShowAccessModal(true)}
              className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-300 text-xs font-black text-amber-800 cursor-pointer"
            >
              🔑 Accesos alumnos
            </button>
          )}
        </div>
        <PulseTourStage
          userId={userId}
          onSwitchToArcade={canPlayArcade ? () => setHubMode("arcade") : undefined}
        />
        <GameAccessModal open={showAccessModal} onClose={() => setShowAccessModal(false)} />
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-1 sm:px-4 pt-1 sm:pt-4 pb-28 space-y-3.5 font-mono">
      {/* Barra superior compacta mobile: Switch Drum Studio <-> Modo Historia <-> Drummerlingo */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center bg-[#18181b] border-2 border-black p-1 text-[11px] sm:text-xs font-black">
          <Link
            href="/dashboard/practica"
            className="px-2.5 py-1.5 text-zinc-400 hover:text-white transition-colors"
          >
            🎛️ Studio
          </Link>
          {canPlayStory && (
            <button
              type="button"
              onClick={() => setHubMode("story")}
              className="px-2.5 py-1.5 text-amber-300 hover:text-white transition-colors cursor-pointer"
            >
              📖 Historia
            </button>
          )}
          <span className="px-2.5 py-1.5 bg-[#22c55e] text-black border border-black">
            🥁 Drummerlingo
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {canManageAccess && (
            <button
              type="button"
              onClick={() => setShowAccessModal(true)}
              className="min-h-10 px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-neutral-950 border-2 border-black text-[11px] sm:text-xs font-black uppercase cursor-pointer"
            >
              🔑 Accesos
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowInventory(true)}
            className="min-h-10 px-3 py-1.5 bg-[#854d0e] hover:bg-[#a16207] text-amber-100 border-2 border-black text-[11px] sm:text-xs font-black uppercase cursor-pointer"
          >
            🎒 Premios ({progress.trophies.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            aria-label="Calibrar audio Bluetooth"
            className="min-h-10 px-2.5 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-zinc-200 border-2 border-black text-[11px] sm:text-xs font-black uppercase cursor-pointer"
          >
            ⚙️
          </button>
        </div>
      </div>

      {/* HOTBAR HUD + META DIARIA DE PRÁCTICA ESTILO DUOLINGO */}
      <section className="bg-[#18181b] border-4 border-black shadow-[0_4px_0_#000] p-3.5 text-white space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="bg-[#27272a] border-2 border-black p-1 flex-shrink-0">
              <VoxelHeroSprite
                state="idle"
                stickTier={progress.selectedStickTier}
                scale={2.4}
              />
            </div>
            <div className="space-y-1 min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-lime-400 text-black border border-black text-[10px] font-black">
                  LV.{rank.level}
                </span>
                <span className="text-xs sm:text-sm font-black uppercase truncate">
                  {rank.title}
                </span>
              </div>
              <div className="w-full max-w-[230px] h-2.5 bg-black border-2 border-zinc-600 p-0.5">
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
            </div>
          </div>

          {/* 4 contadores mobile-friendly: Meta Hoy, Racha, Estrellas, Esmeraldas */}
          <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
            <div className="bg-[#27272a] border-2 border-black px-2 py-1.5 text-center">
              <div className="text-xs sm:text-sm font-black text-lime-400">
                ⏱️ {dailyMinDone}/10m
              </div>
              <div className="h-1 bg-black mt-1">
                <div
                  className="h-full bg-lime-400"
                  style={{ width: `${dailyGoalPct}%` }}
                />
              </div>
              <div className="text-[9px] text-zinc-400 uppercase font-bold mt-0.5">
                Meta Hoy
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-black px-2 py-1.5 text-center">
              <div className="text-xs sm:text-sm font-black text-orange-400">
                🔥 {progress.streakDays}d
              </div>
              <div className="text-[9px] text-zinc-400 uppercase font-bold mt-1">
                Racha
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-black px-2 py-1.5 text-center">
              <div className="text-xs sm:text-sm font-black text-amber-300">
                ⭐ {totalStars}
              </div>
              <div className="text-[9px] text-zinc-400 uppercase font-bold mt-1">
                Estrellas
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-black px-2 py-1.5 text-center">
              <div className="text-xs sm:text-sm font-black text-emerald-400">
                💎 {progress.coins}
              </div>
              <div className="text-[9px] text-zinc-400 uppercase font-bold mt-1">
                Gemas
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SELECTOR DE MUNDOS DESLIZABLE EN CELULAR */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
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
              className={`min-h-13 px-2.5 py-2 border-4 border-black text-left transition-transform cursor-pointer ${
                active
                  ? "bg-amber-400 text-black -translate-y-0.5 shadow-[0_3px_0_#000]"
                  : unlocked
                    ? "bg-[#27272a] hover:bg-[#3f3f46] text-white"
                    : "bg-zinc-900 text-zinc-500"
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[11px] font-black uppercase">
                <span className="truncate">{w.shortName}</span>
                <span>{!unlocked ? "🔒" : bossDone ? "✅" : "📍"}</span>
              </div>
              <div
                className={`text-[10px] font-bold mt-0.5 ${
                  active ? "text-zinc-900" : "text-zinc-400"
                }`}
              >
                {unlocked
                  ? `${completedCount}/4 etapas`
                  : `Jefe ${w.id - 1}-4`}
              </div>
            </button>
          )
        })}
      </div>

      {/* MAPA VOXEL INTERACTIVO ADAPTADO A PANTALLA DE CELULAR */}
      <section className="bg-[#18181b] border-4 border-black shadow-[0_6px_0_#000] overflow-hidden">
        <div className="px-3.5 py-2 bg-[#09090b] border-b-4 border-black flex flex-wrap items-center justify-between gap-1.5 text-white">
          <div>
            <h2 className="text-xs sm:text-base font-black uppercase text-amber-300">
              {currentWorld.name}
            </h2>
            <p className="text-[11px] text-zinc-300">{currentWorld.subtitle}</p>
          </div>
        </div>

        <div
          className="relative w-full min-h-[250px] aspect-[4/3] sm:aspect-video bg-zinc-950 overflow-hidden select-none"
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

          {/* Sendero conectado 1 -> 2 -> 3 -> 4 */}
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
                    strokeWidth={1.8}
                  />
                  <line
                    x1={st.mapPos.xPct}
                    y1={st.mapPos.yPct}
                    x2={nxt.mapPos.xPct}
                    y2={nxt.mapPos.yPct}
                    stroke={pathActive ? "#4ade80" : "#facc15"}
                    strokeWidth={1}
                    strokeDasharray="2.2 1.8"
                  />
                </g>
              )
            })}
          </svg>

          {currentWorld.stages.map((st) => {
            const unlocked = isStageUnlocked(st, progress)
            const crowns = progress.stageCrowns[st.id] || 0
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
                    ¡AQUÍ!
                  </span>
                )}

                {st.isBoss && (
                  <div className="mb-0.5 pointer-events-none">
                    <VoxelEnemySprite kind={currentWorld.bossKind} scale={2.1} />
                  </div>
                )}

                <div
                  className={`min-w-[64px] min-h-[44px] px-2 py-1 border-3 border-black flex flex-col items-center justify-center font-black shadow-[0_4px_0_#000] ${
                    !unlocked
                      ? "bg-zinc-800/95 text-zinc-400"
                      : crowns >= 3
                        ? "bg-amber-400 text-black"
                        : st.isBoss
                          ? "bg-rose-600 text-white"
                          : isSelected
                            ? "bg-amber-300 text-black"
                            : crowns >= 1
                              ? "bg-emerald-600 text-white"
                              : "bg-violet-600 text-white"
                  }`}
                >
                  <span className="text-[10px] leading-tight whitespace-nowrap">
                    {!unlocked ? `🔒 ${st.code}` : st.stepLabel}
                  </span>
                  <span className="text-[9px] leading-none mt-1 opacity-90">
                    👑 {crowns}/3
                  </span>
                </div>
              </button>
            )
          })}

          {currentWorldBossBeaten && nextWorldAfterCurrent && (
            <button
              type="button"
              onClick={() => handleSelectWorldTab(nextWorldAfterCurrent)}
              style={{ left: "86%", top: "20%" }}
              className="absolute -translate-x-1/2 -translate-y-1/2 z-30 px-2.5 py-1.5 bg-fuchsia-500 hover:bg-fuchsia-400 text-black border-3 border-black shadow-[0_0_16px_#e879f9] font-black text-[11px] uppercase animate-pulse cursor-pointer"
            >
              🌀 {nextWorldAfterCurrent.shortName} ▶
            </button>
          )}

          {worldUnlocked && (
            <div
              className="absolute z-30 pointer-events-none transition-all duration-500 ease-out"
              style={{
                left: `${selectedStage.mapPos.xPct}%`,
                top: `${Math.max(15, selectedStage.mapPos.yPct - 16)}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <VoxelHeroSprite
                state="idle"
                stickTier={progress.selectedStickTier}
                scale={2.6}
              />
            </div>
          )}
        </div>

        {/* TARJETA INFERIOR DE LECCIÓN DRUMMERLINGO SELECCIONADA */}
        <div className="p-3.5 sm:p-4 bg-[#27272a] border-t-4 border-black text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start gap-3 min-w-0">
            <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0 hidden sm:block">
              <SenseiArnaldoPixelAvatar size={44} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="px-2 py-0.5 bg-amber-400 text-black border border-black text-[10px] font-black uppercase">
                  👑 Dominio {selectedCrown}/3
                </span>
                <span className="px-2 py-0.5 bg-violet-950 border border-violet-400 text-[10px] font-black text-violet-200 uppercase">
                  {getModeDetailBadge(selectedStage)}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-black text-white">
                {selectedStage.stepLabel} · {selectedStage.title}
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
            className={`w-full sm:w-auto min-h-14 px-5 py-3 border-4 border-black font-black text-sm uppercase whitespace-nowrap transition-transform ${
              stageUnlocked
                ? "bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#000] cursor-pointer"
                : "bg-zinc-800 text-zinc-500 cursor-not-allowed"
            }`}
          >
            {!stageUnlocked
              ? "🔒 Completa el paso previo"
              : selectedCrown === 0
                ? "▶ Empezar Desafío"
                : selectedCrown < 3
                  ? `▶ Subir a Dominio ${selectedCrown + 1}/3`
                  : "▶ Repaso Maestro"}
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
            className="w-full max-w-xl bg-[#27272a] border-4 border-black shadow-[0_10px_0_#000] text-white max-h-[84vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-[#18181b] border-b-4 border-black flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-amber-300">
                🎒 Cofre de Premios y Sonidos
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

            <div className="p-4 overflow-y-auto space-y-5">
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  1. Baquetas de tu Personaje
                </h3>
                <div className="grid grid-cols-2 gap-2">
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
                        className={`p-2.5 border-2 border-black text-left flex items-center justify-between gap-2 ${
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
                              ? "🔒 Vence al Jefe"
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
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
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
                        className={`p-2.5 border-2 border-black text-left ${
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
                  3. Trofeos ({progress.trophies.length}/{TROPHIES.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {TROPHIES.map((tr) => {
                    const owned = progress.trophies.includes(tr.id)
                    return (
                      <div
                        key={tr.id}
                        className={`p-2.5 border-2 border-black ${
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
      {/* Modal de control de acceso por alumno (Historia / Drummerlingo) */}
      <GameAccessModal open={showAccessModal} onClose={() => setShowAccessModal(false)} />
    </div>
  )
}
