"use client"

import React, { Suspense, useCallback, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import {
  drumAudioEngine,
  DRUM_PIECES_META,
  type DrumExercise,
  type DrumPiece,
} from "@/lib/drumAudioEngine"
import { DrumStaffNotation } from "@/components/ui/DrumStaffNotation"
import {
  Play,
  Square,
  Plus,
  Minus,
  RotateCcw,
  Bookmark,
  Trash2,
  Volume2,
  VolumeX,
  Share2,
  Check,
  TrendingUp,
  Copy,
  Sparkles,
  Timer,
  Gamepad2,
  Sliders,
} from "lucide-react"
import { toast } from "sonner"

const STORAGE_SAVED_KEY = "khora_practica_ritmos_v1"

const BEAT_GROUPS = [
  { beat: 1, indices: [0, 1, 2, 3], labels: ["1", "e", "&", "a"] },
  { beat: 2, indices: [4, 5, 6, 7], labels: ["2", "e", "&", "a"] },
  { beat: 3, indices: [8, 9, 10, 11], labels: ["3", "e", "&", "a"] },
  { beat: 4, indices: [12, 13, 14, 15], labels: ["4", "e", "&", "a"] },
]

// Piezas principales del kit real Gretsch
const LAB_PIECES = DRUM_PIECES_META.filter((p) => p.key !== "hihat_open")

const PIECE_SHORT_CODE: Record<DrumPiece, string> = {
  crash: "c",
  ride: "r",
  hihat_open: "o",
  hihat_closed: "h",
  tom1: "1",
  tom2: "2",
  floor: "f",
  snare: "s",
  kick: "k",
}

const CODE_TO_PIECE: Record<string, DrumPiece> = Object.fromEntries(
  Object.entries(PIECE_SHORT_CODE).map(([k, v]) => [v, k as DrumPiece])
)

const PRESETS: Record<string, { label: string; badge?: string; exercise: DrumExercise }> = {
  groove: {
    label: "Groove básico",
    exercise: {
      id: "preset-groove",
      number: 1,
      title: "Groove básico en corcheas",
      bpm: 80,
      totalSteps: 16,
      steps: {
        hihat_closed: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
        kick: [2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0],
      },
      sticking: Array(16).fill(""),
    },
  },
  paradiddle: {
    label: "Paradiddle (Ej. 7)",
    exercise: {
      id: "preset-paradiddle",
      number: 7,
      title: "Fill Paradiddle (Ej. 7)",
      bpm: 80,
      totalSteps: 16,
      steps: {
        crash: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        ride: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1],
        hihat_closed: [0, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        snare: [0, 0, 0, 0, 2, 0, 0, 0, 2, 1, 1, 1, 0, 2, 0, 0],
        kick: [2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
      sticking: ["", "", "", "", "", "", "", "", "R", "L", "R", "R", "L", "R", "L", "L"],
    },
  },
  groove_fill_2bars: {
    label: "Groove + Fill",
    badge: "2 comp.",
    exercise: {
      id: "preset-groove-fill-2",
      number: 10,
      title: "Groove + Fill en Toms (2 compases)",
      bpm: 85,
      totalSteps: 32,
      steps: {
        crash: [
          2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ],
        hihat_closed: [
          0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0,
          1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ],
        tom1: [
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 0,
        ],
        tom2: [
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0,
        ],
        floor: [
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
          0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2,
        ],
        snare: [
          0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0,
          0, 0, 0, 0, 2, 0, 0, 0, 2, 1, 0, 0, 0, 0, 0, 0,
        ],
        kick: [
          2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 0, 0,
          2, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0,
        ],
      },
      sticking: [
        "", "", "", "", "", "", "", "", "", "", "", "", "", "", "", "",
        "", "", "", "", "", "", "", "", "R", "L", "R", "L", "R", "L", "R", "L",
      ],
    },
  },
}

function normalizeExercise(ex: DrumExercise, forceTotal?: 16 | 32): DrumExercise {
  const total: 16 | 32 = forceTotal ?? (ex.totalSteps === 32 ? 32 : 16)
  const steps: Partial<Record<DrumPiece, number[]>> = {}
  for (const [k, row] of Object.entries(ex.steps || {})) {
    if (!row) continue
    const arr = Array.from({ length: total }, (_, i) => row[i] || 0)
    if (arr.some((v) => v > 0)) {
      steps[k as DrumPiece] = arr
    }
  }
  const sticking = Array.from({ length: total }, (_, i) => ex.sticking?.[i] || "")
  return { ...ex, totalSteps: total, steps, sticking }
}

function createEmptyExercise(totalSteps: 16 | 32 = 16, bpm = 80): DrumExercise {
  return {
    id: `custom-${Date.now()}`,
    number: 1,
    title: "",
    bpm,
    totalSteps,
    steps: {},
    sticking: Array(totalSteps).fill(""),
  }
}

function encodeRhythmToParam(ex: DrumExercise, title: string, bpm: number): string {
  const total = ex.totalSteps === 32 ? 32 : 16
  const compactSteps: Record<string, string> = {}
  for (const [piece, row] of Object.entries(ex.steps || {})) {
    if (!row) continue
    const str = Array.from({ length: total }, (_, i) => String(row[i] || 0)).join("")
    if (/[12]/.test(str)) {
      const code = PIECE_SHORT_CODE[piece as DrumPiece]
      if (code) compactSteps[code] = str
    }
  }
  const stick = Array.from({ length: total }, (_, i) => ex.sticking?.[i] || ".").join("")
  const payload: Record<string, unknown> = {
    t: title.trim() || "Ejercicio compartido",
    b: bpm,
    n: total,
    s: compactSteps,
  }
  if (/[RL]/.test(stick)) payload.k = stick

  const json = JSON.stringify(payload)
  const bytes = new TextEncoder().encode(json)
  let binary = ""
  bytes.forEach((b) => {
    binary += String.fromCharCode(b)
  })
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function decodeRhythmFromParam(param: string): DrumExercise | null {
  try {
    const padded = param.replace(/-/g, "+").replace(/_/g, "/")
    const binary = atob(padded)
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0))
    const json = new TextDecoder().decode(bytes)
    const data = JSON.parse(json) as {
      t?: string
      b?: number
      n?: number
      s?: Record<string, string>
      k?: string
    }
    const total: 16 | 32 = data.n === 32 ? 32 : 16
    const steps: Partial<Record<DrumPiece, number[]>> = {}
    if (data.s && typeof data.s === "object") {
      for (const [code, str] of Object.entries(data.s)) {
        const piece = CODE_TO_PIECE[code]
        if (!piece || typeof str !== "string") continue
        steps[piece] = Array.from({ length: total }, (_, i) => {
          const v = Number(str[i] || 0)
          return v === 2 ? 2 : v === 1 ? 1 : 0
        })
      }
    }
    const sticking = Array.from({ length: total }, (_, i) => {
      const ch = data.k?.[i]
      return ch === "R" || ch === "L" ? ch : ""
    })
    return {
      id: `shared-${Date.now()}`,
      number: 1,
      title: typeof data.t === "string" ? data.t : "Ejercicio compartido",
      bpm: typeof data.b === "number" ? Math.max(45, Math.min(180, Math.round(data.b))) : 80,
      totalSteps: total,
      steps,
      sticking,
    }
  } catch {
    return null
  }
}

function DrumStudioInner() {
  const searchParams = useSearchParams()

  const [exercise, setExercise] = useState<DrumExercise>(() =>
    normalizeExercise(PRESETS.groove.exercise)
  )
  const [exerciseName, setExerciseName] = useState("Groove básico en corcheas")
  const [bpm, setBpm] = useState(80)
  const [metronome, setMetronome] = useState(true)
  const [countIn, setCountIn] = useState(true)
  const [isPlaying, setIsPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [countInBeat, setCountInBeat] = useState(0)
  const [editingBar, setEditingBar] = useState<0 | 1>(0)
  const [mutedPieces, setMutedPieces] = useState<Set<DrumPiece>>(() => new Set())
  const [loadedSamples, setLoadedSamples] = useState(0)
  const [savedList, setSavedList] = useState<DrumExercise[]>([])
  const [copiedLink, setCopiedLink] = useState(false)

  // Speed Trainer ("Acelerador Progresivo")
  const [trainerOn, setTrainerOn] = useState(false)
  const [trainerStepBpm, setTrainerStepBpm] = useState(5)
  const [trainerEveryLoops, setTrainerEveryLoops] = useState(4)
  const [trainerTargetBpm, setTrainerTargetBpm] = useState(110)
  const [loopCount, setLoopCount] = useState(0)

  const bpmRef = useRef(bpm)
  const trainerRef = useRef({
    on: trainerOn,
    stepBpm: trainerStepBpm,
    everyLoops: trainerEveryLoops,
    targetBpm: trainerTargetBpm,
    loops: 0,
  })

  useEffect(() => {
    bpmRef.current = bpm
  }, [bpm])

  useEffect(() => {
    trainerRef.current.on = trainerOn
    trainerRef.current.stepBpm = trainerStepBpm
    trainerRef.current.everyLoops = trainerEveryLoops
    trainerRef.current.targetBpm = trainerTargetBpm
  }, [trainerOn, trainerStepBpm, trainerEveryLoops, trainerTargetBpm])

  // Cargar samples reales, ritmos guardados y link compartido ?r=...
  useEffect(() => {
    drumAudioEngine.loadRealSamples().then((c) => setLoadedSamples(c)).catch(() => {})
    try {
      const raw = JSON.parse(window.localStorage.getItem(STORAGE_SAVED_KEY) || "[]")
      if (Array.isArray(raw)) setSavedList(raw)
    } catch {
      // ignore
    }

    const sharedParam = searchParams.get("r")
    if (sharedParam) {
      const decoded = decodeRhythmFromParam(sharedParam)
      if (decoded) {
        setExercise(decoded)
        setExerciseName(decoded.title)
        setBpm(decoded.bpm)
        bpmRef.current = decoded.bpm
        drumAudioEngine.setBpm(decoded.bpm)
        drumAudioEngine.setExercise(decoded)
        toast.success(`Ejercicio cargado: "${decoded.title}"`)
      }
    }

    return () => {
      drumAudioEngine.stop()
    }
  }, [searchParams])

  useEffect(() => {
    drumAudioEngine.setExercise(exercise)
  }, [exercise])

  useEffect(() => {
    drumAudioEngine.setMutedPieces(mutedPieces)
  }, [mutedPieces])

  const totalSteps: 16 | 32 = exercise.totalSteps === 32 ? 32 : 16
  const totalBars = totalSteps === 32 ? 2 : 1
  const stepOffset = editingBar * 16
  const activeBeat = activeStep >= 0 ? (Math.floor(activeStep / 4) % 4) + 1 : 0
  const playingBar: 0 | 1 = activeStep >= 16 ? 1 : 0

  const handleTogglePlay = useCallback(() => {
    if (isPlaying) {
      drumAudioEngine.stop()
      setIsPlaying(false)
      setActiveStep(-1)
      setCountInBeat(0)
      setLoopCount(0)
      trainerRef.current.loops = 0
    } else {
      drumAudioEngine.loadRealSamples().then((c) => setLoadedSamples(c)).catch(() => {})
      trainerRef.current.loops = 0
      setLoopCount(0)
      setIsPlaying(true)
      drumAudioEngine.start(
        exercise,
        bpmRef.current,
        metronome,
        (step, ciBeat) => {
          setActiveStep(step)
          setCountInBeat(ciBeat || 0)
        },
        {
          countIn,
          muted: mutedPieces,
          onLoopComplete: () => {
            const tr = trainerRef.current
            if (!tr.on) return
            tr.loops += 1
            if (tr.loops >= tr.everyLoops) {
              tr.loops = 0
              setLoopCount(0)
              const current = bpmRef.current
              if (current < tr.targetBpm) {
                const next = Math.min(tr.targetBpm, current + tr.stepBpm)
                bpmRef.current = next
                setBpm(next)
                drumAudioEngine.setBpm(next)
                setExercise((prev) => ({ ...prev, bpm: next }))
              }
            } else {
              setLoopCount(tr.loops)
            }
          },
        }
      )
    }
  }, [isPlaying, exercise, metronome, countIn, mutedPieces])

  // Atajo de teclado: barra espaciadora para Play / Stop
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code !== "Space") return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return
      e.preventDefault()
      handleTogglePlay()
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [handleTogglePlay])

  function handleBpmChange(next: number) {
    const clamped = Math.max(45, Math.min(180, Math.round(next)))
    setBpm(clamped)
    bpmRef.current = clamped
    drumAudioEngine.setBpm(clamped)
    setExercise((prev) => ({ ...prev, bpm: clamped }))
  }

  function handleToggleMetronome() {
    const next = !metronome
    setMetronome(next)
    drumAudioEngine.setMetronome(next)
  }

  function handleSwitchBars(bars: 1 | 2) {
    const nextTotal: 16 | 32 = bars === 2 ? 32 : 16
    if (nextTotal === totalSteps) return

    if (nextTotal === 32) {
      // Expandir a 2 compases: copiar Compás 1 -> Compás 2 si el compás 2 está vacío
      const nextSteps: Partial<Record<DrumPiece, number[]>> = {}
      for (const [k, row] of Object.entries(exercise.steps || {})) {
        if (!row) continue
        const bar1 = Array.from({ length: 16 }, (_, i) => row[i] || 0)
        const bar2HasData = row.slice(16, 32).some((v) => v > 0)
        const bar2 = bar2HasData
          ? Array.from({ length: 16 }, (_, i) => row[16 + i] || 0)
          : [...bar1]
        nextSteps[k as DrumPiece] = [...bar1, ...bar2]
      }
      const st1 = Array.from({ length: 16 }, (_, i) => exercise.sticking?.[i] || "")
      const st2 = Array.from({ length: 16 }, (_, i) => exercise.sticking?.[16 + i] || "")
      const updated: DrumExercise = {
        ...exercise,
        totalSteps: 32,
        steps: nextSteps,
        sticking: [...st1, ...st2],
      }
      setExercise(updated)
      drumAudioEngine.setExercise(updated)
      setEditingBar(1)
      toast.info("Modo 2 compases activo: ahora puedes editar el Fill en el Compás 2")
    } else {
      const updated = normalizeExercise(exercise, 16)
      setExercise(updated)
      drumAudioEngine.setExercise(updated)
      setEditingBar(0)
    }
  }

  function handleCopyBar1ToBar2() {
    if (totalSteps !== 32) return
    const nextSteps: Partial<Record<DrumPiece, number[]>> = {}
    for (const [k, row] of Object.entries(exercise.steps || {})) {
      if (!row) continue
      const bar1 = Array.from({ length: 16 }, (_, i) => row[i] || 0)
      nextSteps[k as DrumPiece] = [...bar1, ...bar1]
    }
    const st1 = Array.from({ length: 16 }, (_, i) => exercise.sticking?.[i] || "")
    const updated: DrumExercise = {
      ...exercise,
      steps: nextSteps,
      sticking: [...st1, ...st1],
    }
    setExercise(updated)
    drumAudioEngine.setExercise(updated)
    toast.success("Compás 1 copiado al Compás 2")
  }

  function handleToggleMute(piece: DrumPiece) {
    setMutedPieces((prev) => {
      const next = new Set(prev)
      if (next.has(piece)) next.delete(piece)
      else next.add(piece)
      return next
    })
  }

  function handleCellClick(piece: DrumPiece, localStepIdx: number) {
    const absIdx = stepOffset + localStepIdx
    const existingRow = exercise.steps[piece] || Array(totalSteps).fill(0)
    const currVal = existingRow[absIdx] || 0
    // Ciclo: 0 (vacío) -> 2 (golpe fuerte) -> 1 (suave / ghost) -> 0
    const nextVal = currVal === 0 ? 2 : currVal === 2 ? 1 : 0
    const nextRow = Array.from({ length: totalSteps }, (_, i) => existingRow[i] || 0)
    nextRow[absIdx] = nextVal

    const updated: DrumExercise = {
      ...exercise,
      steps: { ...exercise.steps, [piece]: nextRow },
    }
    setExercise(updated)
    drumAudioEngine.setExercise(updated)
    if (nextVal > 0 && !mutedPieces.has(piece)) {
      drumAudioEngine.triggerPiece(piece, undefined, nextVal >= 2 ? 1.0 : 0.55)
    }
  }

  function handleStickingClick(localStepIdx: number) {
    const absIdx = stepOffset + localStepIdx
    const next = Array.from({ length: totalSteps }, (_, i) => exercise.sticking?.[i] || "")
    const val = next[absIdx]
    next[absIdx] = val === "" ? "R" : val === "R" ? "L" : ""
    setExercise((prev) => ({ ...prev, sticking: next }))
  }

  function handleLoadPreset(key: keyof typeof PRESETS) {
    const cloned = normalizeExercise(PRESETS[key].exercise)
    setExercise(cloned)
    setExerciseName(cloned.title)
    setBpm(cloned.bpm || 80)
    bpmRef.current = cloned.bpm || 80
    setEditingBar(0)
    drumAudioEngine.setBpm(cloned.bpm || 80)
    drumAudioEngine.setExercise(cloned)
  }

  function handleClear() {
    const empty = createEmptyExercise(totalSteps, bpm)
    setExercise(empty)
    setExerciseName("")
    drumAudioEngine.setExercise(empty)
  }

  async function handleShareLink() {
    try {
      const encoded = encodeRhythmToParam(exercise, exerciseName, bpm)
      const url = `${window.location.origin}${window.location.pathname}?r=${encoded}`
      await navigator.clipboard.writeText(url)
      setCopiedLink(true)
      toast.success("Link copiado. Pégalo en WhatsApp para que se abra listo para sonar.")
      window.setTimeout(() => setCopiedLink(false), 2400)
    } catch {
      toast.error("No se pudo copiar el link automáticamente.")
    }
  }

  function handleSaveLocal(e: React.FormEvent) {
    e.preventDefault()
    const cleanTitle = exerciseName.trim() || `Mi ritmo (${bpm} BPM)`
    const entry: DrumExercise = {
      ...exercise,
      id: `saved-${Date.now()}`,
      title: cleanTitle,
      bpm,
    }
    const next = [entry, ...savedList].slice(0, 24)
    setSavedList(next)
    try {
      window.localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
    toast.success(`"${cleanTitle}" guardado en tus ritmos`)
  }

  function handleDeleteSaved(id: string) {
    const next = savedList.filter((item) => item.id !== id)
    setSavedList(next)
    try {
      window.localStorage.setItem(STORAGE_SAVED_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 pb-28 space-y-6">
      {/* Selector rápido: Drum Studio <-> Aventura Rítmica */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center rounded-2xl bg-neutral-200/70 p-1 text-xs font-black">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-violet-700 shadow-xs">
            <Sliders className="w-3.5 h-3.5" />
            Drum Studio
          </span>
          <Link
            href="/dashboard/juego"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-neutral-600 hover:text-neutral-900 transition-colors"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-violet-600" />
            <span>Aventura Rítmica</span>
            <span className="px-1.5 py-0.5 rounded-md bg-violet-600 text-white text-[9px] uppercase tracking-wider">
              Nuevo
            </span>
          </Link>
        </div>
      </div>

      {/* Header del Estudio */}
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-50 border border-violet-200/80 text-xs font-bold text-violet-700">
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              Khora Drum Studio
              {loadedSamples > 0 ? " · Batería Gretsch real" : ""}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-900">
            Partitura viva y laboratorio de práctica
          </h1>
          <p className="text-sm text-neutral-500 max-w-2xl">
            Escribe cualquier ritmo o fill, míralo convertirse en partitura real en vivo, aceléralo
            progresivamente o silencia una pieza para tocar encima.
          </p>
        </div>

        {/* Plantillas + Compartir link */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handleLoadPreset(key)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer transition-colors"
            >
              <span>{PRESETS[key].label}</span>
              {PRESETS[key].badge && (
                <span className="px-1.5 py-0.5 rounded-md bg-violet-100 text-violet-700 text-[10px] font-black">
                  {PRESETS[key].badge}
                </span>
              )}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Limpiar
          </button>
          <button
            type="button"
            onClick={handleShareLink}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all shadow-xs ${
              copiedLink
                ? "bg-emerald-600 text-white"
                : "bg-neutral-900 hover:bg-neutral-800 text-white"
            }`}
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            {copiedLink ? "Link copiado" : "Compartir link"}
          </button>
        </div>
      </header>

      {/* Consola Principal de Khora Drum Studio */}
      <section className="rounded-3xl bg-white border border-neutral-200/90 shadow-sm overflow-hidden">
        {/* 1. Barra de Transporte Dark Studio */}
        <div className="bg-neutral-950 text-white px-4 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? "Detener" : "Reproducir"}
              title="Reproducir / Detener (Barra espaciadora)"
              className={`w-14 h-14 rounded-2xl flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-lg ${
                isPlaying
                  ? "bg-rose-500 hover:bg-rose-600 text-white"
                  : "bg-violet-600 hover:bg-violet-500 text-white"
              }`}
            >
              {isPlaying ? (
                <Square className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">
                  {countInBeat > 0 ? "Cuenta previa" : "Pulso 4/4"}
                </span>
                {isPlaying && totalBars === 2 && countInBeat === 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-black uppercase tracking-wider">
                    Compás {playingBar + 1} / 2
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4].map((b) => {
                  const lit = countInBeat > 0 ? countInBeat === b : activeBeat === b
                  return (
                    <span
                      key={b}
                      className={`w-8 h-7 rounded-lg text-xs font-black flex items-center justify-center transition-all ${
                        lit
                          ? countInBeat > 0
                            ? "bg-amber-400 text-neutral-950 scale-105"
                            : b === 1
                              ? "bg-violet-500 text-white scale-105 shadow"
                              : "bg-white text-neutral-950 scale-105"
                          : "bg-neutral-800/90 text-neutral-500"
                      }`}
                    >
                      {b}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Controles de Tempo + Modos */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Selector BPM */}
            <div className="inline-flex items-center rounded-xl bg-neutral-900 border border-neutral-800 p-1">
              <button
                type="button"
                onClick={() => handleBpmChange(bpm - 5)}
                aria-label="Bajar BPM"
                className="w-8 h-8 rounded-lg hover:bg-neutral-800 flex items-center justify-center text-neutral-300 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-3 text-sm font-black text-white tabular-nums min-w-[78px] text-center">
                {bpm} BPM
              </span>
              <button
                type="button"
                onClick={() => handleBpmChange(bpm + 5)}
                aria-label="Subir BPM"
                className="w-8 h-8 rounded-lg hover:bg-neutral-800 flex items-center justify-center text-neutral-300 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            {/* Presets rápidos de BPM */}
            <div className="hidden md:inline-flex items-center gap-1">
              {[60, 80, 100, 120].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleBpmChange(preset)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    bpm === preset
                      ? "bg-violet-600 text-white"
                      : "text-neutral-400 hover:bg-neutral-800 hover:text-white"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            {/* Selector 1 Compás / 2 Compases */}
            <div className="inline-flex items-center rounded-xl bg-neutral-900 border border-neutral-800 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => handleSwitchBars(1)}
                className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  totalBars === 1
                    ? "bg-white text-neutral-950"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                1 Compás
              </button>
              <button
                type="button"
                onClick={() => handleSwitchBars(2)}
                className={`px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                  totalBars === 2
                    ? "bg-white text-neutral-950"
                    : "text-neutral-400 hover:text-white"
                }`}
              >
                2 Compases
              </button>
            </div>

            {/* Cuenta previa (Count-in) */}
            <button
              type="button"
              onClick={() => setCountIn((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                countIn
                  ? "bg-amber-400/15 border-amber-400/40 text-amber-300"
                  : "bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white"
              }`}
              title="Cuenta 1, 2, 3, 4 antes de empezar"
            >
              <Timer className="w-3.5 h-3.5" />
              Cuenta previa
            </button>

            {/* Metrónomo */}
            <button
              type="button"
              onClick={handleToggleMetronome}
              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                metronome
                  ? "bg-violet-500/20 border-violet-500/40 text-violet-200"
                  : "bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white"
              }`}
            >
              Click {metronome ? "ON" : "OFF"}
            </button>

            {/* Acelerador Progresivo (Speed Trainer) */}
            <button
              type="button"
              onClick={() => setTrainerOn((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                trainerOn
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                  : "bg-neutral-900 border-neutral-800 text-neutral-400 hover:text-white"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5" />
              Acelerador
            </button>
          </div>
        </div>

        {/* Barra desplegable del Acelerador Progresivo (Speed Trainer) */}
        {trainerOn && (
          <div className="px-4 sm:px-6 py-3 bg-emerald-950 text-emerald-50 border-b border-emerald-900 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <span className="inline-flex items-center gap-1.5 font-black text-emerald-300 uppercase tracking-wider">
                <TrendingUp className="w-4 h-4" />
                Acelerador Progresivo
              </span>

              <label className="inline-flex items-center gap-1.5 text-emerald-100/90">
                Subir
                <select
                  value={trainerStepBpm}
                  onChange={(e) => setTrainerStepBpm(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white cursor-pointer"
                >
                  {[2, 5, 10].map((v) => (
                    <option key={v} value={v}>
                      +{v} BPM
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-emerald-100/90">
                cada
                <select
                  value={trainerEveryLoops}
                  onChange={(e) => setTrainerEveryLoops(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white cursor-pointer"
                >
                  {[2, 4, 8].map((v) => (
                    <option key={v} value={v}>
                      {v} vueltas
                    </option>
                  ))}
                </select>
              </label>

              <label className="inline-flex items-center gap-1.5 text-emerald-100/90">
                hasta
                <select
                  value={trainerTargetBpm}
                  onChange={(e) => setTrainerTargetBpm(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white cursor-pointer"
                >
                  {[90, 100, 110, 120, 130, 140, 160].map((v) => (
                    <option key={v} value={v}>
                      {v} BPM
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="font-bold text-emerald-300">
              {bpm >= trainerTargetBpm
                ? `Meta alcanzada (${trainerTargetBpm} BPM)`
                : isPlaying
                  ? `Vuelta ${loopCount + 1}/${trainerEveryLoops} · Próximo: ${Math.min(
                      trainerTargetBpm,
                      bpm + trainerStepBpm
                    )} BPM`
                  : `Listo: ${bpm} → ${trainerTargetBpm} BPM`}
            </div>
          </div>
        )}

        {/* 2. Partitura Musical Real en Vivo (SVG con Playhead sincronizado) */}
        <DrumStaffNotation
          exercise={exercise}
          activeStep={activeStep}
          countInBeat={countInBeat}
          mutedPieces={mutedPieces}
          editingBar={editingBar}
          onSelectBar={(b) => setEditingBar(b)}
        />

        {/* Barra contextual de edición (selector de compás + estado de mutes) */}
        <div className="px-4 sm:px-6 py-3 bg-white border-b border-neutral-100 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {totalBars === 2 ? (
              <>
                <div className="inline-flex items-center rounded-xl bg-neutral-100 p-1 text-xs font-bold">
                  {([0, 1] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setEditingBar(b)}
                      className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                        editingBar === b
                          ? "bg-neutral-900 text-white shadow-xs"
                          : "text-neutral-600 hover:text-neutral-900"
                      }`}
                    >
                      Editando Compás {b + 1}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleCopyBar1ToBar2}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  Copiar C1 → C2
                </button>
              </>
            ) : (
              <span className="text-xs font-bold text-neutral-500">
                1 clic = golpe fuerte · 2 clics = ghost note (suave) · 3 clics = borrar
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {mutedPieces.size > 0 && (
              <button
                type="button"
                onClick={() => setMutedPieces(new Set())}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 hover:bg-rose-100 cursor-pointer"
              >
                <VolumeX className="w-3.5 h-3.5" />
                {mutedPieces.size} silenciada{mutedPieces.size > 1 ? "s" : ""} · Activar todo
              </button>
            )}
            <span className="hidden sm:inline text-[11px] font-medium text-neutral-400">
              Tip: presiona <kbd className="px-1.5 py-0.5 rounded bg-neutral-100 border border-neutral-200 font-mono text-[10px] text-neutral-700">Espacio</kbd> para Play/Stop
            </span>
          </div>
        </div>

        {/* 3. Grilla interactiva de 4 tiempos con Mute por pieza */}
        <div className="p-4 sm:p-6 bg-neutral-50/60 overflow-x-auto">
          <div className="min-w-[680px] space-y-2.5">
            {/* Cabecera de tiempos */}
            <div className="grid grid-cols-[128px_repeat(4,minmax(0,1fr))] gap-3 text-center">
              <span className="text-left text-[11px] font-bold uppercase tracking-wider text-neutral-400 self-end pb-1">
                Pieza · Play-along
              </span>
              {BEAT_GROUPS.map((g) => (
                <div key={g.beat} className="space-y-1">
                  <div className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
                    Tiempo {g.beat}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 px-1.5">
                    {g.labels.map((lbl, idx) => (
                      <span
                        key={idx}
                        className={`text-xs font-mono ${
                          idx === 0 ? "font-black text-neutral-900" : "text-neutral-400"
                        }`}
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            {/* Filas de cada pieza del kit */}
            {LAB_PIECES.map((piece) => {
              const row = exercise.steps[piece.key] || []
              const isMuted = mutedPieces.has(piece.key)
              return (
                <div
                  key={piece.key}
                  className={`grid grid-cols-[128px_repeat(4,minmax(0,1fr))] gap-3 items-center transition-opacity ${
                    isMuted ? "opacity-50" : "opacity-100"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1.5 pr-1">
                    <button
                      type="button"
                      onClick={() => drumAudioEngine.triggerPiece(piece.key)}
                      className="text-left text-xs sm:text-sm font-bold text-neutral-700 hover:text-violet-700 transition-colors truncate cursor-pointer flex items-center gap-1.5"
                      title={`Escuchar ${piece.label}`}
                    >
                      <Volume2 className="w-3.5 h-3.5 text-neutral-300 flex-shrink-0" />
                      <span className="truncate">{piece.label}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleMute(piece.key)}
                      title={
                        isMuted
                          ? `Activar ${piece.label}`
                          : `Silenciar ${piece.label} para tocar encima`
                      }
                      className={`w-6 h-6 rounded-md text-[10px] font-black flex items-center justify-center flex-shrink-0 transition-colors cursor-pointer ${
                        isMuted
                          ? "bg-rose-500 text-white"
                          : "bg-neutral-200/70 text-neutral-500 hover:bg-neutral-300 hover:text-neutral-900"
                      }`}
                    >
                      M
                    </button>
                  </div>

                  {BEAT_GROUPS.map((g) => (
                    <div
                      key={g.beat}
                      className="grid grid-cols-4 gap-1.5 bg-white p-1.5 rounded-xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                    >
                      {g.indices.map((localIdx) => {
                        const absIdx = stepOffset + localIdx
                        const val = row[absIdx] || 0
                        const isNow = activeStep === absIdx
                        return (
                          <button
                            key={localIdx}
                            type="button"
                            onClick={() => handleCellClick(piece.key, localIdx)}
                            className={`h-8 rounded-lg flex items-center justify-center text-xs font-black transition-all cursor-pointer ${
                              isNow && val > 0
                                ? "bg-violet-600 text-white scale-110 shadow"
                                : isNow
                                  ? "bg-violet-100 text-transparent"
                                  : val >= 2
                                    ? "bg-neutral-900 text-white hover:bg-neutral-800"
                                    : val === 1
                                      ? "bg-violet-100 text-violet-800 hover:bg-violet-200"
                                      : "bg-neutral-50 text-neutral-300 hover:bg-violet-50 hover:text-violet-400"
                            }`}
                          >
                            {val > 0 ? piece.symbol : "·"}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )
            })}

            {/* Fila interactiva de Manos (R / L) */}
            <div className="grid grid-cols-[128px_repeat(4,minmax(0,1fr))] gap-3 items-center pt-2 border-t border-neutral-200/70">
              <span className="text-xs font-bold text-neutral-500">Manos (R / L)</span>
              {BEAT_GROUPS.map((g) => (
                <div key={g.beat} className="grid grid-cols-4 gap-1.5 px-1.5">
                  {g.indices.map((localIdx) => {
                    const absIdx = stepOffset + localIdx
                    const hand = exercise.sticking?.[absIdx] || ""
                    return (
                      <button
                        key={localIdx}
                        type="button"
                        onClick={() => handleStickingClick(localIdx)}
                        className={`h-7 rounded-lg text-xs font-mono font-black transition-colors cursor-pointer ${
                          activeStep === absIdx && hand
                            ? "bg-violet-600 text-white"
                            : hand === "R"
                              ? "bg-neutral-200/80 text-neutral-900"
                              : hand === "L"
                                ? "bg-violet-100 text-violet-800"
                                : "bg-transparent hover:bg-neutral-200/50 text-neutral-300"
                        }`}
                        title="Clic para alternar R / L"
                      >
                        {hand || "·"}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Barra inferior: leyenda + guardar en "Mis ritmos" */}
        <form
          onSubmit={handleSaveLocal}
          className="px-4 sm:px-6 py-4 bg-white border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-neutral-900 inline-block" /> Golpe fuerte
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded bg-violet-100 border border-violet-300 inline-block" />{" "}
              Ghost note (suave)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="px-1.5 py-0.5 rounded bg-neutral-200 text-neutral-700 font-black text-[10px]">
                M
              </span>{" "}
              Silenciar pieza (play-along)
            </span>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <input
              type="text"
              value={exerciseName}
              onChange={(e) => setExerciseName(e.target.value)}
              placeholder="Ej: Ejercicio 4 pág. 12"
              className="flex-1 sm:w-56 px-3.5 py-2 rounded-xl border border-neutral-200 text-sm sm:text-xs font-semibold text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              Guardar
            </button>
          </div>
        </form>
      </section>

      {/* Lista de ritmos guardados por el alumno */}
      {savedList.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-black text-neutral-900">Mis ejercicios guardados</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {savedList.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white border border-neutral-200 p-4 flex items-center justify-between gap-3 hover:border-violet-300 transition-colors"
              >
                <button
                  type="button"
                  onClick={() => {
                    const norm = normalizeExercise(item)
                    setExercise(norm)
                    setExerciseName(norm.title)
                    setBpm(norm.bpm || 80)
                    bpmRef.current = norm.bpm || 80
                    setEditingBar(0)
                    drumAudioEngine.setBpm(norm.bpm || 80)
                    drumAudioEngine.setExercise(norm)
                    toast.success(`Cargado "${norm.title}"`)
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-bold text-neutral-900 truncate">{item.title}</p>
                  <p className="text-xs text-neutral-500">
                    {item.bpm || 80} BPM · {item.totalSteps === 32 ? "2 compases" : "1 compás"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSaved(item.id)}
                  aria-label="Eliminar ritmo guardado"
                  className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

export default function PracticaPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-12 text-sm text-neutral-400">
          Cargando Khora Drum Studio…
        </div>
      }
    >
      <DrumStudioInner />
    </Suspense>
  )
}
