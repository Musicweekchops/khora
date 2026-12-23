"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import VideoPlayer from "@/components/ui/VideoPlayer"
import { formatCurrency } from "@/lib/utils"
import {
  Play,
  CheckCircle2,
  FileText,
  Lock,
  LayoutGrid,
  List,
  Video,
  Calendar,
  ArrowLeft,
  ArrowRight,
  Download,
  X,
  Sparkles,
  Clock,
} from "lucide-react"

interface PreviewLesson {
  id: string
  title: string
  sort_order: number
  has_pdf?: boolean
  preview_pdf_url?: string | null
  preview_video_url?: string | null
}

interface PreviewModule {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: PreviewLesson[]
}

interface PreviewProduct {
  id: string
  teacher_id: string
  title: string
  description: string | null
  price: number
}

interface ProgressState {
  completedIds: string[]
  playback: Record<string, { seconds: number; duration?: number }>
}

const STORAGE_PROGRESS_KEY = "khora_curso_preview_progress_v1"
const STORAGE_LEAD_KEY = "khora_curso_preview_email"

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

function loadProgress(): ProgressState {
  if (typeof window === "undefined") return { completedIds: [], playback: {} }
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_PROGRESS_KEY) || "{}")
    return {
      completedIds: Array.isArray(raw.completedIds) ? raw.completedIds : [],
      playback: raw.playback && typeof raw.playback === "object" ? raw.playback : {},
    }
  } catch {
    return { completedIds: [], playback: {} }
  }
}

export default function CursoExplorarPage() {
  const [loading, setLoading] = useState(true)
  const [product, setProduct] = useState<PreviewProduct | null>(null)
  const [modules, setModules] = useState<PreviewModule[]>([])
  const [viewMode, setViewMode] = useState<"series" | "list">("series")
  const [progress, setProgress] = useState<ProgressState>({ completedIds: [], playback: {} })

  // Lead gate (si llegan directo a /curso/explorar sin haberse registrado antes)
  const [registeredEmail, setRegisteredEmail] = useState<string | null>(null)
  const [showEmailGate, setShowEmailGate] = useState(false)
  const [leadForm, setLeadForm] = useState({ name: "", email: "" })
  const [leadSubmitting, setLeadSubmitting] = useState(false)
  const [pendingLessonAfterGate, setPendingLessonAfterGate] = useState<PreviewLesson | null>(null)

  // Reproductor activo (solo clases desbloqueadas) y modal de upgrade (clases bloqueadas)
  const [activeLesson, setActiveLesson] = useState<PreviewLesson | null>(null)
  const [lockedLessonModal, setLockedLessonModal] = useState<string | null>(null)
  const [thumbs, setThumbs] = useState<Record<string, string>>({})

  useEffect(() => {
    setProgress(loadProgress())
    try {
      const saved = window.localStorage.getItem(STORAGE_LEAD_KEY)
      if (saved) setRegisteredEmail(saved)
    } catch {
      // ignore
    }
    loadSyllabus()
  }, [])

  async function loadSyllabus() {
    setLoading(true)
    try {
      const { data, error } = await supabase.rpc("get_public_course_syllabus", {
        p_product_id: null,
      })
      if (!error && data?.product) {
        setProduct(data.product as PreviewProduct)
        const mods = (data.modules || []) as PreviewModule[]
        setModules(mods)

        // Cargar miniaturas de Vimeo solo para las clases con preview_video_url
        const unlocked = mods.flatMap((m) => m.lessons).filter((l) => Boolean(l.preview_video_url))
        unlocked.forEach((l) => {
          if (!l.preview_video_url) return
          fetch(
            `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(l.preview_video_url)}&width=640`
          )
            .then((r) => (r.ok ? r.json() : null))
            .then((oembed) => {
              if (oembed?.thumbnail_url) {
                setThumbs((prev) => ({ ...prev, [l.id]: oembed.thumbnail_url }))
              }
            })
            .catch(() => {})
        })
      }
    } finally {
      setLoading(false)
    }
  }

  function saveProgress(next: ProgressState) {
    setProgress(next)
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(next))
    } catch {
      // ignore
    }
  }

  const allLessons = useMemo(() => modules.flatMap((m) => m.lessons), [modules])
  const unlockedIds = useMemo(() => {
    const set = new Set<string>()
    if (modules[0]?.lessons) {
      modules[0].lessons.slice(0, 2).forEach((l) => set.add(l.id))
    }
    return set
  }, [modules])

  const heroLesson = useMemo(() => {
    const unlockedList = modules[0]?.lessons?.slice(0, 2) || []
    const nextUncompleted = unlockedList.find((l) => !progress.completedIds.includes(l.id))
    return nextUncompleted || unlockedList[0] || allLessons[0] || null
  }, [modules, allLessons, progress.completedIds])

  const completedCount = progress.completedIds.length
  const totalCount = allLessons.length || 12
  const percent = Math.round((completedCount / totalCount) * 100)
  const displayPrice = product?.price ? Number(product.price) : 240000

  function handleLessonClick(lesson: PreviewLesson, isUnlocked: boolean) {
    if (!isUnlocked) {
      setLockedLessonModal(cleanLessonTitle(lesson.title))
      return
    }
    // Bienvenida (primera lección) abre directo; Clase 1 pide correo si aún no se registró
    const isFirstLesson = modules[0]?.lessons?.[0]?.id === lesson.id
    if (!isFirstLesson && !registeredEmail) {
      setPendingLessonAfterGate(lesson)
      setShowEmailGate(true)
      return
    }
    setActiveLesson(lesson)
  }

  async function handleEmailGateSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cleanName = leadForm.name.trim()
    const cleanEmail = leadForm.email.trim().toLowerCase()
    if (!cleanName || !cleanEmail) return

    setLeadSubmitting(true)
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (supabaseUrl && anonKey && product?.teacher_id) {
        const randomPass = `Khora#${Math.random().toString(36).slice(2, 10)}A1`
        await fetch(`${supabaseUrl}/functions/v1/create-student`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
          },
          body: JSON.stringify({
            email: cleanEmail,
            password: randomPass,
            name: cleanName,
            teacher_id: product.teacher_id,
            initial_status: "PROSPECT",
            source: "curso_preview_dashboard",
            skipWelcomeEmail: true,
          }),
        }).catch(() => {})
      }

      try {
        window.localStorage.setItem(STORAGE_LEAD_KEY, cleanEmail)
      } catch {
        // ignore
      }
      setRegisteredEmail(cleanEmail)
      setShowEmailGate(false)
      if (pendingLessonAfterGate) {
        setActiveLesson(pendingLessonAfterGate)
        setPendingLessonAfterGate(null)
      }
    } finally {
      setLeadSubmitting(false)
    }
  }

  function toggleComplete(lessonId: string) {
    const exists = progress.completedIds.includes(lessonId)
    const nextIds = exists
      ? progress.completedIds.filter((id) => id !== lessonId)
      : [...progress.completedIds, lessonId]
    saveProgress({ ...progress, completedIds: nextIds })
  }

  function handlePlaybackProgress(lessonId: string, seconds: number, duration?: number) {
    saveProgress({
      ...progress,
      playback: {
        ...progress.playback,
        [lessonId]: { seconds, duration },
      },
    })
  }

  return (
    <div className="min-h-screen bg-[#f7f7fa] text-neutral-950 font-sans pb-20">
      {/* HEADER LIMPIO DE KHORA (ESTILO ALUMNO REAL + BANNER DE ADELANTO) */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-neutral-200">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href="/curso"
              className="inline-flex items-center gap-1.5 text-neutral-500 hover:text-neutral-900 text-xs font-semibold transition-colors"
              title="Volver a la página del curso"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Volver</span>
            </Link>
            <span className="hidden sm:inline text-neutral-300">|</span>
            <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white font-black text-xs sm:text-sm flex items-center justify-center flex-shrink-0">
              K
            </div>
            <div className="min-w-0">
              <span className="text-sm font-black tracking-tight text-neutral-900 block leading-none">
                Khora
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-violet-700 block truncate mt-0.5">
                Adelanto del programa
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <div className="hidden md:flex items-center bg-neutral-100 p-1 rounded-full text-xs font-bold">
              <button
                type="button"
                onClick={() => setViewMode("series")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  viewMode === "series" ? "bg-neutral-950 text-white" : "text-neutral-600"
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Serie
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  viewMode === "list" ? "bg-neutral-950 text-white" : "text-neutral-600"
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Lista
              </button>
            </div>

            <Link
              href="/curso#comprar"
              className="inline-flex items-center gap-1.5 px-3.5 sm:px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black transition-colors shadow-sm whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span className="sm:hidden">Desbloquear</span>
              <span className="hidden sm:inline">Desbloquear curso completo</span>
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-3.5 sm:px-6 pt-5 sm:pt-8 space-y-6 sm:space-y-8">
        {/* HERO OSCURO ESTILO NETFLIX (IDÉNTICO AL DASHBOARD REAL DEL ALUMNO) */}
        <section className="relative rounded-3xl overflow-hidden bg-[#0c0c12] text-white p-5 sm:p-10 min-h-[260px] sm:min-h-[320px] flex flex-col justify-between shadow-xl">
          <img
            src="/images/curso/estudio-arnaldo.jpg"
            alt="Arnaldo Allende en estudio"
            className="absolute inset-0 w-full h-full object-cover object-right opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#09090d] via-[#09090d]/85 to-[#09090d]/25" />

          <div className="relative z-10 max-w-xl space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-violet-600 text-[11px] font-black uppercase tracking-wider">
                {completedCount > 0 ? "Continuar viendo" : "Empieza aquí"}
              </span>
              <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-neutral-200">
                2 clases desbloqueadas · Adelanto
              </span>
            </div>

            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-neutral-300">
              {product?.title || "Curso efectivo para tocar batería"}
            </p>

            <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight">
              {heroLesson ? cleanLessonTitle(heroLesson.title) : "Introducción al curso"}
            </h1>

            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed max-w-lg">
              Explora la plataforma tal como la ven los alumnos: mira la bienvenida y la Clase 1
              completa, y cuando estés listo desbloquea las 5 etapas + 12 sesiones grupales en vivo.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              {heroLesson && (
                <button
                  type="button"
                  onClick={() => handleLessonClick(heroLesson, true)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white hover:bg-neutral-200 text-neutral-950 text-xs sm:text-sm font-black transition-colors shadow-lg cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  COMENZAR AHORA
                </button>
              )}
              <Link
                href="/curso#comprar"
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs sm:text-sm font-bold transition-colors"
              >
                <Lock className="w-3.5 h-3.5 text-amber-300" />
                Desbloquear las 12 clases
              </Link>
            </div>
          </div>

          <div className="relative z-10 pt-6 max-w-md space-y-1.5">
            <div className="flex items-center justify-between text-xs text-neutral-300 font-semibold">
              <span>
                {completedCount} de {totalCount} clases completadas
              </span>
              <span className="text-white font-bold">{percent}%</span>
            </div>
            <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-400 to-amber-300 transition-all duration-500"
                style={{ width: `${Math.max(4, percent)}%` }}
              />
            </div>
          </div>
        </section>

        {/* TARJETAS DE ACOMPAÑAMIENTO (VISIBLES PERO BLOQUEADAS CON UPGRADE LIMPIO) */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <button
            type="button"
            onClick={() => setLockedLessonModal("Clase en Vivo / Sala Virtual semanal")}
            className="text-left rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 flex items-center justify-between gap-3 hover:border-violet-300 transition-colors shadow-sm cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-violet-100 text-violet-700 flex items-center justify-center flex-shrink-0">
                <Video className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-neutral-900 truncate">
                  Clase Grupal en Vivo Semanal
                </p>
                <p className="text-xs text-neutral-500 truncate">
                  12 sesiones en vivo con Arnaldo para corregir técnica
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-neutral-100 border border-neutral-200 text-neutral-700 text-xs font-bold whitespace-nowrap flex-shrink-0">
              <Lock className="w-3 h-3" />
              Al inscribirte
            </span>
          </button>

          <button
            type="button"
            onClick={() => setLockedLessonModal("Sesiones de Revisión 1 a 1 (20 min)")}
            className="text-left rounded-2xl bg-white border border-neutral-200 p-4 sm:p-5 flex items-center justify-between gap-3 hover:border-violet-300 transition-colors shadow-sm cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center flex-shrink-0">
                <Calendar className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-neutral-900 truncate">
                  Partituras PDF + Avance guardado
                </p>
                <p className="text-xs text-neutral-500 truncate">
                  Guías descargables y sincronización desde celular o PC
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold whitespace-nowrap flex-shrink-0">
              Incluido
            </span>
          </button>
        </section>

        {/* MÓDULOS Y CLASES (DESBLOQUEADAS EN COLOR · BLOQUEADAS EN GRIS ESTILO MASTERCLASS) */}
        {loading ? (
          <div className="py-16 text-center text-sm text-neutral-500">
            Cargando clases del programa...
          </div>
        ) : (
          <div className="space-y-8">
            {modules.map((mod, mIdx) => {
              const modCompleted = mod.lessons.filter((l) =>
                progress.completedIds.includes(l.id)
              ).length
              return (
                <section key={mod.id} className="space-y-3.5">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div>
                      <p className="text-[11px] font-black uppercase tracking-wider text-violet-700">
                        Etapa {mIdx + 1} · {modCompleted}/{mod.lessons.length} completadas
                      </p>
                      <h2 className="text-lg sm:text-xl font-black text-neutral-900">
                        {mod.title}
                      </h2>
                    </div>
                    {mIdx === 0 ? (
                      <span className="px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-bold">
                        Adelanto desbloqueado
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-neutral-200/70 text-neutral-600 text-[11px] font-bold">
                        <Lock className="w-3 h-3" />
                        Programa completo
                      </span>
                    )}
                  </div>

                  {viewMode === "series" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                      {mod.lessons.map((lesson, lIdx) => {
                        const isUnlocked = unlockedIds.has(lesson.id)
                        const isDone = progress.completedIds.includes(lesson.id)
                        const duration = extractDuration(lesson.title)
                        const cleanTitle = cleanLessonTitle(lesson.title)
                        const savedSec = progress.playback[lesson.id]?.seconds || 0
                        const thumbUrl = thumbs[lesson.id]

                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => handleLessonClick(lesson, isUnlocked)}
                            className={`group text-left rounded-2xl border overflow-hidden transition-all cursor-pointer flex flex-col ${
                              isUnlocked
                                ? "bg-white border-neutral-200 hover:border-violet-400 hover:shadow-lg shadow-sm"
                                : "bg-neutral-100/80 border-neutral-200/80 opacity-65 hover:opacity-85 grayscale"
                            }`}
                          >
                            <div className="relative aspect-video w-full bg-[#13111c] overflow-hidden flex items-center justify-center">
                              {isUnlocked && thumbUrl ? (
                                <img
                                  src={thumbUrl}
                                  alt={cleanTitle}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                              ) : isUnlocked ? (
                                <img
                                  src={
                                    lIdx === 0
                                      ? "/images/curso/hero-stage.jpg"
                                      : "/images/curso/clase-multicamara.jpg"
                                  }
                                  alt={cleanTitle}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />
                              ) : (
                                <div className="w-full h-full bg-gradient-to-br from-neutral-800 via-neutral-900 to-black flex flex-col items-center justify-center gap-2 p-4 text-center">
                                  <span className="w-10 h-10 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-neutral-300">
                                    <Lock className="w-4 h-4" />
                                  </span>
                                  <span className="text-[11px] font-bold text-neutral-400">
                                    Disponible al inscribirte
                                  </span>
                                </div>
                              )}

                              {/* Etiquetas superiores */}
                              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/75 text-white text-[10px] font-bold">
                                {mIdx + 1}.{lIdx + 1}
                              </span>

                              {isUnlocked ? (
                                isDone ? (
                                  <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                                    <CheckCircle2 className="w-4 h-4" />
                                  </span>
                                ) : (
                                  <span className="absolute inset-0 bg-black/25 group-hover:bg-black/15 transition-colors flex items-center justify-center">
                                    <span className="w-11 h-11 rounded-full bg-white/95 text-neutral-950 flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform">
                                      <Play className="w-5 h-5 fill-current ml-0.5" />
                                    </span>
                                  </span>
                                )
                              ) : null}
                            </div>

                            <div className="p-3.5 sm:p-4 space-y-1.5 flex-1 flex flex-col justify-between">
                              <p className="text-sm font-bold text-neutral-900 leading-snug line-clamp-2">
                                {cleanTitle}
                              </p>
                              <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 pt-1">
                                <span className="inline-flex items-center gap-1 tabular-nums">
                                  <Clock className="w-3.5 h-3.5" />
                                  {duration ? `${duration} min` : "Video HD"}
                                  {savedSec > 5 ? ` · Min ${formatTimeShort(savedSec)}` : ""}
                                </span>
                                {isUnlocked ? (
                                  <span className="text-[11px] font-extrabold text-violet-700">
                                    {lIdx === 1 && !registeredEmail ? "Desbloquear →" : "Ver ahora →"}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-neutral-500">
                                    <Lock className="w-3 h-3" />
                                    Bloqueada
                                  </span>
                                )}
                              </div>
                            </div>
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {mod.lessons.map((lesson, lIdx) => {
                        const isUnlocked = unlockedIds.has(lesson.id)
                        const duration = extractDuration(lesson.title)
                        const cleanTitle = cleanLessonTitle(lesson.title)
                        return (
                          <button
                            key={lesson.id}
                            type="button"
                            onClick={() => handleLessonClick(lesson, isUnlocked)}
                            className={`w-full text-left rounded-xl border px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              isUnlocked
                                ? "bg-white border-neutral-200 hover:border-violet-400"
                                : "bg-neutral-100/80 border-neutral-200/70 opacity-65 hover:opacity-85"
                            }`}
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
                                  isUnlocked
                                    ? "bg-violet-600 text-white"
                                    : "bg-neutral-200 text-neutral-500"
                                }`}
                              >
                                {isUnlocked ? (
                                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                                ) : (
                                  <Lock className="w-3.5 h-3.5" />
                                )}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-bold text-neutral-900 truncate">
                                  {cleanTitle}
                                </p>
                                {duration && (
                                  <p className="text-xs text-neutral-500">{duration} min</p>
                                )}
                              </div>
                            </div>
                            <span className="text-xs font-bold text-violet-700 flex-shrink-0">
                              {isUnlocked
                                ? lIdx === 1 && !registeredEmail
                                  ? "Desbloquear"
                                  : "Ver clase"
                                : "Bloqueada"}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </main>

      {/* MODAL: REPRODUCTOR DE CLASE DESBLOQUEADA */}
      {activeLesson && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActiveLesson(null)}
        >
          <div
            className="bg-[#12121a] text-white border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-4xl p-4 sm:p-6 pb-6 space-y-4 shadow-2xl max-h-[94dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[11px] font-bold">
                  Adelanto del programa
                </span>
                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  {cleanLessonTitle(activeLesson.title)}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar reproductor"
                onClick={() => setActiveLesson(null)}
                className="p-2 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeLesson.preview_video_url ? (
              <VideoPlayer
                url={activeLesson.preview_video_url}
                title={cleanLessonTitle(activeLesson.title)}
                startSeconds={progress.playback[activeLesson.id]?.seconds || 0}
                onProgress={(sec, dur) => handlePlaybackProgress(activeLesson.id, sec, dur)}
                onEnded={() => {
                  if (!progress.completedIds.includes(activeLesson.id)) {
                    toggleComplete(activeLesson.id)
                  }
                }}
              />
            ) : (
              <div className="aspect-video rounded-2xl bg-black border border-white/10 flex flex-col items-center justify-center text-center p-6 space-y-2">
                <p className="text-sm font-bold text-white">Video en preparación</p>
                <p className="text-xs text-neutral-400 max-w-sm">
                  Esta clase requiere activar la migración 073 en Supabase para reproducirse como
                  adelanto público.
                </p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleComplete(activeLesson.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                    progress.completedIds.includes(activeLesson.id)
                      ? "bg-emerald-500/20 border border-emerald-400/40 text-emerald-200"
                      : "bg-white/10 hover:bg-white/15 text-white"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {progress.completedIds.includes(activeLesson.id)
                    ? "Clase completada"
                    : "Marcar como vista"}
                </button>

                {activeLesson.preview_pdf_url && (
                  <a
                    href={activeLesson.preview_pdf_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white"
                  >
                    <Download className="w-3.5 h-3.5 text-emerald-300" />
                    Descargar PDF
                  </a>
                )}
              </div>

              <Link
                href="/curso#comprar"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black transition-colors whitespace-nowrap"
              >
                Desbloquear las 12 clases <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: REGISTRO RÁPIDO PARA DESBLOQUEAR CLASE 1 */}
      {showEmailGate && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowEmailGate(false)}
        >
          <div
            className="bg-[#12121a] text-white border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 sm:p-6 pb-7 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold">
                  Adelanto exclusivo · Clase 1
                </span>
                <h3 className="text-lg font-black text-white mt-1">
                  Desbloquea la Clase 1 completa
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setShowEmailGate(false)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
              Deja tu nombre y correo para ver la primera clase completa ahora mismo dentro de la
              plataforma.
            </p>

            <form onSubmit={handleEmailGateSubmit} className="space-y-3">
              <input
                type="text"
                required
                autoComplete="name"
                value={leadForm.name}
                onChange={(e) => setLeadForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Tu nombre"
                className="w-full px-4 py-3 rounded-xl bg-white/[0.08] border border-white/20 text-base sm:text-sm text-white placeholder:text-neutral-400 outline-none focus:border-amber-400"
              />
              <input
                type="email"
                inputMode="email"
                required
                autoComplete="email"
                value={leadForm.email}
                onChange={(e) => setLeadForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="tu@correo.com"
                className="w-full px-4 py-3 rounded-xl bg-white/[0.08] border border-white/20 text-base sm:text-sm text-white placeholder:text-neutral-400 outline-none focus:border-amber-400"
              />
              <button
                type="submit"
                disabled={leadSubmitting}
                className="w-full py-3.5 rounded-xl bg-white hover:bg-neutral-200 text-neutral-950 text-sm font-black transition-colors cursor-pointer"
              >
                {leadSubmitting ? "Desbloqueando..." : "Ver Clase 1 ahora"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: CLASE BLOQUEADA -> UPGRADE AL PROGRAMA COMPLETO */}
      {lockedLessonModal && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setLockedLessonModal(null)}
        >
          <div
            className="bg-[#12121a] text-white border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 sm:p-6 pb-7 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[11px] font-bold">
                  <Lock className="w-3 h-3" />
                  Contenido del programa completo
                </span>
                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  {lockedLessonModal}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                onClick={() => setLockedLessonModal(null)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
              Inscríbete hoy para desbloquear las <strong className="text-white">5 etapas (12 clases HD)</strong>,
              todas las <strong className="text-white">partituras en PDF</strong> y las{" "}
              <strong className="text-white">12 clases grupales en vivo semanales</strong> con Arnaldo.
            </p>

            <div className="rounded-xl bg-white/[0.05] border border-white/10 p-3.5 flex items-baseline justify-between">
              <span className="text-xs font-semibold text-neutral-300">Pago único</span>
              <div className="text-right">
                <span className="text-xl font-black text-white">{formatCurrency(displayPrice)}</span>
                <span className="block text-[11px] text-amber-200 font-semibold">
                  {formatCurrency(Math.round(displayPrice / 12))} / semana
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <Link
                href="/curso#comprar"
                className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-sm font-black text-center transition-colors inline-flex items-center justify-center gap-2"
              >
                Desbloquear curso completo <ArrowRight className="w-4 h-4" />
              </Link>
              <button
                type="button"
                onClick={() => setLockedLessonModal(null)}
                className="w-full py-2 text-xs font-semibold text-neutral-400 hover:text-white cursor-pointer"
              >
                Seguir explorando el adelanto
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
