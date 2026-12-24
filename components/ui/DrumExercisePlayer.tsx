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
  Trash2,
  Save,
  Volume2,
  Loader2,
  Search,
  Crop,
  X,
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

/** Renderiza SOLO 1 página específica del PDF a alta resolución (3x) con fuentes estándar de pdf.js */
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

  // Consulta puntual por página y ejercicio (on-demand con recorte visual de alta precisión)
  const [queryPage, setQueryPage] = useState("1")
  const [queryNumber, setQueryNumber] = useState("1")
  const [extracting, setExtracting] = useState(false)
  const [saving, setSaving] = useState(false)
  const [dirty, setDirty] = useState(false)

  // Modal de recorte con zoom sobre el ejercicio
  const [cropModalOpen, setCropModalOpen] = useState(false)
  const [cropLoadingPage, setCropLoadingPage] = useState(false)
  const [cropPageImage, setCropPageImage] = useState<string | null>(null)
  const [cropBox, setCropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null)
  const cropImgRef = useRef<HTMLImageElement | null>(null)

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

  /** Paso 1: Revisa caché ($0); si no existe, abre el selector de recorte en la página exacta */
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
      toast.success(`Pág. ${targetPage} · Ej. ${targetNum} listo al instante`)
      return
    }

    if (!pdfUrl) {
      toast.error("Este material no tiene archivo PDF/imagen adjunto.")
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
    const x = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    const y = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height))
    return { x, y }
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

  /** Paso 2: Recorta el rectángulo en alta resolución y lo envía a parse-drum-exercise (Gemini 2.5 Pro) */
  async function handleConfirmCropAndParse() {
    if (!cropImgRef.current || !cropBox || cropBox.w < 0.04 || cropBox.h < 0.02) {
      toast.error("Arrastra un recuadro sobre el ejercicio que quieres escuchar.")
      return
    }
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    if (!supabaseUrl || !anonKey) {
      toast.error("Falta configuración de Supabase.")
      return
    }

    const targetPage = Math.max(1, parseInt(queryPage, 10) || 1)
    const targetNum = Math.max(1, parseInt(queryNumber, 10) || 1)

    setExtracting(true)
    try {
      const img = cropImgRef.current
      const natW = img.naturalWidth
      const natH = img.naturalHeight
      const sx = Math.floor(cropBox.x * natW)
      const sy = Math.floor(cropBox.y * natH)
      const sw = Math.max(20, Math.floor(cropBox.w * natW))
      const sh = Math.max(20, Math.floor(cropBox.h * natH))

      const outCanvas = document.createElement("canvas")
      // Escalar recorte a un ancho cómodo (~1000px) para que Gemini vea cada línea gigante y nítida
      const scaleUp = Math.min(2, 1000 / sw)
      outCanvas.width = Math.floor(sw * scaleUp)
      outCanvas.height = Math.floor(sh * scaleUp)
      const ctx = outCanvas.getContext("2d")
      if (!ctx) throw new Error("No se pudo recortar el ejercicio")
      ctx.fillStyle = "#ffffff"
      ctx.fillRect(0, 0, outCanvas.width, outCanvas.height)
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, outCanvas.width, outCanvas.height)

      const croppedDataUrl = outCanvas.toDataURL("image/png")
      const base64Image = croppedDataUrl.split(",")[1] || ""

      const res = await fetch(`${supabaseUrl}/functions/v1/parse-drum-exercise`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          base64Image,
          mimeType: "image/png",
          page: targetPage,
          exerciseNumber: targetNum,
          isCropped: true,
        }),
      })

      const parsed = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(parsed?.error || `Error del lector IA (${res.status})`)
      }

      if (!parsed?.found || !parsed?.steps) {
        toast.error("No pude leer ese recorte. Intenta encuadrar el compás completo.")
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
        title: String(parsed.title || `Pág. ${targetPage} · Ej. ${targetNum}`),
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

      if (onCacheSingleExercise) {
        await onCacheSingleExercise(newExercise)
      } else if (editable && onSaveExercises) {
        await onSaveExercises(nextList)
      }

      toast.success(`Ejercicio ${targetNum} (pág. ${targetPage}) listo para escuchar con tu Gretsch`)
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
              <Crop className="w-3.5 h-3.5" />
              Encuadrar y escuchar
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

              {editable && currentExercise.notes && (
                <p className="text-[11px] text-neutral-500 bg-neutral-50 border border-neutral-200/70 rounded-lg px-3 py-2 leading-relaxed">
                  {currentExercise.notes}
                </p>
              )}
            </>
          )}
        </>
      )}

      {/* MODAL DE RECORTE VISUAL SOBRE LA PÁGINA DEL PDF (ZOOM 100% NÍTIDO AL COMPÁS) */}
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
                  Cargando página {queryPage} en alta nitidez...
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
                Encuadra solo el compás del ejercicio {queryNumber} (incluye las letras R/L si tiene).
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
                      Leer este ejercicio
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
