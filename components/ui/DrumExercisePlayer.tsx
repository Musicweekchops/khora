"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  drumAudioEngine,
  DRUM_PIECES_META,
  type DrumExercise,
  type DrumPiece,
} from "@/lib/drumAudioEngine"
import {
  Play,
  Square,
  Sparkles,
  Plus,
  Trash2,
  Save,
  Volume2,
  Loader2,
  Upload,
} from "lucide-react"
import { toast } from "sonner"

interface DrumExercisePlayerProps {
  exercises: DrumExercise[]
  editable?: boolean
  pdfUrl?: string | null
  onSaveExercises?: (next: DrumExercise[]) => Promise<void> | void
}

function createBlankExercise(nextNumber: number): DrumExercise {
  return {
    id: `ex-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    number: nextNumber,
    title: `Ejercicio ${nextNumber}`,
    bpm: 80,
    steps: {
      hihat_closed: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
      snare: [0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0],
      kick: [2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0],
    },
    sticking: Array(16).fill(""),
  }
}

export default function DrumExercisePlayer({
  exercises: initialExercises,
  editable = false,
  pdfUrl = null,
  onSaveExercises,
}: DrumExercisePlayerProps) {
  const [exercises, setExercises] = useState<DrumExercise[]>(initialExercises || [])
  const [selectedId, setSelectedId] = useState<string>(initialExercises?.[0]?.id || "")
  const [isPlaying, setIsPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [bpm, setBpm] = useState<number>(initialExercises?.[0]?.bpm || 80)
  const [metronome, setMetronome] = useState(true)
  const [loadedSamples, setLoadedSamples] = useState(0)
  const [saving, setSaving] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [dirty, setDirty] = useState(false)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    setExercises(initialExercises || [])
    if (initialExercises?.[0]?.id) {
      setSelectedId((prev) =>
        initialExercises.some((e) => e.id === prev) ? prev : initialExercises[0].id
      )
    }
  }, [initialExercises])

  useEffect(() => {
    drumAudioEngine.loadRealSamples().then((count) => setLoadedSamples(count)).catch(() => {})
    return () => {
      drumAudioEngine.stop()
    }
  }, [])

  const currentExercise = useMemo(
    () => exercises.find((e) => e.id === selectedId) || exercises[0] || null,
    [exercises, selectedId]
  )

  useEffect(() => {
    if (currentExercise) {
      setBpm(currentExercise.bpm || 80)
      drumAudioEngine.setExercise(currentExercise)
    }
  }, [currentExercise])

  const visiblePieces = useMemo(() => {
    if (editable) return DRUM_PIECES_META
    if (!currentExercise) return DRUM_PIECES_META.slice(0, 5)
    const active = DRUM_PIECES_META.filter((p) =>
      (currentExercise.steps?.[p.key] || []).some((v) => v > 0)
    )
    return active.length > 0 ? active : DRUM_PIECES_META.slice(0, 5)
  }, [editable, currentExercise])

  function handleTogglePlay() {
    if (!currentExercise) return
    if (isPlaying) {
      drumAudioEngine.stop()
      setIsPlaying(false)
      setActiveStep(-1)
    } else {
      drumAudioEngine.loadRealSamples().then((c) => setLoadedSamples(c)).catch(() => {})
      setIsPlaying(true)
      drumAudioEngine.start(currentExercise, bpm, metronome, (step) => {
        setActiveStep(step)
      })
    }
  }

  function handleBpmChange(next: number) {
    setBpm(next)
    drumAudioEngine.setBpm(next)
    if (editable && currentExercise) {
      setExercises((prev) =>
        prev.map((ex) => (ex.id === currentExercise.id ? { ...ex, bpm: next } : ex))
      )
      setDirty(true)
    }
  }

  function handleToggleMetronome() {
    const next = !metronome
    setMetronome(next)
    drumAudioEngine.setMetronome(next)
  }

  function handleCellClick(piece: DrumPiece, stepIdx: number) {
    if (!editable || !currentExercise) return
    const existingRow = currentExercise.steps[piece] || Array(16).fill(0)
    const currVal = existingRow[stepIdx] || 0
    // Ciclo: 0 (silencio) -> 2 (acento/fuerte) -> 1 (suave/ghost) -> 0
    const nextVal = currVal === 0 ? 2 : currVal === 2 ? 1 : 0
    const nextRow = [...existingRow]
    while (nextRow.length < 16) nextRow.push(0)
    nextRow[stepIdx] = nextVal

    const updatedEx: DrumExercise = {
      ...currentExercise,
      steps: {
        ...currentExercise.steps,
        [piece]: nextRow,
      },
    }

    setExercises((prev) => prev.map((ex) => (ex.id === currentExercise.id ? updatedEx : ex)))
    drumAudioEngine.setExercise(updatedEx)
    setDirty(true)
    if (nextVal > 0) {
      drumAudioEngine.triggerPiece(piece, undefined, nextVal >= 2 ? 1.0 : 0.65)
    }
  }

  function handleAddExercise() {
    const nextNum =
      exercises.length > 0 ? Math.max(...exercises.map((e) => e.number || 0)) + 1 : 1
    const created = createBlankExercise(nextNum)
    setExercises((prev) => [...prev, created])
    setSelectedId(created.id)
    setDirty(true)
  }

  function handleDeleteExercise(id: string) {
    if (isPlaying) {
      drumAudioEngine.stop()
      setIsPlaying(false)
    }
    const next = exercises.filter((e) => e.id !== id)
    setExercises(next)
    setSelectedId(next[0]?.id || "")
    setDirty(true)
  }

  async function handleSave() {
    if (!onSaveExercises) return
    setSaving(true)
    try {
      await onSaveExercises(exercises)
      setDirty(false)
      toast.success("Ejercicios rítmicos guardados en la biblioteca")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error al guardar ejercicios")
    } finally {
      setSaving(false)
    }
  }

  async function extractFromBase64(base64Data: string, mimeType: string) {
    const apiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY
    if (!apiKey) {
      toast.error("Falta NEXT_PUBLIC_GEMINI_API_KEY para extraer partituras con IA.")
      return
    }
    setExtracting(true)
    try {
      const prompt = `Eres un baterista profesional y transcriptor musical experto.
Analiza esta página de ejercicios de batería y extrae los ejercicios numerados en formato JSON estricto.
Reglas:
- Cada ejercicio dura 1 compás en 4/4 dividido en 16 semicorcheas (índices 0 al 15: 1 e & a, 2 e & a, 3 e & a, 4 e & a).
- Usa SOLO estas claves de instrumentos dentro de "steps": "crash", "ride", "hihat_open", "hihat_closed", "tom1", "tom2", "floor", "snare", "kick".
- Cada arreglo debe tener exactamente 16 números: 0 = silencio, 1 = golpe normal/suave, 2 = golpe acentuado.
- Incluye "sticking" (arreglo de 16 strings: "R", "L" o "") si aparece digitación debajo de las notas.
- Devuelve ÚNICAMENTE un JSON válido con esta forma (sin markdown, sin explicaciones):
{
  "exercises": [
    {
      "number": 1,
      "title": "Ejercicio 1",
      "bpm": 80,
      "steps": {
        "crash": [2,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],
        "hihat_closed": [0,0,1,0,1,0,1,0,0,0,0,0,0,0,0,0],
        "snare": [0,0,0,0,2,0,0,0,2,1,1,1,2,1,1,1],
        "kick": [2,0,0,0,0,0,2,0,0,0,0,0,0,0,0,0]
      },
      "sticking": ["","","","","","","","", "R","L","R","R","L","R","L","L"]
    }
  ]
}`

      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [
              {
                role: "user",
                parts: [
                  { text: prompt },
                  { inlineData: { mimeType, data: base64Data } },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              responseMimeType: "application/json",
            },
          }),
        }
      )

      const json = await res.json()
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || ""
      const parsed = JSON.parse(rawText)
      const extracted: DrumExercise[] = Array.isArray(parsed?.exercises)
        ? parsed.exercises.map((item: Partial<DrumExercise>, idx: number) => ({
            id: `ai-${Date.now()}-${idx}`,
            number: Number(item.number) || idx + 1,
            title: String(item.title || `Ejercicio ${item.number || idx + 1}`),
            bpm: Number(item.bpm) || 80,
            steps: item.steps || {},
            sticking: Array.isArray(item.sticking) ? item.sticking.slice(0, 16) : Array(16).fill(""),
          }))
        : []

      if (extracted.length === 0) {
        toast.error("No se detectaron ejercicios numerados en esta página.")
        return
      }

      setExercises(extracted)
      setSelectedId(extracted[0].id)
      setDirty(true)
      toast.success(`Se extrajeron ${extracted.length} ejercicios. Escúchalos y guarda para tus alumnos.`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo leer la partitura con IA")
    } finally {
      setExtracting(false)
    }
  }

  async function handleExtractFromCurrentPdf() {
    if (!pdfUrl) return
    setExtracting(true)
    try {
      const resp = await fetch(pdfUrl)
      if (!resp.ok) throw new Error("No se pudo descargar el PDF para leerlo.")
      const blob = await resp.blob()
      const mime = blob.type || "application/pdf"
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => {
          const res = String(reader.result || "")
          resolve(res.includes(",") ? res.split(",")[1] : res)
        }
        reader.onerror = () => reject(new Error("Error leyendo archivo"))
        reader.readAsDataURL(blob)
      })
      await extractFromBase64(base64, mime)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error cargando el PDF")
      setExtracting(false)
    }
  }

  async function handleUploadFileForAi(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    const mime = file.type || (file.name.endsWith(".pdf") ? "application/pdf" : "image/jpeg")
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const res = String(reader.result || "")
        resolve(res.includes(",") ? res.split(",")[1] : res)
      }
      reader.onerror = () => reject(new Error("Error leyendo archivo"))
      reader.readAsDataURL(file)
    })
    e.target.value = ""
    await extractFromBase64(base64, mime)
  }

  if (!editable && exercises.length === 0) return null

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4 shadow-sm">
      {/* Header + Estado del kit */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-neutral-100">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-violet-600" />
            <h4 className="text-sm font-black text-neutral-900">
              Reproductor interactivo de ejercicios
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                loadedSamples > 0
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-neutral-100 text-neutral-600"
              }`}
            >
              {loadedSamples > 0
                ? `Kit real activo (${loadedSamples} piezas)`
                : "Audio base · Sube .mp3 en /audio/drumkit"}
            </span>
          </div>
          <p className="text-xs text-neutral-500">
            {editable
              ? "Haz clic en cualquier recuadro para activar/acentuar un golpe y verificar cómo suena."
              : "Elige el ejercicio, ajusta el BPM y practica en loop con metrónomo."}
          </p>
        </div>

        {editable && (
          <div className="flex flex-wrap items-center gap-2">
            {pdfUrl && (
              <button
                type="button"
                disabled={extracting}
                onClick={handleExtractFromCurrentPdf}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-50 hover:bg-violet-100 border border-violet-200 text-violet-700 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {extracting ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                {extracting ? "Leyendo PDF..." : "Leer PDF con IA"}
              </button>
            )}
            <button
              type="button"
              disabled={extracting}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              Subir pág. PDF/Foto
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,image/*"
              onChange={handleUploadFileForAi}
              className="hidden"
            />
            <button
              type="button"
              onClick={handleAddExercise}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nuevo
            </button>
            {onSaveExercises && (
              <button
                type="button"
                disabled={saving || !dirty}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
              >
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Guardar
              </button>
            )}
          </div>
        )}
      </div>

      {/* Selector de ejercicios */}
      {exercises.length > 0 ? (
        <>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {exercises.map((ex) => {
              const active = ex.id === currentExercise?.id
              return (
                <button
                  key={ex.id}
                  type="button"
                  onClick={() => {
                    if (isPlaying) {
                      drumAudioEngine.stop()
                      setIsPlaying(false)
                      setActiveStep(-1)
                    }
                    setSelectedId(ex.id)
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-violet-600 text-white shadow-sm"
                      : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                  }`}
                >
                  Ej. {ex.number}
                </button>
              )
            })}
          </div>

          {currentExercise && (
            <>
              {/* Controles de reproducción */}
              <div className="flex flex-wrap items-center justify-between gap-3 bg-neutral-50 border border-neutral-200/80 rounded-xl p-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black cursor-pointer transition-colors"
                  >
                    {isPlaying ? (
                      <>
                        <Square className="w-3.5 h-3.5 fill-current" />
                        Detener
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        Escuchar Ej. {currentExercise.number}
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleToggleMetronome}
                    className={`px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer ${
                      metronome
                        ? "bg-white border-violet-300 text-violet-700"
                        : "bg-neutral-100 border-neutral-200 text-neutral-500"
                    }`}
                  >
                    Metrónomo: {metronome ? "ON" : "OFF"}
                  </button>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <label className="flex items-center gap-2 font-semibold text-neutral-600">
                    <span>BPM</span>
                    <input
                      type="range"
                      min={45}
                      max={160}
                      value={bpm}
                      onChange={(e) => handleBpmChange(Number(e.target.value))}
                      className="w-24 sm:w-32 accent-violet-600 cursor-pointer"
                    />
                    <span className="font-mono font-black text-neutral-900 w-8 tabular-nums">
                      {bpm}
                    </span>
                  </label>

                  {editable && (
                    <button
                      type="button"
                      onClick={() => handleDeleteExercise(currentExercise.id)}
                      title="Eliminar ejercicio"
                      className="p-1.5 rounded-lg text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Grilla visual de 16 semicorcheas */}
              <div className="overflow-x-auto pb-1">
                <div className="min-w-[560px] space-y-1">
                  <div className="grid grid-cols-[84px_repeat(16,minmax(0,1fr))] gap-1 text-center text-[11px] font-mono">
                    <div className="text-left font-sans font-bold text-neutral-400">Tiempo</div>
                    {["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a", "4", "e", "&", "a"].map(
                      (lbl, i) => (
                        <div
                          key={i}
                          className={
                            i % 4 === 0
                              ? "font-black text-neutral-900"
                              : "text-neutral-400"
                          }
                        >
                          {lbl}
                        </div>
                      )
                    )}
                  </div>

                  {visiblePieces.map((piece) => {
                    const row = currentExercise.steps[piece.key] || []
                    return (
                      <div
                        key={piece.key}
                        className="grid grid-cols-[84px_repeat(16,minmax(0,1fr))] gap-1 items-center"
                      >
                        <button
                          type="button"
                          onClick={() => drumAudioEngine.triggerPiece(piece.key)}
                          className="text-left text-xs font-semibold text-neutral-600 hover:text-violet-700 truncate cursor-pointer"
                          title={`Probar sonido: ${piece.label}`}
                        >
                          {piece.label}
                        </button>
                        {Array.from({ length: 16 }).map((_, stepIdx) => {
                          const val = row[stepIdx] || 0
                          const isNow = activeStep === stepIdx
                          const isQuarter = stepIdx % 4 === 0
                          return (
                            <button
                              key={stepIdx}
                              type="button"
                              disabled={!editable}
                              onClick={() => handleCellClick(piece.key, stepIdx)}
                              className={`h-7 rounded-lg flex items-center justify-center text-xs font-black transition-all border ${
                                editable ? "cursor-pointer" : "cursor-default"
                              } ${
                                isNow && val > 0
                                  ? "bg-violet-600 border-violet-600 text-white scale-110 shadow"
                                  : isNow
                                    ? "bg-violet-100 border-violet-300 text-transparent"
                                    : val >= 2
                                      ? "bg-neutral-900 border-neutral-900 text-white"
                                      : val === 1
                                        ? "bg-violet-100 border-violet-300 text-violet-800"
                                        : isQuarter
                                          ? "bg-neutral-50 border-neutral-200 text-transparent"
                                          : "bg-white border-neutral-100 text-transparent"
                              }`}
                            >
                              {val > 0 ? piece.symbol : "·"}
                            </button>
                          )
                        })}
                      </div>
                    )
                  })}

                  {/* Digitación R / L */}
                  {currentExercise.sticking &&
                    currentExercise.sticking.some((s) => Boolean(s)) && (
                      <div className="grid grid-cols-[84px_repeat(16,minmax(0,1fr))] gap-1 text-center text-xs font-mono pt-1.5 border-t border-neutral-100">
                        <div className="text-left font-sans font-bold text-neutral-400">Manos</div>
                        {Array.from({ length: 16 }).map((_, i) => (
                          <div
                            key={i}
                            className={
                              activeStep === i
                                ? "font-black text-violet-700"
                                : "font-bold text-neutral-600"
                            }
                          >
                            {currentExercise.sticking?.[i] || ""}
                          </div>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            </>
          )}
        </>
      ) : (
        <div className="rounded-xl bg-neutral-50 border border-dashed border-neutral-200 p-5 text-center space-y-1.5">
          <p className="text-xs font-bold text-neutral-700">
            Aún no hay ejercicios interactivos en este material
          </p>
          <p className="text-xs text-neutral-500">
            Usa <strong>Leer PDF con IA</strong> o <strong>Subir pág. PDF/Foto</strong> para
            traducir la partitura a audio interactivo en segundos.
          </p>
        </div>
      )}
    </div>
  )
}
