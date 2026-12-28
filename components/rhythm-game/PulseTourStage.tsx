"use client"

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react"
import {
  ALL_PLAYABLE_LEVELS,
  CHARACTERS,
  GAME_WORKING_TITLE,
  PULSE_WORLDS,
  WORLD_1_LEVELS,
  getDefaultPulseSave,
  getLevelsForWorld,
  isPulseLevelUnlocked,
  loadPulseSave,
  savePulseSave,
  type PulseEvent,
  type PulseLevel,
  type PulseTourSave,
} from "@/lib/pulseTourData"
import {
  getPulseAudioCtx,
  playDesfaseGlitch,
  playNoteTone,
  playStageClearFanfare,
  playTicClick,
} from "@/lib/pulseTourAudio"
import { PulsePrologueIntro } from "@/components/rhythm-game/PulsePrologueIntro"
import { SubdivisionTreeLesson } from "@/components/rhythm-game/SubdivisionTreeLesson"
import { MusicGlyphSvg, resolveGlyphKind } from "@/components/rhythm-game/MusicGlyphSvg"
import {
  LearningMissionStage,
  hasLearningMission,
} from "@/components/rhythm-game/LearningMissionStage"
import {
  Award,
  CheckCircle2,
  ChevronRight,
  Clock,
  Flame,
  Lock,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  X,
} from "lucide-react"

interface FlattenedEvent extends PulseEvent {
  globalIndex: number
  measureIndex: number
  numerator: number
  denominator: 2 | 4 | 8
  globalBeat: number
  beatEnd: number
  timeSec: number
  endTimeSec: number
}

function flattenLevel(level: PulseLevel, bpm: number) {
  const secPerBeat = 60 / bpm
  const events: FlattenedEvent[] = []
  const measureStarts: Array<{ measureIndex: number; startBeat: number; numerator: number; denominator: 2 | 4 | 8 }> = []
  let cursorBeat = 0
  let idx = 0

  level.measures.forEach((m, mi) => {
    measureStarts.push({
      measureIndex: mi,
      startBeat: cursorBeat,
      numerator: m.numerator,
      denominator: m.denominator,
    })
    m.events.forEach((ev) => {
      const globalBeat = cursorBeat + ev.beat
      const beatEnd = globalBeat + ev.duration
      events.push({
        ...ev,
        globalIndex: idx++,
        measureIndex: mi,
        numerator: m.numerator,
        denominator: m.denominator,
        globalBeat,
        beatEnd,
        timeSec: globalBeat * secPerBeat,
        endTimeSec: beatEnd * secPerBeat,
      })
    })
    cursorBeat += m.numerator
  })

  return {
    events,
    measureStarts,
    totalBeats: cursorBeat,
    secPerBeat,
    totalSec: cursorBeat * secPerBeat,
  }
}

type RunnerPhase = "intro" | "demo" | "play" | "result"
type TimingPreset = "relaxed" | "normal" | "strict"
const TIMING_WINDOWS: Record<TimingPreset, { label: string; exactSec: number; goodSec: number }> = {
  relaxed: { label: "Relajado (7+ años)", exactSec: 0.14, goodSec: 0.28 },
  normal: { label: "Normal", exactSec: 0.085, goodSec: 0.21 },
  strict: { label: "Preciso", exactSec: 0.055, goodSec: 0.14 },
}

function getSpokenCue(ev: PulseEvent): string {
  if (ev.type === "rest") return ev.duration < 1 ? "shh" : "SHHH"
  if (ev.duration >= 4) return "TAA-AA-AA-AA"
  if (ev.duration >= 3) return "TAA-AA-AA"
  if (ev.duration >= 2) return "TAA-AA"
  if (ev.duration >= 1.5) return "TAA-a"
  if (ev.duration >= 1) return "TA"
  return "TI"
}
type HitVerdict =
  | "EXACTO +100"
  | "BIEN +65"
  | "TE APURASTE"
  | "TARDE"
  | "SILENCIO −60"
  | "SOSTENIDO +50"
  | "SOLTASTE ANTES"
  | "NO TOCASTE"

interface LevelResult {
  passed: boolean
  unlockedNext: boolean
  stars: 0 | 1 | 2 | 3
  accuracy: number
  score: number
  xpGained: number
  exactCount: number
  goodCount: number
  missCount: number
  restPenalties: number
  holdBonus: number
  pureReadingUsed: boolean
  feedbackReason: string
  worstMeasureIdx: number | null
}

interface PulseTourStageProps {
  userId?: string | null
  onSwitchToArcade?: () => void
}

export function PulseTourStage({ userId, onSwitchToArcade }: PulseTourStageProps) {
  const [save, setSave] = useState<PulseTourSave>(getDefaultPulseSave)
  const [showIntro, setShowIntro] = useState(false)
  const [showSubdivisionTree, setShowSubdivisionTree] = useState(false)
  const [selectedWorldId, setSelectedWorldId] = useState<number>(1)
  const [activeLevel, setActiveLevel] = useState<PulseLevel | null>(null)
  const [missionOpen, setMissionOpen] = useState(false)
  const [phase, setPhase] = useState<RunnerPhase>("intro")
  const [dialogueIdx, setDialogueIdx] = useState(0)
  const [tempoOffset, setTempoOffset] = useState(0)
  const [pureReading, setPureReading] = useState(false)
  const [timingPreset, setTimingPreset] = useState<TimingPreset>("normal")
  const [isPracticeLoop, setIsPracticeLoop] = useState(false)

  // Runtime state during demo / play
  const [currentBeat, setCurrentBeat] = useState(-4)
  const [currentMeasureIdx, setCurrentMeasureIdx] = useState(0)
  const [isHolding, setIsHolding] = useState(false)
  const [holdFillPct, setHoldFillPct] = useState(0)
  const [desfaseMeter, setDesfaseMeter] = useState(0)
  const [lastVerdict, setLastVerdict] = useState<{ text: HitVerdict; tone: string } | null>(null)
  const [eventStates, setEventStates] = useState<Record<number, "exact" | "good" | "miss" | "rest_ok" | "rest_fail">>({})
  const [result, setResult] = useState<LevelResult | null>(null)
  const [combo, setCombo] = useState(0)
  const [beatPulse, setBeatPulse] = useState(false)
  const [hitFlash, setHitFlash] = useState<"exact" | "good" | "bad" | null>(null)
  const [timingDots, setTimingDots] = useState<Array<{ id: number; ms: number; exact: boolean }>>([])
  const [drillMeasureIdx, setDrillMeasureIdx] = useState<number | null>(null)
  const dotSeqRef = useRef(0)

  const rafRef = useRef<number | null>(null)
  const startTimeRef = useRef<number>(0)
  const lastClickBeatRef = useRef<number>(-999)
  const demoPlayedRef = useRef<Set<number>>(new Set())
  const judgedNotesRef = useRef<Map<number, "exact" | "good" | "miss">>(new Map())
  const restFailRef = useRef<Set<number>>(new Set())
  const holdStartRef = useRef<{ eventIdx: number; downSec: number; minHoldSec: number } | null>(null)
  const holdOkRef = useRef<Set<number>>(new Set())
  const activeCountInRef = useRef(4)

  useEffect(() => {
    const loaded = loadPulseSave(userId)
    setSave(loaded)
    if (!loaded.seenIntro) {
      setShowIntro(true)
    }
  }, [userId])

  const completeIntro = () => {
    setShowIntro(false)
    setSave((prev) => {
      const next = { ...prev, seenIntro: true }
      savePulseSave(next, userId)
      return next
    })
    // First teach how figures are born by subdividing the whole (1 -> 1/2 -> 1/4 -> 1/8 -> 1/16 -> 1/32)
    setShowSubdivisionTree(true)
  }

  const activeWorld = useMemo(
    () => PULSE_WORLDS.find((w) => w.id === selectedWorldId) || PULSE_WORLDS[0],
    [selectedWorldId]
  )
  const activeWorldLevels = useMemo(
    () => getLevelsForWorld(selectedWorldId),
    [selectedWorldId]
  )
  const totalStarsAll = useMemo(
    () => ALL_PLAYABLE_LEVELS.reduce((acc, l) => acc + (save.levels[l.id]?.stars || 0), 0),
    [save.levels]
  )
  const world1ClearedCount = useMemo(
    () => WORLD_1_LEVELS.filter((l) => (save.levels[l.id]?.stars || 0) >= 1).length,
    [save.levels]
  )
  const clockAwake = world1ClearedCount >= 1
  const bulbsLit = Math.min(6, world1ClearedCount)

  const effectiveBpm = useMemo(() => {
    if (!activeLevel) return 64
    return Math.max(45, Math.min(120, activeLevel.bpm + tempoOffset))
  }, [activeLevel, tempoOffset])

  const timeline = useMemo(() => {
    if (!activeLevel) return null
    if (drillMeasureIdx !== null && activeLevel.measures[drillMeasureIdx]) {
      const drillLevel: PulseLevel = {
        ...activeLevel,
        measures: [activeLevel.measures[drillMeasureIdx]],
      }
      return flattenLevel(drillLevel, effectiveBpm)
    }
    return flattenLevel(activeLevel, effectiveBpm)
  }, [activeLevel, effectiveBpm, drillMeasureIdx])

  const stopLoop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }, [])

  useEffect(() => () => stopLoop(), [stopLoop])

  const finishPlay = useCallback(
    (level: PulseLevel, tl: ReturnType<typeof flattenLevel>) => {
      stopLoop()
      const noteEvents = tl.events.filter((e) => e.type === "note")
      const restEvents = tl.events.filter((e) => e.type === "rest")
      let exactCount = 0
      let goodCount = 0
      let missCount = 0

      noteEvents.forEach((ev) => {
        const j = judgedNotesRef.current.get(ev.globalIndex)
        if (j === "exact") exactCount++
        else if (j === "good") goodCount++
        else missCount++
      })

      const restPenalties = restFailRef.current.size
      const holdBonus = holdOkRef.current.size * 50
      const basePts = exactCount * 100 + goodCount * 65 + holdBonus
      const penaltyPts = restPenalties * 60
      const score = Math.max(0, basePts - penaltyPts)

      const totalCheck = Math.max(1, noteEvents.length + restEvents.length * 0.5)
      const weightedHit =
        exactCount + goodCount * 0.78 + Math.max(0, restEvents.length - restPenalties) * 0.5
      const accuracy = Math.max(0, Math.min(100, Math.round((weightedHit / totalCheck) * 100)))

      // Find which measure accumulated the most misses/rest errors (for targeted drill)
      const errorsByMeasure = new Map<number, number>()
      noteEvents.forEach((ev) => {
        if (judgedNotesRef.current.get(ev.globalIndex) !== "exact" && judgedNotesRef.current.get(ev.globalIndex) !== "good") {
          errorsByMeasure.set(ev.measureIndex, (errorsByMeasure.get(ev.measureIndex) || 0) + 1)
        }
      })
      restFailRef.current.forEach((idx) => {
        const ev = tl.events.find((e) => e.globalIndex === idx)
        if (ev) errorsByMeasure.set(ev.measureIndex, (errorsByMeasure.get(ev.measureIndex) || 0) + 2)
      })
      let worstMeasureIdx: number | null = null
      let maxErr = 0
      errorsByMeasure.forEach((cnt, mi) => {
        if (cnt > maxErr) {
          maxErr = cnt
          worstMeasureIdx = mi
        }
      })

      // Exigencia real de dominio: 2★ pide >= 88% Y máximo 1 error en silencios
      const stars: 0 | 1 | 2 | 3 =
        accuracy < 70
          ? 0
          : accuracy >= 94 && restPenalties === 0 && (pureReading || level.gentleMode)
            ? 3
            : accuracy >= 88 && (level.gentleMode || restPenalties <= 1)
              ? 2
              : 1

      const unlockedNext = level.gentleMode ? stars >= 1 : stars >= 2
      let feedbackReason = ""
      if (stars === 0) {
        feedbackReason = `Sacaste ${accuracy}%. Necesitas al menos 70% para 1★ y ${level.gentleMode ? "70%" : "88% + máx. 1 error en silencios (2★)"} para avanzar.`
      } else if (stars === 1 && !level.gentleMode) {
        feedbackReason =
          restPenalties > 1
            ? `Sacaste ${accuracy}%, pero tuviste ${restPenalties} errores en silencios. Para avanzar (2★) necesitas ≥ 88% y máximo 1 error en silencio.`
            : `Lograste 1★ (${accuracy}%). Para desbloquear el siguiente nivel necesitas 2★ (≥ 88%).`
      } else if (stars === 2 && !pureReading && !level.gentleMode) {
        feedbackReason = `¡Avanzaste! Para la 3ª estrella (Dominio real), activa “Lectura pura” y saca ≥ 94% sin fallar silencios.`
      } else if (stars === 2 && restPenalties > 0) {
        feedbackReason = `¡Avanzaste! Para la 3ª estrella debes lograr 0 errores en silencios.`
      } else if (stars === 2) {
        feedbackReason = `¡Avanzaste! Estás cerca: la 3ª estrella pide ≥ 94% de precisión.`
      } else {
        feedbackReason = "¡Dominio real completado! Puedes pasar con confianza al siguiente nivel."
      }

      const xpGained = unlockedNext ? 50 + stars * 25 : stars === 1 ? 25 : 10

      setResult({
        passed: unlockedNext,
        unlockedNext,
        stars,
        accuracy,
        score,
        xpGained,
        exactCount,
        goodCount,
        missCount,
        restPenalties,
        holdBonus,
        pureReadingUsed: pureReading,
        feedbackReason,
        worstMeasureIdx: drillMeasureIdx !== null ? null : worstMeasureIdx,
      })

      if (unlockedNext) playStageClearFanfare(stars)
      else playDesfaseGlitch()

      // Save progress
      setSave((prev) => {
        const old = prev.levels[level.id]
        const today = new Date().toISOString().slice(0, 10)
        const next: PulseTourSave = {
          xp: prev.xp + xpGained,
          streakDays: prev.lastPlayedDate === today ? prev.streakDays : prev.streakDays + 1,
          lastPlayedDate: today,
          levels: {
            ...prev.levels,
            [level.id]: {
              stars: Math.max(old?.stars || 0, stars) as 0 | 1 | 2 | 3,
              bestAccuracy: Math.max(old?.bestAccuracy || 0, accuracy),
              bestScore: Math.max(old?.bestScore || 0, score),
              attempts: (old?.attempts || 0) + 1,
              completedAt: unlockedNext ? old?.completedAt || new Date().toISOString() : old?.completedAt,
            },
          },
        }
        savePulseSave(next, userId)
        return next
      })

      setPhase("result")
    },
    [stopLoop, userId, activeLevel, pureReading, drillMeasureIdx]
  )

  const startRunner = useCallback(
    (mode: "demo" | "play", loopPractice = false) => {
      if (!activeLevel || !timeline) return
      stopLoop()
      getPulseAudioCtx()
      setIsPracticeLoop(loopPractice)

      const countIn = activeLevel.measures[0]?.numerator || 4
      activeCountInRef.current = countIn
      lastClickBeatRef.current = -999
      demoPlayedRef.current = new Set()
      judgedNotesRef.current = new Map()
      restFailRef.current = new Set()
      holdStartRef.current = null
      holdOkRef.current = new Set()

      setEventStates({})
      setLastVerdict(null)
      setDesfaseMeter(0)
      setHoldFillPct(0)
      setIsHolding(false)
      setCombo(0)
      setHitFlash(null)
      setTimingDots([])
      setCurrentBeat(-countIn)
      setCurrentMeasureIdx(0)
      setPhase(mode)

      startTimeRef.current = performance.now()

      const tick = () => {
        const elapsedSec = (performance.now() - startTimeRef.current) / 1000
        const beatFloat = elapsedSec / timeline.secPerBeat - countIn
        setCurrentBeat(beatFloat)

        // Update active measure index
        let mi = 0
        for (let i = 0; i < timeline.measureStarts.length; i++) {
          if (beatFloat >= timeline.measureStarts[i].startBeat - 0.05) mi = i
        }
        setCurrentMeasureIdx(mi)

        // Metronome clicks (Tic!)
        const intBeat = Math.floor(beatFloat)
        if (
          intBeat > lastClickBeatRef.current &&
          intBeat >= -countIn &&
          intBeat < timeline.totalBeats
        ) {
          lastClickBeatRef.current = intBeat
          if (activeLevel.hasTic || intBeat < 0) {
            const mStart = timeline.measureStarts[mi]?.startBeat ?? 0
            const isBeat1 = intBeat < 0 ? intBeat === -countIn : Math.abs(intBeat - mStart) < 0.01
            playTicClick(isBeat1)
            setBeatPulse(true)
            window.setTimeout(() => setBeatPulse(false), 120)
          }
        }

        // Demo playback
        if (mode === "demo") {
          timeline.events.forEach((ev) => {
            if (
              ev.type === "note" &&
              beatFloat >= ev.globalBeat &&
              !demoPlayedRef.current.has(ev.globalIndex)
            ) {
              demoPlayedRef.current.add(ev.globalIndex)
              playNoteTone(Math.min(2.2, ev.duration * timeline.secPerBeat * 0.85), Boolean(ev.accent), false)
              setEventStates((prev) => ({ ...prev, [ev.globalIndex]: "exact" }))
            }
          })
          if (beatFloat >= timeline.totalBeats + 0.6) {
            stopLoop()
            startRunner("play")
            return
          }
        } else {
          // Hold bar progress
          if (holdStartRef.current) {
            const elapsedHold = performance.now() / 1000 - holdStartRef.current.downSec
            const pct = Math.min(100, Math.round((elapsedHold / holdStartRef.current.minHoldSec) * 100))
            setHoldFillPct(pct)
            if (pct >= 100 && !holdOkRef.current.has(holdStartRef.current.eventIdx)) {
              holdOkRef.current.add(holdStartRef.current.eventIdx)
              setLastVerdict({ text: "SOSTENIDO +50", tone: "text-emerald-300" })
            }
          }

          // Mark missed notes using selected tolerance window
          const win = TIMING_WINDOWS[timingPreset]
          const relSec = beatFloat * timeline.secPerBeat
          timeline.events.forEach((ev) => {
            if (
              ev.type === "note" &&
              !judgedNotesRef.current.has(ev.globalIndex) &&
              relSec > ev.timeSec + win.goodSec
            ) {
              judgedNotesRef.current.set(ev.globalIndex, "miss")
              setEventStates((prev) => ({ ...prev, [ev.globalIndex]: "miss" }))
              if (!activeLevel.gentleMode && !loopPractice) {
                setDesfaseMeter((d) => Math.min(100, d + 12))
                setLastVerdict({ text: "NO TOCASTE", tone: "text-rose-400" })
                setCombo(0)
                setHitFlash("bad")
                window.setTimeout(() => setHitFlash(null), 160)
              }
            }
            if (
              ev.type === "rest" &&
              beatFloat > ev.beatEnd &&
              !restFailRef.current.has(ev.globalIndex)
            ) {
              setEventStates((prev) =>
                prev[ev.globalIndex] ? prev : { ...prev, [ev.globalIndex]: "rest_ok" }
              )
            }
          })

          if (beatFloat >= timeline.totalBeats + 0.85) {
            if (loopPractice) {
              // Infinite calm practice loop without penalizing or ending!
              startRunner("play", true)
              return
            }
            finishPlay(activeLevel, timeline)
            return
          }
        }

        rafRef.current = requestAnimationFrame(tick)
      }

      rafRef.current = requestAnimationFrame(tick)
    },
    [activeLevel, timeline, stopLoop, finishPlay, timingPreset]
  )

  const handleTapDown = useCallback(() => {
    if (phase !== "play" || !timeline || !activeLevel) return
    const nowSec = (performance.now() - startTimeRef.current) / 1000
    const countIn = activeCountInRef.current
    const beatFloat = nowSec / timeline.secPerBeat - countIn
    const relSec = beatFloat * timeline.secPerBeat

    setIsHolding(true)
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try { navigator.vibrate(14) } catch {}
    }

    // Check if tapping inside a REST!
    const insideRest = timeline.events.find(
      (ev) => ev.type === "rest" && beatFloat >= ev.globalBeat + 0.08 && beatFloat <= ev.beatEnd - 0.1
    )

    // Find closest unjudged note using player's selected timing preset
    const win = TIMING_WINDOWS[timingPreset]
    let closest: FlattenedEvent | null = null
    let bestAbsDiff = Infinity
    let bestSignedDiff = 0
    for (const ev of timeline.events) {
      if (ev.type !== "note" || judgedNotesRef.current.has(ev.globalIndex)) continue
      const signed = relSec - ev.timeSec
      const absDiff = Math.abs(signed)
      if (absDiff < bestAbsDiff && absDiff <= win.goodSec) {
        bestAbsDiff = absDiff
        bestSignedDiff = signed
        closest = ev
      }
    }

    if (closest) {
      const verdict: "exact" | "good" = bestAbsDiff <= win.exactSec ? "exact" : "good"
      judgedNotesRef.current.set(closest.globalIndex, verdict)
      setEventStates((prev) => ({ ...prev, [closest!.globalIndex]: verdict }))
      playNoteTone(
        closest.requireHold ? Math.min(2.2, closest.duration * timeline.secPerBeat * 0.85) : 0.22,
        Boolean(closest.accent),
        true
      )
      setLastVerdict(
        verdict === "exact"
          ? { text: "EXACTO +100", tone: "text-emerald-300" }
          : { text: "BIEN +65", tone: "text-amber-300" }
      )
      setCombo((c) => c + 1)
      setHitFlash(verdict === "exact" ? "exact" : "good")
      window.setTimeout(() => setHitFlash(null), 150)
      // Record signed timing offset (-ms = early, +ms = late) for live visual calibration!
      const signedMs = Math.max(-240, Math.min(240, Math.round(bestSignedDiff * 1000)))
      const dotId = ++dotSeqRef.current
      setTimingDots((prev) => [...prev.slice(-5), { id: dotId, ms: signedMs, exact: verdict === "exact" }])
      setDesfaseMeter((d) => Math.max(0, d - 6))

      if (closest.requireHold) {
        holdStartRef.current = {
          eventIdx: closest.globalIndex,
          downSec: performance.now() / 1000,
          minHoldSec: closest.duration * timeline.secPerBeat * 0.62,
        }
        setHoldFillPct(0)
      }
    } else if (insideRest) {
      restFailRef.current.add(insideRest.globalIndex)
      setEventStates((prev) => ({ ...prev, [insideRest.globalIndex]: "rest_fail" }))
      playDesfaseGlitch()
      setCombo(0)
      setHitFlash("bad")
      window.setTimeout(() => setHitFlash(null), 180)
      setDesfaseMeter((d) => Math.min(100, d + 20))
      setLastVerdict({ text: "SILENCIO −60", tone: "text-purple-300" })
    } else {
      playNoteTone(0.14, false, true)
      if (beatFloat >= -0.1 && !activeLevel.gentleMode) {
        setDesfaseMeter((d) => Math.min(100, d + 10))
        // Tell the player specifically whether they rushed or dragged relative to the next/prev note
        const nextNote = timeline.events.find((e) => e.type === "note" && !judgedNotesRef.current.has(e.globalIndex))
        const isEarly = nextNote && relSec < nextNote.timeSec
        setLastVerdict({
          text: isEarly || bestSignedDiff < 0 ? "TE APURASTE" : "TARDE",
          tone: "text-rose-400",
        })
      }
    }
  }, [phase, timeline, activeLevel, timingPreset])

  const handleTapUp = useCallback(() => {
    setIsHolding(false)
    if (holdStartRef.current) {
      const held = performance.now() / 1000 - holdStartRef.current.downSec
      if (held < holdStartRef.current.minHoldSec && !holdOkRef.current.has(holdStartRef.current.eventIdx)) {
        setLastVerdict({ text: "SOLTASTE ANTES", tone: "text-amber-300" })
      }
      holdStartRef.current = null
      setHoldFillPct(0)
    }
  }, [])

  // Spacebar / Enter support for PC players
  useEffect(() => {
    if (phase !== "play") return
    const onDown = (e: KeyboardEvent) => {
      if ((e.code === "Space" || e.code === "KeyJ" || e.code === "KeyK") && !e.repeat) {
        e.preventDefault()
        handleTapDown()
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.code === "Space" || e.code === "KeyJ" || e.code === "KeyK") {
        e.preventDefault()
        handleTapUp()
      }
    }
    window.addEventListener("keydown", onDown)
    window.addEventListener("keyup", onUp)
    return () => {
      window.removeEventListener("keydown", onDown)
      window.removeEventListener("keyup", onUp)
    }
  }, [phase, handleTapDown, handleTapUp])

  const openLevel = (level: PulseLevel) => {
    stopLoop()
    setActiveLevel(level)
    setTempoOffset(0)
    setDialogueIdx(0)
    setDrillMeasureIdx(null)
    setResult(null)
    if (hasLearningMission(level.id)) {
      setMissionOpen(true)
    } else {
      setMissionOpen(false)
      setPhase("intro")
    }
  }

  const closeLevel = () => {
    stopLoop()
    setDrillMeasureIdx(null)
    setMissionOpen(false)
    setActiveLevel(null)
  }

  // =========================================================================
  // PRÓLOGO ANIMADO (Primera vez o botón "Ver intro")
  // =========================================================================
  if (showIntro && !activeLevel) {
    return (
      <div className="max-w-4xl mx-auto pb-12">
        <PulsePrologueIntro onComplete={completeIntro} />
      </div>
    )
  }

  // =========================================================================
  // FUNDAMENTOS: CÓMO NACEN LAS FIGURAS (1/1 -> 1/2 -> 1/4 -> 1/8 -> 1/16 -> 1/32)
  // =========================================================================
  if (showSubdivisionTree && !activeLevel) {
    return (
      <div className="pb-12">
        <SubdivisionTreeLesson
          onClose={() => setShowSubdivisionTree(false)}
          onStartLevelZero={() => {
            setShowSubdivisionTree(false)
            openLevel(WORLD_1_LEVELS[0])
          }}
        />
      </div>
    )
  }

  // =========================================================================
  // MISIÓN DE APRENDIZAJE (4 pasos: Escucha -> Completa -> Error -> Toca)
  // =========================================================================
  if (activeLevel && missionOpen) {
    return (
      <LearningMissionStage
        levelId={activeLevel.id}
        levelTitle={activeLevel.title}
        onClose={closeLevel}
        onSkipToPlay={() => {
          setMissionOpen(false)
          setPhase("intro")
        }}
        onCompleteToPlay={() => {
          setMissionOpen(false)
          setPhase("intro")
        }}
      />
    )
  }

  // =========================================================================
  // VISTA DE JUEGO ACTIVO (Intro → Demo → Play → Result)
  // =========================================================================
  if (activeLevel && timeline) {
    const activeLine = activeLevel.storyIntro[dialogueIdx] || activeLevel.storyIntro[0]
    const speaker = CHARACTERS[activeLine.speaker]
    const currentMeasure = activeLevel.measures[currentMeasureIdx] || activeLevel.measures[0]
  // Medidas de la cinta continua de lectura (Look-Ahead real: siempre ves venir el próximo compás)
  const beatPx = 104
  const playheadAnchorPct = 24
  const ribbonEvents = timeline.events
  const ribbonMeasures = timeline.measureStarts
    const countIn = activeCountInRef.current
    const isCountIn = currentBeat < 0
    const countInNumber = Math.max(1, Math.min(countIn, Math.ceil(currentBeat + countIn + 0.001)))

    const nextIdx = ALL_PLAYABLE_LEVELS.findIndex((l) => l.id === activeLevel.id) + 1
    const nextLevel = nextIdx < ALL_PLAYABLE_LEVELS.length ? ALL_PLAYABLE_LEVELS[nextIdx] : null
    const levelWorld = PULSE_WORLDS.find((w) => w.id === activeLevel.worldId) || PULSE_WORLDS[0]

    return (
      <div className="max-w-3xl mx-auto space-y-4 pb-12">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-3 bg-neutral-950 text-white rounded-2xl px-4 py-3 border border-neutral-800">
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
              Mundo {activeLevel.worldId} · Nivel {activeLevel.id} {activeLevel.isConcert ? "· Concierto" : ""}
            </p>
            <h2 className="text-sm sm:text-base font-black truncate">
              {activeLevel.title} — <span className="text-neutral-400 font-semibold">{activeLevel.rhythmicFocus}</span>
            </h2>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTempoOffset((o) => Math.max(-30, o - 5))}
              className="w-7 h-7 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-black text-white cursor-pointer"
              aria-label="Más lento"
            >
              −
            </button>
            <span className="px-2.5 py-1 rounded-lg bg-neutral-900 border border-neutral-700 text-xs font-black text-amber-300 min-w-[68px] text-center">
              {effectiveBpm} BPM
            </span>
            <button
              type="button"
              onClick={() => setTempoOffset((o) => Math.min(40, o + 5))}
              className="w-7 h-7 rounded-lg bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-xs font-black text-white cursor-pointer"
              aria-label="Más rápido"
            >
              +
            </button>
            <button
              type="button"
              onClick={closeLevel}
              className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center cursor-pointer ml-1"
              aria-label="Cerrar nivel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Diorama backdrop */}
        <div className="relative rounded-3xl overflow-hidden border border-neutral-800 bg-neutral-950 text-white min-h-[380px] flex flex-col justify-between shadow-2xl">
          <img
            src={levelWorld.bannerImage || "/images/pulse-tour/world1-rehearsal.jpg"}
            alt={levelWorld.title}
            className="absolute inset-0 w-full h-full object-cover opacity-30 pointer-events-none"
          />
          <div
            className="absolute inset-0 pointer-events-none transition-opacity duration-300"
            style={{
              background:
                desfaseMeter > 25
                  ? `radial-gradient(circle at center, rgba(168,85,247,${Math.min(0.45, desfaseMeter / 180)}), rgba(10,10,14,0.92))`
                  : "linear-gradient(180deg, rgba(12,12,16,0.72) 0%, rgba(12,12,16,0.88) 100%)",
            }}
          />

          {/* HUD strip: cifra, compás, ampolletas vivas + combo + Tic rebotando */}
          <div className="relative z-10 flex items-center justify-between gap-3 px-5 pt-4">
            <div className="flex items-center gap-2">
              <div
                className={`w-9 h-9 rounded-xl overflow-hidden border-2 shrink-0 transition-transform duration-100 ${
                  beatPulse ? "scale-115 border-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.7)]" : "scale-100 border-white/20"
                }`}
              >
                <img src="/images/pulse-tour/char-tic.jpg" alt="Tic" className="w-full h-full object-cover" />
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 text-[11px] font-black text-amber-300">
                <Clock className="w-3.5 h-3.5" />
                <span>
                  {currentMeasure.numerator}/{currentMeasure.denominator}
                </span>
              </div>
              <span className="hidden sm:inline-block px-2.5 py-1 rounded-lg bg-black/50 border border-white/10 text-[11px] font-bold text-neutral-300">
                Compás {Math.min(activeLevel.measures.length, currentMeasureIdx + 1)} / {activeLevel.measures.length}
              </span>
            </div>

            {phase === "play" && (
              <div className="flex items-center gap-3">
                {/* 6 ampolletas que se encienden con la racha */}
                <div className="hidden sm:flex items-center gap-1">
                  {[1, 2, 3, 4, 5, 6].map((b) => {
                    const lit = combo >= b
                    return (
                      <span
                        key={b}
                        className={`w-2.5 h-2.5 rounded-full transition-all duration-150 ${
                          lit
                            ? "bg-amber-300 shadow-[0_0_10px_rgba(252,211,77,0.9)] scale-110"
                            : "bg-white/15"
                        }`}
                      />
                    )
                  })}
                </div>
                {combo >= 2 && (
                  <span className="px-2 py-0.5 rounded-lg bg-amber-400 text-neutral-950 text-[11px] font-black">
                    ×{combo}
                  </span>
                )}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-purple-300">
                    Desfase
                  </span>
                  <div className="w-16 h-2 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-amber-400 to-purple-500 transition-all duration-150"
                      style={{ width: `${desfaseMeter}%` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* PHASE 1: INTRO NARRATIVA + TARJETA "QUÉ VAS A APRENDER" */}
          {phase === "intro" && (
            <div className="relative z-10 p-5 sm:p-7 flex flex-col items-center justify-center gap-4 my-auto">
              {activeLevel.lessonCard && (
                <div className="w-full max-w-xl rounded-2xl bg-amber-500/12 border border-amber-400/40 px-4 py-3 flex items-center gap-4">
                  <div className="px-3 py-2 rounded-xl bg-black/50 border border-amber-300/30 text-amber-300 font-black text-base sm:text-lg whitespace-nowrap">
                    {activeLevel.lessonCard.symbol}
                  </div>
                  <div className="min-w-0 text-left">
                    <p className="text-[10px] font-black uppercase tracking-widest text-amber-300">
                      Qué vas a aprender · {activeLevel.lessonCard.durationText}
                    </p>
                    <p className="text-xs sm:text-sm font-bold text-white leading-snug mt-0.5">
                      {activeLevel.lessonCard.meaning}
                    </p>
                  </div>
                </div>
              )}

              <div className="w-full max-w-xl bg-neutral-950/90 border border-white/15 rounded-2xl p-4 sm:p-5 flex items-start gap-4 shadow-xl">
                <div
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden border-2 shrink-0 bg-neutral-900 flex items-center justify-center"
                  style={{ borderColor: speaker.accent }}
                >
                  {speaker.avatar ? (
                    <img
                      src={speaker.avatar}
                      alt={speaker.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl font-black" style={{ color: speaker.accent }}>
                      {speaker.name[0]}
                    </span>
                  )}
                </div>
                <div className="space-y-1.5 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider" style={{ color: speaker.accent }}>
                      {speaker.name}
                    </span>
                    <span className="text-[10px] text-neutral-500 font-bold">{speaker.role}</span>
                  </div>
                  <p className="text-sm sm:text-base text-neutral-100 leading-relaxed font-medium">
                    “{activeLine.line}”
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {dialogueIdx < activeLevel.storyIntro.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setDialogueIdx((d) => d + 1)}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-sm cursor-pointer transition-colors"
                  >
                    Continuar <ChevronRight className="w-4 h-4" />
                  </button>
                ) : (
                  <div className="flex flex-col items-center gap-3 w-full">
                    {/* Selector de tolerancia (ideal niños 7+ vs adulto vs estudio) */}
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {(["relaxed", "normal", "strict"] as TimingPreset[]).map((key) => (
                        <button
                          key={key}
                          type="button"
                          onClick={() => setTimingPreset(key)}
                          className={`px-3 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-colors ${
                            timingPreset === key
                              ? "bg-amber-400 text-neutral-950 border-amber-300"
                              : "bg-black/50 text-neutral-300 border-white/15 hover:bg-white/10"
                          }`}
                        >
                          {TIMING_WINDOWS[key].label}
                        </button>
                      ))}
                    </div>

                    {!activeLevel.gentleMode && (
                      <label className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-black/50 border border-white/15 text-xs font-bold text-neutral-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={pureReading}
                          onChange={(e) => setPureReading(e.target.checked)}
                          className="accent-amber-400"
                        />
                        <span>Modo Lectura pura (oculta “TA / SHHH” · para 3★)</span>
                      </label>
                    )}
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => startRunner("demo")}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white font-bold text-xs sm:text-sm cursor-pointer"
                      >
                        <Volume2 className="w-4 h-4" />
                        Escuchar
                      </button>
                      <button
                        type="button"
                        onClick={() => startRunner("play", true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-sky-200 font-bold text-xs sm:text-sm cursor-pointer"
                      >
                        <RotateCcw className="w-4 h-4" />
                        Practicar en loop
                      </button>
                      <button
                        type="button"
                        onClick={() => startRunner("play", false)}
                        className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs sm:text-sm cursor-pointer shadow-lg shadow-amber-500/20"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        Evaluar (★)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PHASE 2 & 3: DEMO / PLAY */}
          {(phase === "demo" || phase === "play") && (
            <div className="relative z-10 px-4 sm:px-6 py-5 space-y-5 my-auto">
              {/* Count-in or judgment display */}
              <div className="h-9 flex items-center justify-center">
                {isCountIn ? (
                  <span className="px-4 py-1 rounded-full bg-amber-500/20 border border-amber-400/50 text-amber-300 text-sm font-black tracking-widest">
                    {phase === "demo" ? "DEMO · " : "LISTO · "} {countInNumber}
                  </span>
                ) : lastVerdict ? (
                  <span className={`text-lg font-black tracking-wider ${lastVerdict.tone}`}>
                    {lastVerdict.text}
                  </span>
                ) : (
                  <span className="text-xs font-bold uppercase tracking-widest text-neutral-400">
                    {phase === "demo" ? "Escucha y mira el pulso…" : "Toca cada figura · Respeta los silencios"}
                  </span>
                )}
              </div>

              {/* Cinta horizontal continua con Look-Ahead real (nunca salta encima!) */}
              <div className="relative rounded-2xl bg-black/75 border border-white/15 overflow-hidden h-36 sm:h-40 select-none">
                {/* Zona suave de lectura pasada (izquierda del playhead) */}
                <div
                  className="absolute top-0 bottom-0 left-0 bg-black/45 pointer-events-none z-10"
                  style={{ width: `${playheadAnchorPct}%` }}
                />

                {/* Playhead dorado FIJO al 24% con flash vivo al golpear */}
                <div
                  className={`absolute top-0 bottom-0 w-[3px] rounded-full pointer-events-none z-30 transition-all duration-100 ${
                    hitFlash === "exact"
                      ? "bg-emerald-300 shadow-[0_0_24px_rgba(110,231,183,1)] w-[5px]"
                      : hitFlash === "good"
                        ? "bg-amber-200 shadow-[0_0_20px_rgba(253,230,138,1)] w-[4px]"
                        : hitFlash === "bad"
                          ? "bg-rose-400 shadow-[0_0_20px_rgba(251,113,133,1)] w-[4px]"
                          : "bg-amber-300 shadow-[0_0_16px_rgba(252,211,77,0.95)]"
                  }`}
                  style={{ left: `${playheadAnchorPct}%` }}
                >
                  <div
                    className={`absolute -top-0.5 left-1/2 -translate-x-1/2 w-3 h-3 rotate-45 ${
                      hitFlash === "exact" ? "bg-emerald-300" : hitFlash === "bad" ? "bg-rose-400" : "bg-amber-300"
                    }`}
                  />
                </div>

                {/* Línea horizontal de lectura rítmica (igual que una partitura real) */}
                <div className="absolute left-0 right-0 top-[56%] h-[1.5px] bg-white/20 pointer-events-none z-10" />

                {/* Pista continua desplazándose según currentBeat (works in every browser) */}
                <div
                  className="absolute top-0 bottom-0 pointer-events-none"
                  style={{ left: `${playheadAnchorPct}%` }}
                >
                  <div
                    className="relative h-full will-change-transform"
                    style={{
                      transform: `translate3d(${-currentBeat * beatPx}px, 0, 0)`,
                      width: `${(timeline.totalBeats + 2) * beatPx}px`,
                    }}
                  >
                    {/* Celdas de pulso + barras divisorias entre compases + cifras de compás */}
                    {ribbonMeasures.map((m, mi) => {
                      const prevM = mi > 0 ? ribbonMeasures[mi - 1] : null
                      const sigChanged = !prevM || prevM.numerator !== m.numerator || prevM.denominator !== m.denominator
                      return (
                        <React.Fragment key={m.measureIndex}>
                          {/* Barra divisoria de compás */}
                          <div
                            className="absolute top-0 bottom-0 w-[3px] bg-white/45 z-20"
                            style={{ left: `${m.startBeat * beatPx}px` }}
                          >
                            {sigChanged && (
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-amber-400 text-neutral-950 text-[10px] font-black leading-none shadow">
                                {m.numerator}/{m.denominator}
                              </span>
                            )}
                          </div>

                          {/* Celdas de cada pulso del compás */}
                          {Array.from({ length: m.numerator }).map((_, bi) => {
                            const gBeat = m.startBeat + bi
                            const isNow = !isCountIn && currentBeat >= gBeat && currentBeat < gBeat + 1
                            return (
                              <div
                                key={`${m.measureIndex}-${bi}`}
                                className={`absolute top-0 bottom-0 border-r border-white/10 transition-colors ${
                                  isNow ? "bg-amber-500/12" : ""
                                }`}
                                style={{
                                  left: `${gBeat * beatPx}px`,
                                  width: `${beatPx}px`,
                                }}
                              >
                                <span
                                  className={`absolute top-2 right-2.5 text-[10px] font-black ${
                                    isNow ? "text-amber-300" : "text-neutral-500"
                                  }`}
                                >
                                  {bi + 1}
                                </span>
                              </div>
                            )
                          })}
                        </React.Fragment>
                      )
                    })}

                    {/* Barra final doble */}
                    <div
                      className="absolute top-0 bottom-0 w-[6px] border-l-2 border-r-[3px] border-amber-300/70 z-20"
                      style={{ left: `${timeline.totalBeats * beatPx - 3}px` }}
                    />

                    {/* Figuras musicales SVG reales sobre la línea continua */}
                    {ribbonEvents.map((ev) => {
                      const leftPx = ev.globalBeat * beatPx + 4
                      const widthPx = Math.max(44, ev.duration * beatPx - 8)
                      const st = eventStates[ev.globalIndex]
                      const isRest = ev.type === "rest"

                      const blockClass =
                        st === "exact"
                          ? "bg-emerald-500/85 border-emerald-300 text-neutral-950"
                          : st === "good"
                            ? "bg-amber-400/85 border-amber-200 text-neutral-950"
                            : st === "miss" || st === "rest_fail"
                              ? "bg-rose-500/80 border-rose-300 text-white"
                              : isRest
                                ? "bg-neutral-900/90 border-dashed border-neutral-600 text-neutral-400"
                                : ev.requireHold
                                  ? "bg-sky-500/30 border-sky-300 text-white"
                                  : "bg-amber-500/35 border-amber-300 text-white"

                      return (
                        <div
                          key={ev.globalIndex}
                          className={`absolute top-8 bottom-3 rounded-xl border-2 flex flex-col items-center justify-center transition-colors ${blockClass}`}
                          style={{
                            left: `${leftPx}px`,
                            width: `${widthPx}px`,
                          }}
                        >
                          <MusicGlyphSvg
                            kind={resolveGlyphKind(ev.type, ev.duration)}
                            className="w-10 h-10 sm:w-12 sm:h-12"
                            color="currentColor"
                          />
                          {(!pureReading || activeLevel.gentleMode) && (
                            <span className="text-[9px] font-black uppercase tracking-wider mt-0.5 opacity-90">
                              {getSpokenCue(ev)}
                            </span>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Medidor visual de timing en vivo: ¿Me apuré o llegué tarde? */}
              {phase === "play" && (
                <div className="max-w-sm mx-auto space-y-1">
                  <div className="flex items-center justify-between text-[9px] font-black uppercase tracking-wider text-neutral-400">
                    <span>← Antes</span>
                    <span className="text-emerald-300">Exacto</span>
                    <span>Tarde →</span>
                  </div>
                  <div className="relative h-4 rounded-full bg-black/60 border border-white/15 overflow-hidden">
                    <div className="absolute top-0 bottom-0 left-[38%] right-[38%] bg-emerald-500/20 border-x border-emerald-400/40" />
                    <div className="absolute top-0 bottom-0 left-1/2 -translate-x-1/2 w-[2px] bg-emerald-300/80" />
                    {timingDots.map((dot, idx) => {
                      const pct = 50 + (dot.ms / 240) * 46
                      const opacity = (idx + 1) / timingDots.length
                      return (
                        <span
                          key={dot.id}
                          className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full ${
                            dot.exact ? "bg-emerald-300" : "bg-amber-300"
                          }`}
                          style={{ left: `${pct}%`, opacity }}
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Hold bar */}
              {activeLevel.measures.some((m) => m.events.some((e) => e.requireHold)) && (
                <div className="max-w-sm mx-auto space-y-1">
                  <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-400 to-emerald-400 transition-all duration-75"
                      style={{ width: `${holdFillPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Big TAP / HOLD pad */}
              <div className="flex flex-col items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={phase === "demo"}
                  onPointerDown={handleTapDown}
                  onPointerUp={handleTapUp}
                  onPointerCancel={handleTapUp}
                  onPointerLeave={handleTapUp}
                  className={`w-full max-w-sm h-20 rounded-2xl border-2 font-black text-base tracking-wider uppercase select-none touch-none transition-transform cursor-pointer ${
                    phase === "demo"
                      ? "bg-white/5 border-white/10 text-neutral-500 cursor-default"
                      : isHolding
                        ? "bg-amber-400 border-amber-200 text-neutral-950 scale-[0.97] shadow-[0_0_24px_rgba(251,191,36,0.55)]"
                        : "bg-amber-500 hover:bg-amber-400 border-amber-300 text-neutral-950 shadow-lg shadow-amber-500/20"
                  }`}
                >
                  {phase === "demo" ? "Escuchando demo…" : "TAP / SOSTENER (Espacio)"}
                </button>
                {phase === "play" && isPracticeLoop && (
                  <button
                    type="button"
                    onClick={() => startRunner("play", false)}
                    className="px-4 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-emerald-200 text-xs font-black cursor-pointer"
                  >
                    Estoy listo → Evaluar ahora (★)
                  </button>
                )}
              </div>
            </div>
          )}

          {/* PHASE 4: RESULTADO */}
          {phase === "result" && result && (
            <div className="relative z-10 p-6 sm:p-8 flex flex-col items-center text-center gap-4 my-auto">
              <div className="flex items-center gap-1.5">
                {[1, 2, 3].map((s) => (
                  <Star
                    key={s}
                    className={`w-10 h-10 ${
                      s <= result.stars
                        ? "text-amber-400 fill-amber-400 drop-shadow-[0_0_12px_rgba(251,191,36,0.6)]"
                        : "text-neutral-700"
                    }`}
                  />
                ))}
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black">
                  {result.unlockedNext ? "¡Nivel dominado · Avanzaste!" : "Sigue practicando este nivel"}
                </h3>
                <p className="text-xs sm:text-sm text-neutral-300 max-w-md mt-1">
                  {result.feedbackReason}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5 w-full max-w-md">
                <div className="rounded-xl bg-black/50 border border-white/10 p-3">
                  <p className="text-[10px] font-bold uppercase text-neutral-400">Precisión</p>
                  <p className="text-lg font-black text-emerald-300">{result.accuracy}%</p>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/10 p-3">
                  <p className="text-[10px] font-bold uppercase text-neutral-400">Puntos</p>
                  <p className="text-lg font-black text-amber-300">{result.score}</p>
                </div>
                <div className="rounded-xl bg-black/50 border border-white/10 p-3">
                  <p className="text-[10px] font-bold uppercase text-neutral-400">XP</p>
                  <p className="text-lg font-black text-sky-300">+{result.xpGained}</p>
                </div>
              </div>

              {/* Desglose transparente de puntos */}
              <div className="flex flex-wrap items-center justify-center gap-2 text-[11px] font-bold text-neutral-300">
                <span className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                  Exactos: {result.exactCount} (+{result.exactCount * 100})
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300">
                  Bien: {result.goodCount} (+{result.goodCount * 65})
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300">
                  Fallos: {result.missCount}
                </span>
                {result.restPenalties > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-300">
                    Silencios: {result.restPenalties} (−{result.restPenalties * 60})
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {!result.passed && result.worstMeasureIdx !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrillMeasureIdx(result.worstMeasureIdx)
                      startRunner("play", true)
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-200 text-xs font-black cursor-pointer"
                  >
                    🎯 Corregir compás {result.worstMeasureIdx + 1} (loop)
                  </button>
                )}
                {drillMeasureIdx !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrillMeasureIdx(null)
                      startRunner("play", false)
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 text-neutral-950 text-xs font-black cursor-pointer"
                  >
                    Volver al ejercicio completo
                  </button>
                )}
                {!result.passed && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrillMeasureIdx(null)
                      setTempoOffset((o) => Math.max(-20, o - 10))
                      startRunner("demo")
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Reintentar más lento
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDrillMeasureIdx(null)
                    startRunner("play", false)
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Repetir nivel
                </button>
                {result.passed && nextLevel && (
                  <button
                    type="button"
                    onClick={() => openLevel(nextLevel)}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-black cursor-pointer"
                  >
                    Siguiente: {nextLevel.id} <ChevronRight className="w-4 h-4" />
                  </button>
                )}
                {result.passed && !nextLevel && (
                  <button
                    type="button"
                    onClick={closeLevel}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-black cursor-pointer"
                  >
                    Volver al mapa
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Footer info */}
          <div className="relative z-10 px-5 pb-3.5 flex items-center justify-between text-[10px] font-bold text-neutral-400">
            <span>{activeLevel.hasTic ? "Tic activo" : "Sin Tic (reloj interno)"}</span>
            <span>Espacio / Clic / Tap en celular</span>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // HUB PRINCIPAL: MUNDO 1 + MAPA DE 12 MUNDOS + ESCALERA DE PREMIOS
  // =========================================================================
  return (
    <div className="space-y-6 pb-12">
      {/* Header stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-black uppercase tracking-widest text-amber-700 mb-1.5">
            <Sparkles className="w-3 h-3" />
            {GAME_WORKING_TITLE} · Solo Admin (Beta)
          </span>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-950">
            Aprende a leer ritmo jugando
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 font-medium mt-0.5">
            3 etapas · 12 mundos · 72 niveles · Tu progreso se guarda automáticamente.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 border border-amber-200 text-xs font-black text-amber-800">
            <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
            {totalStarsAll} / {ALL_PLAYABLE_LEVELS.length * 3}
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 border border-violet-200 text-xs font-black text-violet-800">
            <Award className="w-3.5 h-3.5" />
            {save.xp} XP
          </div>
          <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-orange-50 border border-orange-200 text-xs font-black text-orange-800">
            <Flame className="w-3.5 h-3.5" />
            {save.streakDays}d
          </div>
          <button
            type="button"
            onClick={() => setShowSubdivisionTree(true)}
            className="px-3 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-xs font-black text-sky-800 cursor-pointer"
          >
            🧱 Figuras (1 → 1/32)
          </button>
          <button
            type="button"
            onClick={() => setShowIntro(true)}
            className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-black text-amber-800 cursor-pointer"
          >
            🎬 Ver intro
          </button>
          {onSwitchToArcade && (
            <button
              type="button"
              onClick={onSwitchToArcade}
              className="px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer"
            >
              Ver Arcade →
            </button>
          )}
        </div>
      </div>

      {/* Selector de Mundo jugable */}
      <div className="flex flex-wrap items-center gap-2">
        {PULSE_WORLDS.filter((w) => w.playable).map((w) => {
          const active = w.id === selectedWorldId
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelectedWorldId(w.id)}
              className={`px-4 py-2 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                active
                  ? "bg-neutral-950 text-white border-neutral-950 shadow-sm"
                  : "bg-white text-neutral-600 border-neutral-200 hover:border-neutral-400"
              }`}
            >
              Mundo {w.id} · {w.title}
            </button>
          )
        })}
      </div>

      {/* Hero del Mundo seleccionado */}
      <div className="relative rounded-3xl overflow-hidden bg-neutral-950 border border-neutral-800 text-white shadow-xl">
        <img
          src={activeWorld.bannerImage || "/images/pulse-tour/world1-rehearsal.jpg"}
          alt={`Mundo ${activeWorld.id}: ${activeWorld.title}`}
          className="w-full h-52 sm:h-64 object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/60 to-transparent" />
        <div className="absolute inset-0 p-5 sm:p-7 flex flex-col justify-end gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="px-2.5 py-0.5 rounded-md text-neutral-950 text-[10px] font-black uppercase tracking-wider"
              style={{ backgroundColor: activeWorld.color }}
            >
              Mundo {activeWorld.id} · Jugable
            </span>
            {activeWorld.id === 1 ? (
              <>
                <span className="px-2.5 py-0.5 rounded-md bg-black/60 border border-white/15 text-[10px] font-bold text-neutral-200 inline-flex items-center gap-1">
                  <Clock className="w-3 h-3 text-amber-400" />
                  {clockAwake ? "Reloj activo" : "Reloj detenido"}
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-black/60 border border-white/15 text-[10px] font-bold text-amber-300">
                  {bulbsLit}/6 ampolletas encendidas
                </span>
              </>
            ) : (
              <span className="px-2.5 py-0.5 rounded-md bg-black/60 border border-white/15 text-[10px] font-bold text-emerald-300">
                {activeWorld.unlocksLabel}
              </span>
            )}
          </div>
          <h2 className="text-xl sm:text-2xl font-black">{activeWorld.title}</h2>
          <p className="text-xs sm:text-sm text-neutral-300 max-w-xl">
            {activeWorld.setting} {activeWorld.summary}
          </p>
        </div>
      </div>

      {/* Niveles jugables del Mundo seleccionado */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {activeWorldLevels.map((level) => {
          const unlocked = isPulseLevelUnlocked(level.id, save)
          const lp = save.levels[level.id]
          const stars = lp?.stars || 0
          return (
            <button
              key={level.id}
              type="button"
              disabled={!unlocked}
              onClick={() => openLevel(level)}
              className={`text-left rounded-2xl border p-4 transition-all flex flex-col justify-between gap-3 ${
                unlocked
                  ? "bg-white border-neutral-200 hover:border-amber-400 hover:shadow-md cursor-pointer"
                  : "bg-neutral-50 border-neutral-200/70 opacity-60 cursor-not-allowed"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-amber-600">
                    Nivel {level.id} {level.isConcert ? "· Concierto" : ""}
                  </span>
                  <h3 className="text-sm font-black text-neutral-950 mt-0.5">{level.title}</h3>
                  <p className="text-xs text-neutral-500 font-medium mt-0.5">{level.rhythmicFocus}</p>
                </div>
                {unlocked ? (
                  stars >= 1 ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />
                  ) : (
                    <Play className="w-4 h-4 text-amber-600 shrink-0" />
                  )
                ) : (
                  <Lock className="w-4 h-4 text-neutral-400 shrink-0" />
                )}
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-neutral-100">
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3].map((s) => (
                    <Star
                      key={s}
                      className={`w-3.5 h-3.5 ${
                        s <= stars ? "text-amber-400 fill-amber-400" : "text-neutral-200"
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[10px] font-bold text-neutral-400">
                  {lp?.bestAccuracy ? `Mejor: ${lp.bestAccuracy}%` : `${level.bpm} BPM`}
                </span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Reglas claras de Puntaje y Avance (para no avanzar a la rápida) */}
      <div className="rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
            Cómo se suman tus puntos
          </p>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              Exacto ±80ms: +100
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
              Bien ±200ms: +65
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 text-sky-700 border border-sky-200">
              Sostener nota: +50
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200">
              Tocar en silencio: −60
            </span>
          </div>
        </div>
        <div className="space-y-1.5">
          <p className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
            Cómo se avanza (dominio real)
          </p>
          <ul className="text-[11px] font-semibold text-neutral-600 space-y-0.5">
            <li>⭐ <strong>1★ (≥ 70%)</strong> — Practicado (no desbloquea el siguiente salvo en 1.0)</li>
            <li>⭐⭐ <strong>2★ (≥ 88% + máx. 1 silencio)</strong> — <strong>Desbloquea el siguiente nivel</strong></li>
            <li>⭐⭐⭐ <strong>3★ (≥ 94%)</strong> — 0 fallos en silencios + <strong>Lectura pura</strong></li>
          </ul>
        </div>
      </div>

      {/* Escalera de premios reales */}
      <div className="rounded-3xl bg-neutral-950 text-white p-5 sm:p-6 border border-neutral-800 space-y-4">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-sm sm:text-base font-black">Escalera de premios reales</h3>
          <span className="text-[11px] font-bold text-neutral-400">Mínimo 2 estrellas promedio</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { label: "Fin Etapa 1 (M1–M4)", prize: "Medalla Pulso Inicial + Loops", color: "border-emerald-500/40" },
            { label: "Fin Etapa 2 (M5–M8)", prize: "1 Clase Online en vivo (1:1)", color: "border-sky-500/40" },
            { label: "Fin Etapa 3 (M9–M12)", prize: "1 Clase Real + Diploma", color: "border-amber-500/40" },
          ].map((r) => (
            <div key={r.label} className={`rounded-2xl bg-white/5 border ${r.color} p-3.5 space-y-1`}>
              <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">{r.label}</p>
              <p className="text-xs sm:text-sm font-black text-white">{r.prize}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Mapa completo de 12 Mundos (Etapas 1, 2 y 3) */}
      <div className="space-y-4">
        {[1, 2, 3].map((stageId) => {
          const worlds = PULSE_WORLDS.filter((w) => w.stageId === stageId)
          return (
            <div key={stageId} className="space-y-2.5">
              <h3 className="text-xs font-black uppercase tracking-widest text-neutral-500">
                {worlds[0].stageName}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {worlds.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    disabled={!w.playable}
                    onClick={() => {
                      setSelectedWorldId(w.id)
                      window.scrollTo({ top: 0, behavior: "smooth" })
                    }}
                    className={`text-left rounded-2xl border p-4 space-y-2 transition-all ${
                      w.playable
                        ? w.id === selectedWorldId
                          ? "bg-white border-amber-400 shadow-md cursor-pointer"
                          : "bg-white border-neutral-200 hover:border-amber-300 shadow-sm cursor-pointer"
                        : "bg-neutral-50/80 border-neutral-200/80 opacity-65 cursor-default"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-md"
                        style={{ backgroundColor: `${w.color}22`, color: w.color }}
                      >
                        Mundo {w.id}
                      </span>
                      {w.playable ? (
                        <span className="text-[10px] font-black text-emerald-600">Jugable</span>
                      ) : (
                        <Lock className="w-3.5 h-3.5 text-neutral-400" />
                      )}
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-neutral-950">{w.title}</h4>
                      <p className="text-[11px] text-neutral-500 font-medium mt-0.5">{w.summary}</p>
                    </div>
                    <p className="text-[10px] font-bold text-neutral-400 pt-1 border-t border-neutral-100">
                      {w.unlocksLabel}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
