"use client"

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import {
  drumAudioEngine,
  DRUM_PIECES_META,
  type DrumExercise,
  type DrumPiece,
  type DrumSubdivision,
} from "@/lib/drumAudioEngine"
import {
  CLASS_DRUM_BOOKS,
  type DrumBookCollection,
} from "@/lib/classDrumBooks"
import { DrumStaffNotation } from "@/components/ui/DrumStaffNotation"
import DrumExercisePlayer from "@/components/ui/DrumExercisePlayer"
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
  BookOpen,
  Crop,
  Send,
  X,
  ExternalLink,
} from "lucide-react"
import { toast } from "sonner"

const STORAGE_SAVED_KEY = "khora_practica_ritmos_v1"

const PIECE_SHORT_CODE: Record<DrumPiece, string> = {
  crash: "c",
  ride: "r",
  cowbell: "b",
  hihat_open: "o",
  hihat_closed: "h",
  hihat_pedal: "p",
  tom1: "1",
  tom2: "2",
  floor: "f",
  snare: "s",
  kick: "k",
}

const CODE_TO_PIECE: Record<string, DrumPiece> = Object.fromEntries(
  Object.entries(PIECE_SHORT_CODE).map(([k, v]) => [v, k as DrumPiece])
)

// Piezas principales del estudio (incluyendo las nuevas Cencerro y Hi-Hat pie)
const LAB_PIECES = DRUM_PIECES_META.filter((p) => p.key !== "hihat_open")

interface StudentOption {
  id: string
  name: string
}

function getBeatGroups(sub: DrumSubdivision) {
  if (sub === "triplet") {
    return [
      { beat: 1, indices: [0, 1, 2], labels: ["1", "y", "a"] },
      { beat: 2, indices: [3, 4, 5], labels: ["2", "y", "a"] },
      { beat: 3, indices: [6, 7, 8], labels: ["3", "y", "a"] },
      { beat: 4, indices: [9, 10, 11], labels: ["4", "y", "a"] },
    ]
  }
  return [
    { beat: 1, indices: [0, 1, 2, 3], labels: ["1", "e", "&", "a"] },
    { beat: 2, indices: [4, 5, 6, 7], labels: ["2", "e", "&", "a"] },
    { beat: 3, indices: [8, 9, 10, 11], labels: ["3", "e", "&", "a"] },
    { beat: 4, indices: [12, 13, 14, 15], labels: ["4", "e", "&", "a"] },
  ]
}

function getStepsMeta(ex: DrumExercise) {
  const sub: DrumSubdivision =
    ex.subdivision === "triplet" || ex.totalSteps === 12 || ex.totalSteps === 24
      ? "triplet"
      : "16th"
  const stepsPerBeat = sub === "triplet" ? 3 : 4
  const stepsPerBar = stepsPerBeat * 4
  const totalSteps: 12 | 16 | 24 | 32 =
    ex.totalSteps === 32 || ex.totalSteps === 24
      ? ((stepsPerBar * 2) as 24 | 32)
      : (stepsPerBar as 12 | 16)
  return { sub, stepsPerBeat, stepsPerBar, totalSteps, totalBars: totalSteps > stepsPerBar ? 2 : 1 }
}

function normalizeExercise(
  ex: DrumExercise,
  forceSub?: DrumSubdivision,
  forceBars?: 1 | 2
): DrumExercise {
  const sub: DrumSubdivision =
    forceSub ??
    (ex.subdivision === "triplet" || ex.totalSteps === 12 || ex.totalSteps === 24
      ? "triplet"
      : "16th")
  const stepsPerBar = sub === "triplet" ? 12 : 16
  const bars = forceBars ?? ((ex.totalSteps === 32 || ex.totalSteps === 24) ? 2 : 1)
  const total = (stepsPerBar * bars) as 12 | 16 | 24 | 32

  const steps: Partial<Record<DrumPiece, number[]>> = {}
  for (const [k, row] of Object.entries(ex.steps || {})) {
    if (!row) continue
    const arr = Array.from({ length: total }, (_, i) => row[i] || 0)
    if (arr.some((v) => v > 0)) {
      steps[k as DrumPiece] = arr
    }
  }
  const sticking = Array.from({ length: total }, (_, i) => ex.sticking?.[i] || "")
  return { ...ex, subdivision: sub, totalSteps: total, steps, sticking }
}

function createEmptyExercise(sub: DrumSubdivision = "16th", bars: 1 | 2 = 1, bpm = 76): DrumExercise {
  const total = ((sub === "triplet" ? 12 : 16) * bars) as 12 | 16 | 24 | 32
  return {
    id: `custom-${Date.now()}`,
    number: 1,
    title: "",
    bpm,
    subdivision: sub,
    totalSteps: total,
    steps: {},
    sticking: Array(total).fill(""),
  }
}

function encodeRhythmToParam(ex: DrumExercise, title: string, bpm: number): string {
  const { totalSteps, sub } = getStepsMeta(ex)
  const compactSteps: Record<string, string> = {}
  for (const [piece, row] of Object.entries(ex.steps || {})) {
    if (!row) continue
    const str = Array.from({ length: totalSteps }, (_, i) => String(Math.min(3, Math.max(0, row[i] || 0)))).join("")
    if (/[123]/.test(str)) {
      const code = PIECE_SHORT_CODE[piece as DrumPiece]
      if (code) compactSteps[code] = str
    }
  }
  const stick = Array.from({ length: totalSteps }, (_, i) => ex.sticking?.[i] || ".").join("")
  const payload: Record<string, unknown> = {
    t: title.trim() || "Ejercicio compartido",
    b: bpm,
    n: totalSteps,
    d: sub === "triplet" ? 3 : 4,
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
      d?: number
      s?: Record<string, string>
      k?: string
    }
    const sub: DrumSubdivision = data.d === 3 || data.n === 12 || data.n === 24 ? "triplet" : "16th"
    const total: 12 | 16 | 24 | 32 =
      data.n === 32 ? 32 : data.n === 24 ? 24 : data.n === 12 ? 12 : 16
    const steps: Partial<Record<DrumPiece, number[]>> = {}
    if (data.s && typeof data.s === "object") {
      for (const [code, str] of Object.entries(data.s)) {
        const piece = CODE_TO_PIECE[code]
        if (!piece || typeof str !== "string") continue
        steps[piece] = Array.from({ length: total }, (_, i) => {
          const v = Number(str[i] || 0)
          return v >= 3 ? 3 : v === 2 ? 2 : v === 1 ? 1 : 0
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
      bpm: typeof data.b === "number" ? Math.max(45, Math.min(180, Math.round(data.b))) : 76,
      subdivision: sub,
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
  const { profile } = useAuth()
  const isTeacher = profile?.role === "TEACHER"

  const [activeTab, setActiveTab] = useState<"crear" | "guardados" | "libros">("crear")
  const [selectedBookId, setSelectedBookId] = useState<string>(CLASS_DRUM_BOOKS[0].id)
  const [bookViewerOpen, setBookViewerOpen] = useState(false)
  const [bookViewerTarget, setBookViewerTarget] = useState<DrumBookCollection | null>(null)

  const [exercise, setExercise] = useState<DrumExercise>(() =>
    normalizeExercise(CLASS_DRUM_BOOKS[0].exercises[2]) // Arranca con Groove pilar (Clase 1 Ej. 4)
  )
  const [exerciseName, setExerciseName] = useState(CLASS_DRUM_BOOKS[0].exercises[2].title)
  const [bpm, setBpm] = useState(CLASS_DRUM_BOOKS[0].exercises[2].bpm)
  const [brushDynamic, setBrushDynamic] = useState<1 | 2 | 3>(2) // 1 = suave, 2 = medio, 3 = fuerte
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

  // Modal importar / recortar desde PDF o Imagen (5 vectores + Gemini)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [importSource, setImportSource] = useState<{
    url: string
    isImage: boolean
    title: string
    isObjectUrl?: boolean
  } | null>(null)
  const importFileInputRef = useRef<HTMLInputElement>(null)

  // Modal Enviar a alumno (profesores)
  const [sendModalOpen, setSendModalOpen] = useState(false)
  const [sendTargetExercise, setSendTargetExercise] = useState<DrumExercise | null>(null)
  const [students, setStudents] = useState<StudentOption[]>([])
  const [selectedStudentId, setSelectedStudentId] = useState("")
  const [sendNote, setSendNote] = useState("")
  const [sendingTask, setSendingTask] = useState(false)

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
        setActiveTab("crear")
        toast.success(`Ejercicio cargado: "${decoded.title}"`)
      }
    }

    return () => {
      drumAudioEngine.stop()
    }
  }, [searchParams])

  // Cargar alumnos reales del profesor para botón "Enviar a alumno"
  useEffect(() => {
    if (!isTeacher || !profile?.teacherProfileId) return
    supabase
      .from("StudentProfile")
      .select("id, User ( name )")
      .eq("teacher_id", profile.teacherProfileId)
      .then(({ data }) => {
        if (!data) return
        const mapped = data
          .map((row: any) => ({
            id: row.id,
            name: row.User?.name || "Alumno",
          }))
          .sort((a: StudentOption, b: StudentOption) => a.name.localeCompare(b.name))
        setStudents(mapped)
        if (mapped.length > 0 && !selectedStudentId) setSelectedStudentId(mapped[0].id)
      })
  }, [isTeacher, profile?.teacherProfileId, selectedStudentId])

  useEffect(() => {
    drumAudioEngine.setExercise(exercise)
  }, [exercise])

  useEffect(() => {
    drumAudioEngine.setMutedPieces(mutedPieces)
  }, [mutedPieces])

  const { sub, stepsPerBeat, stepsPerBar, totalSteps, totalBars } = getStepsMeta(exercise)
  const beatGroups = useMemo(() => getBeatGroups(sub), [sub])
  const stepOffset = editingBar * stepsPerBar
  const activeBeat = activeStep >= 0 ? (Math.floor(activeStep / stepsPerBeat) % 4) + 1 : 0
  const playingBar: 0 | 1 = activeStep >= stepsPerBar ? 1 : 0

  const selectedBook = useMemo(
    () => CLASS_DRUM_BOOKS.find((b) => b.id === selectedBookId) || CLASS_DRUM_BOOKS[0],
    [selectedBookId]
  )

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

  function handleSwitchSubdivision(nextSub: DrumSubdivision) {
    if (nextSub === sub) return
    const updated = normalizeExercise(exercise, nextSub, totalBars as 1 | 2)
    setExercise(updated)
    drumAudioEngine.setExercise(updated)
    setEditingBar(0)
    toast.info(
      nextSub === "triplet"
        ? "Subdivisión cambiada a Tresillos (3 notas por tiempo)"
        : "Subdivisión cambiada a Semicorcheas (4 notas por tiempo)"
    )
  }

  function handleSwitchBars(bars: 1 | 2) {
    if (bars === totalBars) return
    if (bars === 2) {
      const nextTotal = (stepsPerBar * 2) as 24 | 32
      const nextSteps: Partial<Record<DrumPiece, number[]>> = {}
      for (const [k, row] of Object.entries(exercise.steps || {})) {
        if (!row) continue
        const bar1 = Array.from({ length: stepsPerBar }, (_, i) => row[i] || 0)
        const bar2HasData = row.slice(stepsPerBar, nextTotal).some((v) => v > 0)
        const bar2 = bar2HasData
          ? Array.from({ length: stepsPerBar }, (_, i) => row[stepsPerBar + i] || 0)
          : [...bar1]
        nextSteps[k as DrumPiece] = [...bar1, ...bar2]
      }
      const st1 = Array.from({ length: stepsPerBar }, (_, i) => exercise.sticking?.[i] || "")
      const st2 = Array.from({ length: stepsPerBar }, (_, i) => exercise.sticking?.[stepsPerBar + i] || "")
      const updated: DrumExercise = {
        ...exercise,
        totalSteps: nextTotal,
        steps: nextSteps,
        sticking: [...st1, ...st2],
      }
      setExercise(updated)
      drumAudioEngine.setExercise(updated)
      setEditingBar(1)
    } else {
      const updated = normalizeExercise(exercise, sub, 1)
      setExercise(updated)
      drumAudioEngine.setExercise(updated)
      setEditingBar(0)
    }
  }

  function handleCopyBar1ToBar2() {
    if (totalBars !== 2) return
    const nextSteps: Partial<Record<DrumPiece, number[]>> = {}
    for (const [k, row] of Object.entries(exercise.steps || {})) {
      if (!row) continue
      const bar1 = Array.from({ length: stepsPerBar }, (_, i) => row[i] || 0)
      nextSteps[k as DrumPiece] = [...bar1, ...bar1]
    }
    const st1 = Array.from({ length: stepsPerBar }, (_, i) => exercise.sticking?.[i] || "")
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
    // Si ya tiene exactamente la dinámica del pincel activo, lo apaga; si no, aplica la dinámica elegida
    const nextVal = currVal === brushDynamic ? 0 : brushDynamic
    const nextRow = Array.from({ length: totalSteps }, (_, i) => existingRow[i] || 0)
    nextRow[absIdx] = nextVal

    const updated: DrumExercise = {
      ...exercise,
      steps: { ...exercise.steps, [piece]: nextRow },
    }
    setExercise(updated)
    drumAudioEngine.setExercise(updated)
    if (nextVal > 0 && !mutedPieces.has(piece)) {
      const mappedVel = nextVal >= 3 ? 1.0 : nextVal === 2 ? 0.78 : 0.45
      drumAudioEngine.triggerPiece(piece, undefined, mappedVel)
    }
  }

  function handleStickingClick(localStepIdx: number) {
    const absIdx = stepOffset + localStepIdx
    const next = Array.from({ length: totalSteps }, (_, i) => exercise.sticking?.[i] || "")
    const val = next[absIdx]
    next[absIdx] = val === "" ? "R" : val === "R" ? "L" : ""
    setExercise((prev) => ({ ...prev, sticking: next }))
  }

  function handleLoadBookExercise(book: DrumBookCollection, ex: DrumExercise, switchToCreate = false) {
    const norm = normalizeExercise({
      ...ex,
      bookId: book.id,
      sourceUrl: book.sourceUrl,
      tempoRange: ex.tempoRange || book.tempoRange,
    })
    setExercise(norm)
    setExerciseName(`${book.title.split("·")[0].trim()} · ${ex.title}`)
    setBpm(norm.bpm || book.defaultBpm)
    bpmRef.current = norm.bpm || book.defaultBpm
    setEditingBar(0)
    drumAudioEngine.setBpm(norm.bpm || book.defaultBpm)
    drumAudioEngine.setExercise(norm)
    if (switchToCreate) setActiveTab("crear")
  }

  function handleClear() {
    const empty = createEmptyExercise(sub, totalBars as 1 | 2, bpm)
    setExercise(empty)
    setExerciseName("")
    drumAudioEngine.setExercise(empty)
  }

  async function handleShareLink(targetEx: DrumExercise = exercise, targetTitle: string = exerciseName, targetBpm: number = bpm) {
    try {
      const encoded = encodeRhythmToParam(targetEx, targetTitle, targetBpm)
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
    const next = [entry, ...savedList].slice(0, 30)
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

  async function handleSendToStudent(e: React.FormEvent) {
    e.preventDefault()
    if (!sendTargetExercise || !selectedStudentId) return
    setSendingTask(true)
    try {
      const encoded = encodeRhythmToParam(
        sendTargetExercise,
        sendTargetExercise.title || exerciseName,
        sendTargetExercise.bpm || bpm
      )
      const linkUrl = `https://khora.cl/dashboard/practica?r=${encoded}`
      const description = [
        sendNote.trim() || `Practica este patrón a ${sendTargetExercise.bpm || bpm} BPM.`,
        `Escúchalo y practica en Khora Drum Studio: ${linkUrl}`,
      ].join("\n\n")

      const { error } = await supabase.from("Task").insert({
        student_id: selectedStudentId,
        title: `🥁 Patrón: ${sendTargetExercise.title || exerciseName || "Ejercicio"}`,
        description,
        completed: false,
        progress: 0,
      })

      if (error) throw error
      const stu = students.find((s) => s.id === selectedStudentId)
      toast.success(`Patrón enviado a ${stu?.name || "tu alumno"} en Mis Tareas`)
      setSendModalOpen(false)
      setSendNote("")
    } catch (err: any) {
      toast.error(err?.message || "No se pudo enviar el patrón al alumno.")
    } finally {
      setSendingTask(false)
    }
  }

  return (
    <div className="max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-6 pb-28 space-y-5">
      {/* Selector superior: Drum Studio <-> Drummerlingo */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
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
            <span>Drummerlingo</span>
          </Link>
        </div>

        {/* Badge Gretsch real */}
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-violet-50 border border-violet-200/80 text-[11px] font-bold text-violet-700">
          <Sparkles className="w-3.5 h-3.5" />
          <span>{loadedSamples > 0 ? "Batería Gretsch real" : "Cargando Gretsch…"}</span>
        </div>
      </div>

      {/* Pestañas estilo Patrones: Crear | Guardados | Libros */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="grid grid-cols-3 sm:inline-flex items-center rounded-2xl bg-neutral-900 p-1 text-xs font-bold text-neutral-300">
          {(
            [
              { id: "crear", label: "Crear", icon: Sliders },
              { id: "guardados", label: `Guardados${savedList.length ? ` (${savedList.length})` : ""}`, icon: Bookmark },
              { id: "libros", label: "Libros (4)", icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon
            const active = activeTab === t.id
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl transition-all cursor-pointer ${
                  active
                    ? "bg-white text-neutral-950 shadow-sm"
                    : "text-neutral-300 hover:text-white"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setImportModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200/80 text-xs font-bold text-violet-700 cursor-pointer transition-colors"
          >
            <Crop className="w-3.5 h-3.5" />
            Importar PDF
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Limpiar
          </button>
          <button
            type="button"
            onClick={() => handleShareLink()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-all ${
              copiedLink
                ? "bg-emerald-600 text-white"
                : "bg-neutral-900 hover:bg-neutral-800 text-white"
            }`}
          >
            {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            {copiedLink ? "Copiado" : "Compartir"}
          </button>
          {isTeacher && (
            <button
              type="button"
              onClick={() => {
                setSendTargetExercise({ ...exercise, title: exerciseName || exercise.title, bpm })
                setSendModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-bold cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              Enviar
            </button>
          )}
        </div>
      </div>

      {/* ====================================================================
          CONSOLA DE REPRODUCCIÓN + PARTITURA VIVA (Siempre visible en Crear y Libros)
         ==================================================================== */}
      {activeTab !== "guardados" && (
        <section className="rounded-3xl bg-white border border-neutral-200/90 shadow-sm overflow-hidden">
          {/* 1. Barra de Transporte Dark Studio */}
          <div className="bg-neutral-950 text-white px-4 sm:px-6 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? "Detener" : "Reproducir"}
                className={`w-13 h-13 sm:w-14 sm:h-14 rounded-2xl flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-lg ${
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

              <div className="space-y-1.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">
                    {countInBeat > 0 ? "Cuenta previa" : "Pulso 4/4"}
                  </span>
                  {isPlaying && totalBars === 2 && countInBeat === 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 text-[10px] font-black uppercase">
                      C{playingBar + 1}/2
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map((b) => {
                    const lit = countInBeat > 0 ? countInBeat === b : activeBeat === b
                    return (
                      <span
                        key={b}
                        className={`w-7 h-7 sm:w-8 sm:h-7 rounded-lg text-xs font-black flex items-center justify-center transition-all ${
                          lit
                            ? countInBeat > 0
                              ? "bg-amber-400 text-neutral-950 scale-105"
                              : b === 1
                                ? "bg-violet-500 text-white scale-105"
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

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl bg-neutral-900 border border-neutral-800 p-1">
                <button
                  type="button"
                  onClick={() => handleBpmChange(bpm - 5)}
                  aria-label="Bajar BPM"
                  className="w-8 h-8 rounded-lg hover:bg-neutral-800 flex items-center justify-center text-neutral-300 cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-2.5 text-sm font-black text-white tabular-nums min-w-[74px] text-center">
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

              <div className="inline-flex items-center rounded-xl bg-neutral-900 border border-neutral-800 p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => handleSwitchSubdivision("16th")}
                  className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                    sub === "16th" ? "bg-white text-neutral-950" : "text-neutral-400 hover:text-white"
                  }`}
                >
                  Semicorcheas
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchSubdivision("triplet")}
                  className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                    sub === "triplet" ? "bg-white text-neutral-950" : "text-neutral-400 hover:text-white"
                  }`}
                >
                  Tresillos
                </button>
              </div>

              <div className="inline-flex items-center rounded-xl bg-neutral-900 border border-neutral-800 p-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => handleSwitchBars(1)}
                  className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                    totalBars === 1 ? "bg-white text-neutral-950" : "text-neutral-400 hover:text-white"
                  }`}
                >
                  1 Compás
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchBars(2)}
                  className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
                    totalBars === 2 ? "bg-white text-neutral-950" : "text-neutral-400 hover:text-white"
                  }`}
                >
                  2 Comp.
                </button>
              </div>

              <button
                type="button"
                onClick={() => setCountIn((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  countIn
                    ? "bg-amber-400/15 border-amber-400/40 text-amber-300"
                    : "bg-neutral-900 border-neutral-800 text-neutral-400"
                }`}
              >
                <Timer className="w-3.5 h-3.5" />
                Cuenta
              </button>

              <button
                type="button"
                onClick={handleToggleMetronome}
                className={`px-2.5 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  metronome
                    ? "bg-violet-500/20 border-violet-500/40 text-violet-200"
                    : "bg-neutral-900 border-neutral-800 text-neutral-400"
                }`}
              >
                Click {metronome ? "ON" : "OFF"}
              </button>

              <button
                type="button"
                onClick={() => setTrainerOn((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  trainerOn
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-300"
                    : "bg-neutral-900 border-neutral-800 text-neutral-400"
                }`}
              >
                <TrendingUp className="w-3.5 h-3.5" />
                Acelerar
              </button>
            </div>
          </div>

          {trainerOn && (
            <div className="px-4 sm:px-6 py-3 bg-emerald-950 text-emerald-50 border-b border-emerald-900 flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-black text-emerald-300 uppercase tracking-wider">
                  Acelerador
                </span>
                <select
                  value={trainerStepBpm}
                  onChange={(e) => setTrainerStepBpm(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white"
                >
                  {[2, 5, 10].map((v) => (
                    <option key={v} value={v}>
                      +{v} BPM
                    </option>
                  ))}
                </select>
                <span>cada</span>
                <select
                  value={trainerEveryLoops}
                  onChange={(e) => setTrainerEveryLoops(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white"
                >
                  {[2, 4, 8].map((v) => (
                    <option key={v} value={v}>
                      {v} vueltas
                    </option>
                  ))}
                </select>
                <span>hasta</span>
                <select
                  value={trainerTargetBpm}
                  onChange={(e) => setTrainerTargetBpm(Number(e.target.value))}
                  className="bg-emerald-900 border border-emerald-700 rounded-lg px-2 py-1 font-bold text-white"
                >
                  {[90, 100, 110, 120, 130, 140, 160].map((v) => (
                    <option key={v} value={v}>
                      {v} BPM
                    </option>
                  ))}
                </select>
              </div>
              <div className="font-bold text-emerald-300">
                {bpm >= trainerTargetBpm
                  ? `Meta alcanzada (${trainerTargetBpm} BPM)`
                  : isPlaying
                    ? `Vuelta ${loopCount + 1}/${trainerEveryLoops} · Próximo: ${Math.min(
                        trainerTargetBpm,
                        bpm + trainerStepBpm
                      )} BPM`
                    : `${bpm} → ${trainerTargetBpm} BPM`}
              </div>
            </div>
          )}

          {/* 2. Partitura Musical en Vivo */}
          <DrumStaffNotation
            exercise={exercise}
            activeStep={activeStep}
            countInBeat={countInBeat}
            mutedPieces={mutedPieces}
            editingBar={editingBar}
            onSelectBar={(b) => setEditingBar(b)}
          />

          {/* 3. VISTA TAB "LIBROS" (Pre-cargados: Clases 1, 6y7, 8y9 y 10y11) */}
          {activeTab === "libros" ? (
            <div className="p-4 sm:p-6 bg-neutral-50/70 space-y-5">
              {/* Tarjetas de las 4 guías/libros pre-cargados */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {CLASS_DRUM_BOOKS.map((book) => {
                  const active = book.id === selectedBook.id
                  return (
                    <button
                      key={book.id}
                      type="button"
                      onClick={() => {
                        setSelectedBookId(book.id)
                        handleLoadBookExercise(book, book.exercises[0], false)
                      }}
                      className={`p-4 rounded-2xl border-2 text-left transition-all cursor-pointer ${
                        active
                          ? "bg-neutral-950 text-white border-neutral-950 shadow-md"
                          : "bg-white text-neutral-900 border-neutral-200 hover:border-violet-400"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span
                          className={`text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full ${
                            active
                              ? "bg-violet-500 text-white"
                              : "bg-violet-50 text-violet-700"
                          }`}
                        >
                          {book.level}
                        </span>
                        <span className={`text-[11px] font-bold ${active ? "text-neutral-300" : "text-neutral-400"}`}>
                          {book.exercises.length} ej.
                        </span>
                      </div>
                      <h3 className="text-sm font-black leading-tight">{book.title}</h3>
                      <p className={`text-[11px] mt-1 line-clamp-2 ${active ? "text-neutral-300" : "text-neutral-500"}`}>
                        {book.subtitle}
                      </p>
                    </button>
                  )
                })}
              </div>

              {/* Detalle del libro activo: Tempo + Notas + Botón "Ver en el libro" + Selector [1][2][3]... */}
              <div className="rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-base sm:text-lg font-black text-neutral-950">
                      {selectedBook.title}
                    </h2>
                    <p className="text-xs text-neutral-500">
                      Tempo recomendado: <strong className="text-neutral-800">{selectedBook.tempoRange}</strong> · {selectedBook.exercises.length} ejercicios pre-cargados
                    </p>
                    <p className="text-xs text-neutral-600 max-w-2xl leading-relaxed">
                      {selectedBook.notes}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setBookViewerTarget(selectedBook)
                      setBookViewerOpen(true)
                    }}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 text-white text-xs font-black cursor-pointer shrink-0"
                  >
                    <BookOpen className="w-4 h-4" />
                    Ver en el libro
                  </button>
                </div>

                {/* Selector rápido de ejercicios [1] [2] [3]... */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Elige un ejercicio para cargarlo arriba:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedBook.exercises.map((ex) => {
                      const isCurrent = exercise.id === ex.id
                      return (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => handleLoadBookExercise(selectedBook, ex, false)}
                          className={`min-w-[42px] h-10 px-2.5 rounded-xl text-xs font-black border transition-all cursor-pointer ${
                            isCurrent
                              ? "bg-violet-600 text-white border-violet-600 shadow-sm"
                              : "bg-neutral-50 hover:bg-violet-50 text-neutral-800 border-neutral-200"
                          }`}
                          title={ex.title}
                        >
                          {ex.number}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                  <span className="text-xs font-bold text-neutral-800 truncate">
                    Activo: {exerciseName}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveTab("crear")}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-bold cursor-pointer"
                  >
                    Editar en la grilla →
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* 4. VISTA TAB "CREAR": Grilla 2x2 Mobile-First + Pincel de 3 dinámicas */
            <>
              {/* Barra de Dinámica (Suave / Medio / Fuerte) + Compás */}
              <div className="px-4 sm:px-6 py-3 bg-white border-b border-neutral-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Dinámica:
                  </span>
                  <div className="inline-flex items-center rounded-xl bg-neutral-100 p-1 gap-1">
                    {(
                      [
                        { val: 1, label: "Suave", dot: "w-2 h-2 bg-violet-400" },
                        { val: 2, label: "Medio", dot: "w-3 h-3 bg-violet-600" },
                        { val: 3, label: "Fuerte", dot: "w-4 h-4 bg-neutral-950" },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.val}
                        type="button"
                        onClick={() => setBrushDynamic(d.val)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          brushDynamic === d.val
                            ? "bg-white text-neutral-950 shadow-xs"
                            : "text-neutral-500 hover:text-neutral-900"
                        }`}
                      >
                        <span className={`rounded-full inline-block ${d.dot}`} />
                        <span>{d.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {totalBars === 2 && (
                    <>
                      <div className="inline-flex items-center rounded-xl bg-neutral-100 p-1 text-xs font-bold">
                        {([0, 1] as const).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setEditingBar(b)}
                            className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                              editingBar === b
                                ? "bg-neutral-900 text-white"
                                : "text-neutral-600"
                            }`}
                          >
                            C{b + 1}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyBar1ToBar2}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copiar C1→C2
                      </button>
                    </>
                  )}
                  {mutedPieces.size > 0 && (
                    <button
                      type="button"
                      onClick={() => setMutedPieces(new Set())}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700 cursor-pointer"
                    >
                      <VolumeX className="w-3.5 h-3.5" />
                      Activar ({mutedPieces.size})
                    </button>
                  )}
                </div>
              </div>

              {/* Grilla 2x2 en Mobile (cero scroll lateral) y 4 en fila en Desktop */}
              <div className="p-3 sm:p-6 bg-neutral-50/60 space-y-2.5">
                {LAB_PIECES.map((piece) => {
                  const row = exercise.steps[piece.key] || []
                  const isMuted = mutedPieces.has(piece.key)
                  return (
                    <div
                      key={piece.key}
                      className={`rounded-2xl bg-white border border-neutral-200/80 p-2.5 sm:p-3 transition-opacity ${
                        isMuted ? "opacity-50" : "opacity-100"
                      }`}
                    >
                      <div className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3">
                        <div className="flex items-center justify-between md:w-32 shrink-0 gap-2">
                          <button
                            type="button"
                            onClick={() => drumAudioEngine.triggerPiece(piece.key)}
                            className="inline-flex items-center gap-1.5 text-left text-xs sm:text-sm font-bold text-neutral-800 hover:text-violet-700 cursor-pointer truncate"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-neutral-300 shrink-0" />
                            <span className="truncate">{piece.label}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleMute(piece.key)}
                            className={`w-6 h-6 rounded-md text-[10px] font-black flex items-center justify-center shrink-0 cursor-pointer ${
                              isMuted
                                ? "bg-rose-500 text-white"
                                : "bg-neutral-200/70 text-neutral-500 hover:text-neutral-900"
                            }`}
                          >
                            M
                          </button>
                        </div>

                        {/* 2x2 en móvil, 4 columnas en desktop */}
                        <div className="flex-1 grid grid-cols-2 lg:grid-cols-4 gap-2">
                          {beatGroups.map((g) => (
                            <div
                              key={g.beat}
                              className="bg-neutral-50 rounded-xl p-1.5 border border-neutral-200/60"
                            >
                              <div className="flex items-center justify-between px-1 mb-1">
                                <span className="text-[9px] font-black text-neutral-400">
                                  T{g.beat}
                                </span>
                                <div className="flex-1 grid grid-cols-4 text-center">
                                  {g.labels.map((lbl, idx) => (
                                    <span
                                      key={idx}
                                      className={`text-[9px] font-mono ${
                                        idx === 0 ? "font-black text-neutral-700" : "text-neutral-400"
                                      }`}
                                    >
                                      {lbl}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div
                                className={`grid gap-1 ${
                                  sub === "triplet" ? "grid-cols-3" : "grid-cols-4"
                                }`}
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
                                      className={`h-9 sm:h-8 rounded-lg flex items-center justify-center transition-all cursor-pointer ${
                                        isNow && val > 0
                                          ? "bg-violet-600 text-white scale-105 shadow"
                                          : isNow
                                            ? "bg-violet-100"
                                            : val > 0
                                              ? "bg-neutral-100 hover:bg-violet-100"
                                              : "bg-white hover:bg-violet-50 border border-neutral-200/70"
                                      }`}
                                    >
                                      {val > 0 ? (
                                        <span
                                          className={`rounded-full inline-block ${
                                            isNow
                                              ? "bg-white"
                                              : val >= 3
                                                ? "bg-neutral-950"
                                                : val === 2
                                                  ? "bg-violet-600"
                                                  : "bg-violet-400"
                                          } ${
                                            val >= 3
                                              ? "w-4 h-4"
                                              : val === 2
                                                ? "w-3 h-3"
                                                : "w-2 h-2"
                                          }`}
                                        />
                                      ) : (
                                        <span className="w-1 h-1 rounded-full bg-neutral-200" />
                                      )}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )
                })}

                {/* Fila interactiva de Manos (R / L) */}
                <div className="rounded-2xl bg-white border border-neutral-200/80 p-2.5 sm:p-3">
                  <div className="flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3">
                    <span className="md:w-32 shrink-0 text-xs font-bold text-neutral-500">
                      Manos (R / L)
                    </span>
                    <div className="flex-1 grid grid-cols-2 lg:grid-cols-4 gap-2">
                      {beatGroups.map((g) => (
                        <div
                          key={g.beat}
                          className={`grid gap-1 px-1.5 ${
                            sub === "triplet" ? "grid-cols-3" : "grid-cols-4"
                          }`}
                        >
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
                                      ? "bg-neutral-200 text-neutral-900"
                                      : hand === "L"
                                        ? "bg-violet-100 text-violet-800"
                                        : "bg-neutral-50 text-neutral-300"
                                }`}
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
              </div>

              {/* Barra inferior: Guardar */}
              <form
                onSubmit={handleSaveLocal}
                className="px-4 sm:px-6 py-4 bg-white border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <span className="text-xs text-neutral-500">
                  Tip: toca el nombre de una pieza para escucharla o presiona <strong>M</strong> para silenciarla.
                </span>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  <input
                    type="text"
                    value={exerciseName}
                    onChange={(e) => setExerciseName(e.target.value)}
                    placeholder="Nombre del ejercicio"
                    className="flex-1 sm:w-60 px-3.5 py-2 rounded-xl border border-neutral-200 text-sm sm:text-xs font-semibold text-neutral-900 focus:outline-none focus:border-violet-500"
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
            </>
          )}
        </section>
      )}

      {/* ====================================================================
          VISTA TAB "GUARDADOS"
         ==================================================================== */}
      {activeTab === "guardados" && (
        <section className="space-y-3">
          {savedList.length === 0 ? (
            <div className="rounded-3xl bg-white border border-neutral-200 p-10 text-center space-y-2">
              <Bookmark className="w-7 h-7 text-neutral-300 mx-auto" />
              <h3 className="text-sm font-black text-neutral-900">Aún no tienes patrones guardados</h3>
              <p className="text-xs text-neutral-500">
                Arma un ritmo en <strong>Crear</strong> o carga uno desde <strong>Libros</strong> y dale a <strong>Guardar</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {savedList.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-white border border-neutral-200 p-4 flex flex-col justify-between gap-3 hover:border-violet-300 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const norm = normalizeExercise(item)
                      setExercise(norm)
                      setExerciseName(norm.title)
                      setBpm(norm.bpm || 76)
                      bpmRef.current = norm.bpm || 76
                      setEditingBar(0)
                      drumAudioEngine.setBpm(norm.bpm || 76)
                      drumAudioEngine.setExercise(norm)
                      setActiveTab("crear")
                      toast.success(`Cargado "${norm.title}"`)
                    }}
                    className="text-left min-w-0 cursor-pointer"
                  >
                    <p className="text-sm font-black text-neutral-900 truncate">{item.title}</p>
                    <p className="text-xs text-neutral-500 mt-0.5">
                      {item.bpm || 76} BPM ·{" "}
                      {item.subdivision === "triplet" ? "Tresillos" : "Semicorcheas"}
                    </p>
                  </button>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-100">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleShareLink(item, item.title, item.bpm || 76)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        Link
                      </button>
                      {isTeacher && (
                        <button
                          type="button"
                          onClick={() => {
                            setSendTargetExercise(item)
                            setSendModalOpen(true)
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-xs font-bold text-violet-700 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          Enviar
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteSaved(item.id)}
                      aria-label="Eliminar ritmo guardado"
                      className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* ====================================================================
          MODAL "VER EN EL LIBRO" (PDF / Imagen original + Barra Play fija)
         ==================================================================== */}
      {/* Modal: Importar / Recortar desde PDF o Imagen (5 vectores + Gemini) */}
      {importModalOpen && (
        <div
          className="fixed inset-0 z-[110] bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
          onClick={() => {
            if (importSource?.isObjectUrl) URL.revokeObjectURL(importSource.url)
            setImportSource(null)
            setImportModalOpen(false)
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-neutral-200 rounded-[28px] shadow-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-neutral-100 bg-neutral-50/70 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <span className="text-[10px] font-black uppercase tracking-widest text-violet-600">
                  Escáner híbrido · 5 vectores + Gemini
                </span>
                <h3 className="text-sm sm:text-base font-black text-neutral-950 truncate">
                  {importSource ? importSource.title : "Recortar ejercicio desde PDF o Imagen"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (importSource?.isObjectUrl) URL.revokeObjectURL(importSource.url)
                  setImportSource(null)
                  setImportModalOpen(false)
                }}
                className="w-9 h-9 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-neutral-500 hover:text-neutral-950 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {!importSource ? (
                <>
                  <div className="rounded-2xl border-2 border-dashed border-violet-200 bg-violet-50/50 p-6 text-center space-y-3">
                    <div className="w-11 h-11 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
                      <Crop className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-neutral-900">
                        Sube cualquier PDF o imagen de partitura
                      </p>
                      <p className="text-xs font-medium text-neutral-500 max-w-md mx-auto">
                        Arrastra un recuadro sobre el ejercicio que quieras escuchar. El escáner trazará los vectores y lo cargará en tu grilla <strong>Crear</strong>.
                      </p>
                    </div>
                    <input
                      ref={importFileInputRef}
                      type="file"
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0]
                        if (!file) return
                        const url = URL.createObjectURL(file)
                        const isImage = file.type.startsWith("image/")
                        setImportSource({ url, isImage, title: file.name, isObjectUrl: true })
                        e.target.value = ""
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => importFileInputRef.current?.click()}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer transition-colors"
                    >
                      Elegir PDF o imagen
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-[11px] font-black uppercase tracking-wider text-neutral-400">
                      O recorta directo desde tus Libros cargados
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {CLASS_DRUM_BOOKS.map((book) => (
                        <button
                          key={book.id}
                          type="button"
                          onClick={() =>
                            setImportSource({
                              url: book.sourceUrl,
                              isImage: book.sourceType === "image",
                              title: book.title,
                              isObjectUrl: false,
                            })
                          }
                          className="text-left p-3.5 rounded-2xl border border-neutral-200 hover:border-violet-300 hover:bg-violet-50/40 transition-all cursor-pointer"
                        >
                          <p className="text-xs font-black text-neutral-900">{book.title}</p>
                          <p className="text-[11px] text-neutral-500 font-medium mt-0.5 truncate">
                            {book.subtitle}
                          </p>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : (
                <div className="space-y-4">
                  <button
                    type="button"
                    onClick={() => {
                      if (importSource.isObjectUrl) URL.revokeObjectURL(importSource.url)
                      setImportSource(null)
                    }}
                    className="text-xs font-bold text-neutral-500 hover:text-neutral-900 cursor-pointer"
                  >
                    ← Elegir otra partitura
                  </button>
                  <DrumExercisePlayer
                    key={importSource.url}
                    exercises={[]}
                    editable={false}
                    pdfUrl={importSource.url}
                    isImage={importSource.isImage}
                    onCacheSingleExercise={async (parsedEx) => {
                      const nextSteps = { ...(parsedEx.steps || {}) }
                      setExercise({
                        ...createEmptyExercise("16th", 1, Number(parsedEx.bpm) || 80),
                        ...parsedEx,
                        steps: nextSteps,
                        subdivision: "16th",
                      })
                      setExerciseName(parsedEx.title || `Ejercicio ${parsedEx.number}`)
                      setBpm(Number(parsedEx.bpm) || 80)
                      setEditingBar(0)
                      setActiveTab("crear")
                      if (importSource.isObjectUrl) URL.revokeObjectURL(importSource.url)
                      setImportSource(null)
                      setImportModalOpen(false)
                      toast.success("Ejercicio cargado en Crear listo para reproducir y editar")
                      return [parsedEx]
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {bookViewerOpen && bookViewerTarget && (
        <div
          className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
          onClick={() => setBookViewerOpen(false)}
        >
          <div
            className="w-full max-w-4xl h-[92vh] rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 bg-neutral-950 text-white flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs sm:text-sm font-black truncate">{bookViewerTarget.title}</p>
                <p className="text-[10px] text-neutral-400">
                  Tempo del libro: {bookViewerTarget.tempoRange}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <a
                  href={bookViewerTarget.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-[11px] font-bold"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Abrir aparte
                </a>
                <button
                  type="button"
                  onClick={() => setBookViewerOpen(false)}
                  className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 bg-neutral-100 overflow-auto">
              {bookViewerTarget.sourceType === "image" ? (
                <img
                  src={bookViewerTarget.sourceUrl}
                  alt={bookViewerTarget.title}
                  className="w-full h-auto max-w-3xl mx-auto block"
                />
              ) : (
                <iframe
                  src={`${bookViewerTarget.sourceUrl}#view=FitH`}
                  className="w-full h-full border-0"
                  title={bookViewerTarget.title}
                />
              )}
            </div>

            {/* Barra inferior fija para escuchar cualquier ejercicio sin salir de la partitura */}
            <div className="px-4 py-3 bg-white border-t border-neutral-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleTogglePlay}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black cursor-pointer ${
                  isPlaying
                    ? "bg-rose-500 text-white"
                    : "bg-violet-600 text-white"
                }`}
              >
                {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
                <span>{isPlaying ? "Detener" : `Escuchar Ej. ${exercise.number} (${bpm} BPM)`}</span>
              </button>

              <div className="flex items-center gap-1 overflow-x-auto max-w-[55%]">
                {bookViewerTarget.exercises.map((ex) => (
                  <button
                    key={ex.id}
                    type="button"
                    onClick={() => handleLoadBookExercise(bookViewerTarget, ex, false)}
                    className={`min-w-[34px] h-9 rounded-lg text-xs font-black shrink-0 cursor-pointer ${
                      exercise.id === ex.id
                        ? "bg-neutral-950 text-white"
                        : "bg-neutral-100 text-neutral-700 hover:bg-violet-100"
                    }`}
                  >
                    {ex.number}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================
          MODAL "ENVIAR A ALUMNO" (crea tarea real en Supabase Mis Tareas)
         ==================================================================== */}
      {sendModalOpen && sendTargetExercise && (
        <div
          className="fixed inset-0 z-[100] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setSendModalOpen(false)}
        >
          <form
            onSubmit={handleSendToStudent}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-white border border-neutral-200 shadow-2xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-neutral-900">Enviar patrón a un alumno</h3>
              <button
                type="button"
                onClick={() => setSendModalOpen(false)}
                className="p-1.5 rounded-lg bg-neutral-100 text-neutral-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-violet-50 border border-violet-200 p-3 text-xs text-violet-900 font-semibold">
              {sendTargetExercise.title || exerciseName} · {sendTargetExercise.bpm || bpm} BPM
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-neutral-600">Alumno</label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                required
                className="w-full px-3 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold text-neutral-900"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-neutral-600">Indicación (opcional)</label>
              <textarea
                value={sendNote}
                onChange={(e) => setSendNote(e.target.value)}
                rows={2}
                placeholder="Ej: Practícalo a 70 BPM contando en voz alta y luego súbelo a 85."
                className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-medium text-neutral-900"
              />
            </div>

            <button
              type="submit"
              disabled={sendingTask || !selectedStudentId}
              className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-xs font-black uppercase cursor-pointer"
            >
              {sendingTask ? "Enviando…" : "Enviar a Mis Tareas del alumno"}
            </button>
          </form>
        </div>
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
