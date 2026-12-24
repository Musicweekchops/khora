"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { drumAudioEngine, type DrumPiece } from "@/lib/drumAudioEngine"
import {
  playArcadeSfx,
  previewMultiBarSequence,
  type ActionStageConfig,
  type GameMode,
} from "@/lib/rhythmGameData"
import { ContinuousStaffRibbon } from "@/components/rhythm-game/ContinuousStaffRibbon"
import {
  PixelHeart,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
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

type HighwayLane = "kick" | "snare" | "tom"

interface HighwayEntity {
  id: number
  kind: "note" | "tnt"
  lane: HighwayLane
  laneIdx: number // 0..(numLanes-1)
  subLabel: string
  barIndex: number
  stepInBar: number
  hitTimeSec: number
  status: "pending" | "perfect" | "good" | "miss" | "exploded" | "dodged"
}

interface SparkParticle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  maxLife: number
  color: string
  size: number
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

const PERFECT_WINDOW_SEC = 0.075
const GOOD_WINDOW_SEC = 0.148
const TNT_BLAST_WINDOW_SEC = 0.135
const STRAY_IGNORE_SEC = 0.195
const HIGHWAY_LOOKAHEAD_SEC = 2.05

// Geometría 3D Guitar Hero en coordenadas lógicas del Canvas (640 x 290)
const CW = 640
const CH = 290
const Y_HORIZON = 34
const Y_STRIKE = 248
const TOP_HALF_W = 92
const BOT_HALF_W = 264

/** Proyección homográfica 1/Z real para efecto 3D Guitar Hero */
function projectDepth(timeUntilHit: number): { y: number; scale: number; p: number } {
  const u = 1 - timeUntilHit / HIGHWAY_LOOKAHEAD_SEC
  // u = 0 en el horizonte, u = 1 en la línea de golpeo (Strike Line)
  const cam = 0.42
  const denom = Math.max(0.08, 1 - u * (1 - cam))
  const p = (u * cam) / denom
  const y = Y_HORIZON + p * (Y_STRIKE - Y_HORIZON)
  const scale = (TOP_HALF_W + p * (BOT_HALF_W - TOP_HALF_W)) / BOT_HALF_W
  return { y, scale, p }
}

function getLaneCenterX(laneIdx: number, numLanes: number, p: number): number {
  const halfW = TOP_HALF_W + p * (BOT_HALF_W - TOP_HALF_W)
  const leftEdge = CW * 0.5 - halfW
  const laneW = (halfW * 2) / numLanes
  return leftEdge + laneW * (laneIdx + 0.5)
}

export function RhythmTapStage({
  isBoss = false,
  arenaImage,
  config,
  rightPiece,
  leftPiece,
  stickTier,
  latencyOffsetMs,
  onFinish,
}: RhythmTapStageProps) {
  const [practiceSlow, setPracticeSlow] = useState(false)
  const effectiveBpm = practiceSlow ? Math.max(52, Math.round(config.bpm * 0.82)) : config.bpm

  const numLanes = config.threePads ? 3 : config.twoPads ? 2 : 1
  const laneDefs = useMemo(() => {
    if (numLanes === 3) {
      return [
        { lane: "kick" as HighwayLane, label: "BOMBO", keyHint: "F", mainHex: "#0ea5e9", lightHex: "#7dd3fc", darkHex: "#0369a1" },
        { lane: "snare" as HighwayLane, label: "CAJA", keyHint: "J / Espacio", mainHex: "#f59e0b", lightHex: "#fde68a", darkHex: "#b45309" },
        { lane: "tom" as HighwayLane, label: "TOM", keyHint: "K", mainHex: "#22c55e", lightHex: "#86efac", darkHex: "#15803d" },
      ]
    }
    if (numLanes === 2) {
      return [
        { lane: "kick" as HighwayLane, label: "BOMBO", keyHint: "Izq · F", mainHex: "#0ea5e9", lightHex: "#7dd3fc", darkHex: "#0369a1" },
        { lane: "snare" as HighwayLane, label: "CAJA", keyHint: "Der · J / Espacio", mainHex: "#f59e0b", lightHex: "#fde68a", darkHex: "#b45309" },
      ]
    }
    return [
      { lane: "snare" as HighwayLane, label: "¡TAP CAJA!", keyHint: "Toca aquí o Espacio", mainHex: "#f59e0b", lightHex: "#fde68a", darkHex: "#b45309" },
    ]
  }, [numLanes])

  const secPerBeat = 60 / effectiveBpm
  const secPer16 = secPerBeat / 4
  const countInDurationSec = 4 * secPerBeat
  const totalBars = config.bars.length
  const totalSongSec = totalBars * 16 * secPer16

  const initialEntities = useMemo<HighwayEntity[]>(() => {
    const list: HighwayEntity[] = []
    let idCounter = 1
    config.bars.forEach((bar, barIdx) => {
      for (let s = 0; s < 16; s++) {
        const t = countInDurationSec + (barIdx * 16 + s) * secPer16
        if (numLanes >= 2 && (bar.kick?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            kind: "note",
            lane: "kick",
            laneIdx: 0,
            subLabel: SUB_LABELS[s],
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
        if ((bar.snare?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            kind: "note",
            lane: "snare",
            laneIdx: numLanes === 1 ? 0 : 1,
            subLabel: SUB_LABELS[s],
            barIndex: barIdx,
            stepInBar: s,
            hitTimeSec: t,
            status: "pending",
          })
        }
        if (numLanes === 3 && (bar.tom?.[s] || 0) > 0) {
          list.push({
            id: idCounter++,
            kind: "note",
            lane: "tom",
            laneIdx: 2,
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
            laneIdx: numLanes === 1 ? 0 : 1,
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
  }, [config.bars, countInDurationSec, numLanes, secPer16])

  const totalTargetNotes = useMemo(
    () => Math.max(1, initialEntities.filter((e) => e.kind === "note").length),
    [initialEntities]
  )

  const [phase, setPhase] = useState<"ready" | "playing" | "ended">("ready")
  const [continuousStepFloat, setContinuousStepFloat] = useState<number | null>(null)
  const [isPreviewingScore, setIsPreviewingScore] = useState(false)
  const [countInBeat, setCountInBeat] = useState(0)
  const [hearts, setHearts] = useState(3)
  const [enemyHpPct, setEnemyHpPct] = useState(100)
  const [score, setScore] = useState(0)
  const [combo, setCombo] = useState(0)
  const [heroAnim, setHeroAnim] = useState<"idle" | "hit" | "hurt" | "fever">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)
  const [judgment, setJudgment] = useState<JudgmentBanner | null>(null)
  const [lanePressed, setLanePressed] = useState<boolean[]>([false, false, false])

  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const entitiesRef = useRef<HighwayEntity[]>([])
  const sparksRef = useRef<SparkParticle[]>([])
  const laneFlashUntilRef = useRef<number[]>([0, 0, 0])
  const startAudioTimeRef = useRef<number>(0)
  const rafRef = useRef<number | null>(null)
  const schedulerRef = useRef<number | null>(null)
  const stopPreviewRef = useRef<(() => void) | null>(null)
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
      stopPreviewRef.current?.()
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      if (schedulerRef.current) window.clearInterval(schedulerRef.current)
    }
  }, [])

  const drawHighwayFrame = useCallback(
    (nowRelSec: number) => {
      const canvas = canvasRef.current
      if (!canvas) return
      const ctx = canvas.getContext("2d")
      if (!ctx) return
      ctx.imageSmoothingEnabled = false

      ctx.clearRect(0, 0, CW, CH)

      // 1) Tablero 3D Trapezoidal (Fretboard de Obsidiana Guitar Hero)
      ctx.save()
      ctx.beginPath()
      ctx.moveTo(CW * 0.5 - TOP_HALF_W, Y_HORIZON)
      ctx.lineTo(CW * 0.5 + TOP_HALF_W, Y_HORIZON)
      ctx.lineTo(CW * 0.5 + BOT_HALF_W * 1.15, CH)
      ctx.lineTo(CW * 0.5 - BOT_HALF_W * 1.15, CH)
      ctx.closePath()
      const grad = ctx.createLinearGradient(0, Y_HORIZON, 0, CH)
      grad.addColorStop(0, "rgba(9, 9, 11, 0.92)")
      grad.addColorStop(0.5, "rgba(24, 24, 27, 0.95)")
      grad.addColorStop(1, "rgba(9, 9, 11, 0.98)")
      ctx.fillStyle = grad
      ctx.fill()

      // Bordes laterales metálicos pixelados de la pista Guitar Hero
      ctx.strokeStyle = comboRef.current >= 8 ? "#facc15" : "#71717a"
      ctx.lineWidth = 4
      ctx.stroke()

      // Haces de luz verticales cuando se presiona un carril
      const perfNow = performance.now()
      for (let l = 0; l < numLanes; l++) {
        if (laneFlashUntilRef.current[l] > perfNow) {
          const topL = CW * 0.5 - TOP_HALF_W + ((TOP_HALF_W * 2) / numLanes) * l
          const topR = topL + (TOP_HALF_W * 2) / numLanes
          const botL = CW * 0.5 - BOT_HALF_W + ((BOT_HALF_W * 2) / numLanes) * l
          const botR = botL + (BOT_HALF_W * 2) / numLanes
          ctx.beginPath()
          ctx.moveTo(topL, Y_HORIZON)
          ctx.lineTo(topR, Y_HORIZON)
          ctx.lineTo(botR, Y_STRIKE)
          ctx.lineTo(botL, Y_STRIKE)
          ctx.closePath()
          ctx.fillStyle = laneDefs[l].mainHex + "33"
          ctx.fill()
        }
      }

      // Líneas divisorias entre carriles en perspectiva
      for (let l = 1; l < numLanes; l++) {
        const topX = CW * 0.5 - TOP_HALF_W + ((TOP_HALF_W * 2) / numLanes) * l
        const botX = CW * 0.5 - BOT_HALF_W * 1.15 + ((BOT_HALF_W * 2.3) / numLanes) * l
        ctx.beginPath()
        ctx.moveTo(topX, Y_HORIZON)
        ctx.lineTo(botX, CH)
        ctx.strokeStyle = "#3f3f46"
        ctx.lineWidth = 2
        ctx.stroke()
      }

      // 2) Líneas horizontales 3D de Pulso y Compás deslizándose hacia el jugador
      const totalBeats = totalBars * 4
      for (let b = 0; b <= totalBeats; b++) {
        const beatTime = countInDurationSec + b * secPerBeat
        const dt = beatTime - nowRelSec
        if (dt > HIGHWAY_LOOKAHEAD_SEC || dt < -0.25) continue
        const { y, p } = projectDepth(dt)
        if (y < Y_HORIZON || y > CH) continue

        const halfW = TOP_HALF_W + p * (BOT_HALF_W - TOP_HALF_W)
        const isBarStart = b % 4 === 0
        ctx.beginPath()
        ctx.moveTo(CW * 0.5 - halfW, y)
        ctx.lineTo(CW * 0.5 + halfW, y)
        ctx.strokeStyle = isBarStart ? "#fef08a" : "rgba(161, 161, 170, 0.36)"
        ctx.lineWidth = isBarStart ? Math.max(2, 4 * p) : Math.max(1, 2 * p)
        ctx.stroke()

        if (isBarStart && b < totalBeats && p > 0.16) {
          ctx.fillStyle = "#fde047"
          ctx.font = `900 ${Math.round(9 + 6 * p)}px ui-monospace, monospace`
          ctx.textAlign = "right"
          ctx.fillText(`C${Math.floor(b / 4) + 1}`, CW * 0.5 - halfW - 8, y + 4)
        }
      }

      // 3) Anillos Receptores Guitar Hero en la Strike Line (abajo)
      for (let l = 0; l < numLanes; l++) {
        const cx = getLaneCenterX(l, numLanes, 1)
        const active = laneFlashUntilRef.current[l] > perfNow
        const rx = numLanes === 1 ? 58 : numLanes === 2 ? 48 : 38
        const ry = 17

        // Sombra base del anillo
        ctx.fillStyle = "#09090b"
        ctx.fillRect(Math.round(cx - rx), Math.round(Y_STRIKE - ry), rx * 2, ry * 2)

        // Marco exterior pixelado del color del carril
        ctx.strokeStyle = active ? "#ffffff" : laneDefs[l].mainHex
        ctx.lineWidth = active ? 5 : 3.5
        ctx.strokeRect(
          Math.round(cx - rx),
          Math.round(Y_STRIKE - ry),
          rx * 2,
          ry * 2
        )

        // Relleno brillante al pulsar
        ctx.fillStyle = active ? laneDefs[l].mainHex + "aa" : laneDefs[l].mainHex + "24"
        ctx.fillRect(
          Math.round(cx - rx + 3),
          Math.round(Y_STRIKE - ry + 3),
          rx * 2 - 6,
          ry * 2 - 6
        )

        ctx.fillStyle = active ? "#ffffff" : laneDefs[l].lightHex
        ctx.font = "900 11px ui-monospace, monospace"
        ctx.textAlign = "center"
        ctx.fillText(laneDefs[l].label, cx, Y_STRIKE + 4)
      }

      // 4) Gemas 3D Voxel y Minas TNT bajando por los carriles (de lejos a cerca)
      const visible = entitiesRef.current
        .filter((e) => {
          if (e.status === "perfect" || e.status === "good" || e.status === "dodged") {
            return false
          }
          const dt = e.hitTimeSec - nowRelSec
          return dt <= HIGHWAY_LOOKAHEAD_SEC && dt >= -0.22
        })
        .sort((a, b) => b.hitTimeSec - a.hitTimeSec) // pintar primero las lejanas

      for (const ent of visible) {
        const dt = ent.hitTimeSec - nowRelSec
        const { y, scale, p } = projectDepth(dt)
        const cx = getLaneCenterX(ent.laneIdx, numLanes, p)

        const baseW = numLanes === 1 ? 88 : numLanes === 2 ? 76 : 60
        const baseH = 30
        const w = Math.max(16, Math.round(baseW * scale))
        const h = Math.max(8, Math.round(baseH * scale))
        const x0 = Math.round(cx - w * 0.5)
        const y0 = Math.round(y - h * 0.5)

        if (ent.kind === "tnt") {
          // Bloque Mina TNT Rojo parpadeante (¡No tocar!)
          const blink = Math.floor(perfNow / 120) % 2 === 0
          ctx.fillStyle = "#000000"
          ctx.fillRect(x0 - 2, y0 - 2, w + 4, h + 4)
          ctx.fillStyle = blink ? "#ef4444" : "#b91c1c"
          ctx.fillRect(x0, y0, w, h)
          const bandH = Math.max(4, Math.round(h * 0.42))
          ctx.fillStyle = "#ffffff"
          ctx.fillRect(x0, Math.round(y - bandH * 0.5), w, bandH)
          if (scale > 0.42) {
            ctx.fillStyle = "#000000"
            ctx.font = `900 ${Math.max(8, Math.round(12 * scale))}px ui-monospace, monospace`
            ctx.textAlign = "center"
            ctx.fillText("TNT 𝄽", cx, y + Math.round(4 * scale))
          }
        } else {
          // Gema 3D Voxel Guitar Hero con bisel luminoso
          const def = laneDefs[ent.laneIdx] || laneDefs[0]
          const depth3d = Math.max(3, Math.round(8 * scale))

          // Sombra negra exterior
          ctx.fillStyle = "#000000"
          ctx.fillRect(x0 - 2, y0 - depth3d - 2, w + 4, h + depth3d + 4)

          // Cara frontal oscura (grosor 3D del bloque)
          ctx.fillStyle = def.darkHex
          ctx.fillRect(x0, y0, w, h)

          // Cara superior brillante elevada
          ctx.fillStyle = def.mainHex
          ctx.fillRect(x0, y0 - depth3d, w, h)

          // Bisel de luz arriba
          ctx.fillStyle = def.lightHex
          ctx.fillRect(x0 + 2, y0 - depth3d + 2, w - 4, Math.max(2, Math.round(4 * scale)))

          // Núcleo y sílaba rítmica (1, &, e, a)
          if (scale > 0.4) {
            ctx.fillStyle = "#09090b"
            ctx.font = `900 ${Math.max(9, Math.round(14 * scale))}px ui-monospace, monospace`
            ctx.textAlign = "center"
            ctx.fillText(ent.subLabel, cx, y - depth3d * 0.5 + Math.round(5 * scale))
          }
        }
      }

      // 5) Explosiones de Fuego y Chispas Pixel al acertar en los anillos
      for (const sp of sparksRef.current) {
        sp.x += sp.vx
        sp.y += sp.vy
        sp.vy += 0.28
        sp.life -= 1
        ctx.fillStyle = sp.color
        ctx.fillRect(Math.round(sp.x), Math.round(sp.y), sp.size, sp.size)
      }
      sparksRef.current = sparksRef.current.filter((s) => s.life > 0)

      ctx.restore()
    },
    [countInDurationSec, laneDefs, numLanes, secPerBeat, totalBars]
  )

  // Pintar el tablero vacío en estado "ready"
  useEffect(() => {
    if (phase === "ready") {
      drawHighwayFrame(0)
    }
  }, [drawHighwayFrame, phase])

  const spawnHitFlames = useCallback(
    (laneIdx: number, isPerfect: boolean) => {
      const cx = getLaneCenterX(laneIdx, numLanes, 1)
      const colors = isPerfect
        ? ["#fef08a", "#facc15", "#f97316", "#4ade80", "#ffffff"]
        : ["#fde68a", "#fb923c", "#38bdf8"]
      const count = isPerfect ? 18 : 10
      for (let i = 0; i < count; i++) {
        sparksRef.current.push({
          x: cx + (Math.random() - 0.5) * 44,
          y: Y_STRIKE - 6,
          vx: (Math.random() - 0.5) * 5.2,
          vy: -Math.random() * 6.5 - 1.8,
          life: 18 + Math.floor(Math.random() * 10),
          maxLife: 28,
          color: colors[i % colors.length],
          size: isPerfect ? 6 : 4,
        })
      }
    },
    [numLanes]
  )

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

      const weighted = Math.max(0, perfectCount * 1 + goodCount * 0.75 - tntExploded * 0.35)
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
    stopPreviewRef.current?.()
    setIsPreviewingScore(false)

    const ctx = drumAudioEngine.ensureContext()
    drumAudioEngine.loadRealSamples().catch(() => {})

    entitiesRef.current = initialEntities.map((e) => ({ ...e, status: "pending" }))
    sparksRef.current = []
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
    setContinuousStepFloat(-16)
    setCountInBeat(1)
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
              inBar % 4 === 0 ? 0.46 : 0.3
            )
          }
          if (config.backingKick && numLanes === 1 && (inBar === 0 || inBar === 8)) {
            drumAudioEngine.triggerPiece("kick", stepAudioTime, 0.6)
          }
        }

        nextScheduledStepRef.current += 1
      }
    }, 25)

    const tick = () => {
      if (endedRef.current) return
      const nowRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000

      // Actualizar posición fluida de la Cinta de Partitura Continua (-16..64)
      const stepFloat = (nowRel - countInDurationSec) / secPer16
      setContinuousStepFloat(stepFloat)

      if (nowRel < countInDurationSec) {
        setCountInBeat(Math.min(4, Math.max(1, Math.floor(nowRel / secPerBeat) + 1)))
      } else {
        setCountInBeat(0)
      }

      for (const ent of entitiesRef.current) {
        if (ent.status !== "pending") continue
        if (ent.kind === "note" && nowRel - ent.hitTimeSec > GOOD_WINDOW_SEC) {
          ent.status = "miss"
          triggerHurtHero("¡PASÓ!", "Se escapó la gema", false)
          if (endedRef.current) return
        } else if (ent.kind === "tnt" && nowRel - ent.hitTimeSec > TNT_BLAST_WINDOW_SEC) {
          ent.status = "dodged"
          scoreRef.current += 75
          setScore(scoreRef.current)
          setJudgment({
            id: Date.now() + Math.random(),
            label: "💎 ¡SILENCIO OK!",
            sub: "+75 sigilo",
            tone: "dodge",
          })
          playArcadeSfx("coin")
        }
      }

      drawHighwayFrame(nowRel)

      if (nowRel >= countInDurationSec + totalSongSec + 0.38) {
        finishGame(false)
        return
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
  }, [
    config.backingHihat,
    config.backingKick,
    countInDurationSec,
    drawHighwayFrame,
    finishGame,
    initialEntities,
    latencyOffsetMs,
    numLanes,
    secPer16,
    secPerBeat,
    totalBars,
    totalSongSec,
    triggerHurtHero,
  ])

  const handleLaneStrike = useCallback(
    (laneIdx: number) => {
      const def = laneDefs[laneIdx] || laneDefs[0]
      const piece: DrumPiece =
        def.lane === "kick"
          ? leftPiece
          : def.lane === "tom"
            ? "tom1"
            : rightPiece

      drumAudioEngine.triggerPiece(piece, undefined, 0.98)
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try {
          navigator.vibrate(10)
        } catch {
          // ignore
        }
      }

      laneFlashUntilRef.current[laneIdx] = performance.now() + 135
      setLanePressed((prev) => {
        const copy = [...prev]
        copy[laneIdx] = true
        return copy
      })
      window.setTimeout(() => {
        setLanePressed((prev) => {
          const copy = [...prev]
          copy[laneIdx] = false
          return copy
        })
      }, 115)

      setHeroAnim("hit")
      window.setTimeout(() => {
        setHeroAnim(comboRef.current >= 8 ? "fever" : "idle")
      }, 130)

      if (phase !== "playing" || endedRef.current) return

      const ctx = drumAudioEngine.ensureContext()
      const tapTimeRel =
        ctx.currentTime - startAudioTimeRef.current - latencyOffsetMs / 1000

      if (tapTimeRel < countInDurationSec - secPerBeat * 0.6) return

      // 1) ¿Explotó una mina TNT de silencio?
      for (const ent of entitiesRef.current) {
        if (ent.kind === "tnt" && ent.status === "pending") {
          if (Math.abs(tapTimeRel - ent.hitTimeSec) <= TNT_BLAST_WINDOW_SEC) {
            ent.status = "exploded"
            spawnHitFlames(ent.laneIdx, false)
            triggerHurtHero("💥 ¡BOOM TNT!", "Tocaste en un silencio (𝄽)", true)
            return
          }
        }
      }

      // 2) Buscar la gema pendiente más cercana en ese carril Guitar Hero
      let best: HighwayEntity | null = null
      let bestAbs = Infinity
      let bestSigned = 0

      for (const ent of entitiesRef.current) {
        if (ent.kind !== "note" || ent.status !== "pending") continue
        if (ent.laneIdx !== laneIdx) continue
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
        spawnHitFlames(laneIdx, isPerfect)

        comboRef.current += 1
        maxComboRef.current = Math.max(maxComboRef.current, comboRef.current)
        hitsLandedRef.current += isPerfect ? 1 : 0.8
        const nextHp = Math.max(
          3,
          Math.round(100 - (hitsLandedRef.current / totalTargetNotes) * 98)
        )
        setEnemyHpPct(nextHp)
        setEnemyHurt(true)
        window.setTimeout(() => setEnemyHurt(false), 140)

        const mult =
          comboRef.current >= 24
            ? 4
            : comboRef.current >= 14
              ? 3
              : comboRef.current >= 6
                ? 2
                : 1
        scoreRef.current += (isPerfect ? 100 : 65) * mult
        setCombo(comboRef.current)
        setScore(scoreRef.current)

        setJudgment({
          id: Date.now() + Math.random(),
          label: isPerfect ? `🔥 ¡PERFECTO! ${mult}X` : "✨ ¡BIEN!",
          sub: isPerfect
            ? "En el anillo"
            : bestSigned < 0
              ? "Un pelo antes"
              : "Un pelo tarde",
          tone: isPerfect ? "perfect" : "good",
        })
        if (comboRef.current > 0 && comboRef.current % 8 === 0) {
          playArcadeSfx("combo")
        }
      } else if (!best || bestAbs > STRAY_IGNORE_SEC) {
        triggerHurtHero("DESTIEMPO", "Sin gema en el anillo", false)
      }
    },
    [
      countInDurationSec,
      laneDefs,
      latencyOffsetMs,
      leftPiece,
      phase,
      rightPiece,
      secPerBeat,
      spawnHitFlames,
      totalTargetNotes,
      triggerHurtHero,
    ]
  )

  // Atajos de teclado Guitar Hero (F = Carril Izq, J/Espacio = Caja, K = Carril Der Tom)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA") return

      if (phase === "ready" && e.code === "Enter") {
        e.preventDefault()
        startRound()
        return
      }

      if (numLanes === 1) {
        if (e.code === "Space" || e.code === "KeyJ" || e.code === "KeyF") {
          e.preventDefault()
          if (phase === "ready") startRound()
          else handleLaneStrike(0)
        }
      } else if (numLanes === 2) {
        if (e.code === "KeyF" || e.code === "KeyD" || e.code === "ArrowLeft") {
          e.preventDefault()
          if (phase === "playing") handleLaneStrike(0)
        } else if (e.code === "KeyJ" || e.code === "Space" || e.code === "ArrowRight") {
          e.preventDefault()
          if (phase === "playing") handleLaneStrike(1)
        }
      } else if (numLanes === 3) {
        if (e.code === "KeyF" || e.code === "KeyD" || e.code === "ArrowLeft") {
          e.preventDefault()
          if (phase === "playing") handleLaneStrike(0)
        } else if (e.code === "KeyJ" || e.code === "Space" || e.code === "ArrowDown") {
          e.preventDefault()
          if (phase === "playing") handleLaneStrike(1)
        } else if (e.code === "KeyK" || e.code === "KeyL" || e.code === "ArrowRight") {
          e.preventDefault()
          if (phase === "playing") handleLaneStrike(2)
        }
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleLaneStrike, numLanes, phase, startRound])

  const multiplier =
    combo >= 24 ? 4 : combo >= 14 ? 3 : combo >= 6 ? 2 : 1

  function handlePreviewListen() {
    if (isPreviewingScore) {
      stopPreviewRef.current?.()
      setIsPreviewingScore(false)
      return
    }
    setIsPreviewingScore(true)
    stopPreviewRef.current = previewMultiBarSequence(
      config.bars,
      effectiveBpm,
      (stepFloat) => {
        if (stepFloat === null) {
          setIsPreviewingScore(false)
          setContinuousStepFloat(null)
        } else {
          setContinuousStepFloat(stepFloat)
        }
      }
    )
  }

  return (
    <div className="space-y-2.5 select-none font-mono">
      {/* 1. HUD Superior Arcade: Corazones + Multiplicador Guitar Hero + Barra HP Jefe */}
      <div className="bg-[#18181b] border-2 border-black shadow-[inset_2px_2px_0_#3f3f46,inset_-2px_-2px_0_#09090b] px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1" aria-label={`${hearts} vidas`}>
            {[1, 2, 3].map((h) => (
              <PixelHeart key={h} filled={h <= hearts} size={19} />
            ))}
          </div>
          <span
            className={`px-2 py-0.5 border border-black text-xs font-black ${
              multiplier === 4
                ? "bg-amber-400 text-black animate-pulse"
                : multiplier >= 2
                  ? "bg-violet-600 text-white"
                  : "bg-zinc-800 text-zinc-300"
            }`}
          >
            {multiplier}X {combo > 0 ? `(${combo})` : ""}
          </span>
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-xs">
          <span className="text-xs font-black text-rose-300 truncate">
            {isBoss ? "👑 " : ""}
            {config.enemyName}
          </span>
          <div className="flex-1 h-3 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className="h-full bg-rose-500 transition-all duration-150"
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>
        </div>

        <div className="text-xs font-black text-amber-300 tabular-nums">
          {score} PTS
        </div>
      </div>

      {/* 2. CINTA CONTINUA DE PARTITURA (SIEMPRE VISIBLE Y SIN CAMBIOS BRUSCOS) */}
      <ContinuousStaffRibbon
        bars={config.bars}
        continuousStepFloat={continuousStepFloat}
        isPlaying={phase === "playing" || isPreviewingScore}
      />

      {/* Controles previos a jugar: Escuchar lectura + Modo Velocidad Práctica */}
      {phase === "ready" && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-[#18181b] border-2 border-black px-3 py-2 text-xs text-white">
          <button
            type="button"
            onClick={handlePreviewListen}
            className="px-3 py-1.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black font-black uppercase cursor-pointer"
          >
            {isPreviewingScore ? "⏹ Detener ejemplo" : "🔊 Escuchar partitura"}
          </button>

          <div className="inline-flex items-center gap-1">
            <button
              type="button"
              onClick={() => setPracticeSlow(true)}
              className={`px-2.5 py-1.5 border-2 border-black font-black cursor-pointer ${
                practiceSlow ? "bg-cyan-400 text-black" : "bg-zinc-800 text-zinc-300"
              }`}
            >
              🐢 Práctica ({Math.max(52, Math.round(config.bpm * 0.82))} BPM)
            </button>
            <button
              type="button"
              onClick={() => setPracticeSlow(false)}
              className={`px-2.5 py-1.5 border-2 border-black font-black cursor-pointer ${
                !practiceSlow ? "bg-emerald-400 text-black" : "bg-zinc-800 text-zinc-300"
              }`}
            >
              ⚡ Normal ({config.bpm} BPM)
            </button>
          </div>
        </div>
      )}

      {/* 3. ESCENARIO 3D GUITAR HERO VOXEL A 60 FPS */}
      <div
        className="relative w-full border-4 border-black overflow-hidden shadow-[0_6px_0_#09090b] bg-zinc-950"
        style={{
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center top",
          imageRendering: "pixelated",
        }}
      >
        <div className="absolute inset-0 bg-black/55 pointer-events-none" />

        {/* Héroe Voxel y Jefe Voxel a los costados del horizonte Guitar Hero */}
        <div className="absolute left-2 sm:left-4 top-2 z-10 pointer-events-none">
          <VoxelHeroSprite state={heroAnim} stickTier={stickTier} scale={2.8} />
        </div>
        <div className="absolute right-2 sm:right-4 top-2 z-10 pointer-events-none">
          <VoxelEnemySprite
            kind={config.enemyKind}
            hurt={enemyHurt}
            scale={isBoss ? 3.8 : 3.2}
          />
        </div>

        {/* Canvas 3D Guitar Hero (también acepta toque directo sobre los anillos inferiores) */}
        <canvas
          ref={canvasRef}
          width={CW}
          height={CH}
          onPointerDown={(e) => {
            if (phase !== "playing") return
            e.preventDefault()
            const rect = e.currentTarget.getBoundingClientRect()
            const relX = (e.clientX - rect.left) / Math.max(1, rect.width)
            const clickedLane = Math.min(
              numLanes - 1,
              Math.max(0, Math.floor(relX * numLanes))
            )
            handleLaneStrike(clickedLane)
          }}
          style={{ touchAction: "manipulation", imageRendering: "pixelated" }}
          className="relative z-10 w-full h-auto block cursor-pointer"
        />

        {/* Juicio flotante en el centro de la pista */}
        {judgment && countInBeat === 0 && (
          <div
            key={judgment.id}
            className="absolute left-1/2 -translate-x-1/2 top-3 z-20 px-3 py-1 bg-black/90 border-2 border-white text-center pointer-events-none"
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
        {countInBeat > 0 && phase === "playing" && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/60 pointer-events-none">
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-black text-amber-300 uppercase">
                ¡MIRA EL COMPÁS 1 ARRIBA!
              </span>
              {[1, 2, 3, 4].map((num) => (
                <span
                  key={num}
                  className={`w-10 h-10 border-2 border-black flex items-center justify-center text-base font-black ${
                    countInBeat === num
                      ? "bg-amber-400 text-black scale-115"
                      : "bg-zinc-900 text-zinc-500"
                  }`}
                >
                  {num}
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 4. Guía 1-2-3 + Consejo del Sensei (en espera) o Botones Guitar Hero alineados 1:1 */}
      {phase === "ready" ? (
        <div className="space-y-2.5">
          <div className="bg-[#18181b] border-4 border-black p-3 text-white space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
              <div className="bg-[#27272a] border-2 border-black p-2.5">
                <div className="text-amber-300 font-black">1️⃣ MIRA ARRIBA</div>
                <p className="text-zinc-300 mt-0.5">
                  La partitura avanza continua (puedes escucharla antes con 🔊).
                </p>
              </div>
              <div className="bg-[#27272a] border-2 border-black p-2.5">
                <div className="text-cyan-300 font-black">2️⃣ TOCA EN EL ANILLO</div>
                <p className="text-zinc-300 mt-0.5">
                  Golpea el carril del mismo color justo cuando la gema entre abajo.
                </p>
              </div>
              <div className="bg-[#27272a] border-2 border-black p-2.5">
                <div className="text-rose-400 font-black">3️⃣ ESQUIVA EL TNT</div>
                <p className="text-zinc-300 mt-0.5">
                  Si baja un bloque rojo <strong>TNT 𝄽</strong> es silencio: ¡no toques!
                </p>
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-amber-400/60 p-2.5 flex items-center gap-3">
              <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0">
                <SenseiArnaldoPixelAvatar size={42} />
              </div>
              <p className="text-xs text-zinc-100 leading-relaxed text-pretty">
                <strong className="text-amber-300">Sensei Arnaldo:</strong>{" "}
                {config.senseiTip}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={startRound}
            className="w-full min-h-15 bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black border-4 border-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#09090b] font-black text-base uppercase cursor-pointer"
          >
            🎸 ¡Iniciar Pista Guitar Hero!
          </button>
        </div>
      ) : (
        <div
          className={`grid gap-2.5 ${
            numLanes === 3
              ? "grid-cols-3"
              : numLanes === 2
                ? "grid-cols-2"
                : "grid-cols-1"
          }`}
        >
          {laneDefs.map((ld, idx) => {
            const active = lanePressed[idx]
            return (
              <button
                key={ld.lane}
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault()
                  handleLaneStrike(idx)
                }}
                style={{
                  touchAction: "manipulation",
                  backgroundColor: active ? ld.lightHex : ld.mainHex,
                  color: active ? "#000000" : "#ffffff",
                }}
                className={`min-h-28 sm:min-h-32 border-4 border-black font-black flex flex-col items-center justify-center gap-1 cursor-pointer select-none transition-transform ${
                  active
                    ? "translate-y-1"
                    : "shadow-[inset_3px_3px_0_rgba(255,255,255,0.35),inset_-3px_-3px_0_rgba(0,0,0,0.35),0_5px_0_#09090b]"
                }`}
              >
                <span className="text-lg sm:text-xl uppercase tracking-tight">
                  {ld.label}
                </span>
                <span className="text-[11px] opacity-90">{ld.keyHint}</span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
