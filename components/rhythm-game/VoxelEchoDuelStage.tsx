"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import { playArcadeSfx, type EchoDuelConfig } from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import {
  PixelHeart,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
} from "@/components/rhythm-game/VoxelPixelArt"
import type { TapStageResult } from "@/components/rhythm-game/RhythmTapStage"

interface VoxelEchoDuelStageProps {
  arenaImage: string
  config: EchoDuelConfig
  rightPiece: DrumPiece
  stickTier: "wood" | "iron" | "diamond" | "netherite"
  latencyOffsetMs: number
  onFinish: (result: TapStageResult) => void
}

/**
 * DUELO DE ECO (Call & Response estilo Rhythm Heaven en mundo Voxel):
 * - Cero alternativas de texto.
 * - Compás 1: El mob rival toca 4 tiempos encendiendo las 4 Lámparas Redstone.
 * - Compás 2 (sin detener el pulso): La cámara enfoca al Héroe y el alumno repite el ritmo con TAP de oído.
 */
export function VoxelEchoDuelStage({
  arenaImage,
  config,
  rightPiece,
  stickTier,
  latencyOffsetMs,
  onFinish,
}: VoxelEchoDuelStageProps) {
  const secPerBeat = 60 / config.bpm
  const secPer16 = secPerBeat / 4
  const barSec = 16 * secPer16
  const countInSec = 4 * secPerBeat

  const [roundIdx, setRoundIdx] = useState(0)
  const [phase, setPhase] = useState<
    "ready" | "countin" | "enemy_turn" | "player_turn" | "round_feedback"
  >("ready")
  const [hearts, setHearts] = useState(3)
  const [enemyHpPct, setEnemyHpPct] = useState(100)
  const [score, setScore] = useState(0)
  const [activeBeatLamp, setActiveBeatLamp] = useState(0) // 1..4
  const [lampLitByNote, setLampLitByNote] = useState(false)
  const [heroState, setHeroState] = useState<"idle" | "hit" | "hurt">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)
  const [padFlash, setPadFlash] = useState(false)
  const [feedbackMsg, setFeedbackMsg] = useState<{
    ok: boolean
    title: string
    detail: string
  } | null>(null)

  const startAudioRef = useRef(0)
  const targetTimesRef = useRef<Array<{ time: number; matched: boolean }>>([])
  const strayTapsRef = useRef(0)
  const timersRef = useRef<number[]>([])
  const totalPerfectRef = useRef(0)
  const totalNotesAllRoundsRef = useRef(0)
  const heartsRef = useRef(3)
  const scoreRef = useRef(0)

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
  }, [])

  useEffect(() => {
    drumAudioEngine.loadRealSamples().catch(() => {})
    return () => clearTimers()
  }, [clearTimers])

  const launchRound = useCallback(
    (rIndex: number) => {
      clearTimers()
      const pattern = config.rounds[rIndex]
      if (!pattern) return

      const ctx = drumAudioEngine.ensureContext()
      drumAudioEngine.loadRealSamples().catch(() => {})

      const t0 = ctx.currentTime + 0.1
      startAudioRef.current = t0
      strayTapsRef.current = 0
      setFeedbackMsg(null)
      setPhase("countin")

      // 1) Programar Cuenta Previa (4 tiempos)
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * secPerBeat
        const osc = ctx.createOscillator()
        const g = ctx.createGain()
        osc.type = "square"
        osc.frequency.value = b === 0 ? 1174.66 : 783.99
        g.gain.setValueAtTime(0.09, t)
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
        osc.connect(g)
        g.connect(ctx.destination)
        osc.start(t)
        osc.stop(t + 0.045)

        timersRef.current.push(
          window.setTimeout(
            () => setActiveBeatLamp(b + 1),
            Math.max(0, (t - ctx.currentTime) * 1000)
          )
        )
      }

      // 2) Turno del Rival (1 compás = 16 semicorcheas)
      const enemyStart = t0 + countInSec
      timersRef.current.push(
        window.setTimeout(
          () => setPhase("enemy_turn"),
          Math.max(0, (enemyStart - ctx.currentTime) * 1000)
        )
      )

      for (let s = 0; s < 16; s++) {
        const t = enemyStart + s * secPer16
        if (s % 4 === 0) {
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = "square"
          osc.frequency.value = s === 0 ? 987.77 : 659.25
          g.gain.setValueAtTime(0.06, t)
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
          osc.connect(g)
          g.connect(ctx.destination)
          osc.start(t)
          osc.stop(t + 0.035)

          timersRef.current.push(
            window.setTimeout(
              () => setActiveBeatLamp(Math.floor(s / 4) + 1),
              Math.max(0, (t - ctx.currentTime) * 1000)
            )
          )
        }
        if ((pattern.snare?.[s] || 0) > 0) {
          drumAudioEngine.triggerPiece("tom1", t, 0.95)
          timersRef.current.push(
            window.setTimeout(() => {
              setLampLitByNote(true)
              window.setTimeout(() => setLampLitByNote(false), 115)
            }, Math.max(0, (t - ctx.currentTime) * 1000))
          )
        }
      }

      // 3) Turno del Jugador (compás inmediato siguiente)
      const playerStart = enemyStart + barSec
      const targets: Array<{ time: number; matched: boolean }> = []
      for (let s = 0; s < 16; s++) {
        const t = playerStart + s * secPer16
        if (s % 4 === 0) {
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = "square"
          osc.frequency.value = s === 0 ? 1046.5 : 698.46
          g.gain.setValueAtTime(0.08, t)
          g.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
          osc.connect(g)
          g.connect(ctx.destination)
          osc.start(t)
          osc.stop(t + 0.035)

          timersRef.current.push(
            window.setTimeout(
              () => setActiveBeatLamp(Math.floor(s / 4) + 1),
              Math.max(0, (t - ctx.currentTime) * 1000)
            )
          )
        }
        if (s % 2 === 0) {
          drumAudioEngine.triggerPiece("hihat_closed", t, 0.35)
        }
        if ((pattern.snare?.[s] || 0) > 0) {
          targets.push({ time: t - t0, matched: false })
        }
      }
      targetTimesRef.current = targets

      timersRef.current.push(
        window.setTimeout(
          () => setPhase("player_turn"),
          Math.max(0, (playerStart - ctx.currentTime - 0.08) * 1000)
        )
      )

      // 4) Evaluar ronda al terminar el compás del jugador
      const evalTime = playerStart + barSec + 0.22
      timersRef.current.push(
        window.setTimeout(() => {
          const total = Math.max(1, targetTimesRef.current.length)
          const matched = targetTimesRef.current.filter((x) => x.matched).length
          const penalty = Math.min(matched, Math.floor(strayTapsRef.current / 2))
          const effective = Math.max(0, matched - penalty)
          const roundAcc = Math.round((effective / total) * 100)

          setActiveBeatLamp(0)
          setPhase("round_feedback")

          if (roundAcc >= 65) {
            totalPerfectRef.current += effective
            totalNotesAllRoundsRef.current += total
            scoreRef.current += roundAcc * 4
            setScore(scoreRef.current)

            const nextRound = rIndex + 1
            const nextHp = Math.max(
              0,
              Math.round(100 - (nextRound / config.rounds.length) * 100)
            )
            setEnemyHpPct(nextHp)
            setEnemyHurt(true)
            window.setTimeout(() => setEnemyHurt(false), 300)
            playArcadeSfx("correct")

            setFeedbackMsg({
              ok: true,
              title: `⚡ ¡ECO CLAVADO! (${roundAcc}%)`,
              detail:
                nextRound < config.rounds.length
                  ? "¡Golpe directo al rival! Prepárate para la siguiente frase."
                  : "¡Rival derrotado! Completaste todas las rondas de oído.",
            })
          } else {
            heartsRef.current = Math.max(0, heartsRef.current - 1)
            setHearts(heartsRef.current)
            setHeroState("hurt")
            window.setTimeout(() => setHeroState("idle"), 300)
            playArcadeSfx("wrong")

            setFeedbackMsg({
              ok: false,
              title: `💥 Eco incompleto (${roundAcc}%)`,
              detail:
                "Mira abajo el pergamino del ritmo que tocó el rival y vuelve a intentarlo.",
            })

            if (heartsRef.current <= 0) {
              onFinish({
                passed: false,
                accuracyPct: roundAcc,
                score: scoreRef.current,
                maxCombo: 0,
                perfectCount: totalPerfectRef.current,
                goodCount: 0,
                missCount: 3,
                starsEarned: 0,
              })
            }
          }
        }, Math.max(0, (evalTime - ctx.currentTime) * 1000))
      )
    },
    [barSec, clearTimers, config.rounds, countInSec, onFinish, secPer16, secPerBeat]
  )

  const handlePlayerTap = useCallback(() => {
    drumAudioEngine.triggerPiece(rightPiece, undefined, 0.98)
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(10)
      } catch {
        // ignore
      }
    }
    setPadFlash(true)
    setHeroState("hit")
    window.setTimeout(() => {
      setPadFlash(false)
      setHeroState("idle")
    }, 115)

    if (phase !== "player_turn" && phase !== "enemy_turn") return

    const ctx = drumAudioEngine.ensureContext()
    const rel =
      ctx.currentTime - startAudioRef.current - latencyOffsetMs / 1000

    let bestIdx = -1
    let bestAbs = Infinity
    targetTimesRef.current.forEach((item, idx) => {
      if (item.matched) return
      const d = Math.abs(rel - item.time)
      if (d < bestAbs) {
        bestAbs = d
        bestIdx = idx
      }
    })

    if (bestIdx >= 0 && bestAbs <= 0.155) {
      targetTimesRef.current[bestIdx].matched = true
    } else if (phase === "player_turn") {
      strayTapsRef.current += 1
    }
  }, [latencyOffsetMs, phase, rightPiece])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === "Space" || e.code === "KeyJ") {
        e.preventDefault()
        if (phase === "ready") launchRound(roundIdx)
        else if (phase === "player_turn") handlePlayerTap()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [handlePlayerTap, launchRound, phase, roundIdx])

  function handleAdvanceAfterFeedback() {
    if (!feedbackMsg) return
    if (!feedbackMsg.ok) {
      launchRound(roundIdx)
      return
    }
    const next = roundIdx + 1
    if (next < config.rounds.length) {
      setRoundIdx(next)
      launchRound(next)
    } else {
      const acc = Math.min(
        100,
        Math.round(
          (totalPerfectRef.current / Math.max(1, totalNotesAllRoundsRef.current)) *
            100
        )
      )
      const stars: 1 | 2 | 3 =
        heartsRef.current === 3 && acc >= 88 ? 3 : heartsRef.current >= 2 ? 2 : 1
      playArcadeSfx("victory")
      onFinish({
        passed: true,
        accuracyPct: acc,
        score: scoreRef.current,
        maxCombo: config.rounds.length,
        perfectCount: totalPerfectRef.current,
        goodCount: 0,
        missCount: 3 - heartsRef.current,
        starsEarned: stars,
      })
    }
  }

  return (
    <div className="space-y-3 select-none font-mono">
      {/* HUD Superior Pixel-Art */}
      <div className="bg-[#18181b] border-2 border-black shadow-[inset_2px_2px_0_#3f3f46,inset_-2px_-2px_0_#09090b] px-3.5 py-2.5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {[1, 2, 3].map((h) => (
            <PixelHeart key={h} filled={h <= hearts} size={20} />
          ))}
        </div>
        <div className="flex items-center gap-2 flex-1 max-w-xs">
          <span className="text-xs font-black text-cyan-300 truncate">
            {config.enemyName}
          </span>
          <div className="flex-1 h-3.5 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className="h-full bg-cyan-400 transition-all duration-300"
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>
        </div>
        <span className="text-xs font-black text-amber-300">
          RONDA {roundIdx + 1}/{config.rounds.length}
        </span>
      </div>

      {/* Arena Voxel Cara a Cara con 4 Lámparas Redstone */}
      <div
        className="relative w-full border-4 border-black overflow-hidden shadow-[0_6px_0_#09090b]"
        style={{
          height: 210,
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          imageRendering: "pixelated",
        }}
      >
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/35 to-black/50" />

        {/* Banner central de turno */}
        <div className="relative z-20 pt-3 flex justify-center">
          <div
            className={`px-4 py-1.5 border-2 border-black text-xs sm:text-sm font-black uppercase ${
              phase === "enemy_turn"
                ? "bg-rose-500 text-white"
                : phase === "player_turn"
                  ? "bg-emerald-400 text-black animate-pulse"
                  : phase === "countin"
                    ? "bg-amber-400 text-black"
                    : "bg-zinc-900 text-zinc-200"
            }`}
          >
            {phase === "countin"
              ? `CUENTA PREVIA: ${activeBeatLamp || 1}`
              : phase === "enemy_turn"
                ? "👂 ESCUCHA AL RIVAL…"
                : phase === "player_turn"
                  ? "🥁 ¡TU TURNO: REPÍTELO CON TAP!"
                  : "🦜 DUELO DE ECO RÍTMICO"}
          </div>
        </div>

        {/* 4 Lámparas de Redstone en el centro marcando el pulso y destellando en cada golpe del rival */}
        <div className="relative z-20 mt-5 flex items-center justify-center gap-3">
          {[1, 2, 3, 4].map((b) => {
            const isBeat = activeBeatLamp === b
            return (
              <div
                key={b}
                className={`w-11 h-11 border-2 border-black flex items-center justify-center text-sm font-black transition-transform ${
                  isBeat && lampLitByNote
                    ? "bg-amber-300 text-black scale-120 shadow-[0_0_16px_#fde047]"
                    : isBeat
                      ? "bg-amber-600 text-white scale-105"
                      : "bg-zinc-800/90 text-zinc-500"
                }`}
              >
                {b}
              </div>
            )
          })}
        </div>

        {/* Héroe con foco iluminado en su turno */}
        <div
          className={`absolute left-4 bottom-3 z-20 transition-opacity ${
            phase === "enemy_turn" ? "opacity-55" : "opacity-100"
          }`}
        >
          <VoxelHeroSprite state={heroState} stickTier={stickTier} scale={3.6} />
        </div>

        {/* Enemigo con foco iluminado en su turno */}
        <div
          className={`absolute right-5 bottom-3 z-20 transition-all ${
            phase === "player_turn" ? "opacity-55" : "opacity-100"
          } ${lampLitByNote ? "-translate-y-2 scale-105" : ""}`}
        >
          <VoxelEnemySprite kind={config.enemyKind} hurt={enemyHurt} scale={4.4} />
        </div>
      </div>

      {/* Consejo del Sensei o Revelación del Pergamino tras responder */}
      {phase === "ready" && (
        <div className="bg-[#27272a] border-4 border-black p-3.5 text-white flex items-center gap-3.5">
          <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0">
            <SenseiArnaldoPixelAvatar size={52} />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-black uppercase text-amber-300">
              Sensei Arnaldo · Duelo de Oído
            </span>
            <p className="text-xs text-zinc-100 leading-relaxed text-pretty">
              {config.senseiTip}
            </p>
          </div>
        </div>
      )}

      {phase === "round_feedback" && feedbackMsg && (
        <div className="space-y-3">
          <div className="bg-[#f5f0e1] border-4 border-[#451a03] p-2.5">
            <div className="text-[10px] font-black text-[#78350f] px-1 mb-0.5">
              ESTO FUE LO QUE TOCÓ EL RIVAL:
            </div>
            <RhythmFigureSvg pattern={config.rounds[roundIdx]} compact />
          </div>

          <div
            className={`border-4 border-black p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              feedbackMsg.ok
                ? "bg-emerald-950 text-emerald-100"
                : "bg-rose-950 text-rose-100"
            }`}
          >
            <div>
              <p className="text-sm font-black">{feedbackMsg.title}</p>
              <p className="text-xs opacity-90">{feedbackMsg.detail}</p>
            </div>
            <button
              type="button"
              onClick={handleAdvanceAfterFeedback}
              className="min-h-12 px-5 py-2.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black font-black text-xs uppercase whitespace-nowrap cursor-pointer"
            >
              {feedbackMsg.ok
                ? roundIdx + 1 < config.rounds.length
                  ? "Siguiente Ronda ▶"
                  : "¡Reclamar Victoria! 🏆"
                : "Escuchar de nuevo ↻"}
            </button>
          </div>
        </div>
      )}

      {/* Botón de Acción / Pad Voxel */}
      {phase === "ready" ? (
        <button
          type="button"
          onClick={() => launchRound(roundIdx)}
          className="w-full min-h-16 bg-[#22c55e] hover:bg-[#16a34a] text-black border-4 border-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#09090b] font-black text-base uppercase cursor-pointer"
        >
          ▶ ¡Iniciar Duelo de Eco!
        </button>
      ) : phase !== "round_feedback" ? (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault()
            handlePlayerTap()
          }}
          style={{ touchAction: "manipulation" }}
          className={`w-full min-h-36 border-4 border-black font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-transform ${
            padFlash
              ? "bg-emerald-300 text-black translate-y-1"
              : phase === "player_turn"
                ? "bg-[#16a34a] text-white shadow-[inset_3px_3px_0_#4ade80,inset_-3px_-3px_0_#14532d,0_5px_0_#09090b]"
                : "bg-zinc-800 text-zinc-400 border-zinc-950"
          }`}
        >
          <span className="text-xl sm:text-2xl uppercase">
            {phase === "player_turn" ? "🥁 ¡TAP TU RESPUESTA!" : "👂 ESCUCHANDO…"}
          </span>
          <span className="text-xs opacity-90">
            Toca aquí o presiona Barra Espaciadora en tu turno
          </span>
        </button>
      ) : null}
    </div>
  )
}
