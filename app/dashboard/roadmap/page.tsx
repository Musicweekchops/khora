"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import { Flame, Trophy, PlayCircle, CheckCircle2, Video, FileText, ExternalLink, BookOpen } from "lucide-react"

interface CourseProduct {
  id: string
  title: string
  description: string | null
}

interface Lesson {
  id: string
  module_id: string
  title: string
  video_url: string
  pdf_url: string | null
  xp_value: number
  sort_order: number
  is_completed: boolean
}

interface Module {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: Lesson[]
}

interface StudentStats {
  total_xp: number
  current_streak: number
  tier: "S" | "A" | "B" | "C" | "D" | "UNRANKED"
}

const TIER_COLORS: Record<StudentStats["tier"], string> = {
  S: "from-yellow-400 to-amber-600 shadow-yellow-500/30",
  A: "from-rose-500 to-red-600 shadow-red-500/30",
  B: "from-violet-500 to-purple-600 shadow-purple-500/30",
  C: "from-blue-500 to-indigo-600 shadow-blue-500/30",
  D: "from-neutral-500 to-neutral-700 shadow-neutral-500/30",
  UNRANKED: "from-neutral-700 to-neutral-900",
}

function extractMeetingUrl(text?: string | null): string | null {
  if (!text) return null
  const m = text.match(/https?:\/\/[^\s]*(?:zoom\.us|meet\.google\.com)[^\s]*/i)
  return m ? m[0].replace(/[),.;]+$/, "") : null
}

export default function RoadmapPage() {
  const { profile } = useAuth()
  const [courses, setCourses] = useState<CourseProduct[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [stats, setStats] = useState<StudentStats>({
    total_xp: 0,
    current_streak: 0,
    tier: "UNRANKED",
  })
  const [loading, setLoading] = useState(true)

  const isTeacher = profile?.role === "TEACHER" || profile?.role === "ACADEMY" || Boolean(profile?.is_admin)

  useEffect(() => {
    if (!profile) return
    loadCourses()
  }, [profile])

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
          .select("product_id, Product ( id, title, description, type )")
          .eq("student_id", profile.studentProfileId)
          .eq("status", "COMPLETED")
          .order("created_at", { ascending: false })

        available = (purchases || [])
          .map((p: any) => (Array.isArray(p.Product) ? p.Product[0] : p.Product))
          .filter((prod: any) => prod && prod.type === "COURSE")
          .map((prod: any) => ({ id: prod.id, title: prod.title, description: prod.description }))

        const { data: stRow } = await supabase
          .from("StudentStats")
          .select("total_xp, current_streak, tier")
          .eq("student_id", profile.studentProfileId)
          .maybeSingle()

        if (stRow) {
          setStats({
            total_xp: Number(stRow.total_xp || 0),
            current_streak: Number(stRow.current_streak || 0),
            tier: (stRow.tier as StudentStats["tier"]) || "UNRANKED",
          })
        }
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
          .select("id, module_id, title, video_url, pdf_url, xp_value, sort_order")
          .in("module_id", modIds)
          .order("sort_order", { ascending: true })
        lessonsData = lData || []
      }

      const completedSet = new Set<string>()
      if (profile?.studentProfileId && lessonsData.length > 0) {
        const { data: progData } = await supabase
          .from("StudentProgress")
          .select("lesson_id, status")
          .eq("student_id", profile.studentProfileId)
          .eq("status", "COMPLETED")
          .in("lesson_id", lessonsData.map((l) => l.id))
        for (const row of progData || []) {
          completedSet.add(row.lesson_id)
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
          .map((l) => ({
            id: l.id,
            module_id: l.module_id,
            title: l.title,
            video_url: l.video_url || "",
            pdf_url: l.pdf_url || null,
            xp_value: Number(l.xp_value || 50),
            sort_order: Number(l.sort_order || 0),
            is_completed: completedSet.has(l.id),
          })),
      }))

      setModules(grouped)
    } finally {
      setLoading(false)
    }
  }

  const activeCourse = courses.find((c) => c.id === selectedCourseId) || null
  const totalLessons = modules.reduce((sum, m) => sum + m.lessons.length, 0)
  const completedLessons = modules.reduce(
    (sum, m) => sum + m.lessons.filter((l) => l.is_completed).length,
    0
  )
  const progressPct = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0
  const meetingUrl = extractMeetingUrl(activeCourse?.description)

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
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
              ? "Crea tu Programa de 12 Semanas en Productos y carga tus clases de Vimeo en Mis Cursos para verlo aquí tal como lo verán tus alumnos."
              : "Cuando te inscribas en un programa o curso con tu profesor, aquí aparecerán todas tus clases grabadas y tu progreso semanal."}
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
    <div className="max-w-4xl mx-auto space-y-6 pb-16 font-sans">
      {/* Selector si hay más de un curso */}
      {courses.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {courses.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCourseId(c.id)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                c.id === selectedCourseId
                  ? "bg-neutral-900 text-white"
                  : "bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              {c.title}
            </button>
          ))}
        </div>
      )}

      {/* HEADER DE PROGRESO */}
      <div className="bg-white p-6 sm:p-7 rounded-[28px] border border-neutral-200/80 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-violet-50 text-violet-700 border border-violet-200">
                {isTeacher ? "Vista previa alumno · Roadmap" : "Mi Programa"}
              </span>
              {totalLessons > 0 && (
                <span className="text-xs font-bold text-neutral-500">
                  {completedLessons} / {totalLessons} clases completadas · {progressPct}%
                </span>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-neutral-900 tracking-tight">
              {activeCourse?.title || "Mi Programa"}
            </h1>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto">
            <div className="bg-neutral-50 border border-neutral-200/80 px-3.5 py-2 rounded-2xl flex items-center gap-2">
              <Flame className="w-4 h-4 text-orange-500" />
              <div className="leading-tight">
                <p className="text-sm font-black text-neutral-900">{stats.current_streak}</p>
                <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">Racha</p>
              </div>
            </div>
            <div className="bg-neutral-50 border border-neutral-200/80 px-3.5 py-2 rounded-2xl flex items-center gap-2">
              <Trophy className="w-4 h-4 text-violet-600" />
              <div className="leading-tight">
                <p className="text-sm font-black text-neutral-900">{stats.total_xp} XP</p>
                <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">Tier {stats.tier}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Barra de progreso */}
        <div className="w-full h-2.5 bg-neutral-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-violet-600 rounded-full transition-all duration-500"
            style={{ width: `${Math.max(progressPct > 0 ? 4 : 0, progressPct)}%` }}
          />
        </div>
      </div>

      {/* BANNER SESIÓN GRUPAL EN VIVO (ZOOM) */}
      <div className="bg-violet-50/70 border border-violet-200/80 rounded-[24px] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-2xl bg-violet-600 text-white flex items-center justify-center flex-shrink-0 shadow-sm">
            <Video className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black text-neutral-900">
              Sesión Grupal en Vivo Semanal (Zoom)
            </h2>
            <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
              Estudia tu clase grabada en la semana y conéctate a la sesión grupal en vivo para corregir técnica, resolver dudas y tocar juntos.
            </p>
          </div>
        </div>
        {meetingUrl ? (
          <a
            href={meetingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-violet-600 hover:bg-violet-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-colors flex-shrink-0 shadow-sm"
          >
            Unirme al Zoom <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : isTeacher ? (
          <Link
            href="/dashboard/productos"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-white border border-violet-200 text-violet-700 rounded-xl text-[11px] font-bold hover:bg-violet-100/50 transition-colors flex-shrink-0"
          >
            Pega tu link de Zoom en la descripción del curso →
          </Link>
        ) : null}
      </div>

      {/* MÓDULOS Y CLASES REALES */}
      {modules.length === 0 ? (
        <div className="bg-white rounded-3xl border border-neutral-200 p-8 text-center space-y-3">
          <p className="text-sm font-bold text-neutral-800">Este curso aún no tiene módulos cargados.</p>
          {isTeacher && (
            <Link
              href={`/dashboard/cursos/editor?productId=${activeCourse?.id}`}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-violet-600 transition-colors"
            >
              Cargar mis 10 clases de Vimeo →
            </Link>
          )}
        </div>
      ) : (
        <div className="space-y-8">
          {modules.map((mod, mIdx) => {
            const modDone = mod.lessons.filter((l) => l.is_completed).length
            return (
              <section key={mod.id} className="bg-white rounded-[28px] border border-neutral-200/80 p-6 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-xl bg-neutral-900 text-white flex items-center justify-center text-xs font-black flex-shrink-0">
                      {mIdx + 1}
                    </div>
                    <div>
                      <h2 className="text-lg font-black text-neutral-900 leading-tight">{mod.title}</h2>
                      {mod.description && (
                        <p className="text-xs text-neutral-500 mt-0.5">{mod.description}</p>
                      )}
                    </div>
                  </div>
                  <span className="text-[11px] font-bold text-neutral-400 flex-shrink-0">
                    {modDone}/{mod.lessons.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {mod.lessons.map((lesson, lIdx) => (
                    <Link
                      key={lesson.id}
                      href={`/dashboard/leccion?moduleId=${mod.id}&lessonId=${lesson.id}`}
                      className={`group flex items-center justify-between gap-4 p-4 rounded-2xl border transition-all ${
                        lesson.is_completed
                          ? "bg-emerald-50/50 border-emerald-200/80 hover:bg-emerald-50"
                          : "bg-neutral-50/60 border-neutral-200/70 hover:bg-white hover:border-violet-300 hover:shadow-sm"
                      }`}
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                            lesson.is_completed
                              ? "bg-emerald-500 text-white"
                              : "bg-white border border-neutral-200 text-violet-600 group-hover:bg-violet-600 group-hover:text-white group-hover:border-violet-600 transition-colors"
                          }`}
                        >
                          {lesson.is_completed ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <PlayCircle className="w-5 h-5" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-neutral-900 truncate">
                            {lesson.title || `Clase ${lIdx + 1}`}
                          </p>
                          <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                              {lesson.is_completed ? "Completada" : "Video Vimeo"} · +{lesson.xp_value} XP
                            </span>
                            {lesson.pdf_url && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md">
                                <FileText className="w-3 h-3" /> Partitura PDF
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <span
                        className={`px-3.5 py-1.5 rounded-xl text-[11px] font-black flex-shrink-0 transition-colors ${
                          lesson.is_completed
                            ? "bg-white text-emerald-700 border border-emerald-200"
                            : "bg-violet-600 text-white group-hover:bg-violet-700"
                        }`}
                      >
                        {lesson.is_completed ? "Repasar" : "Ver clase ▶"}
                      </span>
                    </Link>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </div>
  )
}
