"use client"

import React, { useEffect, useState } from "react"
import {
  drumAudioEngine,
  DRUM_PIECES_META,
  type DrumExercise,
  type DrumPiece,
} from "@/lib/drumAudioEngine"
import {
  Play,
  Square,
  Plus,
  Minus,
  RotateCcw,
  Bookmark,
  Trash2,
  Volume2,
} from "lucide-react"
import { toast } from "sonner"

const STORAGE_SAVED_KEY = "khora_practica_ritmos_v1"

const BEAT_GROUPS = [
  { beat: 1, indices: [0, 1, 2, 3], labels: ["1", "e", "&", "a"] },
  { beat: 2, indices: [4, 5, 6, 7], labels: ["2", "e", "&", "a"] },
  { beat: 3, indices: [8, 9, 10, 11], labels: ["3", "e", "&", "a"] },
  { beat: 4, indices: [12, 13, 14, 15], labels: ["4", "e", "&", "a"] },
]

// Piezas principales del kit real Gretsch (sin hihat_open vacío para mantener la grilla limpia)
const LAB_PIECES = DRUM_PIECES_META.filter((p) => p.key !== "hihat_open")

const PRESETS: Record<string, { label: string; exercise: DrumExercise }> = {
  groove: {
    label: "Groove básico",
    exercise: {
      id: "preset-groove",
      number: 1,
      title: "Groove básico en corcheas",
      bpm: 80,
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
  fill_toms: {
    label: "Fill en Toms",
    exercise: {
      id: "preset-fill-toms",
      number: 7,
      title: "Groove + Fill en Tom y Caja",
      bpm: 80,
      steps: {
        crash: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        hihat_closed: [0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0],
        tom1: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 0],
        snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1],
        kick: [2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 0, 0],
      },
      sticking: ["", "", "", "", "", "", "", "", "", "", "", "", "R", "L", "R", "L"],
    },
  },
}

function createEmptyExercise(): DrumExercise {
  return {
    id: `custom-${Date.now()}`,
    number: 1,
    title: "",
    bpm: 80,
    steps: {},
    sticking: Array(16).fill(""),
  }
}

export default function PracticaPage() {
  const [exercise, setExercise] = useState<DrumExercise>(PRESETS.groove.exercise)
  const [exerciseName, setExerciseName] = useState("Groove básico en corcheas")
  const [bpm, setBpm] = useState(80)
  const [metronome, setMetronome] = useState(true)
  const [isPlaying, setIsPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [loadedSamples, setLoadedSamples] = useState(0)
  const [savedList, setSavedList] = useState<DrumExercise[]>([])

  useEffect(() => {
    drumAudioEngine.loadRealSamples().then((c) => setLoadedSamples(c)).catch(() => {})
    try {
      const raw = JSON.parse(window.localStorage.getItem(STORAGE_SAVED_KEY) || "[]")
      if (Array.isArray(raw)) setSavedList(raw)
    } catch {
      // ignore
    }
    return () => {
      drumAudioEngine.stop()
    }
  }, [])

  useEffect(() => {
    drumAudioEngine.setExercise(exercise)
  }, [exercise])

  const activeBeat = activeStep >= 0 ? Math.floor(activeStep / 4) + 1 : 0

  function handleTogglePlay() {
    if (isPlaying) {
      drumAudioEngine.stop()
      setIsPlaying(false)
      setActiveStep(-1)
    } else {
      drumAudioEngine.loadRealSamples().then((c) => setLoadedSamples(c)).catch(() => {})
      setIsPlaying(true)
      drumAudioEngine.start(exercise, bpm, metronome, (step) => setActiveStep(step))
    }
  }

  function handleBpmChange(next: number) {
    const clamped = Math.max(45, Math.min(160, Math.round(next)))
    setBpm(clamped)
    drumAudioEngine.setBpm(clamped)
    setExercise((prev) => ({ ...prev, bpm: clamped }))
  }

  function handleToggleMetronome() {
    const next = !metronome
    setMetronome(next)
    drumAudioEngine.setMetronome(next)
  }

  function handleCellClick(piece: DrumPiece, stepIdx: number) {
    const existingRow = exercise.steps[piece] || Array(16).fill(0)
    const currVal = existingRow[stepIdx] || 0
    // Ciclo: 0 (vacío) -> 2 (golpe fuerte) -> 1 (suave / ghost) -> 0
    const nextVal = currVal === 0 ? 2 : currVal === 2 ? 1 : 0
    const nextRow = [...existingRow]
    while (nextRow.length < 16) nextRow.push(0)
    nextRow[stepIdx] = nextVal

    const updated: DrumExercise = {
      ...exercise,
      steps: { ...exercise.steps, [piece]: nextRow },
    }
    setExercise(updated)
    drumAudioEngine.setExercise(updated)
    if (nextVal > 0) {
      drumAudioEngine.triggerPiece(piece, undefined, nextVal >= 2 ? 1.0 : 0.6)
    }
  }

  function handleStickingClick(stepIdx: number) {
    const curr = exercise.sticking || Array(16).fill("")
    const next = [...curr]
    while (next.length < 16) next.push("")
    const val = next[stepIdx]
    next[stepIdx] = val === "" ? "R" : val === "R" ? "L" : ""
    setExercise((prev) => ({ ...prev, sticking: next }))
  }

  function handleLoadPreset(key: keyof typeof PRESETS) {
    const p = PRESETS[key].exercise
    const cloned: DrumExercise = {
      ...p,
      steps: Object.fromEntries(
        Object.entries(p.steps).map(([k, v]) => [k, v ? [...v] : []])
      ),
      sticking: p.sticking ? [...p.sticking] : Array(16).fill(""),
    }
    setExercise(cloned)
    setExerciseName(cloned.title)
    setBpm(cloned.bpm || 80)
    drumAudioEngine.setBpm(cloned.bpm || 80)
    drumAudioEngine.setExercise(cloned)
  }

  function handleClear() {
    const empty = createEmptyExercise()
    setExercise({ ...empty, bpm })
    setExerciseName("")
    drumAudioEngine.setExercise({ ...empty, bpm })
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
    const next = [entry, ...savedList].slice(0, 20)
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
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Encabezado limpio */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-violet-700">
            <Volume2 className="w-4 h-4" />
            <span>
              Laboratorio de práctica{loadedSamples > 0 ? " · Batería Gretsch real" : ""}
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-900">
            Escribe tu ejercicio y escúchalo
          </h1>
          <p className="text-sm text-neutral-500 max-w-2xl">
            Si tienes dudas de cómo suena un ritmo o fill de tu partitura, escríbelo abajo tiempo
            por tiempo y dale Play. Haz 1 clic para golpe fuerte, 2 clics para suave y 3 para borrar.
          </p>
        </div>

        {/* Plantillas rápidas */}
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(PRESETS) as Array<keyof typeof PRESETS>).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => handleLoadPreset(key)}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-neutral-100 border border-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer transition-colors"
            >
              {PRESETS[key].label}
            </button>
          ))}
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-600 cursor-pointer transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Limpiar
          </button>
        </div>
      </header>

      {/* Panel principal del reproductor + grilla */}
      <section className="rounded-3xl bg-white border border-neutral-200/90 shadow-sm overflow-hidden">
        {/* Barra de transporte (Play + Pulso + Tempo + Click) */}
        <div className="p-4 sm:p-6 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? "Detener" : "Reproducir"}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-md ${
                isPlaying
                  ? "bg-neutral-900 text-white hover:bg-neutral-800"
                  : "bg-violet-600 text-white hover:bg-violet-700"
              }`}
            >
              {isPlaying ? (
                <Square className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>

            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Pulso (4/4)
              </p>
              <div className="flex items-center gap-2">
                {[1, 2, 3, 4].map((b) => {
                  const lit = activeBeat === b
                  return (
                    <span
                      key={b}
                      className={`w-8 h-7 rounded-lg text-xs font-black flex items-center justify-center transition-all ${
                        lit
                          ? b === 1
                            ? "bg-violet-600 text-white scale-105 shadow-sm"
                            : "bg-neutral-900 text-white scale-105"
                          : "bg-neutral-100 text-neutral-400"
                      }`}
                    >
                      {b}
                    </span>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center rounded-xl border border-neutral-200 bg-neutral-50 p-1">
              <button
                type="button"
                onClick={() => handleBpmChange(bpm - 5)}
                aria-label="Bajar BPM"
                className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-neutral-600 cursor-pointer"
              >
                <Minus className="w-4 h-4" />
              </button>
              <span className="px-3 text-sm font-black text-neutral-900 tabular-nums min-w-[78px] text-center">
                {bpm} BPM
              </span>
              <button
                type="button"
                onClick={() => handleBpmChange(bpm + 5)}
                aria-label="Subir BPM"
                className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-neutral-600 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>

            <div className="hidden sm:inline-flex items-center gap-1">
              {[60, 80, 100, 120].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handleBpmChange(preset)}
                  className={`px-2.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                    bpm === preset
                      ? "bg-violet-100 text-violet-800"
                      : "text-neutral-500 hover:bg-neutral-100"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleToggleMetronome}
              className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                metronome
                  ? "bg-violet-50 border-violet-200 text-violet-700"
                  : "bg-white border-neutral-200 text-neutral-500"
              }`}
            >
              Metrónomo {metronome ? "ON" : "OFF"}
            </button>
          </div>
        </div>

        {/* Grilla manual espaciosa agrupada en 4 tiempos */}
        <div className="p-4 sm:p-6 bg-neutral-50/60 overflow-x-auto">
          <div className="min-w-[640px] space-y-2.5">
            {/* Cabecera de los 4 tiempos */}
            <div className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] gap-3 text-center">
              <span className="text-left text-[11px] font-bold uppercase tracking-wider text-neutral-400 self-end pb-1">
                Pieza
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
              return (
                <div
                  key={piece.key}
                  className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] gap-3 items-center"
                >
                  <button
                    type="button"
                    onClick={() => drumAudioEngine.triggerPiece(piece.key)}
                    className="text-left text-xs sm:text-sm font-bold text-neutral-700 hover:text-violet-700 transition-colors truncate cursor-pointer"
                    title={`Escuchar ${piece.label}`}
                  >
                    {piece.label}
                  </button>

                  {BEAT_GROUPS.map((g) => (
                    <div
                      key={g.beat}
                      className="grid grid-cols-4 gap-1.5 bg-white p-1.5 rounded-xl border border-neutral-200/80 shadow-[0_1px_2px_rgba(0,0,0,0.02)]"
                    >
                      {g.indices.map((stepIdx) => {
                        const val = row[stepIdx] || 0
                        const isNow = activeStep === stepIdx
                        return (
                          <button
                            key={stepIdx}
                            type="button"
                            onClick={() => handleCellClick(piece.key, stepIdx)}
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
            <div className="grid grid-cols-[96px_repeat(4,minmax(0,1fr))] gap-3 items-center pt-2 border-t border-neutral-200/70">
              <span className="text-xs font-bold text-neutral-500">Manos (R/L)</span>
              {BEAT_GROUPS.map((g) => (
                <div key={g.beat} className="grid grid-cols-4 gap-1.5 px-1.5">
                  {g.indices.map((stepIdx) => {
                    const hand = exercise.sticking?.[stepIdx] || ""
                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        onClick={() => handleStickingClick(stepIdx)}
                        className={`h-7 rounded-lg text-xs font-mono font-black transition-colors cursor-pointer ${
                          activeStep === stepIdx && hand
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
              <span className="w-3.5 h-3.5 rounded bg-violet-100 border border-violet-300 inline-block" /> Suave / ghost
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
                    setExercise(item)
                    setExerciseName(item.title)
                    setBpm(item.bpm || 80)
                    drumAudioEngine.setBpm(item.bpm || 80)
                    drumAudioEngine.setExercise(item)
                    toast.success(`Cargado "${item.title}"`)
                  }}
                  className="text-left min-w-0 flex-1 cursor-pointer"
                >
                  <p className="text-sm font-bold text-neutral-900 truncate">{item.title}</p>
                  <p className="text-xs text-neutral-500">{item.bpm || 80} BPM</p>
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
