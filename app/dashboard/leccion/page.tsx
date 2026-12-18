"use client"

import React, { useState, useEffect, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import confetti from "canvas-confetti"
import { ArrowLeft, CheckCircle2, Download, FileText } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import VideoPlayer from "@/components/ui/VideoPlayer"

interface LessonData {
  id: string
  module_id: string
  title: string
  description: string | null
  video_url: string
  pdf_url: string | null
  xp_value: number
}

function computeTier(xp: number): "S" | "A" | "B" | "C" | "D" | "UNRANKED" {
  if (xp >= 2500) return "S"
  if (xp >= 1500) return "A"
  if (xp >= 800) return "B"
  if (xp >= 350) return "C"
  if (xp > 0) return "D"
  return "UNRANKED"
}

function LessonPlayerInner() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { profile } = useAuth()
  const lessonId = searchParams.get("lessonId")

  const [lesson, setLesson] = useState<LessonData | null>(null)
  const [loading, setLoading] = useState(true)
  const [isCompleted, setIsCompleted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [showCompletionUI, setShowCompletionUI] = useState(false)

  useEffect(() => {
    if (!lessonId || !profile) return
    loadLesson()
  }, [lessonId, profile])

  async function loadLesson() {
    setLoading(true)
    try {
      const { data: lData } = await supabase
        .from("Lesson")
        .select("id, module_id, title, description, video_url, pdf_url, xp_value")
        .eq("id", lessonId)
        .maybeSingle()

      if (lData) {
        setLesson({
          id: lData.id,
          module_id: lData.module_id,
          title: lData.title,
          description: lData.description || null,
          video_url: lData.video_url || "",
          pdf_url: lData.pdf_url || null,
          xp_value: Number(lData.xp_value || 50),
        })
      }

      if (profile?.studentProfileId && lessonId) {
        const { data: prog } = await supabase
          .from("StudentProgress")
          .select("status")
          .eq("student_id", profile.studentProfileId)
          .eq("lesson_id", lessonId)
          .maybeSingle()
        if (prog?.status === "COMPLETED") {
          setIsCompleted(true)
        }
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleMarkAsCompleted() {
    if (!lesson || isCompleted || saving) return
    setSaving(true)
    try {
      if (profile?.studentProfileId) {
        await supabase.from("StudentProgress").upsert(
          {
            student_id: profile.studentProfileId,
            lesson_id: lesson.id,
            status: "COMPLETED",
            completed_at: new Date().toISOString(),
          },
          { onConflict: "student_id,lesson_id" }
        )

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

      setIsCompleted(true)
      setShowCompletionUI(true)
      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.6 },
        colors: ["#6366f1", "#8b5cf6", "#10b981", "#ffffff"],
      })

      setTimeout(() => {
        router.push("/dashboard/roadmap")
      }, 2200)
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
        <p className="text-base font-bold text-neutral-900">No se encontró esta lección.</p>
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
    <div className="max-w-5xl mx-auto space-y-6 pb-16 font-sans">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={() => router.push("/dashboard/roadmap")}
          className="inline-flex items-center gap-2 text-neutral-600 hover:text-neutral-900 text-xs font-black uppercase tracking-widest transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Volver a Mi Programa
        </button>

        {lesson.pdf_url && (
          <a
            href={lesson.pdf_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 bg-white border border-neutral-200 hover:border-violet-300 px-4 py-2 rounded-xl text-xs font-bold text-neutral-800 transition-colors shadow-sm"
          >
            <FileText className="w-4 h-4 text-violet-600" />
            Descargar Partitura / PDF
            <Download className="w-3.5 h-3.5 text-neutral-400" />
          </a>
        )}
      </div>

      {/* Video Player (Vimeo / YouTube nativo) */}
      <div className="w-full aspect-video bg-neutral-950 rounded-[28px] overflow-hidden shadow-xl border border-neutral-200/60">
        {lesson.video_url ? (
          <VideoPlayer url={lesson.video_url} />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-neutral-400 text-sm font-medium">
            Esta clase aún no tiene URL de video cargada.
          </div>
        )}
      </div>

      {/* Info + Botón Completar */}
      <div className="bg-white rounded-[28px] border border-neutral-200/80 p-6 sm:p-7 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-black text-neutral-900">{lesson.title}</h1>
          {lesson.description && (
            <p className="text-sm text-neutral-500 leading-relaxed">{lesson.description}</p>
          )}
        </div>

        <button
          onClick={handleMarkAsCompleted}
          disabled={isCompleted || saving}
          className={`flex-shrink-0 inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-xs font-black uppercase tracking-wider transition-all ${
            isCompleted
              ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
              : "bg-violet-600 hover:bg-violet-700 text-white shadow-md disabled:opacity-50"
          }`}
        >
          <CheckCircle2 className="w-4 h-4" />
          {isCompleted
            ? `Completada (+${lesson.xp_value} XP)`
            : saving
              ? "Guardando..."
              : `Marcar completada (+${lesson.xp_value} XP)`}
        </button>
      </div>

      {showCompletionUI && isCompleted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl space-y-3">
            <div className="w-16 h-16 bg-emerald-50 text-emerald-600 rounded-2xl flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <h2 className="text-xl font-black text-neutral-900">Clase completada</h2>
            <p className="text-sm text-neutral-500">
              Sumaste <strong className="text-violet-700">+{lesson.xp_value} XP</strong> a tu progreso. Volviendo a Mi Programa...
            </p>
          </div>
        </div>
      )}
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
