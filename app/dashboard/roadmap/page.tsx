"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import {
  Play,
  CheckCircle2,
  Video,
  FileText,
  ExternalLink,
  BookOpen,
  Calendar,
  Upload,
  Sparkles,
  LayoutGrid,
  List,
  ChevronRight,
  Pencil,
  Check,
  X,
  Lock,
} from "lucide-react"

interface CourseProduct {
  id: string
  title: string
  description: string | null
  access_scope?: "FULL" | "COURSE_ONLY"
}

interface Lesson {
  id: string
  module_id: string
  title: string
  description: string | null
  video_url: string
  pdf_url: string | null
  xp_value: number
  sort_order: number
  is_completed: boolean
  progress_seconds: number
  duration_seconds: number
  last_watched_at: string | null
}

interface Module {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: Lesson[]
}

function extractMeetingUrl(text?: string | null): string | null {
  if (!text) return null
  const m = text.match(/https?:\/\/[^\s]*(?:zoom\.us|meet\.google\.com)[^\s]*/i)
  return m ? m[0].replace(/[),.;]+$/, "") : null
}

function extractDurationFromTitle(title: string): string | null {
  const m = String(title || "").match(/\((\d{1,2}:\d{2})\)\s*$/)
  return m ? m[1] : null
}

function cleanLessonTitle(title: string): string {
  return String(title || "").replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, "").trim()
}

function formatDurationLabel(dur: string | null): string {
  if (!dur) return ""
  const [mm, ss] = dur.split(":").map(Number)
  if (mm === 0 && ss > 0) return `${ss} seg`
  return `${dur} min`
}

function formatTimeShort(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, "0")}`
}

type LocalProgressMap = Record<
  string,
  { status?: string; progress_seconds?: number; duration_seconds?: number; last_watched_at?: string }
>

function loadLocalProgress(userId?: string): LocalProgressMap {
  if (typeof window === "undefined" || !userId) return {}
  try {
    return JSON.parse(localStorage.getItem(`khora_lms_progress_${userId}`) || "{}")
  } catch {
    return {}
  }
}

export default function RoadmapPage() {
  const { profile } = useAuth()
  const [courses, setCourses] = useState<CourseProduct[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [viewMode, setViewMode] = useState<"netflix" | "list">("netflix")
  const [editingTitle, setEditingTitle] = useState(false)
  const [titleDraft, setTitleDraft] = useState("")
  const [savingTitle, setSavingTitle] = useState(false)
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [loading, setLoading] = useState(true)

  const isArnaldo = profile?.email?.toLowerCase() === "arnaldoallende@hotmail.com"
  const isTeacher =
    profile?.role === "TEACHER" || profile?.role === "ACADEMY" || Boolean(profile?.is_admin)

  useEffect(() => {
    if (!profile) return
    if (isTeacher && !isArnaldo) {
      setLoading(false)
      return
    }
    loadCourses()
  }, [profile, isTeacher, isArnaldo])

  useEffect(() => {
    if (selectedCourseId && profile) {
      loadCourseContent(selectedCourseId)
    }
  }, [selectedCourseId, profile])

  async function loadCourses() {
    setLoading(true)
    try {
      let available: CourseProduct[] = []

      if (isTeacher && profile?.teacherProfileId) {
        const { data } = await supabase
          .from("Product")
          .select("id, title, description")
          .eq("teacher_id", profile.teacherProfileId)
          .eq("type", "COURSE")
          .order("created_at", { ascending: false })
        available = (data || []) as CourseProduct[]
      } else if (profile?.studentProfileId) {
        const { data: purchases } = await supabase
          .from("Purchase")
          .select("product_id, access_scope, Product ( id, title, description, type )")
          .eq("student_id", profile.studentProfileId)
          .eq("status", "COMPLETED")
          .order("created_at", { ascending: false })

        available = (purchases || [])
          .map((p: any) => {
            const prod = Array.isArray(p.Product) ? p.Product[0] : p.Product
            if (!prod || prod.type !== "COURSE") return null
            return {
              id: prod.id,
              title: prod.title,
              description: prod.description,
              access_scope: p.access_scope === "COURSE_ONLY" ? "COURSE_ONLY" : "FULL",
            } as CourseProduct
          })
          .filter(Boolean) as CourseProduct[]
      }

      setCourses(available)
      if (available.length > 0) {
        setSelectedCourseId(available[0].id)
      } else {
        setModules([])
        setLoading(false)
      }
    } catch {
      setLoading(false)
    }
  }

  async function loadCourseContent(productId: string) {
    setLoading(true)
    try {
      const { data: modData } = await supabase
        .from("Module")
        .select("id, title, description, sort_order")
        .eq("product_id", productId)
        .order("sort_order", { ascending: true })

      const modIds = (modData || []).map((m: any) => m.id)
      let lessonsData: any[] = []
      if (modIds.length > 0) {
        const { data: lData } = await supabase
          .from("Lesson")
          .select("*")
          .in("module_id", modIds)
          .order("sort_order", { ascending: true })
        lessonsData = lData || []
      }

      const progressMap = new Map<
        string,
        { status: string; progress_seconds: number; duration_seconds: number; last_watched_at: string | null }
      >()

      // 1) Progreso local (respaldo inmediato y modo vista previa del profesor)
      const localMap = loadLocalProgress(profile?.id)
      for (const [lid, val] of Object.entries(localMap)) {
        progressMap.set(lid, {
          status: val.status || "PENDING",
          progress_seconds: Number(val.progress_seconds || 0),
          duration_seconds: Number(val.duration_seconds || 0),
          last_watched_at: val.last_watched_at || null,
        })
      }

      // 2) Progreso real en Supabase (fuente principal para alumnos)
      if (profile?.studentProfileId && lessonsData.length > 0) {
        const { data: progData } = await supabase
          .from("StudentProgress")
          .select("*")
          .eq("student_id", profile.studentProfileId)
          .in(
            "lesson_id",
            lessonsData.map((l) => l.id)
          )
        for (const row of progData || []) {
          progressMap.set(row.lesson_id, {
            status: row.status || "PENDING",
            progress_seconds: Number(row.progress_seconds || 0),
            duration_seconds: Number(row.duration_seconds || 0),
            last_watched_at: row.last_watched_at || row.completed_at || null,
          })
        }
      }

      const grouped: Module[] = (modData || []).map((m: any) => ({
        id: m.id,
        title: m.title,
        description: m.description,
        sort_order: m.sort_order,
        lessons: lessonsData
          .filter((l) => l.module_id === m.id)
          .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
          .map((l) => {
            const p = progressMap.get(l.id)
            return {
              id: l.id,
              module_id: l.module_id,
              title: l.title,
              description: l.description || null,
              video_url: l.video_url || "",
              pdf_url: l.pdf_url || null,
              xp_value: Number(l.xp_value || 50),
              sort_order: Number(l.sort_order || 0),
              is_completed: p?.status === "COMPLETED",
              progress_seconds: p?.progress_seconds || 0,
              duration_seconds: p?.duration_seconds || 0,
              last_watched_at: p?.last_watched_at || null,
            }
          }),
      }))

      setModules(grouped)
      setLoading(false)

      // Cargar miniaturas HD de Vimeo en segundo plano vía oEmbed, filtrando logos/intros (< 15 KB)
      const allLessons = grouped.flatMap((m) => m.lessons)
      const rawFetched: Array<{ id: string; url: string; bytes: number }> = []
      await Promise.all(
        allLessons.map(async (l) => {
          if (!l.video_url || !/vimeo\.com/i.test(l.video_url)) return
          try {
            const res = await fetch(
              `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(l.video_url)}`
            )
            if (!res.ok) return
            const data = await res.json()
            if (!data?.thumbnail_url) return
            const hdUrl = String(data.thumbnail_url).replace(/_\d+x\d+/, "_640")
            const imgRes = await fetch(hdUrl)
            if (!imgRes.ok) return
            const blob = await imgRes.blob()
            rawFetched.push({ id: l.id, url: hdUrl, bytes: blob.size })
          } catch {
            // fallback visual limpio si falla red
          }
        })
      )
      // Solo usar miniaturas reales de estudio (>= 15 KB); si es logo/intro (< 15 KB), rotar entre las reales del curso
      const realThumbs = rawFetched.filter((x) => x.bytes >= 15_000).map((x) => x.url)
      const fetched: Record<string, string> = {}
      let fallbackIdx = 0
      for (const l of allLessons) {
        const match = rawFetched.find((x) => x.id === l.id)
        if (match && match.bytes >= 15_000) {
          fetched[l.id] = match.url
        } else if (realThumbs.length > 0) {
          fetched[l.id] = realThumbs[fallbackIdx % realThumbs.length]
          fallbackIdx++
        }
      }
      if (Object.keys(fetched).length > 0) {
        setThumbs((prev) => ({ ...prev, ...fetched }))
      }
    } catch {
      setLoading(false)
    }
  }

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || null
  const isCourseOnly = !isTeacher && activeCourse?.access_scope === "COURSE_ONLY"
  const flatLessons = modules.flatMap((m) => m.lessons.map((l) => ({ ...l, moduleTitle: m.title })))
  const totalLessons = flatLessons.length
  const completedLessons = flatLessons.filter((l) => l.is_completed).length
  const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0
  // Estilo Netflix: priorizar la última clase empezada sin terminar; si no, la primera sin ver
  const inProgressRecent = [...flatLessons]
    .filter((l) => !l.is_completed && l.progress_seconds > 5)
    .sort((a, b) =>
      String(b.last_watched_at || "").localeCompare(String(a.last_watched_at || ""))
    )[0]
  const nextLesson =
    inProgressRecent || flatLessons.find((l) => !l.is_completed) || flatLessons[0] || null
  const completedModules = modules.filter(
    (m) => m.lessons.length > 0 && m.lessons.every((l) => l.is_completed)
  ).length
  const meetingUrl = extractMeetingUrl(activeCourse?.description)

  async function handleSaveCourseTitle(e: React.FormEvent) {
    e.preventDefault()
    if (!activeCourse || !titleDraft.trim() || savingTitle) return
    setSavingTitle(true)
    const nextTitle = titleDraft.trim()
    try {
      const { error } = await supabase
        .from("Product")
        .update({ title: nextTitle })
        .eq("id", activeCourse.id)
      if (!error) {
        setCourses((prev) =>
          prev.map((c) => (c.id === activeCourse.id ? { ...c, title: nextTitle } : c))
        )
        setEditingTitle(false)
      }
    } finally {
      setSavingTitle(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (profile && isTeacher && !isArnaldo) {
    return (
      <div className="max-w-xl mx-auto py-20 px-4 text-center space-y-4">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-600 flex items-center justify-center">
          <BookOpen className="w-6 h-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Acceso restringido</h1>
        <p className="text-sm text-slate-500">
          El Roadmap LMS está habilitado únicamente para el administrador en esta etapa.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
        >
          Volver al inicio
        </Link>
      </div>
    )
  }

  if (courses.length === 0) {
    return (
      <div className="max-w-3xl mx-auto py-12 px-4">
        <div className="bg-white rounded-[32px] border border-dashed border-neutral-200 p-10 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center mx-auto">
            <BookOpen className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-black text-neutral-900">
            {isTeacher ? "Aún no tienes un Programa / Curso creado" : "Aún no tienes un Programa activo"}
          </h1>
          <p className="text-sm text-neutral-500 max-w-md mx-auto">
            {isTeacher
              ? "Crea tu Programa en Productos y carga tus clases de Vimeo en Mis Cursos para verlo aquí tal como lo verán tus alumnos."
              : "Cuando te inscribas en un programa con tu profesor, aquí aparecerán todas tus clases y tu avance."}
          </p>
          {isTeacher && (
            <Link
              href="/dashboard/productos"
              className="inline-flex items-center gap-2 px-6 py-3 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-600 transition-colors"
            >
              Crear programa en Productos →
            </Link>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto space-y-7 pb-16 font-sans">
      {/* Selector superior si hay más de un programa + switch vista */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {courses.length > 1 &&
            courses.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCourseId(c.id)}
                className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                  c.id === selectedCourseId
                    ? "bg-neutral-950 text-white shadow-sm"
                    : "bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
                }`}
              >
                {c.title}
              </button>
            ))}
        </div>

        <div className="inline-flex items-center bg-white border border-neutral-200 rounded-xl p-1 gap-1">
          <button
            type="button"
            onClick={() => setViewMode("netflix")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              viewMode === "netflix" ? "bg-neutral-950 text-white" : "text-neutral-500 hover:text-neutral-900"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Serie
          </button>
          <button
            type="button"
            onClick={() => setViewMode("list")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
              viewMode === "list" ? "bg-neutral-950 text-white" : "text-neutral-500 hover:text-neutral-900"
            }`}
          >
            <List className="w-3.5 h-3.5" /> Lista
          </button>
        </div>
      </div>

      {/* HERO CINEMATOGRÁFICO ESTILO NETFLIX ("CONTINUAR VIENDO") */}
      <div className="relative overflow-hidden rounded-[32px] bg-neutral-950 text-white shadow-2xl border border-neutral-800/80">
        {nextLesson && thumbs[nextLesson.id] && (
          <div className="absolute inset-y-0 right-0 w-full md:w-[62%] pointer-events-none">
            <img
              src={thumbs[nextLesson.id]}
              alt=""
              className="w-full h-full object-cover object-center opacity-70 md:opacity-95"
            />
            <div className="absolute inset-0 bg-gradient-to-r from-neutral-950 via-neutral-950/40 via-25% to-transparent" />
          </div>
        )}

        <div className="relative z-10 p-6 sm:p-9 lg:p-11 flex flex-col justify-between gap-6 max-w-2xl">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-violet-600 text-white">
                <Sparkles className="w-3 h-3" />
                {inProgressRecent || completedLessons > 0 ? "Continuar viendo" : "Empieza aquí"}
              </span>
              <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-white/10 text-neutral-200 border border-white/10">
                Hito {Math.min(modules.length, completedModules + (completedLessons === totalLessons ? 0 : 1))} de {modules.length || 3}
              </span>
              {isTeacher && (
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-300 border border-amber-400/20">
                  Vista previa alumno
                </span>
              )}
            </div>

            {editingTitle && isTeacher ? (
              <form onSubmit={handleSaveCourseTitle} className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  value={titleDraft}
                  onChange={(e) => setTitleDraft(e.target.value)}
                  autoFocus
                  placeholder="Nombre del programa o curso"
                  className="bg-white/10 border border-violet-400/50 rounded-xl px-3 py-1.5 text-xs font-bold text-white placeholder-neutral-400 outline-none focus:border-violet-300 min-w-[240px]"
                />
                <button
                  type="submit"
                  disabled={savingTitle}
                  className="p-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
                  title="Guardar nombre"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setEditingTitle(false)}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-neutral-300 cursor-pointer"
                  title="Cancelar"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold uppercase tracking-widest text-violet-300">
                  {activeCourse?.title}
                </p>
                {isTeacher && activeCourse && (
                  <button
                    type="button"
                    onClick={() => {
                      setTitleDraft(activeCourse.title)
                      setEditingTitle(true)
                    }}
                    className="p-1 rounded-md bg-white/10 hover:bg-white/20 text-violet-200 transition-colors cursor-pointer"
                    title="Editar nombre del curso"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            <h1 className="text-2xl sm:text-4xl font-black tracking-tight leading-tight text-white">
              {nextLesson ? cleanLessonTitle(nextLesson.title) : activeCourse?.title}
            </h1>

            <p className="text-sm text-neutral-300 leading-relaxed">
              {nextLesson
                ? `${nextLesson.moduleTitle}. Estudia la clase y luego sube un video corto practicando para tu revisión 1 a 1.`
                : activeCourse?.description}
            </p>
          </div>

          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              {nextLesson && (
                <Link
                  href={`/dashboard/leccion?productId=${activeCourse?.id}&moduleId=${nextLesson.module_id}&lessonId=${nextLesson.id}`}
                  className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-violet-50 font-black text-xs uppercase tracking-wider transition-all shadow-lg hover:-translate-y-0.5"
                >
                  <Play className="w-4 h-4 fill-neutral-950" />
                  {inProgressRecent
                    ? `Reanudar (${formatTimeShort(inProgressRecent.progress_seconds)})`
                    : completedLessons > 0
                      ? "Reproducir siguiente clase"
                      : "Comenzar ahora"}
                </Link>
              )}

              {isCourseOnly ? (
                <button
                  type="button"
                  onClick={() => setShowUpgradeModal(true)}
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-white/5 hover:bg-white/10 text-neutral-300 border border-white/10 font-bold text-xs transition-all cursor-pointer"
                  title="Disponible con Mentoría 1 a 1"
                >
                  <Lock className="w-3.5 h-3.5 text-amber-400" />
                  Subir video de práctica
                </button>
              ) : (
                <Link
                  href={
                    nextLesson
                      ? `/dashboard/revisiones?accion=subir&productId=${activeCourse?.id || ""}&lessonId=${nextLesson.id}`
                      : "/dashboard/revisiones?accion=subir"
                  }
                  className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-bold text-xs transition-all backdrop-blur-sm"
                >
                  <Upload className="w-4 h-4 text-violet-300" />
                  Subir video de práctica
                </Link>
              )}
            </div>

            {/* Progreso general */}
            <div className="space-y-1.5 max-w-md">
              <div className="flex items-center justify-between text-[11px] font-bold text-neutral-300">
                <span>
                  {completedLessons} de {totalLessons} clases completadas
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
      </div>

      {/* FRANJA DE ACOMPAÑAMIENTO: REVISIÓN 1:1 + CLASE EN VIVO */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-neutral-200/80 rounded-[24px] p-5 flex items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-neutral-900">Tu Sesión de Revisión 1 a 1</h2>
              <p className="text-xs text-neutral-500 truncate">
                20 min semanales para corregir lo que subiste en video
              </p>
            </div>
          </div>
          {isCourseOnly ? (
            <button
              type="button"
              onClick={() => setShowUpgradeModal(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-100 hover:bg-amber-50 text-neutral-500 hover:text-amber-800 border border-neutral-200/80 text-xs font-bold transition-colors flex-shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5 text-amber-500" />
              Upgrade 1 a 1
            </button>
          ) : (
            <Link
              href="/dashboard/revisiones"
              className="px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-900 hover:text-white text-neutral-800 text-xs font-bold transition-colors flex-shrink-0"
            >
              Ver agenda
            </Link>
          )}
        </div>

        <div className="bg-violet-50/70 border border-violet-200/80 rounded-[24px] p-5 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-violet-600 text-white flex items-center justify-center flex-shrink-0">
              <Video className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-black text-neutral-900">Clase en Vivo / Sala Virtual</h2>
              <p className="text-xs text-neutral-600">
                Acceso directo a tu sala semanal con el profesor
              </p>
            </div>
          </div>
          {meetingUrl ? (
            <a
              href={meetingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold transition-colors flex-shrink-0"
            >
              Entrar <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : isTeacher ? (
            <Link
              href="/dashboard/productos"
              className="px-3.5 py-2 bg-white border border-violet-200 text-violet-700 rounded-xl text-[11px] font-bold hover:bg-violet-100/50 transition-colors flex-shrink-0"
            >
              Agregar enlace →
            </Link>
          ) : (
            <Link
              href="/dashboard/revisiones?accion=subir"
              className="px-4 py-2 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-bold transition-colors flex-shrink-0"
            >
              Enviar video
            </Link>
          )}
        </div>
      </div>

      {/* MÓDULOS ESTILO CARRUSEL NETFLIX O LISTA */}
      {modules.length === 0 ? (
        <div className="bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-3">
          <p className="text-sm font-bold text-neutral-800">Este curso aún no tiene módulos cargados.</p>
          {isTeacher && (
            <Link
              href={`/dashboard/cursos/editor?productId=${activeCourse?.id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-violet-600 transition-colors"
            >
              Cargar mis clases de Vimeo →
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {modules.map((mod, mIdx) => {
            const modDone = mod.lessons.filter((l) => l.is_completed).length
            return (
              <section key={mod.id} className="space-y-3.5">
                <div className="flex items-end justify-between gap-4 px-1">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-black uppercase tracking-widest text-violet-600">
                        Temporada {mIdx + 1} · Hito {mIdx + 1}
                      </span>
                      <span className="text-[11px] font-bold text-neutral-400">
                        · {modDone}/{mod.lessons.length} vistas
                      </span>
                    </div>
                    <h2 className="text-lg sm:text-xl font-black text-neutral-900 leading-tight">
                      {mod.title}
                    </h2>
                    {mod.description && (
                      <p className="text-xs text-neutral-500 mt-0.5">{mod.description}</p>
                    )}
                  </div>
                </div>

                {viewMode === "netflix" ? (
                  <div className="flex gap-4 overflow-x-auto pb-3 snap-x snap-mandatory scrollbar-thin">
                    {mod.lessons.map((lesson, lIdx) => {
                      const thumb = thumbs[lesson.id]
                      const dur = extractDurationFromTitle(lesson.title)
                      const isNext = nextLesson?.id === lesson.id
                      return (
                        <Link
                          key={lesson.id}
                          href={`/dashboard/leccion?productId=${activeCourse?.id}&moduleId=${mod.id}&lessonId=${lesson.id}`}
                          className={`group snap-start flex-shrink-0 w-[260px] sm:w-[285px] rounded-[24px] bg-white border overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-xl ${
                            isNext
                              ? "border-violet-500 ring-2 ring-violet-500/20 shadow-md"
                              : lesson.is_completed
                                ? "border-emerald-200"
                                : "border-neutral-200/80 shadow-sm"
                          }`}
                        >
                          {/* Thumbnail 16:9 */}
                          <div className="relative aspect-video bg-neutral-900 overflow-hidden">
                            {thumb ? (
                              <img
                                src={thumb}
                                alt={cleanLessonTitle(lesson.title)}
                                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-full h-full bg-gradient-to-br from-neutral-800 via-neutral-900 to-violet-950 flex items-center justify-center">
                                <Play className="w-9 h-9 text-white/40" />
                              </div>
                            )}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />

                            {/* Play hover */}
                            <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                              <div className="w-12 h-12 rounded-full bg-white/95 text-neutral-950 flex items-center justify-center shadow-xl">
                                <Play className="w-5 h-5 fill-neutral-950 ml-0.5" />
                              </div>
                            </div>

                            {/* Badges top */}
                            <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between gap-2">
                              {lesson.is_completed ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500 text-white text-[10px] font-black shadow">
                                  <CheckCircle2 className="w-3 h-3" /> Vista
                                </span>
                              ) : lesson.progress_seconds > 5 ? (
                                <span className="px-2.5 py-1 rounded-full bg-violet-600 text-white text-[10px] font-black shadow">
                                  En curso · {formatTimeShort(lesson.progress_seconds)}
                                </span>
                              ) : isNext ? (
                                <span className="px-2.5 py-1 rounded-full bg-violet-600 text-white text-[10px] font-black shadow">
                                  Siguiente
                                </span>
                              ) : (
                                <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white/90 text-[10px] font-bold">
                                  Episodio {lIdx + 1}
                                </span>
                              )}

                              {dur && (
                                <span className="px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-bold">
                                  {dur}
                                </span>
                              )}
                            </div>

                            {/* Barra de progreso Netflix (vista 100% o % avanzado) */}
                            {lesson.is_completed ? (
                              <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-emerald-400" />
                            ) : lesson.progress_seconds > 5 && lesson.duration_seconds > 0 ? (
                              <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-white/25">
                                <div
                                  className="h-full bg-violet-500"
                                  style={{
                                    width: `${Math.min(
                                      98,
                                      Math.max(5, Math.round((lesson.progress_seconds / lesson.duration_seconds) * 100))
                                    )}%`,
                                  }}
                                />
                              </div>
                            ) : null}
                          </div>

                          {/* Card body */}
                          <div className="p-4 space-y-1.5">
                            <h3 className="text-sm font-black text-neutral-900 line-clamp-2 leading-snug group-hover:text-violet-700 transition-colors">
                              {cleanLessonTitle(lesson.title)}
                            </h3>
                            <div className="flex items-center justify-between text-[11px] text-neutral-400 font-semibold">
                              <span>{lesson.pdf_url ? "Video + Partitura PDF" : "Clase en video"}</span>
                              <span className="inline-flex items-center text-violet-600 font-bold group-hover:translate-x-0.5 transition-transform">
                                Ver <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                ) : (
                  <div className="bg-white rounded-[24px] border border-neutral-200/80 p-4 space-y-2 shadow-sm">
                    {mod.lessons.map((lesson, lIdx) => {
                      const dur = extractDurationFromTitle(lesson.title)
                      return (
                        <Link
                          key={lesson.id}
                          href={`/dashboard/leccion?productId=${activeCourse?.id}&moduleId=${mod.id}&lessonId=${lesson.id}`}
                          className={`group flex items-center justify-between gap-4 p-3.5 rounded-2xl border transition-all ${
                            lesson.is_completed
                              ? "bg-emerald-50/50 border-emerald-200/80"
                              : "bg-neutral-50/60 border-neutral-200/70 hover:bg-white hover:border-violet-300"
                          }`}
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            <div
                              className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                                lesson.is_completed
                                  ? "bg-emerald-500 text-white"
                                  : "bg-white border border-neutral-200 text-violet-600 group-hover:bg-violet-600 group-hover:text-white"
                              }`}
                            >
                              {lesson.is_completed ? (
                                <CheckCircle2 className="w-5 h-5" />
                              ) : (
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-bold text-neutral-900 truncate">
                                {cleanLessonTitle(lesson.title) || `Clase ${lIdx + 1}`}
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
                            {lesson.is_completed ? "Repasar" : "Ver clase"}
                          </span>
                        </Link>
                      )
                    })}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      )}

      {/* MODAL UPGRADE MENTORÍA 1 A 1 (PARA ACCESOS B2B / COURSE_ONLY) */}
      {showUpgradeModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="w-11 h-11 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center flex-shrink-0">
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

            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-neutral-900">
                Desbloquea tu Mentoría 1 a 1
              </h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Tu acceso actual incluye todas las clases grabadas y partituras en PDF. Con el
                upgrade a <strong>Mentoría 1 a 1</strong> obtienes:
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
                Plan de cierre con grabación profesional de tu canción
              </li>
            </ul>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUpgradeModal(false)}
                className="px-4 py-2.5 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                Seguir con el curso
              </button>
              <a
                href="https://wa.me/56982071485?text=Hola%20Arnaldo%2C%20tengo%20el%20curso%20grabado%20en%20Khora%20y%20quiero%20hacer%20el%20upgrade%20a%20la%20Mentor%C3%ADa%201%20a%201"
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
