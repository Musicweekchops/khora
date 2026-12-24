"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import {
  playArcadeSfx,
  type ActionStageConfig,
  type GameMode,
} from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import {
  PixelHeart,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
  VoxelTrackBlock,
} from "@/components/rhythm-game/VoxelPixelArt"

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

interface ScheduledTrackEntity {
  id: number
  kind: "note" | "tnt"
  lane: "snare" | "kick"
  symbol: string
  subLabel: string
  barIndex: number
  stepInBar: number
  hitTimeSec: number
  status: "pending" | "perfect" | "good" | "miss" | "exploded" | "dodged"
}

interface JudgmentBanner {
  id: number
  label: string
  sub?: string
  tone: "perfect" | "good" | "miss" | "dodge"
}

interface RhythmTapStageProps {
  mode: GameMode
  isBoss?: boolean
  arenaImage: string
  config: ActionStageConfig
  rightPiece: DrumPiece
  leftPiece: DrumPiece
  stickTier: "wood" | "iron" | "diamond" | "netherite"
  latencyOffsetMs: number
  onFinish: (result: TapStageResult) => void
}

const SUB_LABELS = [
  "1", "e", "&", "a",
  "2", "e", "&", "a",
  "3", "e", "&", "a",
  "4", "e", "&", "a",
]

const PERFECT_WINDOW_SEC = 0.072
const GOOD_WINDOW_SEC = 0.145
const TNT_BLAST_WINDOW_SEC = 0.135
const STRAY_IGNORE_SEC = 0.195
const LOOKAHEAD_WINDOW_SEC = 2.15

function pickFigureSymbol(barArr: number[], stepIdx: number): string {
  const beatBase = Math.floor(stepIdx / 4) * 4
  const sub = [0, 1, 2, 3].map((i) => (barArr[beatBase + i] || 0) > 0)
  const count = sub.filter(Boolean).length
  if (sub[1] || sub[3] || count >= 3) return "♬"
  if (count === 2 || stepIdx % 4 === 2) return "♫"
  return "♩"
}

export function RhythmTapStage({
  mode,
  isBoss = false,
  arenaImage,
  config,
  rightPiece,
  leftPiece,
  stickTier,
  latencyOffsetMs,
  onFinish,
}: RhythmTapStageProps) {
  const secPerBeat = 60 / config.bpm
  const secPer16 = secPerBeat / 4
  const countInDurationSec = 4 * secPerBeat
  const totalBars = config.bars.length
  const totalSongSec = totalBars * 16 * secPer16

  const initialEntities = useMemo<ScheduledTrackEntity[]>(() => {
    const list: ScheduledTrackEntity[] = []
    let idCounter = 1
    config.bars.forEach((bar, barIdx) => {
      for (let s = 0; s < 16; s++) {
        const t = countInDurationSec + (barIdx * 16 + s) * secPer16
        if ((bar.snare?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            kind: "note",
            lane: "snare",
            symbol: pickFigureSymbol(bar.snare, s),
            subLabel: SUB_LABELS[s],
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
        if (config.twoPads && (bar.kick?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            kind: "note",
            lane: "kick",
            symbol: "♩",
            subLabel: SUB_LABELS[s],
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
        if (bar.tntRests?.includes(s)) {
          list.push({
            id: idCounter++,
            kind: "tnt",
            lane: "snare",
            symbol: "𝄽",
            subLabel: SUB_LABELS[s],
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

  const totalTargetNotes = useMemo(
    () => Math.max(1, initialEntities.filter((e) => e.kind === "note").length),
    [initialEntities]
  )

  const [phase, setPhase] = useState<"ready" | "playing" | "ended">("ready")
  const [elapsedSec, setElapsedSec] = useState(0)
  const [hearts, setHearts] = useState(3)
  const [enemyHpPct, setEnemyHpPct] = useState(100)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [heroAnim, setHeroAnim] = useState<"idle" | "hit" | "hurt" | "fever">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)
  const [screenShake, setScreenShake] = useState(false)
  const [judgment, setJudgment] = useState<JudgmentBanner | null>(null)
  const [padFlash, setPadFlash] = useState<{ snare: boolean; kick: boolean }>({
    snare: false,
    kick: false,
  })
  const [, forceRender] = useState(0)

  const entitiesRef = useRef<ScheduledTrackEntity[]>([])
  const startAudioTimeRef = useRef<number>(0)
  const rafRef = useRef<number | null>(null)
  const schedulerRef = useRef<number | null>(null)
  const nextScheduledStepRef = useRef<number>(-4)
  const mistakesRef = useRef<number>(0)
  const heartsRef = useRef<number>(3)
  const scoreRef = useRef<number>(0)
  const comboRef = useRef<number>(0)
  const maxComboRef = useRef<number>(0)
  const hitsLandedRef = useRef<number>(0)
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

      const noteList = entitiesRef.current.filter((e) => e.kind === "note")
      const tntExploded = entitiesRef.current.filter((e) => e.status === "exploded").length
      const total = Math.max(1, noteList.length)
      const perfectCount = noteList.filter((n) => n.status === "perfect").length
      const goodCount = noteList.filter((n) => n.status === "good").length
      const missCount =
        noteList.filter((n) => n.status === "miss" || n.status === "pending").length +
        tntExploded

      const weighted = Math.max(0, perfectCount * 1 + goodCount * 0.72 - tntExploded * 0.35)
      const accuracyPct = Math.min(100, Math.round((weighted / total) * 100))
      const passed = !forcedFail && heartsRef.current > 0 && accuracyPct >= 55

      let starsEarned: 0 | 1 | 2 | 3 = 0
      if (passed) {
        if (accuracyPct >= 88 && missCount <= 1) starsEarned = 3
        else if (accuracyPct >= 72) starsEarned = 2
        else starsEarned = 1
      }

      if (passed) {
        setEnemyHpPct(0)
        playArcadeSfx("victory")
      } else {
        playArcadeSfx("wrong")
      }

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

  const triggerHurtHero = useCallback(
    (label: string, sub: string, immediateHeartLoss = false) => {
      comboRef.current = 0
      setCombo(0)
      setHeroAnim("hurt")
      window.setTimeout(() => setHeroAnim("idle"), 260)
      setJudgment({ id: Date.now() + Math.random(), label, sub, tone: "miss" })

      if (immediateHeartLoss) {
        setScreenShake(true)
        window.setTimeout(() => setScreenShake(false), 280)
        heartsRef.current = Math.max(0, heartsRef.current - 1)
        setHearts(heartsRef.current)
        playArcadeSfx("explosion")
        if (heartsRef.current <= 0) finishGame(true)
        return
      }

      mistakesRef.current += 1
      if (mistakesRef.current % 3 === 0) {
        heartsRef.current = Math.max(0, heartsRef.current - 1)
        setHearts(heartsRef.current)
        playArcadeSfx("wrong")
        if (heartsRef.current <= 0) finishGame(true)
      }
    },
    [finishGame]
  )

  const startRound = useCallback(() => {
    const ctx = drumAudioEngine.ensureContext()
    drumAudioEngine.loadRealSamples().catch(() => {})

    entitiesRef.current = initialEntities.map((e) => ({ ...e, status: "pending" }))
    mistakesRef.current = 0
    heartsRef.current = 3
    scoreRef.current = 0
    comboRef.current = 0
    maxComboRef.current = 0
    hitsLandedRef.current = 0
    endedRef.current = false

    setHearts(3)
    setEnemyHpPct(100)
    setScore(0)
    setCombo(0)
    setHeroAnim("idle")
    setEnemyHurt(false)
    setJudgment(null)
    setElapsedSec(0)
    setPhase("playing")

    const t0 = ctx.currentTime + 0.12
    startAudioTimeRef.current = t0
    nextScheduledStepRef.current = -4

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
          const osc = ctx.createOscillator()
          const g = ctx.createGain()
          osc.type = "square"
          osc.frequency.value = stepIdx === -4 ? 1174.66 : 783.99
          g.gain.setValueAtTime(stepIdx === -4 ? 0.11 : 0.07, stepAudioTime)
          g.gain.exponentialRampToValueAtTime(0.001, stepAudioTime + 0.04)
          osc.connect(g)
          g.connect(ctx.destination)
          osc.start(stepAudioTime)
          osc.stop(stepAudioTime + 0.045)
        } else {
          const inBar = stepIdx % 16
          if (inBar % 4 === 0) {
            const osc = ctx.createOscillator()
            const g = ctx.createGain()
            osc.type = "square"
            osc.frequency.value = inBar === 0 ? 1046.5 : 698.46
            g.gain.setValueAtTime(inBar === 0 ? 0.08 : 0.05, stepAudioTime)
            g.gain.exponentialRampToValueAtTime(0.001, stepAudioTime + 0.03)
            osc.connect(g)
            g.connect(ctx.destination)
            osc.start(stepAudioTime)
            osc.stop(stepAudioTime + 0.035)
          }
          if (config.backingHihat && inBar % 2 === 0) {
            drumAudioEngine.triggerPiece(
              "hihat_closed",
              stepAudioTime,
              inBar % 4 === 0 ? 0.48 : 0.32
            )
          }
          if (config.backingKick && !config.twoPads && (inBar === 0 || inBar === 8)) {
            drumAudioEngine.triggerPiece("kick", stepAudioTime, 0.62)
          }
        }

        nextScheduledStepRef.current += 1
      }
    }, 25)

    const tick = () => {
      if (endedRef.current) return
      const nowRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000
      setElapsedSec(nowRel)

      let changed = false
      for (const ent of entitiesRef.current) {
        if (ent.status !== "pending") continue
        if (ent.kind === "note" && nowRel - ent.hitTimeSec > GOOD_WINDOW_SEC) {
          ent.status = "miss"
          changed = true
          triggerHurtHero("¡SE ESCAPÓ!", "Bloque perdido", false)
          if (endedRef.current) return
        } else if (ent.kind === "tnt" && nowRel - ent.hitTimeSec > TNT_BLAST_WINDOW_SEC) {
          // ¡Esquivó el silencio TNT con éxito!
          ent.status = "dodged"
          changed = true
          scoreRef.current += 75
          setScore(scoreRef.current)
          setJudgment({
            id: Date.now() + Math.random(),
            label: "💎 ¡SILENCIO RESPETADO!",
            sub: "+75 sigilo",
            tone: "dodge",
          })
          playArcadeSfx("coin")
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
    initialEntities,
    latencyOffsetMs,
    secPer16,
    secPerBeat,
    totalBars,
    totalSongSec,
    triggerHurtHero,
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

      setHeroAnim("hit")
      window.setTimeout(() => {
        setHeroAnim(comboRef.current >= 8 ? "fever" : "idle")
      }, 130)

      if (phase !== "playing" || endedRef.current) return

      const ctx = drumAudioEngine.ensureContext()
      const tapTimeRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000

      if (tapTimeRel < countInDurationSec - secPerBeat * 0.6) return

      // 1) ¿Golpeó por error un bloque TNT de Silencio?
      for (const ent of entitiesRef.current) {
        if (ent.kind === "tnt" && ent.status === "pending") {
          if (Math.abs(tapTimeRel - ent.hitTimeSec) <= TNT_BLAST_WINDOW_SEC) {
            ent.status = "exploded"
            forceRender((x) => x + 1)
            triggerHurtHero("💥 ¡BOOM TNT!", "Tocaste en un silencio (𝄽)", true)
            return
          }
        }
      }

      // 2) Buscar el Bloque de Nota pendiente más cercano
      let best: ScheduledTrackEntity | null = null
      let bestAbs = Infinity
      let bestSigned = 0

      for (const ent of entitiesRef.current) {
        if (ent.kind !== "note" || ent.status !== "pending") continue
        if (config.twoPads && ent.lane !== lane) continue
        const diff = tapTimeRel - ent.hitTimeSec
        const abs = Math.abs(diff)
        if (abs < bestAbs) {
          bestAbs = abs
          bestSigned = diff
          best = ent
        }
      }

      if (best && bestAbs <= GOOD_WINDOW_SEC) {
        const isPerfect = bestAbs <= PERFECT_WINDOW_SEC
        best.status = isPerfect ? "perfect" : "good"
        comboRef.current += 1
        maxComboRef.current = Math.max(maxComboRef.current, comboRef.current)
        hitsLandedRef.current += isPerfect ? 1 : 0.8
        const nextHp = Math.max(
          4,
          Math.round(100 - (hitsLandedRef.current / totalTargetNotes) * 98)
        )
        setEnemyHpPct(nextHp)
        setEnemyHurt(true)
        window.setTimeout(() => setEnemyHurt(false), 140)

        const mult = comboRef.current >= 10 ? 3 : comboRef.current >= 5 ? 2 : 1
        scoreRef.current += (isPerfect ? 100 : 65) * mult
        setCombo(comboRef.current)
        setScore(scoreRef.current)

        setJudgment({
          id: Date.now() + Math.random(),
          label: isPerfect ? "⚡ ¡CRÍTICO!" : "✨ ¡GOLPE!",
          sub: isPerfect
            ? mult > 1
              ? `Combo x${mult}`
              : "Pulso clavado"
            : bestSigned < 0
              ? "Un pelo antes"
              : "Un pelo tarde",
          tone: isPerfect ? "perfect" : "good",
        })
        if (comboRef.current > 0 && comboRef.current % 8 === 0) {
          playArcadeSfx("combo")
        }
        forceRender((x) => x + 1)
      } else if (!best || bestAbs > STRAY_IGNORE_SEC) {
        triggerHurtHero("DESTIEMPO", "Golpe al aire", false)
      }
    },
    [
      config.twoPads,
      countInDurationSec,
      latencyOffsetMs,
      leftPiece,
      phase,
      rightPiece,
      secPerBeat,
      totalTargetNotes,
      triggerHurtHero,
    ]
  )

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
  const isBossEnraged = isBoss && enemyHpPct <= 50 && enemyHpPct > 0

  return (
    <div
      className={`space-y-3 select-none font-mono transition-transform ${
        screenShake ? "translate-x-1.5 -translate-y-1" : ""
      }`}
    >
      {/* HUD Superior Pixel-Art: Corazones Héroe vs Barra HP del Enemigo/Jefe */}
      <div className="bg-[#18181b] border-2 border-black shadow-[inset_2px_2px_0_#3f3f46,inset_-2px_-2px_0_#09090b] px-3.5 py-2.5 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" aria-label={`${hearts} corazones`}>
            {[1, 2, 3].map((h) => (
              <PixelHeart key={h} filled={h <= hearts} size={20} />
            ))}
          </div>
          {combo >= 2 && (
            <span className="px-2 py-0.5 bg-amber-400 text-black border border-black text-xs font-black">
              🔥 x{combo}
            </span>
          )}
        </div>

        {/* Barra de HP estilo Jefe Minecraft */}
        <div className="flex items-center gap-2.5 flex-1 max-w-xs">
          <span className="text-xs font-black text-rose-300 truncate">
            {isBoss ? "👑 " : ""}
            {config.enemyName}
          </span>
          <div className="flex-1 h-3.5 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className={`h-full transition-all duration-150 ${
                isBossEnraged ? "bg-fuchsia-500 animate-pulse" : "bg-rose-500"
              }`}
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>
        </div>

        <div className="text-xs font-black text-amber-300 tabular-nums">
          {score} PTS
        </div>
      </div>

      {/* ARENA DE BATALLA PIXEL-ART LATERAL CON PERSONAJES VOXEL + CARRIL DE BLOQUES */}
      <div
        className="relative w-full border-4 border-black overflow-hidden shadow-[0_6px_0_#09090b]"
        style={{
          height: config.twoPads ? 235 : 210,
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          imageRendering: "pixelated",
        }}
      >
        {/* Velo oscuro sutil para máximo contraste de bloques y chispas */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/35 to-black/45" />

        {/* Etiqueta de Compás y BPM arriba */}
        <div className="relative z-10 px-3 pt-2 flex items-center justify-between text-xs font-black text-white">
          <span className="px-2 py-0.5 bg-black/75 border border-zinc-600">
            {mode === "FIGURE_MINE" ? "⛏️ MINA DE FIGURAS" : isBoss ? "⚔️ JEFE FINAL" : "⚔️ COMBATE"}{" "}
            · {config.bpm} BPM
          </span>
          <span className="px-2 py-0.5 bg-black/75 border border-zinc-600 text-amber-300">
            COMPÁS {currentBarIdx + 1}/{totalBars}
          </span>
        </div>

        {/* Personaje Héroe Voxel (Izquierda) */}
        <div className="absolute left-2.5 bottom-3 z-20 flex flex-col items-center">
          <VoxelHeroSprite state={heroAnim} stickTier={stickTier} scale={3.6} />
        </div>

        {/* Enemigo / Jefe Voxel (Derecha) */}
        <div
          className={`absolute right-3 bottom-3 z-20 flex flex-col items-center transition-transform ${
            isBossEnraged ? "scale-110" : ""
          }`}
        >
          {isBossEnraged && (
            <span className="mb-1 px-1.5 py-0.5 bg-fuchsia-600 border border-black text-[10px] font-black text-white">
              ¡FURIA!
            </span>
          )}
          <VoxelEnemySprite
            kind={config.enemyKind}
            hurt={enemyHurt}
            scale={isBoss ? 5.2 : 4.2}
          />
        </div>

        {/* Carril Minecart Central entre el Héroe y el Enemigo */}
        <div
          className="absolute left-24 right-20 z-10"
          style={{
            top: config.twoPads ? 44 : 62,
            height: config.twoPads ? 132 : 84,
          }}
        >
          {/* Rieles pixelados */}
          <div
            className="absolute left-0 right-0 h-1 bg-zinc-500/70 border-y border-black"
            style={{ top: config.twoPads ? "30%" : "52%" }}
          />
          {config.twoPads && (
            <div
              className="absolute left-0 right-0 h-1 bg-sky-500/60 border-y border-black"
              style={{ top: "76%" }}
            />
          )}

          {/* Marco cuadrado Pixel HIT ZONE (Caja) */}
          <div
            className={`absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 border-4 flex items-center justify-center transition-transform ${
              padFlash.snare
                ? "border-amber-300 bg-amber-400/35 scale-110"
                : "border-amber-400/90 bg-black/55"
            }`}
            style={{ left: "10%", top: config.twoPads ? "30%" : "50%" }}
          >
            <span className="text-[10px] font-black text-amber-200">HIT</span>
          </div>

          {/* Marco cuadrado Pixel HIT ZONE (Bombo en modo 2 manos) */}
          {config.twoPads && (
            <div
              className={`absolute -translate-x-1/2 -translate-y-1/2 w-14 h-14 border-4 flex items-center justify-center transition-transform ${
                padFlash.kick
                  ? "border-sky-300 bg-sky-400/35 scale-110"
                  : "border-sky-400/90 bg-black/55"
              }`}
              style={{ left: "10%", top: "76%" }}
            >
              <span className="text-[10px] font-black text-sky-200">PIE</span>
            </div>
          )}

          {/* Bloques Voxel de Nota y TNT moviéndose a 60fps */}
          {phase === "playing" &&
            entitiesRef.current.map((ent) => {
              if (
                ent.status === "perfect" ||
                ent.status === "good" ||
                ent.status === "dodged"
              ) {
                return null
              }
              const timeUntilHit = ent.hitTimeSec - elapsedSec
              if (timeUntilHit > LOOKAHEAD_WINDOW_SEC || timeUntilHit < -0.2) {
                return null
              }
              const leftPct = 10 + (timeUntilHit / LOOKAHEAD_WINDOW_SEC) * 90
              const topPct = config.twoPads
                ? ent.lane === "kick"
                  ? "76%"
                  : "30%"
                : "50%"

              return (
                <div
                  key={ent.id}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                    ent.status === "miss" || ent.status === "exploded"
                      ? "opacity-40 scale-90"
                      : ""
                  }`}
                  style={{ left: `${leftPct}%`, top: topPct }}
                >
                  <VoxelTrackBlock
                    variant={
                      ent.kind === "tnt"
                        ? "tnt_rest"
                        : ent.lane === "kick"
                          ? "kick"
                          : "snare"
                    }
                    symbol={ent.symbol}
                    subLabel={ent.subLabel}
                  />
                </div>
              )
            })}
        </div>

        {/* Juicio Pixel Flotante (¡CRÍTICO! / ¡BOOM TNT! / ¡SILENCIO RESPETADO!) */}
        {judgment && !isCountIn && (
          <div
            key={judgment.id}
            className="absolute left-1/2 -translate-x-1/2 top-9 z-30 px-3 py-1 bg-black/85 border-2 border-white text-center pointer-events-none"
          >
            <div
              className={`text-xs sm:text-sm font-black ${
                judgment.tone === "perfect"
                  ? "text-emerald-400"
                  : judgment.tone === "dodge"
                    ? "text-cyan-300"
                    : judgment.tone === "good"
                      ? "text-amber-300"
                      : "text-rose-400"
              }`}
            >
              {judgment.label}
            </div>
            {judgment.sub && (
              <div className="text-[10px] font-bold text-zinc-300">{judgment.sub}</div>
            )}
          </div>
        )}

        {/* Cuenta Previa 1 · 2 · 3 · 4 */}
        {isCountIn && (
          <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-black text-amber-300 uppercase">
                ¡LISTO!
              </span>
              {[1, 2, 3, 4].map((num) => (
                <span
                  key={num}
                  className={`w-10 h-10 border-2 border-black flex items-center justify-center text-base font-black ${
                    countInNumber === num
                      ? "bg-amber-400 text-black scale-110 shadow-[0_3px_0_#78350f]"
                      : "bg-zinc-800 text-zinc-500"
                  }`}
                >
                  {num}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Cuadro RPG 8-bit del Sensei Arnaldo (antes de arrancar) o Pergamino de Partitura en Vivo */}
      {phase === "ready" ? (
        <div className="bg-[#27272a] border-4 border-black shadow-[inset_2px_2px_0_#52525b,inset_-2px_-2px_0_#09090b] p-3.5 text-white flex items-center gap-3.5">
          <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0">
            <SenseiArnaldoPixelAvatar size={52} />
          </div>
          <div className="min-w-0 space-y-1">
            <span className="text-[11px] font-black uppercase text-amber-300">
              Sensei Arnaldo · Consejo de Batalla
            </span>
            <p className="text-xs text-zinc-100 leading-relaxed text-pretty">
              {config.senseiTip}
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-[#f5f0e1] border-4 border-[#451a03] shadow-[inset_2px_2px_0_#fef3c7] p-2.5">
          <div className="flex items-center justify-between text-[10px] font-black text-[#78350f] px-1 mb-0.5">
            <span>PERGAMINO RÍTMICO EN VIVO</span>
            <span>4/4</span>
          </div>
          <RhythmFigureSvg
            pattern={currentBarPattern}
            activeStep={activeStepInBar}
            compact
          />
        </div>
      )}

      {/* Botón Iniciar Batalla o Bloques Táctiles Gigantes estilo Minecraft */}
      {phase === "ready" ? (
        <button
          type="button"
          onClick={startRound}
          className="w-full min-h-16 bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black border-4 border-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#09090b] font-black text-base uppercase tracking-wide cursor-pointer"
        >
          ▶ ¡Iniciar Combate! (Cuenta 1-2-3-4)
        </button>
      ) : (
        <div className={`grid gap-3 ${config.twoPads ? "grid-cols-2" : "grid-cols-1"}`}>
          {config.twoPads && (
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault()
                handlePadTap("kick")
              }}
              style={{ touchAction: "manipulation" }}
              className={`min-h-36 border-4 border-black font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-transform ${
                padFlash.kick
                  ? "bg-sky-300 text-black translate-y-1"
                  : "bg-[#0284c7] text-white shadow-[inset_3px_3px_0_#38bdf8,inset_-3px_-3px_0_#0c4a6e,0_5px_0_#09090b]"
              }`}
            >
              <span className="text-xl sm:text-2xl uppercase">🛡️ BOMBO</span>
              <span className="text-xs opacity-90">Pulgar Izq · Tecla F</span>
            </button>
          )}

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              handlePadTap("snare")
            }}
            style={{ touchAction: "manipulation" }}
            className={`min-h-36 border-4 border-black font-black flex flex-col items-center justify-center gap-1.5 cursor-pointer select-none transition-transform ${
              padFlash.snare
                ? "bg-amber-300 text-black translate-y-1"
                : "bg-[#d97706] text-white shadow-[inset_3px_3px_0_#fbbf24,inset_-3px_-3px_0_#78350f,0_5px_0_#09090b]"
            }`}
          >
            <span className="text-xl sm:text-2xl uppercase">
              ⚔️ {config.twoPads ? "CAJA" : "¡GOLPEAR BLOQUE!"}
            </span>
            <span className="text-xs opacity-95">
              {config.twoPads
                ? "Pulgar Der · Tecla J / Espacio"
                : "TAP en tu celular o Barra Espaciadora"}
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
