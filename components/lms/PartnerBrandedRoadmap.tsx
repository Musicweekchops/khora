"use client"

import React, { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import VideoPlayer from "@/components/ui/VideoPlayer"
import {
  Play,
  CheckCircle2,
  FileText,
  ExternalLink,
  Calendar,
  Lock,
  LayoutGrid,
  List,
  ChevronLeft,
  ChevronRight,
  Download,
  X,
  Tag,
  ArrowLeft,
} from "lucide-react"

export interface PartnerBrandConfig {
  slug: string
  name: string
  shortLabel: string
  url: string
  logoSrc?: string
  promoText: string
  accentBgClass: string
  accentLightBgClass: string
  accentBorderClass: string
}

interface DemoLesson {
  id: string
  module_id: string
  title: string
  description: string | null
  video_url: string
  pdf_url: string | null
  sort_order: number
}

interface DemoModule {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: DemoLesson[]
}

const FALLBACK_MODULES: DemoModule[] = [
  {
    id: "m1",
    title: "Bienvenida al curso",
    description: "Postura, agarre de baquetas y primeros movimientos.",
    sort_order: 1,
    lessons: [
      { id: "l1", module_id: "m1", title: "Introducción al curso", description: null, video_url: "", pdf_url: null, sort_order: 1 },
      { id: "l2", module_id: "m1", title: "Primeros Pasos · Nomenclatura Básica", description: null, video_url: "", pdf_url: null, sort_order: 2 },
    ],
  },
  {
    id: "m2",
    title: "Etapa 1 · Primeros Pasos",
    description: "Contar compases y coordinar tu pulso desde el día uno.",
    sort_order: 2,
    lessons: [
      { id: "l3", module_id: "m2", title: "Contar Compases · Organiza tu Ritmo", description: null, video_url: "", pdf_url: null, sort_order: 1 },
      { id: "l4", module_id: "m2", title: "Eliminación del Bombo en el Tiempo 1", description: null, video_url: "", pdf_url: null, sort_order: 2 },
    ],
  },
  {
    id: "m3",
    title: "Etapa 2 · Disociaciones e Independencia",
    description: "Control del Hi-Hat y separación entre manos y pies.",
    sort_order: 3,
    lessons: [
      { id: "l5", module_id: "m3", title: "Disociaciones · Uso del Hi-Hat en Negras", description: null, video_url: "", pdf_url: null, sort_order: 1 },
      { id: "l6", module_id: "m3", title: "Continuación del Hi-Hat en Negras", description: null, video_url: "", pdf_url: null, sort_order: 2 },
    ],
  },
  {
    id: "m4",
    title: "Etapa 3 · Rudimentos y Fills",
    description: "Golpes simples, dobles, paradiddles y primeros cortes.",
    sort_order: 4,
    lessons: [
      { id: "l7", module_id: "m4", title: "Rudimentos Básicos · Single, Double y Paradiddles", description: null, video_url: "", pdf_url: null, sort_order: 1 },
      { id: "l8", module_id: "m4", title: "Fills de 1 Tiempo con Single Stroke Roll", description: null, video_url: "", pdf_url: null, sort_order: 2 },
      { id: "l9", module_id: "m4", title: "Fills de Dos Tiempos · Creatividad", description: null, video_url: "", pdf_url: null, sort_order: 3 },
    ],
  },
  {
    id: "m5",
    title: "Etapa 4 · Desplazamiento del Bombo y Cierre",
    description: "Grooves musicales aplicando todo lo aprendido.",
    sort_order: 5,
    lessons: [
      { id: "l10", module_id: "m5", title: "Desplazamientos de Bombo · Control y Precisión", description: null, video_url: "", pdf_url: null, sort_order: 1 },
      { id: "l11", module_id: "m5", title: "Desplazamientos sobre Grooves · Aplicación", description: null, video_url: "", pdf_url: null, sort_order: 2 },
      { id: "l12", module_id: "m5", title: "Cierre de Curso · Siguientes Pasos", description: null, video_url: "", pdf_url: null, sort_order: 3 },
    ],
  },
]

function cleanLessonTitle(title: string): string {
  return String(title || "").replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, "").trim()
}

function extractDuration(title: string): string | null {
  const m = String(title || "").match(/\((\d{1,2}:\d{2})\)\s*$/)
  return m ? m[1] : null
}

function formatTimeShort(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, "0")}`
}

interface ProgressState {
  completedIds: string[]
  playback: Record<string, { seconds: number; duration?: number }>
}

function loadDemoProgress(storageKey: string): ProgressState {
  if (typeof window === "undefined") return { completedIds: [], playback: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey) || "{}")
    return {
      completedIds: Array.isArray(raw.completedIds) ? raw.completedIds : [],
      playback: raw.playback && typeof raw.playback === "object" ? raw.playback : {},
    }
  } catch {
    return { completedIds: [], playback: {} }
  }
}

export default function PartnerBrandedRoadmap({ partner }: { partner: PartnerBrandConfig }) {
  const storageKey = `khora_${partner.slug}_demo_progress_v1`

  const [courseTitle, setCourseTitle] = useState("Curso efectivo para tocar batería")
  const [modules, setModules] = useState<DemoModule[]>(FALLBACK_MODULES)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<"netflix" | "list">("netflix")

  const [activeLessonId, setActiveLessonId] = useState<string | null>(null)
  const [progress, setProgress] = useState<ProgressState>({ completedIds: [], playback: {} })
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)

  useEffect(() => {
    setProgress(loadDemoProgress(storageKey))
    loadCourse()
  }, [storageKey])

  async function loadCourse() {
    setLoading(true)
    try {
      const { data, error } = await supabase.rpc("get_partner_demo_course")
      if (!error && data?.product) {
        setCourseTitle(data.product.title || "Curso efectivo para tocar batería")
        const mods = (data.modules || []) as DemoModule[]
        if (mods.length > 0) {
          setModules(mods)
          loadThumbnails(mods.flatMap((m) => m.lessons))
        }
      }
    } finally {
      setLoading(false)
    }
  }

  async function loadThumbnails(lessons: DemoLesson[]) {
    const map: Record<string, string> = {}
    await Promise.all(
      lessons.map(async (l) => {
        if (!l.video_url || !l.video_url.includes("vimeo.com")) return
        try {
          const res = await fetch(
            `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(l.video_url)}&width=960`
          )
          if (!res.ok) return
          const json = await res.json()
          const thumbUrl = json.thumbnail_url as string | undefined
          if (!thumbUrl) return
          try {
            const head = await fetch(thumbUrl, { method: "HEAD" })
            const len = Number(head.headers.get("content-length") || "0")
            if (len > 0 && len < 15000) return
          } catch {
            // ignore
          }
          map[l.id] = thumbUrl
        } catch {
          // ignore
        }
      })
    )
    setThumbs(map)
  }

  function saveProgress(next: ProgressState) {
    setProgress(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  function markCompleted(lessonId: string) {
    if (progress.completedIds.includes(lessonId)) return
    saveProgress({
      ...progress,
      completedIds: [...progress.completedIds, lessonId],
    })
  }

  function handlePlaybackProgress(lessonId: string, seconds: number, duration: number) {
    saveProgress({
      ...progress,
      playback: {
        ...progress.playback,
        [lessonId]: { seconds: Math.floor(seconds), duration: Math.floor(duration) },
      },
    })
  }

  const flatLessons = useMemo(
    () => modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleTitle: m.title }))),
    [modules]
  )
  const completedSet = useMemo(() => new Set(progress.completedIds), [progress.completedIds])
  const totalLessons = flatLessons.length
  const completedCount = flatLessons.filter((l) => completedSet.has(l.id)).length
  const progressPct = totalLessons > 0 ? Math.round((completedCount / totalLessons) * 100) : 0

  const nextLesson =
    flatLessons.find((l) => !completedSet.has(l.id) && (progress.playback[l.id]?.seconds || 0) > 5) ||
    flatLessons.find((l) => !completedSet.has(l.id)) ||
    flatLessons[0] ||
    null

  const activeIndex = flatLessons.findIndex((l) => l.id === activeLessonId)
  const activeLesson = activeIndex >= 0 ? flatLessons[activeIndex] : null
  const prevLesson = activeIndex > 0 ? flatLessons[activeIndex - 1] : null
  const nextSeqLesson =
    activeIndex >= 0 && activeIndex < flatLessons.length - 1 ? flatLessons[activeIndex + 1] : null

  if (loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans pb-16">
      {/* KHORA HEADER BRANDEADO */}
      <header className="bg-white/95 backdrop-blur-md border-b border-neutral-200/80 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center font-black text-sm sm:text-base shadow-sm flex-shrink-0">
              K
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="hidden xs:inline sm:inline text-sm font-black tracking-tight text-neutral-900">Khora</span>
              <span className="hidden xs:inline sm:inline text-neutral-300">×</span>
              {partner.logoSrc ? (
                <img
                  src={partner.logoSrc}
                  alt={partner.name}
                  className="h-7 sm:h-8 w-auto object-contain flex-shrink-0"
                />
              ) : (
                <div className="bg-black text-white px-2 sm:px-2.5 py-1 rounded-md leading-none flex-shrink-0">
                  <span className="text-[9px] sm:text-[10px] font-black tracking-widest uppercase">
                    {partner.shortLabel}
                  </span>
                </div>
              )}
              <span className="hidden md:inline-block px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                Acceso Cliente Activado
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {activeLesson ? (
              <button
                type="button"
                onClick={() => setActiveLessonId(null)}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 rounded-xl bg-neutral-900 text-white text-[11px] sm:text-xs font-bold hover:bg-violet-600 transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Volver al Roadmap</span>
                <span className="sm:hidden">Roadmap</span>
              </button>
            ) : (
              <div className="inline-flex items-center bg-neutral-100 rounded-xl p-1 gap-0.5 sm:gap-1">
                <button
                  type="button"
                  onClick={() => setViewMode("netflix")}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    viewMode === "netflix"
                      ? "bg-white text-neutral-950 shadow-sm"
                      : "text-neutral-500 hover:text-neutral-900"
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Serie</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                    viewMode === "list"
                      ? "bg-white text-neutral-950 shadow-sm"
                      : "text-neutral-500 hover:text-neutral-900"
                  }`}
                >
                  <List className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Lista</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 pt-4 sm:pt-6 space-y-5 sm:space-y-6">
        {activeLesson ? (
          /* ================= REPRODUCTOR CINEMA DE KHORA ================= */
          <div className="-mx-4 sm:mx-0 rounded-none sm:rounded-[32px] bg-neutral-950 text-white p-4 sm:p-7 shadow-2xl border-y sm:border border-neutral-800/80 space-y-4 sm:space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => setActiveLessonId(null)}
                className="inline-flex items-center gap-1.5 text-neutral-300 hover:text-white text-[11px] sm:text-xs font-black uppercase tracking-widest transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Volver
              </button>

              <div className="flex items-center gap-2">
                <span className="px-2.5 sm:px-3 py-1 rounded-full bg-white/10 text-neutral-300 text-[10px] sm:text-[11px] font-bold">
                  {activeIndex + 1} / {flatLessons.length}
                </span>
                {activeLesson.pdf_url && (
                  <a
                    href={activeLesson.pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 bg-white/10 hover:bg-white/20 border border-white/15 px-3 sm:px-4 py-1.5 rounded-full text-[11px] sm:text-xs font-bold text-white transition-colors"
                  >
                    <FileText className="w-3.5 h-3.5 text-violet-300" />
                    PDF
                    <Download className="w-3 h-3 opacity-70" />
                  </a>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
              <div className="lg:col-span-8 space-y-4">
                <div className="w-full aspect-video bg-black rounded-2xl sm:rounded-[24px] overflow-hidden shadow-2xl border border-white/10">
                  {activeLesson.video_url ? (
                    <VideoPlayer
                      key={activeLesson.id}
                      url={activeLesson.video_url}
                      title={cleanLessonTitle(activeLesson.title)}
                      startSeconds={progress.playback[activeLesson.id]?.seconds || 0}
                      onProgress={(sec, dur) => handlePlaybackProgress(activeLesson.id, sec, dur)}
                      onEnded={() => markCompleted(activeLesson.id)}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-neutral-400 text-sm">
                      Video no disponible.
                    </div>
                  )}
                </div>

                {/* BANNER PROMOCIONAL DE LA TIENDA DENTRO DE LA CLASE */}
                <div
                  className={`rounded-2xl ${partner.accentBgClass} border border-white/15 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {partner.logoSrc ? (
                      <img
                        src={partner.logoSrc}
                        alt={partner.name}
                        className="h-8 w-auto bg-white rounded-lg p-1 flex-shrink-0"
                      />
                    ) : (
                      <div className="bg-black text-white px-2.5 py-1.5 rounded-lg text-[10px] font-black tracking-widest uppercase flex-shrink-0">
                        {partner.shortLabel}
                      </div>
                    )}
                    <p className="text-xs text-white/95 font-medium">
                      <strong>Beneficio {partner.name}:</strong> {partner.promoText}
                    </p>
                  </div>
                  <a
                    href={partner.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-neutral-950 text-xs font-bold flex-shrink-0 w-fit hover:bg-neutral-200 transition-colors"
                  >
                    Ver tienda <ExternalLink className="w-3 h-3" />
                  </a>
                </div>

                <div className="bg-white/5 border border-white/10 rounded-[24px] p-5 space-y-4">
                  <div>
                    <div className="flex items-center gap-2">
                      {extractDuration(activeLesson.title) && (
                        <span className="text-[11px] font-bold text-violet-300 uppercase tracking-wider">
                          {extractDuration(activeLesson.title)} min
                        </span>
                      )}
                      {completedSet.has(activeLesson.id) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Completada
                        </span>
                      )}
                    </div>
                    <h1 className="text-xl sm:text-2xl font-black text-white mt-1">
                      {cleanLessonTitle(activeLesson.title)}
                    </h1>
                    {activeLesson.description && (
                      <p className="text-sm text-neutral-300 mt-1">{activeLesson.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                    <div className="flex items-center gap-2">
                      {prevLesson && (
                        <button
                          type="button"
                          onClick={() => setActiveLessonId(prevLesson.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-neutral-200 text-xs font-bold cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" /> Anterior
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setShowUpgradeModal(true)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-300 text-xs font-bold cursor-pointer"
                      >
                        <Lock className="w-3.5 h-3.5 text-amber-400" /> Subir práctica (Mentoría)
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => markCompleted(activeLesson.id)}
                        disabled={completedSet.has(activeLesson.id)}
                        className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider cursor-pointer ${
                          completedSet.has(activeLesson.id)
                            ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                            : "bg-white text-neutral-950 hover:bg-violet-500 hover:text-white"
                        }`}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {completedSet.has(activeLesson.id) ? "Completada" : "Marcar completada"}
                      </button>
                      {nextSeqLesson && (
                        <button
                          type="button"
                          onClick={() => setActiveLessonId(nextSeqLesson.id)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Siguiente <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Playlist lateral */}
              <div className="lg:col-span-4 bg-white/5 border border-white/10 rounded-[24px] p-4 max-h-[600px] overflow-y-auto space-y-4">
                <p className="text-xs font-black uppercase tracking-wider text-neutral-400 px-1">
                  Contenido del programa
                </p>
                {modules.map((m, mIdx) => (
                  <div key={m.id} className="space-y-1.5">
                    <p className="text-[11px] font-bold text-violet-300 px-1">
                      {mIdx + 1}. {m.title}
                    </p>
                    {m.lessons.map((l) => {
                      const isCurrent = l.id === activeLesson.id
                      const isDone = completedSet.has(l.id)
                      return (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => setActiveLessonId(l.id)}
                          className={`w-full text-left px-3 py-2 rounded-xl text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            isCurrent
                              ? "bg-violet-600 text-white font-bold"
                              : "hover:bg-white/10 text-neutral-300"
                          }`}
                        >
                          <span className="truncate">{cleanLessonTitle(l.title)}</span>
                          {isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                          ) : (
                            <Play className="w-3 h-3 opacity-60 flex-shrink-0" />
                          )}
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* ================= ROADMAP LMS DE KHORA BRANDEADO ================= */
          <>
            <div className="relative overflow-hidden rounded-3xl sm:rounded-[32px] bg-neutral-950 text-white shadow-2xl border border-neutral-800/80">
              {nextLesson && thumbs[nextLesson.id] && (
                <>
                  {/* Mobile 16:9 top thumbnail */}
                  <div className="md:hidden relative aspect-video w-full overflow-hidden">
                    <img
                      src={thumbs[nextLesson.id]}
                      alt={cleanLessonTitle(nextLesson.title)}
                      className="w-full h-full object-cover opacity-85"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/30 to-transparent" />
                  </div>
                  {/* Desktop right-side thumbnail */}
                  <div className="hidden md:block absolute inset-y-0 right-0 w-[56%] pointer-events-none">
                    <img
                      src={thumbs[nextLesson.id]}
                      alt={cleanLessonTitle(nextLesson.title)}
                      className="w-full h-full object-cover object-center opacity-80"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/75 to-transparent" />
                  </div>
                </>
              )}

              <div className="relative z-10 p-5 sm:p-10 md:p-12 max-w-xl space-y-5 sm:space-y-6">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-600 text-white text-[10px] font-black uppercase tracking-widest">
                    {completedCount > 0 ? "Continuar viendo" : "Empieza aquí"}
                  </span>
                  <span className="px-3 py-1 rounded-full bg-white/10 text-neutral-200 text-[10px] font-black uppercase tracking-widest">
                    Cortesía {partner.name}
                  </span>
                </div>

                <div className="space-y-2">
                  <p className="text-[11px] sm:text-xs font-bold uppercase tracking-widest text-violet-300">
                    {courseTitle}
                  </p>
                  <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
                    {nextLesson ? cleanLessonTitle(nextLesson.title) : courseTitle}
                  </h1>
                  <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed max-w-xl">
                    {nextLesson?.moduleTitle}. Avanza a tu ritmo con clases grabadas de 15 minutos
                    y partituras descargables en PDF.
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
                  {nextLesson && (
                    <button
                      type="button"
                      onClick={() => setActiveLessonId(nextLesson.id)}
                      className="inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-xs uppercase tracking-wider transition-all shadow-lg cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" />
                      {(progress.playback[nextLesson.id]?.seconds || 0) > 10 &&
                      !completedSet.has(nextLesson.id)
                        ? `Continuar en ${formatTimeShort(progress.playback[nextLesson.id].seconds)}`
                        : "Comenzar ahora"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setShowUpgradeModal(true)}
                    className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10 font-bold text-xs transition-all cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5 text-amber-400" />
                    Subir video de práctica
                  </button>
                </div>

                {/* Progreso en vivo */}
                <div className="space-y-1.5 max-w-md">
                  <div className="flex items-center justify-between text-[11px] font-bold text-neutral-300">
                    <span>
                      {completedCount} de {totalLessons} clases completadas
                    </span>
                    <span className="text-white">{progressPct}%</span>
                  </div>
                  <div className="w-full h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-violet-500 to-fuchsia-400 rounded-full transition-all duration-500"
                      style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* FRANJA DE ACOMPAÑAMIENTO */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 sm:gap-4">
              <div className="bg-white border border-neutral-200/80 rounded-2xl sm:rounded-[24px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 shadow-sm">
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0">
                    <Calendar className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-black text-neutral-900">
                      Tu Sesión de Revisión 1 a 1
                    </h2>
                    <p className="text-xs text-neutral-500 sm:truncate">
                      20 min semanales para corregir lo que subiste en video
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 rounded-xl bg-neutral-100 hover:bg-amber-50 text-neutral-600 hover:text-amber-800 border border-neutral-200/80 text-xs font-bold transition-colors flex-shrink-0 w-full sm:w-auto cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                  Upgrade 1 a 1
                </button>
              </div>

              <div
                className={`${partner.accentLightBgClass} border ${partner.accentBorderClass} rounded-2xl sm:rounded-[24px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-2xl ${partner.accentBgClass} text-white flex items-center justify-center flex-shrink-0`}
                  >
                    <Tag className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-sm font-black text-neutral-900">
                      Beneficio {partner.name}
                    </h2>
                    <p className="text-xs text-neutral-700 sm:truncate">{partner.promoText}</p>
                  </div>
                </div>
                <a
                  href={partner.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:py-2 ${partner.accentBgClass} hover:opacity-90 text-white rounded-xl text-xs font-bold transition-opacity flex-shrink-0 w-full sm:w-auto`}
                >
                  Ir a tienda <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>

            {/* MÓDULOS ESTILO NETFLIX / LISTA */}
            <div className="space-y-8">
              {modules.map((mod, mIdx) => (
                <section key={mod.id} className="space-y-3">
                  <div className="flex items-end justify-between gap-4">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-widest text-violet-600">
                        Módulo {mIdx + 1} · {mod.lessons.filter((l) => completedSet.has(l.id)).length}/
                        {mod.lessons.length} completadas
                      </span>
                      <h2 className="text-lg font-black text-neutral-900">{mod.title}</h2>
                    </div>
                  </div>

                  {viewMode === "netflix" ? (
                    <div className="flex gap-3.5 sm:gap-4 overflow-x-auto pb-2 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x">
                      {mod.lessons.map((lesson, lIdx) => {
                        const isDone = completedSet.has(lesson.id)
                        const thumb = thumbs[lesson.id]
                        const dur = extractDuration(lesson.title)
                        const savedSec = progress.playback[lesson.id]?.seconds || 0
                        const savedDur = progress.playback[lesson.id]?.duration || 0
                        const barPct =
                          isDone
                            ? 100
                            : savedSec > 5 && savedDur > 0
                              ? Math.min(95, Math.round((savedSec / savedDur) * 100))
                              : 0

                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => setActiveLessonId(lesson.id)}
                            className="group text-left flex-shrink-0 w-[260px] sm:w-[280px] snap-start bg-white border border-neutral-200/80 rounded-2xl overflow-hidden shadow-sm hover:shadow-md hover:border-violet-300 transition-all cursor-pointer"
                          >
                            <div className="aspect-video bg-neutral-900 relative overflow-hidden">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={cleanLessonTitle(lesson.title)}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-neutral-950 via-neutral-900 to-violet-950/90 p-4 flex flex-col justify-between relative">
                                  <div className="absolute right-3 bottom-1 text-5xl font-black text-white/[0.07] select-none leading-none">
                                    {String(lIdx + 1).padStart(2, "0")}
                                  </div>
                                  <span className="text-[9px] font-black uppercase tracking-widest text-violet-300/80 truncate pr-8">
                                    Módulo {mIdx + 1}
                                  </span>
                                  <div className="flex items-center justify-between gap-2 relative z-10">
                                    <p className="text-xs font-bold text-white/90 line-clamp-2 leading-snug">
                                      {cleanLessonTitle(lesson.title)}
                                    </p>
                                    <span className="w-8 h-8 rounded-full bg-white/15 group-hover:bg-violet-600 text-white flex items-center justify-center flex-shrink-0 transition-colors">
                                      <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                    </span>
                                  </div>
                                </div>
                              )}
                              {thumb && (
                                <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-black">
                                  {String(mIdx + 1)}.{lIdx + 1}
                                </div>
                              )}
                              {isDone && (
                                <div className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                </div>
                              )}
                              {barPct > 0 && (
                                <div className="absolute bottom-0 inset-x-0 h-1 bg-white/20">
                                  <div
                                    className={`h-full ${isDone ? "bg-emerald-400" : "bg-violet-500"}`}
                                    style={{ width: `${barPct}%` }}
                                  />
                                </div>
                              )}
                            </div>

                            <div className="p-3.5 space-y-1">
                              <p className="text-xs font-black text-neutral-900 line-clamp-2">
                                {cleanLessonTitle(lesson.title)}
                              </p>
                              <div className="flex items-center gap-2 text-[10px] font-semibold text-neutral-400">
                                <span>{dur ? `${dur} min` : "Video HD"}</span>
                                {lesson.pdf_url && (
                                  <span className="inline-flex items-center gap-0.5 text-violet-700">
                                    <FileText className="w-3 h-3" /> PDF
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="bg-white border border-neutral-200/80 rounded-2xl divide-y divide-neutral-100 overflow-hidden">
                      {mod.lessons.map((lesson, lIdx) => {
                        const isDone = completedSet.has(lesson.id)
                        const dur = extractDuration(lesson.title)
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => setActiveLessonId(lesson.id)}
                            className="w-full text-left flex items-center justify-between gap-4 p-4 hover:bg-neutral-50 transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black flex-shrink-0 ${
                                  isDone
                                    ? "bg-emerald-100 text-emerald-700"
                                    : "bg-neutral-100 text-neutral-700"
                                }`}
                              >
                                {isDone ? <CheckCircle2 className="w-4 h-4" /> : lIdx + 1}
                              </div>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-neutral-900 truncate">
                                  {cleanLessonTitle(lesson.title)}
                                </p>
                                <div className="flex items-center gap-2 text-[11px] text-neutral-400 font-semibold">
                                  <span>{dur ? `${dur} min` : "Video"}</span>
                                  {lesson.pdf_url && (
                                    <span className="inline-flex items-center gap-1 text-violet-700">
                                      <FileText className="w-3 h-3" /> PDF
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <span className="px-3.5 py-1.5 rounded-xl bg-neutral-900 text-white text-[11px] font-bold flex-shrink-0">
                              {isDone ? "Repasar" : "Ver clase"}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              ))}
            </div>
          </>
        )}
      </div>

      {/* MODAL UPGRADE MENTORÍA 1 A 1 */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1">
              <h3 className="text-lg font-black text-neutral-900">
                Desbloquea tu Mentoría 1 a 1
              </h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Tu acceso de cortesía por comprar en <strong>{partner.name}</strong> incluye las{" "}
                {totalLessons} clases grabadas y sus PDFs. Con el upgrade a{" "}
                <strong>Mentoría 1 a 1</strong> obtienes:
              </p>
            </div>
            <ul className="space-y-2 text-xs text-neutral-700 bg-neutral-50 p-4 rounded-2xl">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-violet-600 flex-shrink-0" />
                Envío semanal de videos de práctica con corrección directa
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-violet-600 flex-shrink-0" />
                Sesión semanal 1 a 1 de 20 minutos para destrabar tu técnica
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-violet-600 flex-shrink-0" />
                Plan de 12 semanas hasta grabar tu canción en estudio
              </li>
            </ul>
            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                Seguir con el curso
              </button>
              <a
                href={`https://wa.me/56982071485?text=${encodeURIComponent(
                  `Hola Arnaldo, tengo el curso de ${partner.name} y quiero hacer el upgrade a la Mentoría 1 a 1`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-bold transition-colors"
              >
                Solicitar upgrade <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
