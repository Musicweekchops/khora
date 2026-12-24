"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useAuth } from "@/lib/context/AuthContext"
import {
  AVAILABLE_KITS,
  RHYTHM_WORLDS,
  TROPHIES,
  getDefaultProgress,
  getPlayerRank,
  getTotalStars,
  isStageUnlocked,
  loadPlayerProgress,
  playArcadeSfx,
  previewPatternOnce,
  savePlayerProgress,
  type GameMode,
  type PlayerProgress,
  type RhythmPattern16,
  type StageDefinition,
  type TrophyDefinition,
} from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import {
  RhythmTapStage,
  type TapStageResult,
} from "@/components/rhythm-game/RhythmTapStage"
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crown,
  Ear,
  Flame,
  Gamepad2,
  Heart,
  Lock,
  Music2,
  Play,
  RotateCcw,
  Settings2,
  Sliders,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  X,
  XCircle,
} from "lucide-react"
import { toast } from "sonner"

const MAX_STARS_TOTAL = RHYTHM_WORLDS.reduce(
  (acc, w) => acc + w.stages.length * 3,
  0
)

function getModeBadge(mode: GameMode) {
  switch (mode) {
    case "FIGURE_QUIZ":
      return { label: "Figuras", icon: Music2, color: "bg-emerald-100 text-emerald-800" }
    case "EAR_DICTATION":
      return { label: "Oído", icon: Ear, color: "bg-sky-100 text-sky-800" }
    case "RHYTHM_TAP_1PAD":
      return { label: "Tap Rítmico", icon: Sparkles, color: "bg-violet-100 text-violet-800" }
    case "RHYTHM_TAP_2PAD":
      return { label: "Tap 2 Manos", icon: Gamepad2, color: "bg-amber-100 text-amber-800" }
    case "BOSS_MIX":
      return { label: "Jefe Final", icon: Crown, color: "bg-rose-100 text-rose-800" }
  }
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
}

export default function RhythmQuestPage() {
  const { profile } = useAuth()
  const userId = profile?.id

  const [progress, setProgress] = useState<PlayerProgress>(getDefaultProgress)
  const [activeStage, setActiveStage] = useState<StageDefinition | null>(null)
  const [bossSubPhase, setBossSubPhase] = useState<"quiz" | "tap">("quiz")

  // Estado del Quiz / Dictado
  const [qIndex, setQIndex] = useState(0)
  const [qHearts, setQHearts] = useState(3)
  const [qCorrectCount, setQCorrectCount] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null)
  const [previewStep, setPreviewStep] = useState(-1)
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false)
  const stopPreviewRef = useRef<(() => void) | null>(null)

  // Resultado de fin de etapa y modales
  const [outcome, setOutcome] = useState<StageOutcome | null>(null)
  const [showVault, setShowVault] = useState(false)
  const [showCalibration, setShowCalibration] = useState(false)

  useEffect(() => {
    const loaded = loadPlayerProgress(userId)
    // Actualizar racha diaria
    const today = new Date().toISOString().slice(0, 10)
    if (loaded.lastPlayedDate && loaded.lastPlayedDate !== today) {
      const prev = new Date(loaded.lastPlayedDate + "T00:00:00")
      const curr = new Date(today + "T00:00:00")
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000)
      if (diffDays === 1) {
        loaded.streakDays = (loaded.streakDays || 1) + 1
      } else if (diffDays > 1) {
        loaded.streakDays = 1
      }
    }
    setProgress(loaded)
  }, [userId])

  useEffect(() => {
    return () => {
      stopPreviewRef.current?.()
    }
  }, [])

  const totalStars = useMemo(() => getTotalStars(progress), [progress])
  const rank = useMemo(() => getPlayerRank(progress.xp), [progress.xp])

  const selectedKit = useMemo(() => {
    return (
      AVAILABLE_KITS.find((k) => k.id === progress.selectedKitId) ||
      AVAILABLE_KITS[0]
    )
  }, [progress.selectedKitId])

  // Encontrar la próxima etapa sugerida ("¡AQUÍ!" estilo Mario)
  const nextSuggestedStageId = useMemo(() => {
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

  function handleEnterStage(stage: StageDefinition) {
    stopPreviewRef.current?.()
    setActiveStage(stage)
    setOutcome(null)
    setQIndex(0)
    setQHearts(3)
    setQCorrectCount(0)
    setSelectedAnswer(null)
    setPreviewStep(-1)
    setIsPreviewPlaying(false)
    setBossSubPhase(
      stage.questions && stage.questions.length > 0 ? "quiz" : "tap"
    )

    // Si la primera pregunta es de oído, reproducir automáticamente tras 350ms
    const firstQ = stage.questions?.[0]
    if (firstQ && firstQ.kind === "EAR") {
      window.setTimeout(() => {
        triggerPreviewAudio(firstQ.targetPattern, firstQ.bpm, false)
      }, 350)
    }
  }

  function triggerPreviewAudio(
    pattern: RhythmPattern16,
    bpm: number,
    trackVisualStep: boolean
  ) {
    stopPreviewRef.current?.()
    setIsPreviewPlaying(true)
    stopPreviewRef.current = previewPatternOnce(pattern, bpm, (step) => {
      if (trackVisualStep) setPreviewStep(step)
      if (step === -1) setIsPreviewPlaying(false)
    })
  }

  function finalizeStage(
    stage: StageDefinition,
    passed: boolean,
    starsEarned: 0 | 1 | 2 | 3,
    accuracyPct: number,
    score: number,
    maxCombo: number
  ) {
    stopPreviewRef.current?.()
    if (!passed) {
      setOutcome({
        passed: false,
        starsEarned: 0,
        accuracyPct,
        score,
        maxCombo,
        coinsAwarded: 0,
        xpAwarded: 15,
        newTrophies: [],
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
    const starBonusFactor = starsEarned === 3 ? 1.25 : starsEarned === 2 ? 1 : 0.8
    const coinsAwarded = isFirstClear
      ? Math.round(stage.rewardCoins * starBonusFactor)
      : Math.round(stage.rewardCoins * 0.25)
    const xpAwarded = isFirstClear
      ? Math.round(stage.rewardXp * starBonusFactor)
      : Math.round(stage.rewardXp * 0.35)

    const unlockedTrophies: TrophyDefinition[] = []
    const nextTrophyIds = new Set(progress.trophies)

    if (stage.unlocksTrophyId && !nextTrophyIds.has(stage.unlocksTrophyId)) {
      nextTrophyIds.add(stage.unlocksTrophyId)
      const def = TROPHIES.find((t) => t.id === stage.unlocksTrophyId)
      if (def) unlockedTrophies.push(def)
    }

    if (
      starsEarned === 3 &&
      (stage.mode === "RHYTHM_TAP_1PAD" ||
        stage.mode === "RHYTHM_TAP_2PAD" ||
        stage.mode === "BOSS_MIX") &&
      !nextTrophyIds.has("trophy-perfect-star")
    ) {
      nextTrophyIds.add("trophy-perfect-star")
      const def = TROPHIES.find((t) => t.id === "trophy-perfect-star")
      if (def) unlockedTrophies.push(def)
    }

    const today = new Date().toISOString().slice(0, 10)
    persistProgress((prev) => ({
      ...prev,
      xp: prev.xp + xpAwarded,
      coins: prev.coins + coinsAwarded,
      lastPlayedDate: today,
      stageStars: {
        ...prev.stageStars,
        [stage.id]: Math.max(prev.stageStars[stage.id] || 0, starsEarned),
      },
      stageBestScore: {
        ...prev.stageBestScore,
        [stage.id]: Math.max(prev.stageBestScore[stage.id] || 0, score),
      },
      trophies: Array.from(nextTrophyIds),
    }))

    playArcadeSfx("victory")
    window.setTimeout(() => playArcadeSfx("coin"), 420)

    setOutcome({
      passed: true,
      starsEarned,
      accuracyPct,
      score,
      maxCombo,
      coinsAwarded,
      xpAwarded,
      newTrophies: unlockedTrophies,
    })
  }

  function handleQuizAnswer(idx: number) {
    if (!activeStage?.questions || selectedAnswer !== null) return
    const currentQ = activeStage.questions[qIndex]
    setSelectedAnswer(idx)

    if (idx === currentQ.correctIndex) {
      setQCorrectCount((c) => c + 1)
      playArcadeSfx("correct")
    } else {
      const nextHearts = Math.max(0, qHearts - 1)
      setQHearts(nextHearts)
      playArcadeSfx("wrong")
    }
  }

  function handleQuizNext() {
    if (!activeStage?.questions) return
    stopPreviewRef.current?.()
    setPreviewStep(-1)

    if (qHearts <= 0) {
      finalizeStage(activeStage, false, 0, 30, qCorrectCount * 100, qCorrectCount)
      return
    }

    const nextIdx = qIndex + 1
    if (nextIdx < activeStage.questions.length) {
      setQIndex(nextIdx)
      setSelectedAnswer(null)
      const nextQ = activeStage.questions[nextIdx]
      if (nextQ.kind === "EAR") {
        window.setTimeout(() => {
          triggerPreviewAudio(nextQ.targetPattern, nextQ.bpm, false)
        }, 260)
      }
      return
    }

    // Terminó las preguntas: si es BOSS_MIX pasa a la fase de Tap en vivo
    if (activeStage.mode === "BOSS_MIX" && activeStage.tapChallenge) {
      setBossSubPhase("tap")
      playArcadeSfx("star")
      return
    }

    // Calcular estrellas para etapa de Quiz / Oído
    const totalQ = activeStage.questions.length
    const finalCorrect = qCorrectCount
    const acc = Math.round((finalCorrect / Math.max(1, totalQ)) * 100)
    const passed = finalCorrect >= Math.ceil(totalQ * 0.6) && qHearts > 0
    const stars: 0 | 1 | 2 | 3 = !passed
      ? 0
      : finalCorrect === totalQ
        ? 3
        : acc >= 70
          ? 2
          : 1

    finalizeStage(
      activeStage,
      passed,
      stars,
      acc,
      finalCorrect * 250 + qHearts * 50,
      finalCorrect
    )
  }

  function handleTapFinish(res: TapStageResult) {
    if (!activeStage) return
    finalizeStage(
      activeStage,
      res.passed,
      res.starsEarned,
      res.accuracyPct,
      res.score,
      res.maxCombo
    )
  }

  function getNextStageAfter(stage: StageDefinition): StageDefinition | null {
    const allStages = RHYTHM_WORLDS.flatMap((w) => w.stages)
    const idx = allStages.findIndex((s) => s.id === stage.id)
    if (idx >= 0 && idx + 1 < allStages.length) {
      return allStages[idx + 1]
    }
    return null
  }

  // ==========================================================================
  // VISTA 1: JUGANDO UNA ETAPA ACTIVA
  // ==========================================================================
  if (activeStage) {
    const currentQ = activeStage.questions?.[qIndex]
    const nextStageCandidate = getNextStageAfter(activeStage)

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4 pb-28 space-y-5">
        {/* Top bar de regreso al mapa */}
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              stopPreviewRef.current?.()
              setActiveStage(null)
              setOutcome(null)
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-neutral-200 hover:bg-neutral-50 text-xs font-bold text-neutral-700 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            Mapa de Mundos
          </button>

          <div className="text-right">
            <span className="text-[11px] font-black uppercase tracking-widest text-violet-600">
              Etapa {activeStage.code} {activeStage.isBoss ? "· 👑 JEFE" : ""}
            </span>
            <h1 className="text-sm sm:text-base font-black text-neutral-900">
              {activeStage.title}
            </h1>
          </div>
        </div>

        {/* PANTALLA DE RESULTADO / VICTORIA ESTILO MARIO */}
        {outcome ? (
          <div className="rounded-3xl bg-white border border-neutral-200 shadow-lg p-6 sm:p-8 text-center space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-center gap-3">
                {[1, 2, 3].map((n) => {
                  const lit = outcome.starsEarned >= n
                  return (
                    <Star
                      key={n}
                      className={`w-12 h-12 sm:w-14 sm:h-14 transition-all ${
                        lit
                          ? "text-amber-400 fill-amber-400 drop-shadow-[0_4px_12px_rgba(251,191,36,0.45)] scale-110"
                          : "text-neutral-200 fill-neutral-100"
                      }`}
                    />
                  )
                })}
              </div>

              <h2 className="text-2xl sm:text-3xl font-black text-neutral-900 text-balance pt-2">
                {outcome.passed
                  ? outcome.starsEarned === 3
                    ? "¡Etapa Perfecta!"
                    : "¡Etapa Superada!"
                  : "¡Casi lo tienes!"}
              </h2>
              <p className="text-sm text-neutral-500 text-pretty max-w-md mx-auto">
                {outcome.passed
                  ? `Precisión rítmica de ${outcome.accuracyPct}% · Puntaje ${outcome.score}`
                  : "No te preocupes: respira, siente el pulso 1-2-3-4 e inténtalo una vez más."}
              </p>
            </div>

            {/* Premios obtenidos */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-lg mx-auto">
              <div className="rounded-2xl bg-amber-50 border border-amber-200/80 p-3">
                <div className="text-[11px] font-bold text-amber-700 uppercase">
                  Monedas
                </div>
                <div className="text-xl font-black text-amber-900">
                  +{outcome.coinsAwarded} 🪙
                </div>
              </div>
              <div className="rounded-2xl bg-violet-50 border border-violet-200/80 p-3">
                <div className="text-[11px] font-bold text-violet-700 uppercase">
                  Experiencia
                </div>
                <div className="text-xl font-black text-violet-900">
                  +{outcome.xpAwarded} XP
                </div>
              </div>
              <div className="col-span-2 sm:col-span-1 rounded-2xl bg-neutral-100 border border-neutral-200 p-3">
                <div className="text-[11px] font-bold text-neutral-500 uppercase">
                  Precisión
                </div>
                <div className="text-xl font-black text-neutral-900">
                  {outcome.accuracyPct}%
                </div>
              </div>
            </div>

            {/* Nuevo Trofeo Desbloqueado */}
            {outcome.newTrophies.length > 0 && (
              <div className="rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-rose-500 p-0.5 max-w-md mx-auto shadow-md">
                <div className="rounded-[14px] bg-neutral-950 text-white p-4 flex items-center gap-3.5 text-left">
                  <div className="w-12 h-12 rounded-2xl bg-amber-400/20 flex items-center justify-center text-2xl flex-shrink-0">
                    {outcome.newTrophies[0].icon}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                      ¡Nuevo Premio Desbloqueado!
                    </span>
                    <p className="text-sm font-black text-white">
                      {outcome.newTrophies[0].title}
                    </p>
                    <p className="text-xs text-neutral-300">
                      {outcome.newTrophies[0].kitUnlock
                        ? `Sonido desbloqueado: ${outcome.newTrophies[0].kitUnlock.label}`
                        : outcome.newTrophies[0].description}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Acciones */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => handleEnterStage(activeStage)}
                className="w-full sm:w-auto min-h-12 px-5 py-3 rounded-2xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                {outcome.passed ? "Mejorar estrellas" : "Reintentar ahora"}
              </button>

              {outcome.passed &&
              nextStageCandidate &&
              isStageUnlocked(nextStageCandidate, progress) ? (
                <button
                  type="button"
                  onClick={() => handleEnterStage(nextStageCandidate)}
                  className="w-full sm:w-auto min-h-12 px-6 py-3 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-black inline-flex items-center justify-center gap-2 shadow-md cursor-pointer"
                >
                  Siguiente Etapa ({nextStageCandidate.code})
                  <ChevronRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setActiveStage(null)
                    setOutcome(null)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-3 rounded-2xl bg-neutral-900 hover:bg-neutral-800 text-white text-sm font-black inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  Volver al Mapa
                </button>
              )}
            </div>
          </div>
        ) : (activeStage.mode === "RHYTHM_TAP_1PAD" ||
            activeStage.mode === "RHYTHM_TAP_2PAD" ||
            (activeStage.mode === "BOSS_MIX" && bossSubPhase === "tap")) &&
          activeStage.tapChallenge ? (
          /* MODO TAP EN VIVO (1 o 2 PADS) */
          <div className="rounded-3xl bg-white border border-neutral-200 shadow-sm p-4 sm:p-6 space-y-4">
            {activeStage.isBoss && (
              <div className="px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs font-black text-rose-800">
                <Crown className="w-4 h-4 text-rose-600" />
                <span>FASE FINAL DEL JEFE · Demuestra tu pulso en la batería</span>
              </div>
            )}
            <RhythmTapStage
              config={activeStage.tapChallenge}
              rightPiece={selectedKit.rightPiece}
              leftPiece={selectedKit.leftPiece}
              latencyOffsetMs={progress.latencyOffsetMs}
              onFinish={handleTapFinish}
            />
          </div>
        ) : currentQ ? (
          /* MODO RECONOCIMIENTO DE FIGURAS O DICTADO DE OÍDO */
          <div className="rounded-3xl bg-white border border-neutral-200 shadow-sm p-5 sm:p-7 space-y-5">
            {/* Progreso de preguntas + Corazones */}
            <div className="flex items-center justify-between gap-4">
              <div className="flex-1 h-2.5 rounded-full bg-neutral-100 overflow-hidden">
                <div
                  className="h-full bg-violet-600 rounded-full transition-all duration-300"
                  style={{
                    width: `${
                      ((qIndex + (selectedAnswer !== null ? 1 : 0)) /
                        Math.max(1, activeStage.questions?.length || 1)) *
                      100
                    }%`,
                  }}
                />
              </div>
              <div className="flex items-center gap-1" aria-label={`${qHearts} vidas`}>
                {[1, 2, 3].map((h) => (
                  <Heart
                    key={h}
                    className={`w-5 h-5 ${
                      h <= qHearts
                        ? "text-rose-500 fill-rose-500"
                        : "text-neutral-200"
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-neutral-400">
                Reto {qIndex + 1} de {activeStage.questions?.length || 1}
              </span>
              <h2 className="text-lg sm:text-xl font-black text-neutral-900 text-balance">
                {currentQ.prompt}
              </h2>
            </div>

            {/* Estímulo Visual (FIGURE) o Estímulo Auditivo Gretsch (EAR) */}
            {currentQ.kind === "FIGURE" ? (
              <div className="rounded-2xl bg-[#FCFBF8] border border-neutral-200/90 p-4 space-y-3">
                <RhythmFigureSvg
                  pattern={currentQ.targetPattern}
                  activeStep={previewStep}
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      triggerPreviewAudio(currentQ.targetPattern, currentQ.bpm, true)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-800 text-xs font-bold cursor-pointer transition-colors"
                  >
                    <Volume2 className="w-4 h-4" />
                    {isPreviewPlaying ? "Sonando…" : "Escuchar cómo suena"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-neutral-950 text-white p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div
                    className={`w-12 h-12 rounded-2xl bg-violet-600 flex items-center justify-center flex-shrink-0 ${
                      isPreviewPlaying ? "animate-pulse scale-105" : ""
                    }`}
                  >
                    <Volume2 className="w-6 h-6" />
                  </div>
                  <div>
                    <p className="text-sm font-black">
                      {isPreviewPlaying
                        ? "Escuchando compás en la Gretsch…"
                        : "Escucha el compás con click en 4/4"}
                    </p>
                    <p className="text-xs text-neutral-400">
                      Puedes repetirlo a velocidad normal o lenta antes de responder.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() =>
                      triggerPreviewAudio(currentQ.targetPattern, currentQ.bpm, false)
                    }
                    className="flex-1 sm:flex-initial min-h-11 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-xs font-black inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Escuchar
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      triggerPreviewAudio(
                        currentQ.targetPattern,
                        Math.round(currentQ.bpm * 0.72),
                        false
                      )
                    }
                    className="flex-1 sm:flex-initial min-h-11 px-3.5 py-2.5 rounded-xl bg-neutral-800 hover:bg-neutral-700 text-xs font-bold text-neutral-200 cursor-pointer"
                  >
                    🐢 Lento
                  </button>
                </div>
              </div>
            )}

            {/* Opciones de Respuesta (Texto o Partituras SVG) */}
            {currentQ.textOptions ? (
              <div className="space-y-2.5">
                {currentQ.textOptions.map((opt, idx) => {
                  const isPicked = selectedAnswer === idx
                  const isRight = idx === currentQ.correctIndex
                  let style =
                    "bg-neutral-50 hover:bg-violet-50/70 border-neutral-200 text-neutral-900"
                  if (selectedAnswer !== null) {
                    if (isRight)
                      style = "bg-emerald-50 border-emerald-500 text-emerald-950"
                    else if (isPicked)
                      style = "bg-rose-50 border-rose-400 text-rose-900"
                    else style = "bg-neutral-50 border-neutral-200 text-neutral-400"
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={selectedAnswer !== null}
                      onClick={() => handleQuizAnswer(idx)}
                      className={`w-full min-h-14 px-4 py-3.5 rounded-2xl border-2 text-left text-sm font-bold flex items-center justify-between gap-3 transition-all cursor-pointer ${style}`}
                    >
                      <span>{opt}</span>
                      {selectedAnswer !== null && isRight && (
                        <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
                      )}
                      {selectedAnswer !== null && isPicked && !isRight && (
                        <XCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
                      )}
                    </button>
                  )
                })}
              </div>
            ) : (
              <div className="space-y-3">
                {currentQ.patternOptions?.map((pat, idx) => {
                  const isPicked = selectedAnswer === idx
                  const isRight = idx === currentQ.correctIndex
                  let borderStyle =
                    "border-neutral-200 hover:border-violet-400 bg-[#FCFBF8]"
                  if (selectedAnswer !== null) {
                    if (isRight) borderStyle = "border-emerald-500 bg-emerald-50/40"
                    else if (isPicked) borderStyle = "border-rose-400 bg-rose-50/40"
                    else borderStyle = "border-neutral-200 opacity-50 bg-[#FCFBF8]"
                  }

                  return (
                    <button
                      key={idx}
                      type="button"
                      disabled={selectedAnswer !== null}
                      onClick={() => handleQuizAnswer(idx)}
                      className={`w-full rounded-2xl border-2 p-3 text-left transition-all cursor-pointer ${borderStyle}`}
                    >
                      <div className="flex items-center justify-between mb-1 px-1">
                        <span className="text-[11px] font-black uppercase tracking-wider text-neutral-500">
                          Partitura {String.fromCharCode(65 + idx)}
                        </span>
                        {selectedAnswer !== null && isRight && (
                          <span className="inline-flex items-center gap-1 text-xs font-black text-emerald-700">
                            <CheckCircle2 className="w-4 h-4" /> Correcta
                          </span>
                        )}
                        {selectedAnswer !== null && isPicked && !isRight && (
                          <span className="inline-flex items-center gap-1 text-xs font-black text-rose-600">
                            <XCircle className="w-4 h-4" /> No coincide
                          </span>
                        )}
                      </div>
                      <RhythmFigureSvg pattern={pat} compact />
                    </button>
                  )
                })}
              </div>
            )}

            {/* Explicación pedagógica + Botón Continuar */}
            {selectedAnswer !== null && (
              <div
                className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  selectedAnswer === currentQ.correctIndex
                    ? "bg-emerald-50 border border-emerald-200"
                    : "bg-amber-50 border border-amber-200"
                }`}
              >
                <div className="space-y-0.5">
                  <p
                    className={`text-xs font-black uppercase tracking-wider ${
                      selectedAnswer === currentQ.correctIndex
                        ? "text-emerald-700"
                        : "text-amber-800"
                    }`}
                  >
                    {selectedAnswer === currentQ.correctIndex
                      ? "¡Exacto!"
                      : "Tip de lectura"}
                  </p>
                  <p className="text-xs sm:text-sm font-semibold text-neutral-800 text-pretty">
                    {currentQ.explanation}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleQuizNext}
                  className="min-h-11 px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-black whitespace-nowrap cursor-pointer"
                >
                  Continuar →
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    )
  }

  // ==========================================================================
  // VISTA 2: MAPA DE MUNDOS ESTILO SUPER MARIO + HUD DE GAMIFICACIÓN
  // ==========================================================================
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-28 space-y-6">
      {/* Navegación rápida entre Drum Studio y Aventura Rítmica */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-2xl bg-neutral-200/70 p-1 text-xs font-black">
          <Link
            href="/dashboard/practica"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-neutral-600 hover:text-neutral-900 transition-colors"
          >
            <Sliders className="w-3.5 h-3.5" />
            Drum Studio
          </Link>
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-violet-700 shadow-xs">
            <Gamepad2 className="w-3.5 h-3.5" />
            Aventura Rítmica
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowVault(true)}
            className="inline-flex items-center gap-1.5 min-h-10 px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-black text-amber-900 cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-amber-600" />
            Premios ({progress.trophies.length}/{TROPHIES.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            aria-label="Calibrar audio Bluetooth"
            className="inline-flex items-center gap-1.5 min-h-10 px-3 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer"
          >
            <Settings2 className="w-4 h-4" />
            <span className="hidden sm:inline">Audio</span>
          </button>
        </div>
      </div>

      {/* HUD Principal del Jugador */}
      <section className="rounded-3xl bg-neutral-950 text-white p-5 sm:p-6 shadow-md relative overflow-hidden">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="space-y-2 max-w-md">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-violet-500/20 border border-violet-400/30 text-[11px] font-black text-violet-300">
              <span>NIVEL {rank.level}</span>
              <span>·</span>
              <span>{rank.title}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-balance">
              Khora Rhythm Quest
            </h1>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400">
                <span>Progreso al Nivel {rank.level + 1}</span>
                <span>
                  {rank.currentLevelXp} / {rank.nextLevelXp} XP
                </span>
              </div>
              <div className="h-2.5 rounded-full bg-neutral-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-amber-400 transition-all duration-500"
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

          {/* Contadores Arcade: Estrellas, Monedas, Racha */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
            <div className="rounded-2xl bg-neutral-900 border border-neutral-800 px-3.5 py-3 text-center">
              <div className="text-lg sm:text-xl font-black text-amber-400 flex items-center justify-center gap-1">
                <Star className="w-4 h-4 fill-amber-400" />
                <span>{totalStars}</span>
                <span className="text-xs text-neutral-500">/{MAX_STARS_TOTAL}</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Estrellas
              </div>
            </div>

            <div className="rounded-2xl bg-neutral-900 border border-neutral-800 px-3.5 py-3 text-center">
              <div className="text-lg sm:text-xl font-black text-amber-300">
                🪙 {progress.coins}
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Monedas
              </div>
            </div>

            <div className="rounded-2xl bg-neutral-900 border border-neutral-800 px-3.5 py-3 text-center">
              <div className="text-lg sm:text-xl font-black text-orange-400 flex items-center justify-center gap-1">
                <Flame className="w-4 h-4 fill-orange-400" />
                <span>{progress.streakDays}d</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                Racha
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Mapa de 4 Mundos Progresivos estilo Super Mario World */}
      <div className="space-y-6">
        {RHYTHM_WORLDS.map((world) => {
          const worldUnlocked = totalStars >= world.requiredStars
          const worldStars = world.stages.reduce(
            (acc, s) => acc + (progress.stageStars[s.id] || 0),
            0
          )
          const worldMaxStars = world.stages.length * 3

          return (
            <section
              key={world.id}
              className={`rounded-3xl border overflow-hidden transition-opacity ${
                worldUnlocked
                  ? "bg-white border-neutral-200/90 shadow-xs"
                  : "bg-neutral-100/80 border-neutral-200/70 opacity-85"
              }`}
            >
              {/* Banner del Mundo */}
              <div
                className={`bg-gradient-to-r ${world.themeGradient} text-white px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
              >
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded-2xl bg-white/20 backdrop-blur-xs flex items-center justify-center text-2xl shadow-inner">
                    {world.badgeEmoji}
                  </span>
                  <div>
                    <h2 className="text-lg sm:text-xl font-black tracking-tight">
                      {world.name}
                    </h2>
                    <p className="text-xs sm:text-sm text-white/90 font-medium">
                      {world.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 self-start sm:self-center">
                  {worldUnlocked ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/25 text-xs font-black">
                      <Star className="w-3.5 h-3.5 fill-amber-300 text-amber-300" />
                      {worldStars} / {worldMaxStars}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/35 text-xs font-black">
                      <Lock className="w-3.5 h-3.5" />
                      Requiere {world.requiredStars} ⭐
                    </span>
                  )}
                </div>
              </div>

              {/* Camino de 4 Nodos Conectados (Etapa 1 -> 2 -> 3 -> 👑 Jefe 4) */}
              <div className="p-5 sm:p-6 relative">
                {/* Línea punteada horizontal conectora en desktop */}
                <div
                  className="hidden lg:block absolute left-16 right-16 top-[4.25rem] h-1 border-t-4 border-dashed border-neutral-200 pointer-events-none"
                  aria-hidden="true"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 relative z-10">
                  {world.stages.map((stage) => {
                    const unlocked = isStageUnlocked(stage, progress)
                    const stars = progress.stageStars[stage.id] || 0
                    const isNextHere = nextSuggestedStageId === stage.id
                    const badge = getModeBadge(stage.mode)
                    const BadgeIcon = badge.icon

                    return (
                      <button
                        key={stage.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => unlocked && handleEnterStage(stage)}
                        className={`group relative rounded-2xl border-2 p-4 text-left flex flex-col justify-between gap-3 transition-all ${
                          !unlocked
                            ? "bg-neutral-50 border-neutral-200/80 text-neutral-400 cursor-not-allowed"
                            : isNextHere
                              ? "bg-white border-violet-500 shadow-md shadow-violet-500/10 hover:-translate-y-0.5 cursor-pointer"
                              : stars > 0
                                ? "bg-white border-neutral-200 hover:border-violet-400 hover:-translate-y-0.5 cursor-pointer"
                                : "bg-white border-neutral-300 hover:border-violet-400 cursor-pointer"
                        }`}
                      >
                        {/* Indicador saltarín "¡JUGAR!" en la etapa actual */}
                        {isNextHere && (
                          <span className="absolute -top-3 right-3 px-2.5 py-0.5 rounded-full bg-violet-600 text-white text-[10px] font-black uppercase tracking-wider shadow animate-bounce">
                            ¡Tu turno!
                          </span>
                        )}

                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            {/* Medallón circular estilo nodo de Mario */}
                            <div
                              className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-sm shadow-xs ${
                                !unlocked
                                  ? "bg-neutral-200 text-neutral-400"
                                  : stage.isBoss
                                    ? "bg-rose-600 text-white"
                                    : stars === 3
                                      ? "bg-amber-400 text-neutral-950"
                                      : "bg-neutral-900 text-white group-hover:bg-violet-600 transition-colors"
                              }`}
                            >
                              {!unlocked ? (
                                <Lock className="w-4 h-4" />
                              ) : stage.isBoss ? (
                                <Crown className="w-5 h-5" />
                              ) : (
                                stage.code
                              )}
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black ${
                                unlocked
                                  ? badge.color
                                  : "bg-neutral-200/70 text-neutral-500"
                              }`}
                            >
                              <BadgeIcon className="w-3 h-3" />
                              {badge.label}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-sm font-black text-neutral-900 leading-snug">
                              {stage.title}
                            </h3>
                            <p className="text-xs text-neutral-500 mt-0.5 line-clamp-2">
                              {stage.subtitle}
                            </p>
                          </div>
                        </div>

                        {/* Estrellas ganadas de la etapa + recompensa */}
                        <div className="pt-2 border-t border-neutral-100 flex items-center justify-between">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3].map((n) => (
                              <Star
                                key={n}
                                className={`w-4 h-4 ${
                                  stars >= n
                                    ? "text-amber-400 fill-amber-400"
                                    : "text-neutral-200 fill-neutral-200"
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[11px] font-black text-neutral-400">
                            +{stage.rewardCoins} 🪙
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>
          )
        })}
      </div>

      {/* MODAL: VITRINA DE PREMIOS Y SONIDOS DESBLOQUEABLES */}
      {showVault && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowVault(false)}
        >
          <div
            className="w-full max-w-xl rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-neutral-950 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trophy className="w-5 h-5 text-amber-400" />
                <h2 className="text-base font-black">
                  Vitrina de Trofeos y Kits Gretsch
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowVault(false)}
                aria-label="Cerrar vitrina"
                className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Selector de Kit de Sonido para los niveles Tap */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-widest text-neutral-400">
                  Tu Sonido Activo para Niveles Tap
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {AVAILABLE_KITS.map((kit) => {
                    const isUnlocked =
                      !kit.requiredTrophy ||
                      progress.trophies.includes(kit.requiredTrophy)
                    const isSelected = selectedKit.id === kit.id
                    return (
                      <button
                        key={kit.id}
                        type="button"
                        disabled={!isUnlocked}
                        onClick={() => {
                          if (!isUnlocked) return
                          persistProgress((prev) => ({
                            ...prev,
                            selectedKitId: kit.id,
                          }))
                          playArcadeSfx("coin")
                          toast.success(`Sonido activo: ${kit.label}`)
                        }}
                        className={`p-3.5 rounded-2xl border-2 text-left flex items-center justify-between gap-2 transition-all ${
                          !isUnlocked
                            ? "bg-neutral-50 border-neutral-200 text-neutral-400 cursor-not-allowed"
                            : isSelected
                              ? "bg-violet-50 border-violet-600 text-violet-950 cursor-pointer"
                              : "bg-white border-neutral-200 hover:border-violet-300 cursor-pointer"
                        }`}
                      >
                        <div>
                          <p className="text-xs font-black">{kit.label}</p>
                          <p className="text-[11px] text-neutral-500">
                            {isUnlocked
                              ? isSelected
                                ? "Equipado ahora"
                                : "Toca para equipar"
                              : "Derrota al Jefe del mundo"}
                          </p>
                        </div>
                        {!isUnlocked ? (
                          <Lock className="w-4 h-4 flex-shrink-0" />
                        ) : isSelected ? (
                          <CheckCircle2 className="w-4 h-4 text-violet-600 flex-shrink-0" />
                        ) : null}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Colección de Medallas y Trofeos */}
              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-widest text-neutral-400">
                  Trofeos de la Aventura ({progress.trophies.length}/{TROPHIES.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {TROPHIES.map((tr) => {
                    const owned = progress.trophies.includes(tr.id)
                    return (
                      <div
                        key={tr.id}
                        className={`rounded-2xl border p-3.5 flex items-start gap-3 ${
                          owned
                            ? "bg-amber-50/60 border-amber-200"
                            : "bg-neutral-50 border-neutral-200 opacity-60"
                        }`}
                      >
                        <div className="w-11 h-11 rounded-2xl bg-white border border-neutral-200 flex items-center justify-center text-xl flex-shrink-0">
                          {owned ? tr.icon : "🔒"}
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-black text-neutral-900">
                            {tr.title}
                          </p>
                          <p className="text-[11px] text-neutral-500 leading-snug mt-0.5">
                            {tr.description}
                          </p>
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

      {/* MODAL: CALIBRACIÓN DE LATENCIA BLUETOOTH */}
      {showCalibration && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowCalibration(false)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-white border border-neutral-200 shadow-2xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-violet-600" />
                <h2 className="text-base font-black text-neutral-900">
                  Calibración de Audio (Audífonos)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowCalibration(false)}
                aria-label="Cerrar calibración"
                className="w-8 h-8 rounded-lg bg-neutral-100 hover:bg-neutral-200 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-neutral-600 leading-relaxed text-pretty">
              Si juegas con parlante del celular o audífonos con cable, déjalo en{" "}
              <strong>0 ms</strong>. Si usas audífonos Bluetooth (como AirPods) y sientes que
              el juego te marca &ldquo;Un pelo tarde&rdquo;, súbelo a{" "}
              <strong>+60 ms o +100 ms</strong>.
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs font-black">
                <span className="text-neutral-500">Compensación Bluetooth</span>
                <span className="text-violet-700 tabular-nums">
                  {progress.latencyOffsetMs > 0 ? `+${progress.latencyOffsetMs}` : progress.latencyOffsetMs} ms
                </span>
              </div>
              <input
                type="range"
                min={-80}
                max={180}
                step={10}
                value={progress.latencyOffsetMs}
                onChange={(e) => {
                  const val = Number(e.target.value)
                  persistProgress((prev) => ({ ...prev, latencyOffsetMs: val }))
                }}
                className="w-full accent-violet-600 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-bold text-neutral-400">
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 0 }))
                  }
                  className="hover:text-neutral-900 cursor-pointer"
                >
                  0 ms (Parlante / Cable)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 85 }))
                  }
                  className="hover:text-violet-700 cursor-pointer"
                >
                  +85 ms (AirPods / Bluetooth)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
