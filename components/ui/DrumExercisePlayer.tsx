"use client"

import React, { useEffect, useMemo, useState } from "react"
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
  Trash2,
  Save,
  Volume2,
  Loader2,
  Search,
} from "lucide-react"
import { toast } from "sonner"

interface DrumExercisePlayerProps {
  exercises: DrumExercise[]
  editable?: boolean
  pdfUrl?: string | null
  isImage?: boolean
  onSaveExercises?: (next: DrumExercise[]) => Promise<void> | void
  onCacheSingleExercise?: (exercise: DrumExercise) => Promise<DrumExercise[] | void> | void
}

const PDFJS_CDN = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174"

async function ensurePdfJs(): Promise<any> {
  const w = window as unknown as { pdfjsLib?: any }
  if (w.pdfjsLib) {
    w.pdfjsLib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/pdf.worker.min.js`
    return w.pdfjsLib
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${PDFJS_CDN}/pdf.min.js"]`)
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true })
      existing.addEventListener("error", () => reject(new Error("No se pudo cargar pdf.js")), {
        once: true,
      })
      return
    }
    const script = document.createElement("script")
    script.src = `${PDFJS_CDN}/pdf.min.js`
    script.onload = () => resolve()
    script.onerror = () => reject(new Error("No se pudo cargar pdf.js"))
    document.head.appendChild(script)
  })
  const lib = (window as unknown as { pdfjsLib?: any }).pdfjsLib
  if (!lib) throw new Error("pdf.js no disponible")
  lib.GlobalWorkerOptions.workerSrc = `${PDFJS_CDN}/pdf.worker.min.js`
  return lib
}

/** Renderiza SOLO 1 página específica del PDF a JPEG liviano (ahorra ~95% de tokens y ancho de banda) */
async function renderSinglePdfPageToJpegBase64(pdfUrl: string, pageNumber: number): Promise<string> {
  const pdfjs = await ensurePdfJs()
  const loadingTask = pdfjs.getDocument({ url: pdfUrl, disableAutoFetch: true, disableStream: true })
  const pdf = await loadingTask.promise
  try {
    const safePage = Math.max(1, Math.min(pageNumber, pdf.numPages))
    if (pageNumber > pdf.numPages) {
      throw new Error(`Este PDF solo tiene ${pdf.numPages} página(s).`)
    }
    const page = await pdf.getPage(safePage)
    const viewport = page.getViewport({ scale: 1.8 })
    const canvas = document.createElement("canvas")
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("No se pudo inicializar canvas")
    await page.render({ canvasContext: ctx, viewport }).promise
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85)
    return dataUrl.split(",")[1] || ""
  } finally {
    pdf.destroy().catch(() => {})
  }
}

export default function DrumExercisePlayer({
  exercises: initialExercises,
  editable = false,
  pdfUrl = null,
  isImage = false,
  onSaveExercises,
  onCacheSingleExercise,
}: DrumExercisePlayerProps) {
  const [exercises, setExercises] = useState<DrumExercise[]>(initialExercises || [])
  const [selectedId, setSelectedId] = useState<string>(initialExercises?.[0]?.id || "")
  const [isPlaying, setIsPlaying] = useState(false)
  const [activeStep, setActiveStep] = useState(-1)
  const [bpm, setBpm] = useState<number>(initialExercises?.[0]?.bpm || 80)
  const [metronome, setMetronome] = useState(true)
  const [loadedSamples, setLoadedSamples] = useState(0)

  // Consulta puntual por página y ejercicio (on-demand)
  const [queryPage, setQueryPage] = useState("1")
  const [queryNumber, setQueryNumber] = useState("1")
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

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
      toast.success("Cambios guardados en la biblioteca")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error al guardar ejercicios")
    } finally {
      setSaving(false)
    }
  }

  /** Consulta puntual: busca en caché primero ($0); si no existe, lee SOLO esa página y ese ejercicio */
  async function handleAskExercise(e: React.FormEvent) {
    e.preventDefault()
    const targetPage = Math.max(1, parseInt(queryPage, 10) || 1)
    const targetNum = Math.max(1, parseInt(queryNumber, 10) || 1)

    // 1. Revisar caché local/BD primero (0 costo de IA)
    const cached = exercises.find(
      (ex) => (ex.page || 1) === targetPage && Number(ex.number) === targetNum
    )
    if (cached) {
      if (isPlaying) {
        drumAudioEngine.stop()
        setIsPlaying(false)
        setActiveStep(-1)
      }
      setSelectedId(cached.id)
      toast.success(`Pág. ${targetPage} · Ej. ${targetNum} listo al instante`)
      return
    }

    if (!pdfUrl) {
      toast.error("Este material no tiene archivo PDF/imagen adjunto.")
      return
    }

    const apiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY
    if (!apiKey) {
      toast.error("Falta NEXT_PUBLIC_GEMINI_API_KEY para traducir el ejercicio.")
      return
    }

    setExtracting(true)
    try {
      let base64Image = ""
      let mimeType = "image/jpeg"

      if (isImage) {
        const resp = await fetch(pdfUrl)
        if (!resp.ok) throw new Error("No se pudo cargar la imagen.")
        const blob = await resp.blob()
        mimeType = blob.type || "image/jpeg"
        base64Image = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => {
            const out = String(reader.result || "")
            resolve(out.includes(",") ? out.split(",")[1] : out)
          }
          reader.onerror = () => reject(new Error("Error leyendo imagen"))
          reader.readAsDataURL(blob)
        })
      } else {
        // Renderizar SOLO la página solicitada (nunca el PDF completo)
        base64Image = await renderSinglePdfPageToJpegBase64(pdfUrl, targetPage)
      }

      const prompt = `Eres un baterista profesional y transcriptor musical de máxima precisión.
En esta imagen de partitura de batería (página ${targetPage}), ubica ÚNICAMENTE el EJERCICIO NÚMERO ${targetNum} e ignora todos los demás ejercicios de la hoja.

Reglas estrictas:
- Traduce el ejercicio ${targetNum} a 1 compás de 4/4 dividido en 16 semicorcheas (índices 0 al 15: 1 e & a, 2 e & a, 3 e & a, 4 e & a).
- Usa SOLO estas claves dentro de "steps": "crash", "ride", "hihat_open", "hihat_closed", "tom1", "tom2", "floor", "snare", "kick".
- Cada arreglo debe tener exactamente 16 enteros: 0 = silencio, 1 = golpe normal/suave, 2 = golpe acentuado.
- Incluye "sticking" (arreglo de 16 strings: "R", "L" o "") si hay digitación debajo.
- Si el ejercicio ${targetNum} NO existe en esta página, devuelve {"found": false}.
- Si existe, devuelve ÚNICAMENTE JSON válido:
{
  "found": true,
  "number": ${targetNum},
  "page": ${targetPage},
  "title": "Pág. ${targetPage} · Ej. ${targetNum}",
  "bpm": 80,
  "steps": { ... },
  "sticking": [...]
}`

      const isVertexExpressKey = apiKey.startsWith("AQ.")
      const endpoint = isVertexExpressKey
        ? `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${apiKey}`
        : `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Image } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
          },
        }),
      })

      if (!res.ok) {
        const errBody = await res.text().catch(() => "")
        throw new Error(`Error IA (${res.status}): revisa la API key de Gemini. ${errBody.slice(0, 120)}`)
      }

      const json = await res.json()
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || ""
      const parsed = JSON.parse(rawText)

      if (!parsed?.found || !parsed?.steps) {
        toast.error(`No encontré el ejercicio ${targetNum} en la página ${targetPage}.`)
        return
      }

      const newExercise: DrumExercise = {
        id: `p${targetPage}-e${targetNum}-${Date.now()}`,
        number: targetNum,
        page: targetPage,
        title: String(parsed.title || `Pág. ${targetPage} · Ej. ${targetNum}`),
        bpm: Number(parsed.bpm) || 80,
        steps: parsed.steps,
        sticking: Array.isArray(parsed.sticking) ? parsed.sticking.slice(0, 16) : Array(16).fill(""),
      }

      const nextList = [
        ...exercises.filter(
          (ex) => !((ex.page || 1) === targetPage && Number(ex.number) === targetNum)
        ),
        newExercise,
      ].sort((a, b) => (a.page || 1) - (b.page || 1) || a.number - b.number)

      setExercises(nextList)
      setSelectedId(newExercise.id)

      // Guardar en caché automáticamente en Supabase para que la próxima consulta cueste $0
      if (onCacheSingleExercise) {
        await onCacheSingleExercise(newExercise)
      } else if (editable && onSaveExercises) {
        await onSaveExercises(nextList)
      }

      toast.success(`Ejercicio ${targetNum} (pág. ${targetPage}) listo para escuchar con tu kit`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo leer ese ejercicio")
    } finally {
      setExtracting(false)
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-200 bg-white p-4 sm:p-5 space-y-4 shadow-sm">
      {/* Header + Estado del kit */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-neutral-100">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <Volume2 className="w-4 h-4 text-violet-600" />
            <h4 className="text-sm font-black text-neutral-900">
              ¿Dudas con un ejercicio? Escúchalo aquí
            </h4>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                loadedSamples > 0
                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                  : "bg-neutral-100 text-neutral-600"
              }`}
            >
              {loadedSamples > 0 ? `Kit real (${loadedSamples} piezas)` : "Audio base"}
            </span>
          </div>
          <p className="text-xs text-neutral-500">
            Indica la página y el número del ejercicio: solo leemos ese ejercicio puntual y queda
            guardado para futuras consultas.
          </p>
        </div>

        {editable && dirty && onSaveExercises && (
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Guardar ajuste
          </button>
        )}
      </div>

      {/* Buscador puntual On-Demand (Página + Ejercicio) */}
      <form
        onSubmit={handleAskExercise}
        className="flex flex-wrap items-end gap-2.5 bg-violet-50/60 border border-violet-200/70 rounded-xl p-3"
      >
        {!isImage && (
          <div className="w-20">
            <label className="block text-[10px] font-black uppercase tracking-wider text-violet-800 mb-1">
              Página
            </label>
            <input
              type="number"
              min={1}
              max={300}
              value={queryPage}
              onChange={(e) => setQueryPage(e.target.value)}
              className="w-full px-2.5 py-2 rounded-lg border border-violet-200 bg-white text-sm font-bold text-neutral-900 text-center focus:outline-none focus:border-violet-500"
            />
          </div>
        )}
        <div className="w-24">
          <label className="block text-[10px] font-black uppercase tracking-wider text-violet-800 mb-1">
            Ejercicio Nº
          </label>
          <input
            type="number"
            min={1}
            max={200}
            value={queryNumber}
            onChange={(e) => setQueryNumber(e.target.value)}
            className="w-full px-2.5 py-2 rounded-lg border border-violet-200 bg-white text-sm font-bold text-neutral-900 text-center focus:outline-none focus:border-violet-500"
          />
        </div>
        <button
          type="submit"
          disabled={extracting}
          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white text-xs font-black cursor-pointer transition-colors"
        >
          {extracting ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Leyendo ejercicio {queryNumber}...
            </>
          ) : (
            <>
              <Sparkles className="w-3.5 h-3.5" />
              Escuchar ejercicio
            </>
          )}
        </button>
      </form>

      {/* Chips de ejercicios ya cacheados ($0 de costo al volver a abrir) */}
      {exercises.length > 0 && (
        <>
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-wider flex items-center gap-1 mr-1 flex-shrink-0">
              <Search className="w-3 h-3" /> Listos:
            </span>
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
                  className={`px-3 py-1 rounded-lg text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? "bg-neutral-900 text-white shadow-sm"
                      : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                  }`}
                >
                  {ex.page && ex.page > 1 ? `P.${ex.page} · ` : ""}Ej. {ex.number}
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
                        Play · Ej. {currentExercise.number}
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
                      title="Eliminar de caché"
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
                            i % 4 === 0 ? "font-black text-neutral-900" : "text-neutral-400"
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
      )}
    </div>
  )
}
