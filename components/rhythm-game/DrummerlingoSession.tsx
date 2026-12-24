"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import {
  generateDrummerlingoSession,
  type DrummerlingoDrill,
} from "@/lib/drummerlingoPool"
import { playArcadeSfx, type RhythmPattern16 } from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import {
  PixelHeart,
  VoxelEnemySprite,
  VoxelHeroSprite,
} from "@/components/rhythm-game/VoxelPixelArt"
import type { TapStageResult } from "@/components/rhythm-game/RhythmTapStage"

interface DrummerlingoSessionProps {
  worldId: number
  sessionMode: "EAR_FOCUS" | "ECHO_FOCUS" | "BOSS_SHIELD"
  crownTier: number
  arenaImage: string
  enemyName: string
  enemyKind: Parameters<typeof VoxelEnemySprite>[0]["kind"]
  rightPiece: DrumPiece
  stickTier: "wood" | "iron" | "diamond" | "netherite"
  latencyOffsetMs: number
  onCancel: () => void
  onFinish: (result: TapStageResult & { practiceSeconds: number }) => void
}

function playBarWithPulse(
  pattern: RhythmPattern16,
  bpm: number,
  onBeat?: (beat: number, hasHit: boolean) => void,
  onStep?: (step: number) => void
): () => void {
  const ctx = drumAudioEngine.ensureContext()
  drumAudioEngine.loadRealSamples().catch(() => {})
  const secPer16 = 60 / bpm / 4
  const startAt = ctx.currentTime + 0.08
  const timers: number[] = []

  for (let step = 0; step < 16; step++) {
    const t = startAt + step * secPer16

    if (step % 4 === 0) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "square"
      osc.frequency.value = step === 0 ? 1174.66 : 783.99
      g.gain.setValueAtTime(step === 0 ? 0.09 : 0.06, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.04)
    }

    const kk = pattern.kick?.[step] || 0
    const sn = pattern.snare?.[step] || 0
    const tm = pattern.tom?.[step] || 0
    const anyHit = kk > 0 || sn > 0 || tm > 0

    if (kk > 0) drumAudioEngine.triggerPiece("kick", t, 0.96)
    if (sn > 0) drumAudioEngine.triggerPiece("snare", t, 0.96)
    if (tm > 0) drumAudioEngine.triggerPiece("tom1", t, 0.96)

    const delayMs = Math.max(0, (t - ctx.currentTime) * 1000)
    if (onBeat && (step % 4 === 0 || anyHit)) {
      const b = Math.floor(step / 4) + 1
      timers.push(window.setTimeout(() => onBeat(b, anyHit), delayMs))
    }
    if (onStep) {
      timers.push(window.setTimeout(() => onStep(step), delayMs))
    }
  }

  const endMs = Math.max(0, (startAt + 16 * secPer16 - ctx.currentTime) * 1000)
  timers.push(
    window.setTimeout(() => {
      onBeat?.(0, false)
      onStep?.(-1)
    }, endMs)
  )

  return () => {
    timers.forEach((id) => window.clearTimeout(id))
    onBeat?.(0, false)
    onStep?.(-1)
  }
}

export function DrummerlingoSession({
  worldId,
  sessionMode,
  crownTier,
  arenaImage,
  enemyName,
  enemyKind,
  rightPiece,
  stickTier,
  latencyOffsetMs,
  onCancel,
  onFinish,
}: DrummerlingoSessionProps) {
  const [queue, setQueue] = useState< Array<{ drill: DrummerlingoDrill; isRetry?: boolean }> >(() =>
    generateDrummerlingoSession(worldId, sessionMode, crownTier).map((drill) => ({
      drill,
      isRetry: false,
    }))
  )
  const initialGoalCountRef = useRef<number>(
    sessionMode === "BOSS_SHIELD" ? 4 : sessionMode === "ECHO_FOCUS" ? 8 : 10
  )

  const [cursorIdx, setCursorIdx] = useState(0)
  const [masteredCount, setMasteredCount] = useState(0)
  const [firstTryMistakes, setFirstTryMistakes] = useState(0)
  const [hearts, setHearts] = useState(5)
  const [streak, setStreak] = useState(0)
  const [maxStreak, setMaxStreak] = useState(0)
  const [score, setScore] = useState(0)

  // Estados interactivos del drill actual
  const [pickedIndex, setPickedIndex] = useState<number | null>(null)
  const [playingAudioSlot, setPlayingAudioSlot] = useState<"main" | "A" | "B" | null>(null)
  const [activeBeat, setActiveBeat] = useState(0)
  const [noteFlash, setNoteFlash] = useState(false)
  const [revealStep, setRevealStep] = useState(-1)
  const [heroAnim, setHeroAnim] = useState<"idle" | "hit" | "hurt">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)

  // Estado específico para drill ECHO_TAP (Semáforo 8 tiempos)
  const [echoPhase, setEchoPhase] = useState<
    "idle" | "countin" | "rival" | "player" | "done"
  >("idle")
  const [echoCountdown, setEchoCountdown] = useState(4)
  const [echoTimelineBeat, setEchoTimelineBeat] = useState(0) // 1..4 rival, 5..8 jugador
  const [echoRivalBeats, setEchoRivalBeats] = useState<number[]>([])
  const [echoPlayerBeats, setEchoPlayerBeats] = useState<number[]>([])
  const [echoPadFlash, setEchoPadFlash] = useState(false)

  // Resultado evaluado del ejercicio actual para el banner inferior tipo Duolingo
  const [feedback, setFeedback] = useState<{
    ok: boolean
    headline: string
    detail: string
  } | null>(null)

  const sessionStartMsRef = useRef<number>(Date.now())
  const stopAudioRef = useRef<(() => void) | null>(null)
  const echoTimersRef = useRef<number[]>([])
  const echoStartAudioRef = useRef<number>(0)
  const echoPlayerStartRelRef = useRef<number>(0)
  const echoTargetsRef = useRef<Array<{ time: number; matched: boolean }>>([])
  const echoStrayRef = useRef<number>(0)

  const currentItem = queue[cursorIdx]
  const currentDrill = currentItem?.drill

  const stopAllAudio = useCallback(() => {
    stopAudioRef.current?.()
    stopAudioRef.current = null
    echoTimersRef.current.forEach((id) => window.clearTimeout(id))
    echoTimersRef.current = []
    setPlayingAudioSlot(null)
    setActiveBeat(0)
    setRevealStep(-1)
  }, [])

  useEffect(() => {
    drumAudioEngine.loadRealSamples().catch(() => {})
    return () => stopAllAudio()
  }, [stopAllAudio])

  // Auto-reproducir cuando entra un ejercicio de tipo LISTEN_PICK_SCORE
  useEffect(() => {
    if (!currentDrill) return
    setPickedIndex(null)
    setFeedback(null)
    setEchoPhase("idle")
    setEchoTimelineBeat(0)
    setEchoRivalBeats([])
    setEchoPlayerBeats([])

    if (currentDrill.kind === "LISTEN_PICK_SCORE") {
      const id = window.setTimeout(() => {
        setPlayingAudioSlot("main")
        stopAudioRef.current = playBarWithPulse(
          currentDrill.target,
          currentDrill.bpm,
          (b, hit) => {
            setActiveBeat(b)
            if (hit) {
              setNoteFlash(true)
              window.setTimeout(() => setNoteFlash(false), 100)
            }
            if (b === 0) setPlayingAudioSlot(null)
          }
        )
      }, 280)
      return () => window.clearTimeout(id)
    }
  }, [currentDrill])

  function registerDrillOutcome(ok: boolean, detail: string) {
    if (!currentItem) return

    if (ok) {
      const nextMastered = masteredCount + 1
      const nextStreak = streak + 1
      setMasteredCount(nextMastered)
      setStreak(nextStreak)
      setMaxStreak((m) => Math.max(m, nextStreak))
      setScore((s) => s + 120 + nextStreak * 15)
      setHeroAnim("hit")
      setEnemyHurt(true)
      playArcadeSfx("correct")
      window.setTimeout(() => {
        setHeroAnim("idle")
        setEnemyHurt(false)
      }, 250)

      setFeedback({
        ok: true,
        headline:
          nextStreak >= 4
            ? `🔥 ¡DOMINADO! (${nextStreak} seguidas)`
            : "✅ ¡MUY BIEN!",
        detail,
      })
    } else {
      const nextHearts = Math.max(0, hearts - 1)
      setHearts(nextHearts)
      setStreak(0)
      if (!currentItem.isRetry) {
        setFirstTryMistakes((m) => m + 1)
      }
      setHeroAnim("hurt")
      playArcadeSfx("wrong")
      window.setTimeout(() => setHeroAnim("idle"), 280)

      // Mecánica Duolingo: re-encolar al final de la sesión para obligar a demostrar dominio real
      if (nextHearts > 0) {
        setQueue((prev) => [...prev, { drill: currentItem.drill, isRetry: true }])
      }

      setFeedback({
        ok: false,
        headline:
          nextHearts > 0
            ? "🔁 Lo repasaremos al final para asegurar dominio"
            : "💔 Te quedaste sin corazones",
        detail,
      })
    }
  }

  function handleListenMain(slow = false) {
    if (!currentDrill || currentDrill.kind !== "LISTEN_PICK_SCORE") return
    stopAllAudio()
    setPlayingAudioSlot("main")
    const bpm = slow ? Math.max(50, Math.round(currentDrill.bpm * 0.74)) : currentDrill.bpm
    stopAudioRef.current = playBarWithPulse(
      currentDrill.target,
      bpm,
      (b, hit) => {
        setActiveBeat(b)
        if (hit) {
          setNoteFlash(true)
          window.setTimeout(() => setNoteFlash(false), 100)
        }
        if (b === 0) setPlayingAudioSlot(null)
      },
      pickedIndex !== null ? (s) => setRevealStep(s) : undefined
    )
  }

  function handlePlayAudioOption(slotIdx: 0 | 1) {
    if (!currentDrill || currentDrill.kind !== "READ_PICK_AUDIO") return
    stopAllAudio()
    const slotLabel = slotIdx === 0 ? "A" : "B"
    setPlayingAudioSlot(slotLabel)
    stopAudioRef.current = playBarWithPulse(
      currentDrill.audioOptions[slotIdx],
      currentDrill.bpm,
      (b) => {
        setActiveBeat(b)
        if (b === 0) setPlayingAudioSlot(null)
      },
      slotIdx === currentDrill.correctAudioIndex && pickedIndex !== null
        ? (s) => setRevealStep(s)
        : undefined
    )
  }

  function handlePickListenOption(idx: number) {
    if (!currentDrill || currentDrill.kind !== "LISTEN_PICK_SCORE" || feedback) return
    stopAllAudio()
    setPickedIndex(idx)
    const ok = idx === currentDrill.correctIndex
    registerDrillOutcome(ok, currentDrill.explanation)

    if (ok) {
      window.setTimeout(() => {
        stopAudioRef.current = playBarWithPulse(
          currentDrill.target,
          currentDrill.bpm,
          undefined,
          (s) => setRevealStep(s)
        )
      }, 220)
    }
  }

  function handleConfirmReadAudioOption(idx: 0 | 1) {
    if (!currentDrill || currentDrill.kind !== "READ_PICK_AUDIO" || feedback) return
    stopAllAudio()
    setPickedIndex(idx)
    const ok = idx === currentDrill.correctAudioIndex
    registerDrillOutcome(
      ok,
      `El Audio ${currentDrill.correctAudioIndex === 0 ? "A" : "B"} coincide con la partitura. ${currentDrill.explanation}`
    )
  }

  // Iniciar ronda ECHO_TAP de 8 tiempos (4 rojos Rival -> 4 verdes Alumno)
  const startEchoDrill = useCallback(() => {
    if (!currentDrill || currentDrill.kind !== "ECHO_TAP") return
    stopAllAudio()

    const ctx = drumAudioEngine.ensureContext()
    drumAudioEngine.loadRealSamples().catch(() => {})

    const secPerBeat = 60 / currentDrill.bpm
    const secPer16 = secPerBeat / 4
    const barSec = 16 * secPer16
    const countInSec = 4 * secPerBeat
    const t0 = ctx.currentTime + 0.1

    echoStartAudioRef.current = t0
    echoStrayRef.current = 0
    setEchoRivalBeats([])
    setEchoPlayerBeats([])
    setEchoTimelineBeat(0)
    setEchoCountdown(4)
    setEchoPhase("countin")

    for (let b = 0; b < 4; b++) {
      const t = t0 + b * secPerBeat
      const rem = 4 - b
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "square"
      osc.frequency.value = b === 3 ? 1174.66 : 783.99
      g.gain.setValueAtTime(0.08, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.045)

      echoTimersRef.current.push(
        window.setTimeout(
          () => setEchoCountdown(rem),
          Math.max(0, (t - ctx.currentTime) * 1000)
        )
      )
    }

    const enemyStart = t0 + countInSec
    echoTimersRef.current.push(
      window.setTimeout(
        () => setEchoPhase("rival"),
        Math.max(0, (enemyStart - ctx.currentTime) * 1000)
      )
    )

    for (let s = 0; s < 16; s++) {
      const t = enemyStart + s * secPer16
      const bNum = Math.floor(s / 4) + 1
      if (s % 4 === 0) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = "square"
        osc.frequency.value = s === 0 ? 987.77 : 659.25
        g.gain.setValueAtTime(0.07, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
        osc.connect(g)
        g.connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.035)

        echoTimersRef.current.push(
          window.setTimeout(
            () => setEchoTimelineBeat(bNum),
            Math.max(0, (t - ctx.currentTime) * 1000)
          )
        )
      }
      if ((currentDrill.target.snare?.[s] || 0) > 0) {
        drumAudioEngine.triggerPiece("tom1", t, 0.96)
        echoTimersRef.current.push(
          window.setTimeout(() => {
            setEchoRivalBeats((prev) =>
              prev.includes(bNum) ? prev : [...prev, bNum]
            )
          }, Math.max(0, (t - ctx.currentTime) * 1000))
        )
      }
    }

    const playerStart = enemyStart + barSec
    echoPlayerStartRelRef.current = playerStart - t0

    const targets: Array<{ time: number; matched: boolean }> = []
    for (let s = 0; s < 16; s++) {
      const t = playerStart + s * secPer16
      const pbNum = Math.floor(s / 4) + 5
      if (s % 4 === 0) {
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = "square"
        osc.frequency.value = s === 0 ? 1318.51 : 783.99
        g.gain.setValueAtTime(s === 0 ? 0.12 : 0.08, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.035)
        osc.connect(g)
        g.connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.04)

        echoTimersRef.current.push(
          window.setTimeout(
            () => setEchoTimelineBeat(pbNum),
            Math.max(0, (t - ctx.currentTime) * 1000)
          )
        )
      }
      if (s % 2 === 0) drumAudioEngine.triggerPiece("hihat_closed", t, 0.32)
      if ((currentDrill.target.snare?.[s] || 0) > 0) {
        targets.push({ time: t - t0, matched: false })
      }
    }
    echoTargetsRef.current = targets

    echoTimersRef.current.push(
      window.setTimeout(
        () => setEchoPhase("player"),
        Math.max(0, (playerStart - ctx.currentTime - 0.12) * 1000)
      )
    )

    const evalTime = playerStart + barSec + 0.24
    echoTimersRef.current.push(
      window.setTimeout(() => {
        const total = Math.max(1, echoTargetsRef.current.length)
        const matched = echoTargetsRef.current.filter((x) => x.matched).length
        const penalty = Math.min(matched, Math.floor(echoStrayRef.current / 2))
        const effective = Math.max(0, matched - penalty)
        const acc = Math.round((effective / total) * 100)

        setEchoTimelineBeat(0)
        setEchoPhase("done")
        registerDrillOutcome(
          acc >= 68,
          `Precisión de eco: ${acc}%. ${currentDrill.explanation}`
        )
      }, Math.max(0, (evalTime - ctx.currentTime) * 1000))
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDrill, stopAllAudio])

  const handleEchoTap = useCallback(() => {
    if (!currentDrill || currentDrill.kind !== "ECHO_TAP") return
    drumAudioEngine.triggerPiece(rightPiece, undefined, 0.98)
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(10)
      } catch {
        // ignore
      }
    }
    setEchoPadFlash(true)
    window.setTimeout(() => setEchoPadFlash(false), 110)

    if (echoPhase !== "player" && echoPhase !== "rival") return
    const ctx = drumAudioEngine.ensureContext()
    const rel =
      ctx.currentTime - echoStartAudioRef.current - latencyOffsetMs / 1000
    const secPerBeat = 60 / currentDrill.bpm
    const barSec = 4 * secPerBeat

    const relInPlayer = rel - echoPlayerStartRelRef.current
    if (relInPlayer >= -0.15 && relInPlayer <= barSec + 0.15) {
      const bIdx = Math.min(4, Math.max(1, Math.floor(relInPlayer / secPerBeat) + 1))
      setEchoPlayerBeats((prev) => (prev.includes(bIdx) ? prev : [...prev, bIdx]))
    }

    let bestIdx = -1
    let bestAbs = Infinity
    echoTargetsRef.current.forEach((item, idx) => {
      if (item.matched) return
      const d = Math.abs(rel - item.time)
      if (d < bestAbs) {
        bestAbs = d
        bestIdx = idx
      }
    })
    if (bestIdx >= 0 && bestAbs <= 0.175) {
      echoTargetsRef.current[bestIdx].matched = true
    } else if (echoPhase === "player") {
      echoStrayRef.current += 1
    }
  }, [currentDrill, echoPhase, latencyOffsetMs, rightPiece])

  function handleContinue() {
    stopAllAudio()
    const practiceSeconds = Math.max(
      10,
      Math.round((Date.now() - sessionStartMsRef.current) / 1000)
    )

    if (hearts <= 0) {
      onFinish({
        passed: false,
        accuracyPct: Math.round(
          (masteredCount / Math.max(1, initialGoalCountRef.current)) * 100
        ),
        score,
        maxCombo: maxStreak,
        perfectCount: masteredCount,
        goodCount: 0,
        missCount: 5,
        starsEarned: 0,
        practiceSeconds,
      })
      return
    }

    const nextCursor = cursorIdx + 1
    if (nextCursor < queue.length) {
      setCursorIdx(nextCursor)
      return
    }

    // ¡Demostró dominio del 100% de la cola (incluyendo todos los repasos)!
    const firstTryAcc = Math.max(
      60,
      Math.round(
        ((initialGoalCountRef.current - firstTryMistakes) /
          Math.max(1, initialGoalCountRef.current)) *
          100
      )
    )
    const stars: 1 | 2 | 3 =
      firstTryMistakes === 0 ? 3 : firstTryMistakes <= 2 ? 2 : 1

    playArcadeSfx("victory")
    onFinish({
      passed: true,
      accuracyPct: firstTryAcc,
      score: score + hearts * 40,
      maxCombo: maxStreak,
      perfectCount: masteredCount,
      goodCount: 0,
      missCount: firstTryMistakes,
      starsEarned: stars,
      practiceSeconds,
    })
  }

  if (!currentDrill) return null

  const goalTotal = initialGoalCountRef.current
  const masteryPct = Math.min(100, Math.round((masteredCount / goalTotal) * 100))

  return (
    <div className="space-y-3 font-mono select-none">
      {/* BARRA SUPERIOR COMPACTA ESTILO DUOLINGO MOBILE */}
      <div className="bg-[#18181b] border-4 border-black px-3 py-2.5 text-white flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => {
            stopAllAudio()
            onCancel()
          }}
          aria-label="Salir de la sesión"
          className="w-9 h-9 bg-[#27272a] hover:bg-[#3f3f46] border-2 border-black flex items-center justify-center text-xs font-black cursor-pointer flex-shrink-0"
        >
          ✕
        </button>

        {/* Barra Verde de Dominio Drummerlingo */}
        <div className="flex-1 space-y-1 min-w-0">
          <div className="flex items-center justify-between text-[10px] font-black uppercase">
            <span className="text-lime-400 truncate">
              {currentItem.isRetry
                ? "🔁 REPASO DE DOMINIO"
                : `DOMINIO ${masteredCount}/${goalTotal}`}
            </span>
            {streak >= 2 && (
              <span className="text-amber-300">🔥 {streak}</span>
            )}
          </div>
          <div className="h-3.5 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className="h-full bg-lime-400 transition-all duration-300"
              style={{ width: `${masteryPct}%` }}
            />
          </div>
        </div>

        {/* Corazones compactos */}
        <div className="flex items-center gap-1 flex-shrink-0" aria-label={`${hearts} corazones`}>
          <PixelHeart filled={hearts > 0} size={18} />
          <span className="text-xs font-black text-rose-400">{hearts}</span>
        </div>
      </div>

      {/* MINI ARENA VOXEL COMPACTA + PROMPT DEL EJERCICIO */}
      <div
        className="relative border-4 border-black overflow-hidden px-3.5 py-2.5 text-white"
        style={{
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          imageRendering: "pixelated",
        }}
      >
        <div className="absolute inset-0 bg-black/75" />
        <div className="relative z-10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <VoxelHeroSprite state={heroAnim} stickTier={stickTier} scale={2.2} />
            <div className="min-w-0">
              <span className="inline-block px-2 py-0.5 bg-amber-400 text-black text-[10px] font-black uppercase">
                {currentDrill.kind === "LISTEN_PICK_SCORE"
                  ? "🎧 OÍDO → PARTITURA"
                  : currentDrill.kind === "READ_PICK_AUDIO"
                    ? "👀 LECTURA → AUDIO"
                    : "🦜 ECO EN VIVO"}
              </span>
              <h2 className="text-xs sm:text-sm font-black text-white mt-1 leading-snug">
                {currentDrill.prompt}
              </h2>
            </div>
          </div>
          <div className="hidden sm:block flex-shrink-0">
            <VoxelEnemySprite kind={enemyKind} hurt={enemyHurt} scale={2.6} />
          </div>
        </div>
      </div>

      {/* =====================================================================
          DRILL TIPO 1: ESCUCHA LA GRETSCH -> ELIGE ENTRE 3 PARTITURAS
         ===================================================================== */}
      {currentDrill.kind === "LISTEN_PICK_SCORE" && (
        <div className="space-y-2.5">
          <div className="bg-[#18181b] border-2 border-black p-2.5 flex items-center justify-between gap-2 text-white">
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4].map((b) => {
                const lit = activeBeat === b && playingAudioSlot === "main"
                return (
                  <span
                    key={b}
                    className={`w-8 h-8 border-2 border-black flex items-center justify-center text-xs font-black ${
                      lit && noteFlash
                        ? "bg-amber-300 text-black scale-110"
                        : lit
                          ? "bg-sky-500 text-white"
                          : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {b}
                  </span>
                )
              })}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => handleListenMain(false)}
                className="min-h-10 px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black font-black text-xs uppercase cursor-pointer"
              >
                🔊 Escuchar
              </button>
              <button
                type="button"
                onClick={() => handleListenMain(true)}
                className="min-h-10 px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-cyan-300 border-2 border-black font-black text-xs uppercase cursor-pointer"
              >
                🐢 Lento
              </button>
            </div>
          </div>

          <div className="space-y-2">
            {currentDrill.options.map((pat, idx) => {
              const isPicked = pickedIndex === idx
              const isRight = idx === currentDrill.correctIndex
              let style =
                "bg-[#f7f2e4] border-[#451a03] hover:border-violet-600"
              if (feedback) {
                if (isRight) style = "bg-emerald-50 border-emerald-600"
                else if (isPicked) style = "bg-rose-50 border-rose-600"
                else style = "bg-[#f7f2e4] border-zinc-400 opacity-50"
              }
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={Boolean(feedback)}
                  onClick={() => handlePickListenOption(idx)}
                  className={`w-full border-4 p-2 text-left transition-all cursor-pointer ${style}`}
                >
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="px-1.5 py-0.5 bg-[#451a03] text-amber-200 text-[10px] font-black">
                      OPCIÓN {String.fromCharCode(65 + idx)}
                    </span>
                    {feedback && isRight && (
                      <span className="text-[10px] font-black text-emerald-700">
                        ✅ CORRECTA
                      </span>
                    )}
                  </div>
                  <RhythmFigureSvg
                    pattern={pat}
                    activeStep={feedback && isRight ? revealStep : -1}
                    compact
                  />
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          DRILL TIPO 2: LEE LA PARTITURA -> ELIGE CUÁL DE LOS 2 AUDIOS COINCIDE
         ===================================================================== */}
      {currentDrill.kind === "READ_PICK_AUDIO" && (
        <div className="space-y-3">
          <div className="bg-[#f7f2e4] border-4 border-[#451a03] p-2.5">
            <div className="text-[10px] font-black text-[#78350f] mb-1">
              📖 LEE ESTE COMPÁS EN TU MENTE:
            </div>
            <RhythmFigureSvg
              pattern={currentDrill.writtenScore}
              activeStep={revealStep}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {([0, 1] as const).map((slotIdx) => {
              const letter = slotIdx === 0 ? "A" : "B"
              const isPlayingThis = playingAudioSlot === letter
              const isPicked = pickedIndex === slotIdx
              const isRight = slotIdx === currentDrill.correctAudioIndex

              return (
                <div
                  key={letter}
                  className={`border-4 border-black p-3 space-y-2.5 ${
                    feedback
                      ? isRight
                        ? "bg-emerald-950 text-white"
                        : isPicked
                          ? "bg-rose-950 text-white"
                          : "bg-zinc-900 text-zinc-500"
                      : "bg-[#18181b] text-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => handlePlayAudioOption(slotIdx)}
                    className={`w-full min-h-12 px-4 py-2.5 border-2 border-black font-black text-xs uppercase cursor-pointer ${
                      isPlayingThis
                        ? "bg-amber-300 text-black animate-pulse"
                        : "bg-[#27272a] hover:bg-[#3f3f46] text-amber-300"
                    }`}
                  >
                    {isPlayingThis
                      ? `🔊 Sonando Audio ${letter}…`
                      : `🔊 Escuchar Audio ${letter}`}
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(feedback)}
                    onClick={() => handleConfirmReadAudioOption(slotIdx)}
                    className="w-full min-h-12 px-4 py-2.5 bg-[#22c55e] hover:bg-[#16a34a] disabled:opacity-50 text-black border-2 border-black font-black text-xs uppercase cursor-pointer"
                  >
                    ✓ Elegir Audio {letter}
                  </button>
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* =====================================================================
          DRILL TIPO 3: ECO EN VIVO CON SEMÁFORO DE 8 TIEMPOS
         ===================================================================== */}
      {currentDrill.kind === "ECHO_TAP" && (
        <div className="space-y-2.5">
          <div className="bg-[#18181b] border-4 border-black p-3 space-y-2 text-white">
            <div className="text-center">
              {echoPhase === "idle" ? (
                <span className="inline-block px-3 py-1 bg-amber-400 text-black border-2 border-black text-xs font-black uppercase">
                  PRESIONA INICIAR PARA ESCUCHAR AL RIVAL
                </span>
              ) : echoPhase === "countin" ? (
                <span className="inline-block px-3 py-1 bg-amber-400 text-black border-2 border-black text-xs font-black uppercase">
                  ⏱️ CUENTA INICIAL: {echoCountdown}
                </span>
              ) : echoTimelineBeat === 3 ? (
                <span className="inline-block px-3 py-1 bg-amber-400 text-black border-2 border-black text-xs font-black uppercase animate-pulse">
                  ⚡ ¡PREPÁRATE! ENTRAS EN 2…
                </span>
              ) : echoTimelineBeat === 4 ? (
                <span className="inline-block px-3 py-1 bg-emerald-400 text-black border-2 border-black text-xs font-black uppercase animate-bounce">
                  🟢 ¡ENTRAS EN EL 1! ¡AHORA!
                </span>
              ) : echoPhase === "rival" ? (
                <span className="inline-block px-3 py-1 bg-rose-600 text-white border-2 border-black text-xs font-black uppercase">
                  👂 ESCUCHA AL RIVAL
                </span>
              ) : (
                <span className="inline-block px-3 py-1 bg-emerald-400 text-black border-2 border-black text-xs font-black uppercase">
                  🥁 ¡TOCA TU RESPUESTA!
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="p-2 border-2 border-zinc-700 bg-zinc-900">
                <div className="text-[9px] font-black text-rose-300 mb-1">
                  1. RIVAL (ESCUCHA)
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((b) => (
                    <div
                      key={b}
                      className={`h-10 border border-black flex flex-col items-center justify-center text-xs font-black ${
                        echoTimelineBeat === b
                          ? "bg-rose-500 text-white scale-105"
                          : echoRivalBeats.includes(b)
                            ? "bg-rose-950 text-amber-300"
                            : "bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      <span>{b}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="p-2 border-2 border-zinc-700 bg-zinc-900">
                <div className="text-[9px] font-black text-emerald-300 mb-1">
                  2. TÚ (TOCA EN 1!)
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {[1, 2, 3, 4].map((b) => (
                    <div
                      key={b}
                      className={`h-10 border border-black flex flex-col items-center justify-center text-xs font-black ${
                        echoTimelineBeat === b + 4
                          ? "bg-emerald-400 text-black scale-105"
                          : echoPlayerBeats.includes(b)
                            ? "bg-emerald-900 text-amber-300"
                            : "bg-zinc-800 text-zinc-500"
                      }`}
                    >
                      <span>{b === 1 ? "1!" : b}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {echoPhase === "idle" ? (
            <button
              type="button"
              onClick={startEchoDrill}
              className="w-full min-h-16 bg-amber-400 hover:bg-amber-300 text-black border-4 border-black font-black text-sm uppercase cursor-pointer"
            >
              ▶ Escuchar frase y responder
            </button>
          ) : echoPhase !== "done" ? (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault()
                handleEchoTap()
              }}
              style={{ touchAction: "manipulation" }}
              className={`w-full min-h-28 border-4 border-black font-black text-lg uppercase cursor-pointer select-none ${
                echoPadFlash
                  ? "bg-amber-300 text-black translate-y-0.5"
                  : echoPhase === "player" || echoTimelineBeat === 4
                    ? "bg-[#22c55e] text-black shadow-[0_4px_0_#000]"
                    : "bg-zinc-800 text-zinc-400"
              }`}
            >
              {echoPhase === "player"
                ? "🟢 ¡TAP AQUÍ AL RITMO!"
                : "👂 ESPERA EL 1! VERDE…"}
            </button>
          ) : (
            <div className="bg-[#f7f2e4] border-4 border-[#451a03] p-2">
              <RhythmFigureSvg pattern={currentDrill.target} compact />
            </div>
          )}
        </div>
      )}

      {/* BANNER INFERIOR DE RETROALIMENTACIÓN ESTILO DUOLINGO */}
      {feedback && (
        <div
          className={`border-4 border-black p-3.5 space-y-2.5 shadow-[0_5px_0_#000] ${
            feedback.ok
              ? "bg-emerald-950 text-emerald-100"
              : "bg-rose-950 text-rose-100"
          }`}
        >
          <div>
            <div className="text-sm font-black">{feedback.headline}</div>
            <p className="text-xs opacity-90 mt-0.5 leading-relaxed">
              {feedback.detail}
            </p>
          </div>
          <button
            type="button"
            onClick={handleContinue}
            className={`w-full min-h-13 py-3 border-2 border-black font-black text-sm uppercase cursor-pointer ${
              feedback.ok
                ? "bg-[#22c55e] hover:bg-[#16a34a] text-black"
                : "bg-amber-400 hover:bg-amber-300 text-black"
            }`}
          >
            Continuar ▶
          </button>
        </div>
      )}
    </div>
  )
}
