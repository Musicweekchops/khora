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
 * DUELO DE ECO REDISEÑADO CON LÍNEA DE TIEMPO VISUAL DE 8 PULSOS:
 * [ 👂 RIVAL: 1 · 2 · 3 · 4 ]  --->  [ 🥁 TÚ ENTRAS: 1! · 2 · 3 · 4 ]
 * El alumno ve avanzar el pulso casilla por casilla y recibe aviso anticipado
 * ("Entras en 2... 1... ¡AHORA!") antes del tiempo 1 de su respuesta.
 */
export function VoxelEchoDuelStage({
  arenaImage,
  config,
  rightPiece,
  stickTier,
  latencyOffsetMs,
  onFinish,
}: VoxelEchoDuelStageProps) {
  const [slowMode, setSlowMode] = useState(false)
  const effectiveBpm = slowMode ? Math.max(54, Math.round(config.bpm * 0.82)) : config.bpm

  const secPerBeat = 60 / effectiveBpm
  const secPer16 = secPerBeat / 4
  const barSec = 16 * secPer16
  const countInSec = 4 * secPerBeat

  const [roundIdx, setRoundIdx] = useState(0)
  const [phase, setPhase] = useState<
    "intro" | "countin" | "enemy_turn" | "player_turn" | "round_feedback"
  >("intro")
  const [hearts, setHearts] = useState(3)
  const [enemyHpPct, setEnemyHpPct] = useState(100)
  const [score, setScore] = useState(0)

  // Posición exacta en la línea de tiempo:
  // countInCountdown: 4, 3, 2, 1 durante cuenta inicial
  // timelineBeat: 1..4 (Rival) y 5..8 (Jugador, es decir tiempos 1..4 del alumno)
  const [countInCountdown, setCountInCountdown] = useState(4)
  const [timelineBeat, setTimelineBeat] = useState(0)
  const [rivalHitBeats, setRivalHitBeats] = useState<number[]>([])
  const [playerHitBeats, setPlayerHitBeats] = useState<number[]>([])
  const [rivalStrikeFlash, setRivalStrikeFlash] = useState(false)

  const [heroState, setHeroState] = useState<"idle" | "hit" | "hurt">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)
  const [padFlash, setPadFlash] = useState(false)
  const [feedbackMsg, setFeedbackMsg] = useState<{
    ok: boolean
    title: string
    detail: string
  } | null>(null)

  const startAudioRef = useRef(0)
  const playerStartRelRef = useRef(0)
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

      const t0 = ctx.currentTime + 0.12
      startAudioRef.current = t0
      strayTapsRef.current = 0

      setFeedbackMsg(null)
      setTimelineBeat(0)
      setRivalHitBeats([])
      setPlayerHitBeats([])
      setCountInCountdown(4)
      setPhase("countin")

      // 1) Cuenta regresiva inicial clara: 4, 3, 2, 1 antes de que toque el rival
      for (let b = 0; b < 4; b++) {
        const t = t0 + b * secPerBeat
        const remaining = 4 - b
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

        timersRef.current.push(
          window.setTimeout(
            () => setCountInCountdown(remaining),
            Math.max(0, (t - ctx.currentTime) * 1000)
          )
        )
      }

      // 2) Compás del Rival (Casillas 1, 2, 3, 4)
      const enemyStart = t0 + countInSec
      timersRef.current.push(
        window.setTimeout(
          () => setPhase("enemy_turn"),
          Math.max(0, (enemyStart - ctx.currentTime) * 1000)
        )
      )

      for (let s = 0; s < 16; s++) {
        const t = enemyStart + s * secPer16
        const beatNum = Math.floor(s / 4) + 1 // 1..4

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

          timersRef.current.push(
            window.setTimeout(
              () => setTimelineBeat(beatNum),
              Math.max(0, (t - ctx.currentTime) * 1000)
            )
          )
        }

        if ((pattern.snare?.[s] || 0) > 0) {
          drumAudioEngine.triggerPiece("tom1", t, 0.96)
          timersRef.current.push(
            window.setTimeout(() => {
              setRivalHitBeats((prev) =>
                prev.includes(beatNum) ? prev : [...prev, beatNum]
              )
              setRivalStrikeFlash(true)
              window.setTimeout(() => setRivalStrikeFlash(false), 115)
            }, Math.max(0, (t - ctx.currentTime) * 1000))
          )
        }
      }

      // 3) Compás del Alumno (Casillas 5, 6, 7, 8 -> tiempos 1, 2, 3, 4 del alumno)
      const playerStart = enemyStart + barSec
      playerStartRelRef.current = playerStart - t0

      const targets: Array<{ time: number; matched: boolean }> = []
      for (let s = 0; s < 16; s++) {
        const t = playerStart + s * secPer16
        const playerBeatNum = Math.floor(s / 4) + 5 // 5..8

        if (s % 4 === 0) {
          // Click bien marcado en el Tiempo 1 de entrada del alumno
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

          timersRef.current.push(
            window.setTimeout(
              () => setTimelineBeat(playerBeatNum),
              Math.max(0, (t - ctx.currentTime) * 1000)
            )
          )
        }

        if (s % 2 === 0) {
          drumAudioEngine.triggerPiece("hihat_closed", t, 0.34)
        }
        if ((pattern.snare?.[s] || 0) > 0) {
          targets.push({ time: t - t0, matched: false })
        }
      }
      targetTimesRef.current = targets

      // Habilitar fase player_turn 120ms antes del Tiempo 1 para capturar ataques levemente anticipados
      timersRef.current.push(
        window.setTimeout(
          () => setPhase("player_turn"),
          Math.max(0, (playerStart - ctx.currentTime - 0.12) * 1000)
        )
      )

      // 4) Evaluar respuesta
      const evalTime = playerStart + barSec + 0.24
      timersRef.current.push(
        window.setTimeout(() => {
          const total = Math.max(1, targetTimesRef.current.length)
          const matched = targetTimesRef.current.filter((x) => x.matched).length
          const penalty = Math.min(matched, Math.floor(strayTapsRef.current / 2))
          const effective = Math.max(0, matched - penalty)
          const roundAcc = Math.round((effective / total) * 100)

          setTimelineBeat(0)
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
                  ? "¡Excelente entrada! Vamos por la siguiente frase."
                  : "¡Duelo superado! Dominaste todas las frases de oído.",
            })
          } else {
            heartsRef.current = Math.max(0, heartsRef.current - 1)
            setHearts(heartsRef.current)
            setHeroState("hurt")
            window.setTimeout(() => setHeroState("idle"), 300)
            playArcadeSfx("wrong")

            setFeedbackMsg({
              ok: false,
              title: `💥 Casi (${roundAcc}%)`,
              detail:
                "Revisa la partitura de lo que tocó el rival y vuelve a escuchar siguiendo las 8 casillas.",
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

    // Marcar visualmente en qué casilla (1..4 del alumno) cayó su golpe
    const relInPlayerBar = rel - playerStartRelRef.current
    if (relInPlayerBar >= -0.15 && relInPlayerBar <= barSec + 0.15) {
      const bIdx = Math.min(4, Math.max(1, Math.floor(relInPlayerBar / secPerBeat) + 1))
      setPlayerHitBeats((prev) => (prev.includes(bIdx) ? prev : [...prev, bIdx]))
    }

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

    if (bestIdx >= 0 && bestAbs <= 0.175) {
      targetTimesRef.current[bestIdx].matched = true
    } else if (phase === "player_turn") {
      strayTapsRef.current += 1
    }
  }, [barSec, latencyOffsetMs, phase, rightPiece, secPerBeat])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat) return
      if (e.code === "Space" || e.code === "KeyJ") {
        e.preventDefault()
        if (phase === "intro") launchRound(roundIdx)
        else if (phase === "player_turn" || phase === "enemy_turn") handlePlayerTap()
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

  // Pantalla inicial con explicación 1-2-3 cristalina
  if (phase === "intro") {
    return (
      <div className="space-y-3 font-mono select-none">
        <div className="bg-[#18181b] border-4 border-black p-4 text-white space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="px-2.5 py-1 bg-amber-400 text-black border-2 border-black text-xs font-black uppercase">
              🦜 Cómo jugar · Duelo de Eco (8 Tiempos)
            </span>

            <div className="inline-flex items-center gap-1 text-xs">
              <button
                type="button"
                onClick={() => setSlowMode(true)}
                className={`px-2.5 py-1 border-2 border-black font-black cursor-pointer ${
                  slowMode ? "bg-cyan-400 text-black" : "bg-zinc-800 text-zinc-300"
                }`}
              >
                🐢 Cómodo ({Math.max(54, Math.round(config.bpm * 0.82))} BPM)
              </button>
              <button
                type="button"
                onClick={() => setSlowMode(false)}
                className={`px-2.5 py-1 border-2 border-black font-black cursor-pointer ${
                  !slowMode ? "bg-emerald-400 text-black" : "bg-zinc-800 text-zinc-300"
                }`}
              >
                ⚡ Normal ({config.bpm} BPM)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-amber-300 font-black">1️⃣ CUENTA 4 - 3 - 2 - 1</div>
              <p className="text-zinc-300">
                Suenan 4 clicks iniciales para que sientas la velocidad.
              </p>
            </div>
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-rose-400 font-black">2️⃣ ESCUCHA (CASILLAS ROJAS)</div>
              <p className="text-zinc-300">
                El rival toca durante sus 4 casillas rojas (1 · 2 · 3 · 4).
              </p>
            </div>
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-emerald-400 font-black">3️⃣ ¡ENTRA EN EL 1 VERDE!</div>
              <p className="text-zinc-300">
                Apenas pase del 4 rojo al <strong>1! verde</strong>, repite el ritmo con TAP.
              </p>
            </div>
          </div>

          <div className="bg-[#27272a] border-2 border-amber-400/60 p-3 flex items-center gap-3">
            <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0">
              <SenseiArnaldoPixelAvatar size={44} />
            </div>
            <p className="text-xs text-zinc-100 leading-relaxed">
              <strong className="text-amber-300">Sensei Arnaldo:</strong>{" "}
              {config.senseiTip}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => launchRound(0)}
          className="w-full min-h-15 bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black border-4 border-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#09090b] font-black text-base uppercase cursor-pointer"
        >
          ▶ ¡Iniciar Ronda 1!
        </button>
      </div>
    )
  }

  return (
    <div className="space-y-3 select-none font-mono">
      {/* HUD Superior */}
      <div className="bg-[#18181b] border-2 border-black px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1">
          {[1, 2, 3].map((h) => (
            <PixelHeart key={h} filled={h <= hearts} size={19} />
          ))}
        </div>
        <div className="flex items-center gap-2 flex-1 max-w-xs">
          <span className="text-xs font-black text-cyan-300 truncate">
            {config.enemyName}
          </span>
          <div className="flex-1 h-3 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className="h-full bg-cyan-400 transition-all duration-300"
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>
        </div>
        <span className="text-xs font-black text-amber-300">
          FRASE {roundIdx + 1}/{config.rounds.length}
        </span>
      </div>

      {/* BARRA SEMÁFORO VISUAL DE 8 TIEMPOS (RIVAL 1-2-3-4 ---> TÚ 1!-2-3-4) */}
      <div className="bg-[#18181b] border-4 border-black p-3 space-y-2 text-white">
        {/* Aviso dinámico gigante de estado */}
        <div className="text-center">
          {phase === "countin" ? (
            <span className="inline-block px-3 py-1 bg-amber-400 text-black border-2 border-black text-xs sm:text-sm font-black uppercase">
              ⏱️ ATENTO · EL RIVAL PARTE EN: {countInCountdown}
            </span>
          ) : timelineBeat === 3 ? (
            <span className="inline-block px-3 py-1 bg-amber-400 text-black border-2 border-black text-xs sm:text-sm font-black uppercase animate-pulse">
              ⚡ ¡PREPÁRATE! ENTRAS EN 2…
            </span>
          ) : timelineBeat === 4 ? (
            <span className="inline-block px-3 py-1 bg-emerald-400 text-black border-2 border-black text-xs sm:text-sm font-black uppercase animate-bounce">
              🟢 ¡LISTO! ENTRAS EN 1… ¡AHORA!
            </span>
          ) : phase === "enemy_turn" ? (
            <span className="inline-block px-3 py-1 bg-rose-600 text-white border-2 border-black text-xs sm:text-sm font-black uppercase">
              👂 ESCUCHA LOS 4 TIEMPOS DEL RIVAL
            </span>
          ) : phase === "player_turn" ? (
            <span className="inline-block px-3 py-1 bg-emerald-500 text-black border-2 border-black text-xs sm:text-sm font-black uppercase">
              🥁 ¡TU TURNO! REPITE EL RITMO CON TAP
            </span>
          ) : (
            <span className="inline-block px-3 py-1 bg-zinc-800 text-zinc-200 border-2 border-black text-xs font-black uppercase">
              RESULTADO DE LA FRASE
            </span>
          )}
        </div>

        {/* Los 2 Compases lado a lado: 4 Rojos (Rival) -> 4 Verdes (Tú) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
          {/* Bloque Rival */}
          <div
            className={`p-2 border-2 ${
              timelineBeat >= 1 && timelineBeat <= 4
                ? "border-rose-400 bg-rose-950/50"
                : "border-zinc-700 bg-zinc-900"
            }`}
          >
            <div className="text-[10px] font-black uppercase text-rose-300 mb-1.5 flex justify-between">
              <span>1. ESCUCHA AL RIVAL</span>
              <span>COMPÁS 1</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((b) => {
                const active = timelineBeat === b
                const hadHit = rivalHitBeats.includes(b)
                return (
                  <div
                    key={b}
                    className={`h-11 border-2 border-black flex flex-col items-center justify-center font-black transition-transform ${
                      active
                        ? "bg-rose-500 text-white scale-105 shadow-[0_0_10px_#f43f5e]"
                        : hadHit
                          ? "bg-rose-900/70 text-amber-300"
                          : "bg-zinc-800 text-zinc-500"
                    }`}
                  >
                    <span className="text-xs leading-none">{b}</span>
                    <span className="text-[10px] leading-none mt-0.5">
                      {hadHit ? "♪" : "·"}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Bloque Jugador */}
          <div
            className={`p-2 border-2 ${
              timelineBeat >= 5 && timelineBeat <= 8
                ? "border-emerald-400 bg-emerald-950/60"
                : timelineBeat === 4
                  ? "border-amber-300 bg-emerald-950/30"
                  : "border-zinc-700 bg-zinc-900"
            }`}
          >
            <div className="text-[10px] font-black uppercase text-emerald-300 mb-1.5 flex justify-between">
              <span>2. ¡TÚ TOCAS AQUÍ!</span>
              <span>COMPÁS 2</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[1, 2, 3, 4].map((b) => {
                const active = timelineBeat === b + 4
                const userTapped = playerHitBeats.includes(b)
                return (
                  <div
                    key={b}
                    className={`h-11 border-2 border-black flex flex-col items-center justify-center font-black transition-transform ${
                      active
                        ? "bg-emerald-400 text-black scale-105 shadow-[0_0_12px_#4ade80]"
                        : userTapped
                          ? "bg-emerald-800 text-amber-300"
                          : b === 1 && timelineBeat === 4
                            ? "bg-amber-400/30 text-amber-200 border-amber-300"
                            : "bg-zinc-800 text-zinc-500"
                    }`}
                  >
                    <span className="text-xs leading-none">
                      {b === 1 ? "1!" : b}
                    </span>
                    <span className="text-[10px] leading-none mt-0.5">
                      {userTapped ? "★" : "·"}
                    </span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Arena Voxel con los dos personajes */}
      <div
        className="relative w-full border-4 border-black overflow-hidden"
        style={{
          height: 138,
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          imageRendering: "pixelated",
        }}
      >
        <div className="absolute inset-0 bg-black/60" />

        <div
          className={`absolute left-6 bottom-2.5 z-20 transition-opacity ${
            phase === "enemy_turn" ? "opacity-55" : "opacity-100"
          }`}
        >
          <VoxelHeroSprite state={heroState} stickTier={stickTier} scale={3.1} />
        </div>

        <div
          className={`absolute right-6 bottom-2.5 z-20 transition-all ${
            phase === "player_turn" ? "opacity-55" : "opacity-100"
          } ${rivalStrikeFlash ? "-translate-y-2 scale-105" : ""}`}
        >
          <VoxelEnemySprite kind={config.enemyKind} hurt={enemyHurt} scale={3.8} />
        </div>
      </div>

      {/* Retroalimentación al terminar la frase */}
      {phase === "round_feedback" && feedbackMsg && (
        <div className="space-y-2.5">
          <div className="bg-[#f7f2e4] border-4 border-[#451a03] p-2.5">
            <div className="text-[10px] font-black text-[#78350f] px-1 mb-0.5">
              ASÍ SE ESCRIBE LA FRASE QUE ACABAS DE RESPONDER:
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
                  ? "Siguiente Frase ▶"
                  : "¡Completar Etapa! 🏆"
                : "Intentar frase de nuevo ↻"}
            </button>
          </div>
        </div>
      )}

      {/* Botón Gigante TAP que cambia de color claramente cuando te toca */}
      {phase !== "round_feedback" && (
        <button
          type="button"
          onPointerDown={(e) => {
            e.preventDefault()
            handlePlayerTap()
          }}
          style={{ touchAction: "manipulation" }}
          className={`w-full min-h-32 border-4 border-black font-black flex flex-col items-center justify-center gap-1 cursor-pointer select-none transition-transform ${
            padFlash
              ? "bg-amber-300 text-black translate-y-1"
              : phase === "player_turn" || timelineBeat === 4
                ? "bg-[#22c55e] text-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_5px_0_#09090b]"
                : "bg-zinc-800 text-zinc-400"
          }`}
        >
          <span className="text-xl sm:text-2xl uppercase">
            {phase === "player_turn"
              ? "🟢 ¡TOCA TU RESPUESTA AQUÍ!"
              : timelineBeat === 4
                ? "⚡ ¡LISTO PARA ENTRAR EN EL 1!"
                : "👂 ESPERA TU TURNO VERDE…"}
          </span>
          <span className="text-xs opacity-85">
            Toca con tu dedo o presiona Barra Espaciadora
          </span>
        </button>
      )}
    </div>
  )
}
