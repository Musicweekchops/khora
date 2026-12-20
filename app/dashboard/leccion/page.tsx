"use client"

import React, { useState, useEffect, Suspense } from "react"
import Link from "next/link"
import { useSearchParams, useRouter } from "next/navigation"
import confetti from "canvas-confetti"
import {
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  ChevronLeft,
  ChevronRight,
  Play,
  Upload,
  Lock,
} from "lucide-react"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import VideoPlayer from "@/components/ui/VideoPlayer"

interface LessonData {
  id: string
  module_id: string
  product_id?: string | null
  title: string
  description: string | null
  video_url: string
  pdf_url: string | null
  xp_value: number
  sort_order: number
}

interface ModuleWithLessons {
  id: string
  title: string
  sort_order: number
  lessons: LessonData[]
}

function cleanLessonTitle(title: string): string {
  return String(title || "").replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, "").trim()
}

function extractDuration(title: string): string | null {
  const m = String(title || "").match(/\((\d{1,2}:\d{2})\)\s*$/)
  return m ? m[1] : null
}

function computeTier(xp: number): "S" | "A" | "B" | "C" | "D" | "UNRANKED" {
  if (xp >= 2500) return "S"
  if (xp >= 1500) return "A"
  if (xp >= 800) return "B"
  if (xp >= 350) return "C"
  if (xp > 0) return "D"
  return "UNRANKED"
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

function saveLocalProgress(
  userId: string | undefined,
  lessonId: string,
  patch: { status?: string; progress_seconds?: number; duration_seconds?: number; last_watched_at?: string }
) {
  if (typeof window === "undefined" || !userId || !lessonId) return
  try {
    const map = loadLocalProgress(userId)
    map[lessonId] = { ...(map[lessonId] || {}), ...patch }
    localStorage.setItem(`khora_lms_progress_${userId}`, JSON.stringify(map))
  } catch {
    // ignore storage quota errors
  }
}

function LessonPlayerInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { profile } = useAuth()
  const lessonId = searchParams.get("lessonId")
  const paramProductId = searchParams.get("productId")

  const [lesson, setLesson] = useState<LessonData | null>(null)
  const [playlist, setPlaylist] = useState<ModuleWithLessons[]>([])
  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set())
  const [startSeconds, setStartSeconds] = useState(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [isCourseOnly, setIsCourseOnly] = useState(false)
  const lastRemoteSaveRef = React.useRef(0)

  useEffect(() => {
    if (!lessonId || !profile) return
    loadLessonAndPlaylist()
  }, [lessonId, profile])

  async function loadLessonAndPlaylist() {
    setLoading(true)
    try {
      const { data: lData } = await supabase
        .from("Lesson")
        .select("*")
        .eq("id", lessonId)
        .maybeSingle()

      if (!lData) {
        setLesson(null)
        setLoading(false)
        return
      }

      const currentLesson: LessonData = {
        id: lData.id,
        module_id: lData.module_id,
        product_id: lData.product_id || paramProductId || null,
        title: lData.title,
        description: lData.description || null,
        video_url: lData.video_url || "",
        pdf_url: lData.pdf_url || null,
        xp_value: Number(lData.xp_value || 50),
        sort_order: Number(lData.sort_order || 0),
      }
      setLesson(currentLesson)

      let targetProductId = currentLesson.product_id
      if (!targetProductId && currentLesson.module_id) {
        const { data: mRow } = await supabase
          .from("Module")
          .select("product_id")
          .eq("id", currentLesson.module_id)
          .maybeSingle()
        targetProductId = mRow?.product_id || null
      }

      if (targetProductId) {
        if (profile?.role === "STUDENT" && profile?.studentProfileId) {
          const { data: purchase } = await supabase
            .from("Purchase")
            .select("id, access_scope")
            .eq("student_id", profile.studentProfileId)
            .eq("product_id", targetProductId)
            .eq("status", "COMPLETED")
            .maybeSingle()

          if (!purchase) {
            setLesson(null)
            setLoading(false)
            return
          }
          setIsCourseOnly(purchase.access_scope === "COURSE_ONLY")
        }

        const { data: modData } = await supabase
          .from("Module")
          .select("id, title, sort_order")
          .eq("product_id", targetProductId)
          .order("sort_order", { ascending: true })

        const modIds = (modData || []).map((m: any) => m.id)
        if (modIds.length > 0) {
          const { data: allLessons } = await supabase
            .from("Lesson")
            .select("*")
            .in("module_id", modIds)
            .order("sort_order", { ascending: true })

          const grouped: ModuleWithLessons[] = (modData || []).map((m: any) => ({
            id: m.id,
            title: m.title,
            sort_order: Number(m.sort_order || 0),
            lessons: (allLessons || [])
              .filter((x: any) => x.module_id === m.id)
              .sort((a: any, b: any) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
              .map((x: any) => ({
                id: x.id,
                module_id: x.module_id,
                product_id: targetProductId,
                title: x.title,
                description: x.description || null,
                video_url: x.video_url || "",
                pdf_url: x.pdf_url || null,
                xp_value: Number(x.xp_value || 50),
                sort_order: Number(x.sort_order || 0),
              })),
          }))
          setPlaylist(grouped)

          const localMap = loadLocalProgress(profile?.id)
          const doneSet = new Set<string>()
          for (const [lid, v] of Object.entries(localMap)) {
            if (v.status === "COMPLETED") doneSet.add(lid)
          }
          let resumeSec = Number(localMap[currentLesson.id]?.progress_seconds || 0)
          if (localMap[currentLesson.id]?.status === "COMPLETED") resumeSec = 0

          if (profile?.studentProfileId && allLessons && allLessons.length > 0) {
            const { data: prog } = await supabase
              .from("StudentProgress")
              .select("*")
              .eq("student_id", profile.studentProfileId)
              .in(
                "lesson_id",
                allLessons.map((x: any) => x.id)
              )
            for (const p of prog || []) {
              if (p.status === "COMPLETED") doneSet.add(p.lesson_id)
              if (p.lesson_id === currentLesson.id) {
                resumeSec = p.status === "COMPLETED" ? 0 : Number(p.progress_seconds || 0)
              }
            }
          }
          setCompletedIds(doneSet)
          setStartSeconds(resumeSec)
        }
      }
    } finally {
      setLoading(false)
    }
  }

  const flatPlaylist = playlist.flatMap((m) => m.lessons)
  const currentIndex = flatPlaylist.findIndex((x) => x.id === lesson?.id)
  const prevLesson = currentIndex > 0 ? flatPlaylist[currentIndex - 1] : null
  const nextLesson =
    currentIndex >= 0 && currentIndex < flatPlaylist.length - 1
      ? flatPlaylist[currentIndex + 1]
      : null
  const isCompleted = lesson ? completedIds.has(lesson.id) : false

  async function handlePlaybackProgress(seconds: number, duration: number) {
    if (!lesson || !profile) return
    const nowIso = new Date().toISOString()
    saveLocalProgress(profile.id, lesson.id, {
      progress_seconds: seconds,
      duration_seconds: duration,
      last_watched_at: nowIso,
    })

    if (!profile.studentProfileId) return
    const now = Date.now()
    if (now - lastRemoteSaveRef.current < 5000) return
    lastRemoteSaveRef.current = now

    const status = completedIds.has(lesson.id) ? "COMPLETED" : "PENDING"
    await supabase
      .from("StudentProgress")
      .upsert(
        {
          student_id: profile.studentProfileId,
          lesson_id: lesson.id,
          status,
          progress_seconds: seconds,
          duration_seconds: duration,
          last_watched_at: nowIso,
        },
        { onConflict: "student_id,lesson_id" }
      )
      .then(() => {}, () => {})
  }

  async function handleMarkAsCompleted() {
    if (!lesson || isCompleted || saving) return
    setSaving(true)
    const nowIso = new Date().toISOString()
    try {
      saveLocalProgress(profile?.id, lesson.id, {
        status: "COMPLETED",
        last_watched_at: nowIso,
      })

      if (profile?.studentProfileId) {
        const { error: upErr } = await supabase.from("StudentProgress").upsert(
          {
            student_id: profile.studentProfileId,
            lesson_id: lesson.id,
            status: "COMPLETED",
            completed_at: nowIso,
            last_watched_at: nowIso,
          },
          { onConflict: "student_id,lesson_id" }
        )
        if (upErr && /last_watched_at/i.test(upErr.message || "")) {
          await supabase.from("StudentProgress").upsert(
            {
              student_id: profile.studentProfileId,
              lesson_id: lesson.id,
              status: "COMPLETED",
              completed_at: nowIso,
            },
            { onConflict: "student_id,lesson_id" }
          )
        }

        const { data: prevStats } = await supabase
          .from("StudentStats")
          .select("total_xp, current_streak")
          .eq("student_id", profile.studentProfileId)
          .maybeSingle()

        const nextXp = Number(prevStats?.total_xp || 0) + Number(lesson.xp_value || 50)
        const nextStreak = Math.max(1, Number(prevStats?.current_streak || 0) + 1)

        await supabase.from("StudentStats").upsert(
          {
            student_id: profile.studentProfileId,
            total_xp: nextXp,
            current_streak: nextStreak,
            last_practice_date: new Date().toISOString().slice(0, 10),
            tier: computeTier(nextXp),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "student_id" }
        )
      }

      setCompletedIds((prev) => new Set(prev).add(lesson.id))
      confetti({
        particleCount: 70,
        spread: 65,
        origin: { y: 0.65 },
        colors: ["#8b5cf6", "#10b981", "#ffffff"],
      })

      if (nextLesson) {
        setTimeout(() => {
          router.push(
            `/dashboard/leccion?productId=${lesson.product_id || ""}&moduleId=${nextLesson.module_id}&lessonId=${nextLesson.id}`
          )
        }, 950)
      }
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!lesson) {
    return (
      <div className="max-w-xl mx-auto py-16 text-center space-y-4">
        <p className="text-base font-bold text-neutral-900">No se encontró esta clase.</p>
        <button
          onClick={() => router.push("/dashboard/roadmap")}
          className="px-5 py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-bold"
        >
          Volver a Mi Programa
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto pb-12 font-sans">
      <div className="rounded-[32px] bg-neutral-950 text-white p-5 sm:p-7 shadow-2xl border border-neutral-800/80 space-y-6">
        {/* Top Cinema Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            onClick={() => router.push("/dashboard/roadmap")}
            className="inline-flex items-center gap-2 text-neutral-300 hover:text-white text-xs font-black uppercase tracking-widest transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Volver a Mi Programa
          </button>

          <div className="flex items-center gap-2">
            {currentIndex >= 0 && (
              <span className="px-3 py-1 rounded-full bg-white/10 text-neutral-300 text-[11px] font-bold">
                Clase {currentIndex + 1} de {flatPlaylist.length}
              </span>
            )}
            {lesson.pdf_url && (
              <a
                href={lesson.pdf_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/15 px-4 py-1.5 rounded-full text-xs font-bold text-white transition-colors"
              >
                <FileText className="w-3.5 h-3.5 text-violet-300" />
                Partitura PDF
                <Download className="w-3 h-3 opacity-70" />
              </a>
            )}
          </div>
        </div>

        {/* Main 2-Col Cinema + Playlist */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Video + Controls */}
          <div className="lg:col-span-8 space-y-5">
            <div className="w-full aspect-video bg-black rounded-[24px] overflow-hidden shadow-2xl border border-white/10">
              {lesson.video_url ? (
                <VideoPlayer
                  url={lesson.video_url}
                  title={cleanLessonTitle(lesson.title)}
                  startSeconds={startSeconds}
                  onProgress={handlePlaybackProgress}
                  onEnded={handleMarkAsCompleted}
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-neutral-400 text-sm">
                  Esta clase aún no tiene URL de video cargada.
                </div>
              )}
            </div>

            <div className="bg-white/5 border border-white/10 rounded-[24px] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    {extractDuration(lesson.title) && (
                      <span className="text-[11px] font-bold text-violet-300 uppercase tracking-wider">
                        {extractDuration(lesson.title)} min
                      </span>
                    )}
                    {isCompleted && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Completada
                      </span>
                    )}
                  </div>
                  <h1 className="text-xl sm:text-2xl font-black text-white">
                    {cleanLessonTitle(lesson.title)}
                  </h1>
                  {lesson.description && (
                    <p className="text-sm text-neutral-300 leading-relaxed">{lesson.description}</p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                <div className="flex items-center gap-2">
                  {prevLesson && (
                    <Link
                      href={`/dashboard/leccion?productId=${lesson.product_id || ""}&moduleId=${prevLesson.module_id}&lessonId=${prevLesson.id}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-neutral-200 text-xs font-bold transition-colors"
                    >
                      <ChevronLeft className="w-4 h-4" /> Anterior
                    </Link>
                  )}
                  {isCourseOnly ? (
                    <Link
                      href="/dashboard/roadmap"
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-neutral-400 text-xs font-bold transition-colors"
                      title="Disponible en Mentoría 1 a 1"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-400" /> Subir mi práctica (Mentoría)
                    </Link>
                  ) : (
                    <Link
                      href={`/dashboard/revisiones?accion=subir&productId=${lesson.product_id || ""}&lessonId=${lesson.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-neutral-200 text-xs font-bold transition-colors"
                    >
                      <Upload className="w-3.5 h-3.5 text-violet-300" /> Subir mi práctica
                    </Link>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={handleMarkAsCompleted}
                    disabled={isCompleted || saving}
                    className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer ${
                      isCompleted
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                        : "bg-violet-600 hover:bg-violet-500 text-white shadow-lg"
                    }`}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {isCompleted
                      ? "Clase completada"
                      : saving
                        ? "Guardando..."
                        : nextLesson
                          ? "Completar y seguir →"
                          : "Finalizar clase"}
                  </button>

                  {isCompleted && nextLesson && (
                    <Link
                      href={`/dashboard/leccion?productId=${lesson.product_id || ""}&moduleId=${nextLesson.module_id}&lessonId=${nextLesson.id}`}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white text-neutral-950 hover:bg-violet-50 text-xs font-black transition-colors"
                    >
                      Siguiente <ChevronRight className="w-4 h-4" />
                    </Link>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right: Contenido del Programa (Up-Next Playlist) */}
          <aside className="lg:col-span-4 bg-white/5 border border-white/10 rounded-[24px] p-4 max-h-[640px] overflow-y-auto space-y-4">
            <div className="px-1 flex items-center justify-between">
              <h2 className="text-xs font-black uppercase tracking-widest text-neutral-300">
                Contenido del Programa
              </h2>
              <span className="text-[11px] font-bold text-neutral-400">
                {completedIds.size}/{flatPlaylist.length}
              </span>
            </div>

            <div className="space-y-4">
              {playlist.map((mod, mIdx) => (
                <div key={mod.id} className="space-y-1.5">
                  <p className="px-2 text-[10px] font-black uppercase tracking-wider text-violet-300">
                    {mIdx + 1}. {mod.title}
                  </p>
                  <div className="space-y-1">
                    {mod.lessons.map((item) => {
                      const active = item.id === lesson.id
                      const done = completedIds.has(item.id)
                      const dur = extractDuration(item.title)
                      return (
                        <Link
                          key={item.id}
                          href={`/dashboard/leccion?productId=${lesson.product_id || ""}&moduleId=${mod.id}&lessonId=${item.id}`}
                          className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                            active
                              ? "bg-violet-600 text-white"
                              : "hover:bg-white/10 text-neutral-300"
                          }`}
                        >
                          <div className="flex-shrink-0">
                            {done ? (
                              <CheckCircle2
                                className={`w-4 h-4 ${active ? "text-white" : "text-emerald-400"}`}
                              />
                            ) : (
                              <Play
                                className={`w-3.5 h-3.5 ${active ? "fill-white text-white" : "text-neutral-400"}`}
                              />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold truncate">
                              {cleanLessonTitle(item.title)}
                            </p>
                            {dur && (
                              <p
                                className={`text-[10px] ${
                                  active ? "text-violet-200" : "text-neutral-500"
                                }`}
                              >
                                {dur} min
                              </p>
                            )}
                          </div>
                        </Link>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>
    </div>
  )
}

export default function LessonPlayerPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
        </div>
      }
    >
      <LessonPlayerInner />
    </Suspense>
  )
}
