"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import {
  drumAudioEngine,
  DRUM_PIECES_META,
  type DrumExercise,
  type DrumPiece,
} from "@/lib/drumAudioEngine"
import { analyzeMeasureCanvas } from "@/lib/omrVectorBrowser"
import {
  Play,
  Square,
  Sparkles,
  Trash2,
  Save,
  Loader2,
  Crop,
  X,
  Plus,
  SlidersHorizontal,
  Minus,
  Volume2,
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

/** Renderiza SOLO 1 página específica del PDF a alta resolución (3x) con fuentes estándar */
async function renderPdfPageToDataUrl(
  pdfUrl: string,
  pageNumber: number
): Promise<{ dataUrl: string; width: number; height: number; totalPages: number }> {
  const pdfjs = await ensurePdfJs()
  const loadingTask = pdfjs.getDocument({
    url: pdfUrl,
    disableAutoFetch: true,
    disableStream: true,
    cMapUrl: `${PDFJS_CDN}/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${PDFJS_CDN}/standard_fonts/`,
  })
  const pdf = await loadingTask.promise
  try {
    if (pageNumber > pdf.numPages) {
      throw new Error(`Este PDF solo tiene ${pdf.numPages} página(s).`)
    }
    const safePage = Math.max(1, Math.min(pageNumber, pdf.numPages))
    const page = await pdf.getPage(safePage)
    const rawVp = page.getViewport({ scale: 1 })
    const targetScale = Math.min(3.0, 2400 / Math.max(1, rawVp.width))
    const viewport = page.getViewport({ scale: targetScale })
    const canvas = document.createElement("canvas")
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error("No se pudo inicializar canvas")
    await page.render({ canvasContext: ctx, viewport }).promise
    return {
      dataUrl: canvas.toDataURL("image/png"),
      width: canvas.width,
      height: canvas.height,
      totalPages: pdf.numPages,
    }
  } finally {
    pdf.destroy().catch(() => {})
  }
}

const BEAT_GROUPS = [
  { beat: 1, indices: [0, 1, 2, 3], labels: ["1", "e", "&", "a"] },
  { beat: 2, indices: [4, 5, 6, 7], labels: ["2", "e", "&", "a"] },
  { beat: 3, indices: [8, 9, 10, 11], labels: ["3", "e", "&", "a"] },
  { beat: 4, indices: [12, 13, 14, 15], labels: ["4", "e", "&", "a"] },
]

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

  // Revelación progresiva: buscador y editor solo se abren cuando se necesitan
  const [showPicker, setShowPicker] = useState((initialExercises || []).length === 0)
  const [editMode, setEditMode] = useState(false)

  const [queryPage, setQueryPage] = useState("1")
  const [queryNumber, setQueryNumber] = useState("1")
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  // Modal de recorte visual con zoom
  const [cropModalOpen, setCropModalOpen] = useState(false)
  const [cropLoadingPage, setCropLoadingPage] = useState(false)
  const [cropPageImage, setCropPageImage] = useState<string | null>(null)
  const [cropBox, setCropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const cropImgRef = useRef<HTMLImageElement | null>(null)

  useEffect(() => {
    setExercises(initialExercises || [])
    if ((initialExercises || []).length > 0) {
      setSelectedId((prev) =>
        initialExercises.some((e) => e.id === prev) ? prev : initialExercises[0].id
      )
      setShowPicker(false)
    } else {
      setShowPicker(true)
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

  // Solo mostrar piezas activas en vista de lectura; todas en modo edición (Ley de Hick)
  const visiblePieces = useMemo(() => {
    if (editMode && editable) return DRUM_PIECES_META
    if (!currentExercise) return []
    return DRUM_PIECES_META.filter((p) =>
      (currentExercise.steps?.[p.key] || []).some((v) => v > 0)
    )
  }, [editMode, editable, currentExercise])

  const activeBeat = activeStep >= 0 ? Math.floor(activeStep / 4) + 1 : 0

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
    const clamped = Math.max(45, Math.min(160, Math.round(next)))
    setBpm(clamped)
    drumAudioEngine.setBpm(clamped)
    if (editable && currentExercise) {
      setExercises((prev) =>
        prev.map((ex) => (ex.id === currentExercise.id ? { ...ex, bpm: clamped } : ex))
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
    if (!editable || !editMode || !currentExercise) return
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
    if (next.length === 0) setShowPicker(true)
  }

  async function handleSave() {
    if (!onSaveExercises) return
    setSaving(true)
    try {
      await onSaveExercises(exercises)
      setDirty(false)
      setEditMode(false)
      toast.success("Ejercicio guardado")
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Error al guardar")
    } finally {
      setSaving(false)
    }
  }

  async function handleAskExercise(e: React.FormEvent) {
    e.preventDefault()
    const targetPage = Math.max(1, parseInt(queryPage, 10) || 1)
    const targetNum = Math.max(1, parseInt(queryNumber, 10) || 1)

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
      setShowPicker(false)
      toast.success(`Ejercicio ${targetNum} listo`)
      return
    }

    if (!pdfUrl) {
      toast.error("Este material no tiene PDF adjunto.")
      return
    }

    setCropModalOpen(true)
    setCropBox(null)
    setCropPageImage(null)
    setCropLoadingPage(true)

    try {
      if (isImage) {
        setCropPageImage(pdfUrl)
      } else {
        const rendered = await renderPdfPageToDataUrl(pdfUrl, targetPage)
        setCropPageImage(rendered.dataUrl)
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo abrir la página del PDF")
      setCropModalOpen(false)
    } finally {
      setCropLoadingPage(false)
    }
  }

  function getRelativeCoords(e: React.PointerEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    return {
      x: Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height)),
    }
  }

  function handleCropPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId)
    const pt = getRelativeCoords(e)
    setDragStart(pt)
    setCropBox({ x: pt.x, y: pt.y, w: 0, h: 0 })
  }

  function handleCropPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragStart) return
    const pt = getRelativeCoords(e)
    setCropBox({
      x: Math.min(dragStart.x, pt.x),
      y: Math.min(dragStart.y, pt.y),
      w: Math.abs(pt.x - dragStart.x),
      h: Math.abs(pt.y - dragStart.y),
    })
  }

  function handleCropPointerUp() {
    setDragStart(null)
  }

  async function handleConfirmCropAndParse() {
    if (!cropImgRef.current || !cropBox || cropBox.w < 0.04 || cropBox.h < 0.02) {
      toast.error("Arrastra un recuadro sobre el ejercicio.")
      return
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !anonKey) return

    const targetPage = Math.max(1, parseInt(queryPage, 10) || 1)
    const targetNum = Math.max(1, parseInt(queryNumber, 10) || 1)

    setExtracting(true)
    try {
      const img = cropImgRef.current
      const sx = Math.floor(cropBox.x * img.naturalWidth)
      const sy = Math.floor(cropBox.y * img.naturalHeight)
      const sw = Math.max(20, Math.floor(cropBox.w * img.naturalWidth))
      const sh = Math.max(20, Math.floor(cropBox.h * img.naturalHeight))

      const outCanvas = document.createElement("canvas")
      const scaleUp = Math.min(2, 1000 / sw)
      outCanvas.width = Math.floor(sw * scaleUp)
      outCanvas.height = Math.floor(sh * scaleUp)
      const ctx = outCanvas.getContext("2d")
      if (!ctx) throw new Error("No se pudo recortar el ejercicio")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height)
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height)

      const base64Image = outCanvas.toDataURL("image/png").split(",")[1] || ""

      // Calibración híbrida en el navegador: traza los 5 vectores horizontales (Caja, Ride, Crash, HH, HH pie)
      // antes de consultar a Gemini para no confundir alturas en fills densos.
      const omrResult = analyzeMeasureCanvas(outCanvas)
      const payloadImage = omrResult.annotatedBase64 || base64Image

      const res = await fetch(`${supabaseUrl}/functions/v1/parse-drum-exercise`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          base64Image: payloadImage,
          mimeType: "image/png",
          page: targetPage,
          exerciseNumber: targetNum,
          isCropped: true,
          vectorHints: omrResult.vectorHints,
        }),
      })

      const parsed = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(parsed?.error || `Error (${res.status})`)
      if (!parsed?.found || !parsed?.steps) {
        toast.error("No se pudo leer ese recorte. Intenta encuadrar el compás completo.")
        return
      }

      const beatSummary = parsed.beat_analysis
        ? [
            parsed.beat_analysis.beat1 ? `T1: ${parsed.beat_analysis.beat1}` : "",
            parsed.beat_analysis.beat2 ? `T2: ${parsed.beat_analysis.beat2}` : "",
            parsed.beat_analysis.beat3 ? `T3: ${parsed.beat_analysis.beat3}` : "",
            parsed.beat_analysis.beat4 ? `T4: ${parsed.beat_analysis.beat4}` : "",
          ]
            .filter(Boolean)
            .join(" · ")
        : ""

      const newExercise: DrumExercise = {
        id: `p${targetPage}-e${targetNum}-${Date.now()}`,
        number: targetNum,
        page: targetPage,
        title: String(parsed.title || `Ejercicio ${targetNum}`),
        bpm: Number(parsed.bpm) || 80,
        steps: parsed.steps,
        sticking: Array.isArray(parsed.sticking) ? parsed.sticking.slice(0, 16) : Array(16).fill(""),
        notes: beatSummary
          ? `${parsed.modelUsed ? `[${parsed.modelUsed}] ` : ""}${beatSummary}`
          : undefined,
      }

      const nextList = [
        ...exercises.filter(
          (ex) => !((ex.page || 1) === targetPage && Number(ex.number) === targetNum)
        ),
        newExercise,
      ].sort((a, b) => (a.page || 1) - (b.page || 1) || a.number - b.number)

      setExercises(nextList)
      setSelectedId(newExercise.id)
      setCropModalOpen(false)
      setShowPicker(false)

      if (onCacheSingleExercise) {
        await onCacheSingleExercise(newExercise)
      } else if (editable && onSaveExercises) {
        await onSaveExercises(nextList)
      }

      toast.success(`Ejercicio ${targetNum} listo para escuchar`)
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "No se pudo leer ese ejercicio")
    } finally {
      setExtracting(false)
    }
  }

  return (
    <div className="rounded-2xl border border-neutral-200/90 bg-white overflow-hidden shadow-sm">
      {/* 1. CABECERA LIMPIA (JERARQUÍA CLARA, CERO RUIDO) */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-neutral-900 text-white flex items-center justify-center flex-shrink-0">
            <Volume2 className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h4 className="text-sm font-bold text-neutral-900 leading-tight truncate">
              Audio de ejercicios
            </h4>
            <p className="text-[11px] text-neutral-500 truncate">
              {loadedSamples > 0 ? "Batería real · Ajusta el tempo a tu ritmo" : "Escucha y practica a tu ritmo"}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowPicker((v) => !v)}
          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer flex-shrink-0 ${
            showPicker
              ? "bg-neutral-100 text-neutral-700"
              : "bg-violet-50 hover:bg-violet-100 text-violet-700"
          }`}
        >
          {showPicker ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{showPicker ? "Cerrar" : "Nuevo ejercicio"}</span>
        </button>
      </div>

      {/* 2. BUSCADOR DESPLEGABLE (REVELACIÓN PROGRESIVA: SOLO CUANDO SE PIDE) */}
      {showPicker && (
        <form
          onSubmit={handleAskExercise}
          className="px-4 sm:px-5 py-3.5 bg-neutral-50/80 border-b border-neutral-100 flex flex-wrap items-end gap-2.5"
        >
          {!isImage && (
            <div className="w-20">
              <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                Página
              </label>
              <input
                type="number"
                min={1}
                max={300}
                value={queryPage}
                onChange={(e) => setQueryPage(e.target.value)}
                className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 bg-white text-sm font-bold text-neutral-900 text-center focus:outline-none focus:border-violet-500"
              />
            </div>
          )}
          <div className="w-24">
            <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
              Ejercicio
            </label>
            <input
              type="number"
              min={1}
              max={200}
              value={queryNumber}
              onChange={(e) => setQueryNumber(e.target.value)}
              className="w-full px-2.5 py-2 rounded-xl border border-neutral-200 bg-white text-sm font-bold text-neutral-900 text-center focus:outline-none focus:border-violet-500"
            />
          </div>
          <button
            type="submit"
            disabled={extracting}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-bold cursor-pointer transition-colors"
          >
            <Crop className="w-3.5 h-3.5" />
            <span>Encuadrar en el PDF</span>
          </button>
        </form>
      )}

      {/* 3. REPRODUCTOR PRINCIPAL (LEY DE FITTS + GESTALT EN 4 TIEMPOS) */}
      {currentExercise ? (
        <div className="p-4 sm:p-5 space-y-5">
          {/* Selector de ejercicios guardados (si hay más de 1) */}
          {exercises.length > 1 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {exercises.map((ex) => {
                const active = ex.id === currentExercise.id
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
                    className={`px-3 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors cursor-pointer ${
                      active
                        ? "bg-neutral-900 text-white"
                        : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                    }`}
                  >
                    {ex.page && ex.page > 1 ? `P.${ex.page} · ` : ""}Ejercicio {ex.number}
                  </button>
                )
              })}
            </div>
          )}

          {/* Barra de control principal estilo estudio */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            {/* Play grande + Indicador visual de 4 tiempos */}
            <div className="flex items-center gap-3.5">
              <button
                type="button"
                onClick={handleTogglePlay}
                aria-label={isPlaying ? "Detener" : "Reproducir"}
                className={`w-12 h-12 rounded-full flex items-center justify-center transition-all cursor-pointer flex-shrink-0 shadow-md ${
                  isPlaying
                    ? "bg-neutral-900 text-white hover:bg-neutral-800"
                    : "bg-violet-600 text-white hover:bg-violet-700"
                }`}
              >
                {isPlaying ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <div className="space-y-1.5">
                <p className="text-sm font-black text-neutral-900 leading-none">
                  {currentExercise.page && currentExercise.page > 1
                    ? `Página ${currentExercise.page} · `
                    : ""}
                  Ejercicio {currentExercise.number}
                </p>
                {/* 4 luces de pulso (1 · 2 · 3 · 4) */}
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4].map((b) => {
                    const lit = activeBeat === b
                    return (
                      <span
                        key={b}
                        className={`w-6 h-5 rounded-md text-[11px] font-black flex items-center justify-center transition-all ${
                          lit
                            ? b === 1
                              ? "bg-violet-600 text-white scale-105"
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

            {/* Control de tempo limpio (- / BPM / + + presets rápidos) + Metrónomo */}
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center rounded-xl border border-neutral-200 bg-neutral-50 p-0.5">
                <button
                  type="button"
                  onClick={() => handleBpmChange(bpm - 5)}
                  aria-label="Bajar tempo"
                  className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-neutral-600 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="px-2.5 text-xs font-black text-neutral-900 tabular-nums min-w-[66px] text-center">
                  {bpm} BPM
                </span>
                <button
                  type="button"
                  onClick={() => handleBpmChange(bpm + 5)}
                  aria-label="Subir tempo"
                  className="w-8 h-8 rounded-lg hover:bg-white flex items-center justify-center text-neutral-600 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="hidden sm:inline-flex items-center gap-1">
                {[60, 80, 100].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleBpmChange(preset)}
                    className={`px-2 py-1.5 rounded-lg text-[11px] font-bold cursor-pointer transition-colors ${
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
                className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                  metronome
                    ? "bg-violet-50 border-violet-200 text-violet-700"
                    : "bg-white border-neutral-200 text-neutral-500"
                }`}
              >
                Click {metronome ? "ON" : "OFF"}
              </button>
            </div>
          </div>

          {/* 4. PARTITURA VISUAL AGRUPADA EN 4 TIEMPOS CLAROS (LEY DE PROXIMIDAD / GESTALT) */}
          <div className="rounded-xl bg-neutral-50/70 border border-neutral-200/70 p-3 sm:p-4 overflow-x-auto">
            <div className="min-w-[520px] space-y-2">
              {/* Encabezado de los 4 tiempos agrupados */}
              <div className="grid grid-cols-[72px_repeat(4,minmax(0,1fr))] gap-2.5 text-center">
                <div />
                {BEAT_GROUPS.map((g) => (
                  <div key={g.beat} className="grid grid-cols-4 gap-1">
                    {g.labels.map((lbl, idx) => (
                      <span
                        key={idx}
                        className={`text-[11px] font-mono ${
                          idx === 0 ? "font-black text-neutral-900" : "text-neutral-400"
                        }`}
                      >
                        {lbl}
                      </span>
                    ))}
                  </div>
                ))}
              </div>

              {/* Filas limpias (solo piezas activas, o todas si el profe activa Editar golpes) */}
              {visiblePieces.map((piece) => {
                const row = currentExercise.steps[piece.key] || []
                return (
                  <div
                    key={piece.key}
                    className="grid grid-cols-[72px_repeat(4,minmax(0,1fr))] gap-2.5 items-center"
                  >
                    <button
                      type="button"
                      onClick={() => drumAudioEngine.triggerPiece(piece.key)}
                      className="text-left text-xs font-semibold text-neutral-600 hover:text-violet-700 truncate cursor-pointer"
                      title={`Probar ${piece.label}`}
                    >
                      {piece.label}
                    </button>

                    {BEAT_GROUPS.map((g) => (
                      <div
                        key={g.beat}
                        className="grid grid-cols-4 gap-1 bg-white/80 p-1 rounded-lg border border-neutral-200/60"
                      >
                        {g.indices.map((stepIdx) => {
                          const val = row[stepIdx] || 0
                          const isNow = activeStep === stepIdx
                          return (
                            <button
                              key={stepIdx}
                              type="button"
                              disabled={!editable || !editMode}
                              onClick={() => handleCellClick(piece.key, stepIdx)}
                              className={`h-6 rounded-md flex items-center justify-center text-[11px] font-black transition-all ${
                                editable && editMode ? "cursor-pointer hover:bg-violet-50" : "cursor-default"
                              } ${
                                isNow && val > 0
                                  ? "bg-violet-600 text-white scale-110 shadow-sm"
                                  : isNow
                                    ? "bg-violet-100 text-transparent"
                                    : val >= 2
                                      ? "bg-neutral-900 text-white"
                                      : val === 1
                                        ? "bg-violet-100 text-violet-800"
                                        : "text-neutral-200"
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

              {/* Digitación R / L agrupada por tiempos */}
              {currentExercise.sticking && currentExercise.sticking.some((s) => Boolean(s)) && (
                <div className="grid grid-cols-[72px_repeat(4,minmax(0,1fr))] gap-2.5 items-center pt-1.5 border-t border-neutral-200/70">
                  <span className="text-[11px] font-semibold text-neutral-400">Manos</span>
                  {BEAT_GROUPS.map((g) => (
                    <div key={g.beat} className="grid grid-cols-4 gap-1 text-center px-1">
                      {g.indices.map((stepIdx) => (
                        <span
                          key={stepIdx}
                          className={`text-xs font-mono ${
                            activeStep === stepIdx
                              ? "font-black text-violet-700"
                              : "font-bold text-neutral-600"
                          }`}
                        >
                          {currentExercise.sticking?.[stepIdx] || ""}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5. ACCIONES DISCRETAS DE PROFESOR (SOLO VISIBLES PARA ARNALDO) */}
          {editable && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-neutral-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEditMode((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    editMode
                      ? "bg-violet-600 text-white"
                      : "bg-neutral-100 hover:bg-neutral-200 text-neutral-700"
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {editMode ? "Terminar edición" : "Ajustar golpes"}
                </button>

                {dirty && onSaveExercises && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleSave}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer"
                  >
                    {saving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Save className="w-3.5 h-3.5" />
                    )}
                    Guardar cambios
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleDeleteExercise(currentExercise.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-neutral-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Borrar
              </button>
            </div>
          )}

          {editable && editMode && currentExercise.notes && (
            <p className="text-[11px] text-neutral-500 bg-neutral-50 border border-neutral-200/70 rounded-lg px-3 py-2 leading-relaxed">
              {currentExercise.notes}
            </p>
          )}
        </div>
      ) : (
        <div className="px-5 py-6 text-center text-xs text-neutral-500">
          Elige página y ejercicio arriba para encuadrarlo en el PDF y escucharlo con tu batería.
        </div>
      )}

      {/* MODAL DE RECORTE VISUAL SOBRE LA PÁGINA DEL PDF */}
      {cropModalOpen && (
        <div
          className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => !extracting && setCropModalOpen(false)}
        >
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between gap-3">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-violet-600">
                  Página {queryPage} · Ejercicio {queryNumber}
                </p>
                <h4 className="text-sm font-black text-neutral-900">
                  Arrastra un recuadro sobre el ejercicio que quieres escuchar
                </h4>
              </div>
              <button
                type="button"
                disabled={extracting}
                onClick={() => setCropModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-neutral-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-4 bg-neutral-100 flex items-center justify-center">
              {cropLoadingPage ? (
                <div className="py-16 flex flex-col items-center gap-2 text-xs font-bold text-neutral-500">
                  <Loader2 className="w-6 h-6 animate-spin text-violet-600" />
                  Cargando página {queryPage}...
                </div>
              ) : cropPageImage ? (
                <div
                  className="relative inline-block select-none touch-none cursor-crosshair bg-white shadow-md rounded-lg overflow-hidden max-w-full"
                  onPointerDown={handleCropPointerDown}
                  onPointerMove={handleCropPointerMove}
                  onPointerUp={handleCropPointerUp}
                >
                  <img
                    ref={cropImgRef}
                    src={cropPageImage}
                    crossOrigin="anonymous"
                    alt={`Página ${queryPage}`}
                    draggable={false}
                    className="max-w-full h-auto block pointer-events-none"
                  />
                  {cropBox && cropBox.w > 0.01 && cropBox.h > 0.01 && (
                    <div
                      className="absolute border-2 border-violet-600 bg-violet-500/20 rounded shadow-sm pointer-events-none"
                      style={{
                        left: `${cropBox.x * 100}%`,
                        top: `${cropBox.y * 100}%`,
                        width: `${cropBox.w * 100}%`,
                        height: `${cropBox.h * 100}%`,
                      }}
                    />
                  )}
                </div>
              ) : null}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-neutral-200 bg-white flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-xs text-neutral-500">
                Encuadra solo el compás del ejercicio {queryNumber} (incluye R/L si tiene).
              </p>
              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  disabled={extracting}
                  onClick={() => setCropModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-bold text-neutral-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={extracting || !cropBox || cropBox.w < 0.04}
                  onClick={handleConfirmCropAndParse}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-45 text-white text-xs font-black cursor-pointer"
                >
                  {extracting ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Leyendo compás...
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-3.5 h-3.5" />
                      Leer ejercicio
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
