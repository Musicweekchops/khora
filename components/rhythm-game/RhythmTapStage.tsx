"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import {
  playArcadeSfx,
  type TapChallengeConfig,
} from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import { Heart, Flame, Play, RotateCcw, Sparkles } from "lucide-react"

export interface TapStageResult {
  passed: boolean
  accuracyPct: number
  score: number
  maxCombo: number
  perfectCount: number
  goodCount: number
  missCount: number
  starsEarned: 0 | 1 | 2 | 3
}

interface ScheduledTargetNote {
  id: number
  lane: "snare" | "kick"
  barIndex: number
  stepInBar: number
  /** Tiempo exacto en segundos relativos a songStartAudioTime */
  hitTimeSec: number
  status: "pending" | "perfect" | "good" | "miss"
}

interface JudgmentToast {
  id: number
  label: string
  sub?: string
  tone: "perfect" | "good" | "miss"
}

interface RhythmTapStageProps {
  config: TapChallengeConfig
  rightPiece: DrumPiece
  leftPiece: DrumPiece
  latencyOffsetMs: number
  onFinish: (result: TapStageResult) => void
}

const PERFECT_WINDOW_SEC = 0.068 // ±68 ms
const GOOD_WINDOW_SEC = 0.140 // ±140 ms
const STRAY_IGNORE_SEC = 0.190
const LOOKAHEAD_WINDOW_SEC = 2.2 // cuántos segundos hacia adelante se ven venir en el carril

export function RhythmTapStage({
  config,
  rightPiece,
  leftPiece,
  latencyOffsetMs,
  onFinish,
}: RhythmTapStageProps) {
  const secPerBeat = 60 / config.bpm
  const secPer16 = secPerBeat / 4
  const countInDurationSec = 4 * secPerBeat
  const totalBars = config.bars.length
  const totalSongSec = totalBars * 16 * secPer16

  const initialNotes = useMemo<ScheduledTargetNote[]>(() => {
    const list: ScheduledTargetNote[] = []
    let idCounter = 1
    config.bars.forEach((bar, barIdx) => {
      for (let s = 0; s < 16; s++) {
        const t = countInDurationSec + (barIdx * 16 + s) * secPer16
        if ((bar.snare?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            lane: "snare",
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
        if (config.twoPads && (bar.kick?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            lane: "kick",
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
      }
    })
    return list
  }, [config, countInDurationSec, secPer16])

  const [phase, setPhase] = useState<"ready" | "playing" | "ended">("ready")
  const [elapsedSec, setElapsedSec] = useState(0)
  const [hearts, setHearts] = useState(3)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [maxCombo, setMaxCombo] = useState(0)
  const [judgment, setJudgment] = useState<JudgmentToast | null>(null)
  const [padFlash, setPadFlash] = useState<{ snare: boolean; kick: boolean }>({
    snare: false,
    kick: false,
  })
  const [, forceRender] = useState(0)

  const notesRef = useRef<ScheduledTargetNote[]>([])
  const startAudioTimeRef = useRef<number>(0)
  const rafRef = useRef<number | null>(null)
  const schedulerRef = useRef<number | null>(null)
  const nextScheduledStepRef = useRef<number>(-4) // -4..-1 = count-in beats, 0..(totalBars*16-1) = song steps
  const mistakesRef = useRef<number>(0)
  const heartsRef = useRef<number>(3)
  const scoreRef = useRef<number>(0)
  const comboRef = useRef<number>(0)
  const maxComboRef = useRef<number>(0)
  const endedRef = useRef<boolean>(false)

  useEffect(() => {
    drumAudioEngine.loadRealSamples().catch(() => {})
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (schedulerRef.current) window.clearInterval(schedulerRef.current)
    }
  }, [])

  const finishGame = useCallback(
    (forcedFail = false) => {
      if (endedRef.current) return
      endedRef.current = true
      setPhase("ended")
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (schedulerRef.current) window.clearInterval(schedulerRef.current)

      const notes = notesRef.current
      const total = Math.max(1, notes.length)
      const perfectCount = notes.filter((n) => n.status === "perfect").length
      const goodCount = notes.filter((n) => n.status === "good").length
      const missCount = notes.filter((n) => n.status === "miss" || n.status === "pending").length

      const weightedHits = perfectCount * 1 + goodCount * 0.72
      const accuracyPct = Math.round((weightedHits / total) * 100)
      const passed = !forcedFail && heartsRef.current > 0 && accuracyPct >= 55

      let starsEarned: 0 | 1 | 2 | 3 = 0
      if (passed) {
        if (accuracyPct >= 90 && missCount <= 1) starsEarned = 3
        else if (accuracyPct >= 74) starsEarned = 2
        else starsEarned = 1
      }

      if (passed) playArcadeSfx("victory")
      else playArcadeSfx("wrong")

      onFinish({
        passed,
        accuracyPct,
        score: scoreRef.current,
        maxCombo: maxComboRef.current,
        perfectCount,
        goodCount,
        missCount,
        starsEarned,
      })
    },
    [onFinish]
  )

  const registerMistake = useCallback(
    (label: string, sub?: string) => {
      comboRef.current = 0
      setCombo(0)
      mistakesRef.current += 1
      setJudgment({ id: Date.now() + Math.random(), label, sub, tone: "miss" })

      // Cada 3 errores se pierde 1 corazón (justo y motivador estilo Mario)
      if (mistakesRef.current % 3 === 0) {
        heartsRef.current = Math.max(0, heartsRef.current - 1)
        setHearts(heartsRef.current)
        playArcadeSfx("wrong")
        if (heartsRef.current <= 0) {
          finishGame(true)
        }
      }
    },
    [finishGame]
  )

  const startRound = useCallback(() => {
    const ctx = drumAudioEngine.ensureContext()
    drumAudioEngine.loadRealSamples().catch(() => {})

    notesRef.current = initialNotes.map((n) => ({ ...n, status: "pending" }))
    mistakesRef.current = 0
    heartsRef.current = 3
    scoreRef.current = 0
    comboRef.current = 0
    maxComboRef.current = 0
    endedRef.current = false

    setHearts(3)
    setScore(0)
    setCombo(0)
    setMaxCombo(0)
    setJudgment(null)
    setElapsedSec(0)
    setPhase("playing")

    const t0 = ctx.currentTime + 0.12
    startAudioTimeRef.current = t0
    nextScheduledStepRef.current = -4 // 4 tiempos de cuenta previa

    // Lookahead Audio Scheduler (metrónomo + acompañamiento Gretsch)
    if (schedulerRef.current) window.clearInterval(schedulerRef.current)
    schedulerRef.current = window.setInterval(() => {
      if (endedRef.current) return
      const now = ctx.currentTime
      const totalSteps = totalBars * 16

      while (nextScheduledStepRef.current < totalSteps) {
        const stepIdx = nextScheduledStepRef.current
        const stepAudioTime =
          stepIdx < 0
            ? t0 + (stepIdx + 4) * secPerBeat
            : t0 + countInDurationSec + stepIdx * secPer16

        if (stepAudioTime > now + 0.12) break

        if (stepIdx < 0) {
          // Click de cuenta previa 1, 2, 3, 4
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = "sine"
          osc.frequency.value = stepIdx === -4 ? 1360 : 920
          g.gain.setValueAtTime(stepIdx === -4 ? 0.18 : 0.11, stepAudioTime)
          g.gain.exponentialRampToValueAtTime(0.001, stepAudioTime + 0.035)
          osc.connect(g)
          g.connect(ctx.destination)
          osc.start(stepAudioTime)
          osc.stop(stepAudioTime + 0.04)
        } else {
          const inBar = stepIdx % 16
          // Click en negras
          if (inBar % 4 === 0) {
            const osc = ctx.createOscillator()
            const g = ctx.createGain()
            osc.type = "sine"
            osc.frequency.value = inBar === 0 ? 1240 : 840
            g.gain.setValueAtTime(inBar === 0 ? 0.13 : 0.08, stepAudioTime)
            g.gain.exponentialRampToValueAtTime(0.001, stepAudioTime + 0.03)
            osc.connect(g)
            g.connect(ctx.destination)
            osc.start(stepAudioTime)
            osc.stop(stepAudioTime + 0.035)
          }
          // Hi-hat de acompañamiento en corcheas
          if (config.backingHihat && inBar % 2 === 0) {
            drumAudioEngine.triggerPiece("hihat_closed", stepAudioTime, inBar % 4 === 0 ? 0.5 : 0.34)
          }
          // Bombo de acompañamiento en 1 y 3 (solo en modo 1 Pad)
          if (config.backingKick && !config.twoPads && (inBar === 0 || inBar === 8)) {
            drumAudioEngine.triggerPiece("kick", stepAudioTime, 0.65)
          }
        }

        nextScheduledStepRef.current += 1
      }
    }, 25)

    // Loop visual 60fps sincronizado al reloj de hardware de WebAudio
    const tick = () => {
      if (endedRef.current) return
      const nowRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000
      setElapsedSec(nowRel)

      // Revisar notas que ya pasaron la ventana sin ser tocadas
      let changed = false
      for (const n of notesRef.current) {
        if (n.status === "pending" && nowRel - n.hitTimeSec > GOOD_WINDOW_SEC) {
          n.status = "miss"
          changed = true
          registerMistake("PASÓ", "Se escapó esa figura")
          if (endedRef.current) return
        }
      }
      if (changed) forceRender((x) => x + 1)

      if (nowRel >= countInDurationSec + totalSongSec + 0.35) {
        finishGame(false)
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [
    config.backingHihat,
    config.backingKick,
    config.twoPads,
    countInDurationSec,
    finishGame,
    initialNotes,
    latencyOffsetMs,
    registerMistake,
    secPer16,
    secPerBeat,
    totalBars,
    totalSongSec,
  ])

  const handlePadTap = useCallback(
    (lane: "snare" | "kick") => {
      const piece = lane === "snare" ? rightPiece : leftPiece
      drumAudioEngine.triggerPiece(piece, undefined, 0.98)
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(10)
        } catch {
          // ignore
        }
      }

      setPadFlash((prev) => ({ ...prev, [lane]: true }))
      window.setTimeout(() => {
        setPadFlash((prev) => ({ ...prev, [lane]: false }))
      }, 110)

      if (phase !== "playing" || endedRef.current) return

      const ctx = drumAudioEngine.ensureContext()
      const tapTimeRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000

      // No penalizar taps durante los primeros 3 tiempos de cuenta previa
      if (tapTimeRel < countInDurationSec - secPerBeat * 0.6) return

      // Buscar la nota pendiente más cercana de ese carril
      let best: ScheduledTargetNote | null = null
      let bestAbs = Infinity
      let bestSigned = 0

      for (const n of notesRef.current) {
        if (n.status !== "pending") continue
        if (config.twoPads && n.lane !== lane) continue
        const diff = tapTimeRel - n.hitTimeSec
        const abs = Math.abs(diff)
        if (abs < bestAbs) {
          bestAbs = abs
          bestSigned = diff
          best = n
        }
      }

      if (best && bestAbs <= PERFECT_WINDOW_SEC) {
        best.status = "perfect"
        comboRef.current += 1
        maxComboRef.current = Math.max(maxComboRef.current, comboRef.current)
        const mult = comboRef.current >= 12 ? 3 : comboRef.current >= 5 ? 2 : 1
        scoreRef.current += 100 * mult
        setCombo(comboRef.current)
        setMaxCombo(maxComboRef.current)
        setScore(scoreRef.current)
        setJudgment({
          id: Date.now() + Math.random(),
          label: "¡PERFECTO!",
          sub: mult > 1 ? `Combo x${mult}` : "En el centro del pulso",
          tone: "perfect",
        })
        if (comboRef.current > 0 && comboRef.current % 8 === 0) {
          playArcadeSfx("combo")
        }
        forceRender((x) => x + 1)
      } else if (best && bestAbs <= GOOD_WINDOW_SEC) {
        best.status = "good"
        comboRef.current += 1
        maxComboRef.current = Math.max(maxComboRef.current, comboRef.current)
        const mult = comboRef.current >= 12 ? 3 : comboRef.current >= 5 ? 2 : 1
        scoreRef.current += 65 * mult
        setCombo(comboRef.current)
        setMaxCombo(maxComboRef.current)
        setScore(scoreRef.current)
        setJudgment({
          id: Date.now() + Math.random(),
          label: "¡BIEN!",
          sub: bestSigned < 0 ? "Un pelo antes" : "Un pelo tarde",
          tone: "good",
        })
        forceRender((x) => x + 1)
      } else if (!best || bestAbs > STRAY_IGNORE_SEC) {
        registerMistake("DESTIEMPO", "Golpeaste en silencio")
      }
    },
    [
      config.twoPads,
      countInDurationSec,
      latencyOffsetMs,
      leftPiece,
      phase,
      registerMistake,
      rightPiece,
      secPerBeat,
    ]
  )

  // Soporte de teclado para jugar en computador (Espacio / J = Caja, F = Bombo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA") return

      if (e.code === "Space" || e.code === "KeyJ" || e.code === "ArrowRight") {
        e.preventDefault()
        if (phase === "ready") startRound()
        else handlePadTap("snare")
      } else if (
        config.twoPads &&
        (e.code === "KeyF" || e.code === "KeyD" || e.code === "ArrowLeft")
      ) {
        e.preventDefault()
        if (phase === "ready") startRound()
        else handlePadTap("kick")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [config.twoPads, handlePadTap, phase, startRound])

  // Cálculos visuales en vivo
  const isCountIn = phase === "playing" && elapsedSec < countInDurationSec
  const countInNumber = isCountIn
    ? Math.min(4, Math.max(1, Math.floor(elapsedSec / secPerBeat) + 1))
    : 0

  const songElapsed = Math.max(0, elapsedSec - countInDurationSec)
  const currentBarIdx = Math.min(
    totalBars - 1,
    Math.max(0, Math.floor(songElapsed / (16 * secPer16)))
  )
  const activeStepInBar =
    phase === "playing" && !isCountIn
      ? Math.floor((songElapsed % (16 * secPer16)) / secPer16)
      : -1

  const currentBarPattern = config.bars[currentBarIdx] || config.bars[0]
  const isFever = combo >= 8

  return (
    <div className="space-y-4 select-none">
      {/* HUD superior de la partida: Corazones, Compás, Combo y Puntaje */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-neutral-950 text-white">
        <div className="flex items-center gap-1.5" aria-label={`${hearts} vidas restantes`}>
          {[1, 2, 3].map((h) => (
            <Heart
              key={h}
              className={`w-5 h-5 transition-transform ${
                h <= hearts
                  ? "text-rose-500 fill-rose-500 scale-100"
                  : "text-neutral-700 scale-90"
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider">
          <span className="px-2.5 py-1 rounded-lg bg-neutral-800 text-neutral-300">
            {config.bpm} BPM
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-violet-500/20 text-violet-300">
            Compás {currentBarIdx + 1} / {totalBars}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {combo >= 2 && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-black ${
                isFever
                  ? "bg-amber-400 text-neutral-950 animate-pulse"
                  : "bg-violet-600 text-white"
              }`}
            >
              <Flame className="w-3.5 h-3.5 fill-current" />
              x{combo}
            </span>
          )}
          <span className="text-sm font-black tabular-nums text-amber-300">
            {score} pts
          </span>
        </div>
      </div>

      {/* Partitura real del compás activo con cursor sincronizado */}
      <div className="rounded-2xl bg-[#FCFBF8] border border-neutral-200/90 p-3 sm:p-4 relative overflow-hidden">
        <div className="flex items-center justify-between text-[11px] font-bold text-neutral-400 mb-1 px-1">
          <span>LEE EL COMPÁS EN VIVO</span>
          {currentBarIdx + 1 < totalBars && (
            <span>Sigue: Compás {currentBarIdx + 2}</span>
          )}
        </div>
        <RhythmFigureSvg pattern={currentBarPattern} activeStep={activeStepInBar} />
      </div>

      {/* Carril Arcade 60fps (Note Highway estilo Taiko / Mario Rhythm) */}
      <div
        className={`relative rounded-2xl overflow-hidden border-2 transition-colors ${
          isFever
            ? "bg-neutral-950 border-amber-400 shadow-[0_0_24px_rgba(251,191,36,0.25)]"
            : "bg-neutral-950 border-neutral-800"
        }`}
        style={{ height: config.twoPads ? 132 : 96 }}
      >
        {/* Anillo / Zona de Golpe (16% desde la izquierda) */}
        <div
          className="absolute top-0 bottom-0 w-1 bg-violet-500/60 z-10"
          style={{ left: "16%" }}
        />

        {/* Círculo objetivo Caja */}
        <div
          className={`absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border-2 flex items-center justify-center z-10 transition-transform ${
            padFlash.snare
              ? "border-violet-300 bg-violet-500/40 scale-115"
              : "border-violet-400/80 bg-violet-500/10"
          }`}
          style={{ left: "16%", top: config.twoPads ? "31%" : "50%" }}
        >
          <span className="text-[10px] font-black text-violet-200">CAJA</span>
        </div>

        {/* Círculo objetivo Bombo (si son 2 pads) */}
        {config.twoPads && (
          <div
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-12 h-12 rounded-full border-2 flex items-center justify-center z-10 transition-transform ${
              padFlash.kick
                ? "border-sky-300 bg-sky-500/40 scale-115"
                : "border-sky-400/80 bg-sky-500/10"
            }`}
            style={{ left: "16%", top: "73%" }}
          >
            <span className="text-[10px] font-black text-sky-200">BOMBO</span>
          </div>
        )}

        {/* Notas deslizándose a 60fps */}
        {phase === "playing" &&
          notesRef.current.map((n) => {
            if (n.status === "perfect" || n.status === "good") return null
            const timeUntilHit = n.hitTimeSec - elapsedSec
            if (timeUntilHit > LOOKAHEAD_WINDOW_SEC || timeUntilHit < -0.22) return null

            // Progreso horizontal: 16% cuando timeUntilHit == 0, 100% cuando timeUntilHit == LOOKAHEAD_WINDOW_SEC
            const leftPct = 16 + (timeUntilHit / LOOKAHEAD_WINDOW_SEC) * 84
            const topPct = config.twoPads
              ? n.lane === "snare"
                ? "31%"
                : "73%"
              : "50%"

            return (
              <div
                key={n.id}
                className={`absolute -translate-x-1/2 -translate-y-1/2 w-10 h-10 rounded-full font-black text-[11px] flex items-center justify-center shadow-lg border-2 ${
                  n.status === "miss"
                    ? "bg-rose-900/70 border-rose-400 text-rose-200 opacity-50"
                    : n.lane === "snare"
                      ? "bg-violet-500 border-white text-white shadow-violet-500/40"
                      : "bg-sky-500 border-white text-white shadow-sky-500/40"
                }`}
                style={{ left: `${leftPct}%`, top: topPct }}
              >
                {n.lane === "snare" ? "●" : "B"}
              </div>
            )
          })}

        {/* Overlay de Cuenta Previa 1 · 2 · 3 · 4 */}
        {isCountIn && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-950/70 backdrop-blur-[1px]">
            <div className="flex items-center gap-3">
              <span className="text-xs font-black uppercase tracking-widest text-amber-300">
                ¡Listo!
              </span>
              {[1, 2, 3, 4].map((num) => (
                <span
                  key={num}
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-base font-black transition-all ${
                    countInNumber === num
                      ? "bg-amber-400 text-neutral-950 scale-115 shadow-lg"
                      : "bg-neutral-800 text-neutral-500"
                  }`}
                >
                  {num}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Toast flotante de juicio (¡PERFECTO! / ¡BIEN! / DESTIEMPO) */}
        {judgment && !isCountIn && (
          <div
            key={judgment.id}
            className="absolute right-4 top-1/2 -translate-y-1/2 z-20 text-right pointer-events-none"
          >
            <div
              className={`text-base sm:text-lg font-black tracking-tight ${
                judgment.tone === "perfect"
                  ? "text-emerald-400"
                  : judgment.tone === "good"
                    ? "text-amber-300"
                    : "text-rose-400"
              }`}
            >
              {judgment.label}
            </div>
            {judgment.sub && (
              <div className="text-[11px] font-bold text-neutral-300">
                {judgment.sub}
              </div>
            )}
          </div>
        )}

        {/* Estado inicial antes de darle Empezar */}
        {phase === "ready" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-neutral-950/85 px-4 text-center">
            <p className="text-xs sm:text-sm font-bold text-neutral-200 max-w-md">
              {config.hint}
            </p>
          </div>
        )}
      </div>

      {/* Botón Empezar o Pads Gigantes Táctiles Cero-Latencia (onPointerDown) */}
      {phase === "ready" ? (
        <button
          type="button"
          onClick={startRound}
          className="w-full min-h-16 rounded-2xl bg-violet-600 hover:bg-violet-700 active:scale-[0.98] text-white font-black text-base flex items-center justify-center gap-2.5 shadow-lg shadow-violet-600/25 cursor-pointer transition-all"
        >
          <Play className="w-5 h-5 fill-current" />
          ¡Empezar desafío! (Cuenta 1-2-3-4)
        </button>
      ) : (
        <div
          className={`grid gap-3 ${
            config.twoPads ? "grid-cols-2" : "grid-cols-1"
          }`}
        >
          {config.twoPads && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault()
                handlePadTap("kick")
              }}
              style={{ touchAction: "manipulation" }}
              className={`min-h-36 sm:min-h-40 rounded-3xl border-b-4 font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-transform ${
                padFlash.kick
                  ? "bg-sky-400 border-sky-600 text-neutral-950 scale-[0.97]"
                  : "bg-sky-600 hover:bg-sky-500 border-sky-800 text-white shadow-lg shadow-sky-600/20"
              }`}
            >
              <span className="text-2xl sm:text-3xl tracking-tight">🥁 BOMBO</span>
              <span className="text-xs font-bold opacity-85">
                Pulgar Izquierdo · Tecla F
              </span>
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              handlePadTap("snare")
            }}
            style={{ touchAction: "manipulation" }}
            className={`min-h-36 sm:min-h-40 rounded-3xl border-b-4 font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-transform ${
              padFlash.snare
                ? "bg-violet-400 border-violet-600 text-neutral-950 scale-[0.97]"
                : "bg-violet-600 hover:bg-violet-500 border-violet-800 text-white shadow-lg shadow-violet-600/25"
            }`}
          >
            <span className="text-2xl sm:text-3xl tracking-tight flex items-center gap-2">
              <Sparkles className="w-6 h-6" />
              {config.twoPads ? "CAJA" : "¡TAP AQUÍ!"}
            </span>
            <span className="text-xs font-bold opacity-85">
              {config.twoPads
                ? "Pulgar Derecho · Tecla J o Espacio"
                : "Toca con tu dedo al ritmo · o presiona Espacio"}
            </span>
          </button>
        </div>
      )}

      {phase === "playing" && (
        <div className="flex justify-center">
          <button
            type="button"
            onClick={startRound}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reiniciar intento
          </button>
        </div>
      )}
    </div>
  )
}
