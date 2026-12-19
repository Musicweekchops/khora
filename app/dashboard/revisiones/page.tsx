"use client"

import React, { useEffect, useMemo, useState, Suspense } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import { useToast } from "@/components/ui/Toast"
import { getAvailableSlots } from "@/lib/availability"
import VideoExerciseRecorder from "@/components/students/VideoExerciseRecorder"
import ExerciseFeedbackModal, { SubmissionData } from "@/components/students/ExerciseFeedbackModal"
import {
  Calendar,
  Clock,
  Video,
  FileText,
  Music,
  Upload,
  CheckCircle2,
  XCircle,
  ExternalLink,
  MessageSquare,
  Play,
  ArrowLeft,
  Sparkles,
  User as UserIcon,
} from "lucide-react"

interface ReviewSessionRow {
  id: string
  student_id: string
  teacher_id: string
  product_id: string | null
  lesson_id: string | null
  submission_id: string | null
  date: string
  start_time: string
  end_time: string
  duration_minutes: number
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED"
  meeting_url: string | null
  student_notes: string | null
  teacher_notes: string | null
  created_at: string
  student?: {
    id: string
    User?: { name: string; email: string } | null
  } | null
  lesson?: { id: string; title: string } | null
  product?: { id: string; title: string } | null
  submission?: SubmissionRow | null
}

interface SubmissionRow {
  id: string
  student_id: string
  teacher_id: string
  product_id?: string | null
  lesson_id?: string | null
  task_id?: string | null
  title: string
  video_url: string | null
  attachment_url?: string | null
  submission_type?: "VIDEO" | "AUDIO" | "FILE"
  video_duration?: number | null
  student_notes?: string | null
  created_by: "STUDENT" | "TEACHER"
  status: "PENDING" | "IN_REVIEW" | "APPROVED" | "NEEDS_WORK"
  teacher_feedback_text?: string | null
  teacher_feedback_audio_url?: string | null
  teacher_feedback_video_url?: string | null
  timestamp_markers?: Array<{ time: number; note: string }> | null
  reviewed_at?: string | null
  created_at: string
  student?: {
    id: string
    User?: { id?: string; name: string; email: string } | null
  } | null
  lesson?: { id: string; title: string } | null
  product?: { id: string; title: string } | null
}

interface CourseOption {
  id: string
  title: string
  teacher_id: string
  description: string | null
}

interface LessonOption {
  id: string
  title: string
  module_id: string
}

function addMinutesToTime(hhmm: string, mins: number): string {
  const [h, m] = hhmm.split(":").map(Number)
  const total = h * 60 + m + mins
  const nh = Math.floor(total / 60) % 24
  const nm = total % 60
  return `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`
}

function extractMeetingUrl(desc?: string | null): string | null {
  const m = String(desc || "").match(/\[MEETING_URL:(https?:\/\/[^\]]+)\]/)
  return m ? m[1] : null
}

function getNext14Days(): string[] {
  const days: string[] = []
  const now = new Date()
  for (let i = 0; i < 14; i++) {
    const d = new Date(now)
    d.setDate(now.getDate() + i)
    days.push(d.toLocaleDateString("sv-SE"))
  }
  return days
}

function formatDayChip(dateStr: string) {
  const d = new Date(dateStr + "T12:00:00")
  const weekday = d.toLocaleDateString("es-CL", { weekday: "short" }).replace(".", "")
  const dayNum = d.getDate()
  return { weekday, dayNum }
}

function statusBadge(status: string) {
  switch (status) {
    case "APPROVED":
    case "COMPLETED":
      return "bg-emerald-50 text-emerald-700 border-emerald-200"
    case "NEEDS_WORK":
      return "bg-amber-50 text-amber-700 border-amber-200"
    case "IN_REVIEW":
    case "SCHEDULED":
      return "bg-violet-50 text-violet-700 border-violet-200"
    case "CANCELLED":
      return "bg-neutral-100 text-neutral-500 border-neutral-200"
    default:
      return "bg-blue-50 text-blue-700 border-blue-200"
  }
}

function statusLabel(status: string) {
  const map: Record<string, string> = {
    PENDING: "Pendiente",
    IN_REVIEW: "En revisión",
    APPROVED: "Aprobado",
    NEEDS_WORK: "Por mejorar",
    SCHEDULED: "Agendada",
    COMPLETED: "Completada",
    CANCELLED: "Cancelada",
  }
  return map[status] || status
}

function RevisionesInner() {
  const { profile, loading: authLoading } = useAuth()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const queryProductId = searchParams.get("productId")
  const queryLessonId = searchParams.get("lessonId")
  const queryAction = searchParams.get("accion")

  const isTeacher =
    profile?.role === "TEACHER" || profile?.role === "ACADEMY" || Boolean(profile?.is_admin)

  const [loading, setLoading] = useState(true)
  const [reviews, setReviews] = useState<ReviewSessionRow[]>([])
  const [submissions, setSubmissions] = useState<SubmissionRow[]>([])

  // Teacher tabs & feedback modals
  const [teacherTab, setTeacherTab] = useState<"agenda" | "materiales">("agenda")
  const [subFilter, setSubFilter] = useState<"pending" | "reviewed" | "all">("pending")
  const [selectedVideoSub, setSelectedVideoSub] = useState<SubmissionRow | null>(null)
  const [selectedFileSub, setSelectedFileSub] = useState<SubmissionRow | null>(null)
  const [fileFeedbackText, setFileFeedbackText] = useState("")
  const [fileFeedbackStatus, setFileFeedbackStatus] = useState<"APPROVED" | "NEEDS_WORK">("APPROVED")
  const [savingFileFeedback, setSavingFileFeedback] = useState(false)

  // Student booking state
  const [teacherId, setTeacherId] = useState<string | null>(null)
  const [courses, setCourses] = useState<CourseOption[]>([])
  const [lessons, setLessons] = useState<LessonOption[]>([])
  const [selectedDate, setSelectedDate] = useState<string>(getNext14Days()[0])
  const [availableSlots, setAvailableSlots] = useState<string[]>([])
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null)
  const [selectedCourseId, setSelectedCourseId] = useState<string>(queryProductId || "")
  const [selectedLessonId, setSelectedLessonId] = useState<string>(queryLessonId || "")
  const [selectedSubmissionId, setSelectedSubmissionId] = useState<string>("")
  const [bookingNotes, setBookingNotes] = useState("")
  const [submittingBooking, setSubmittingBooking] = useState(false)

  // Student material upload state
  const [showRecorder, setShowRecorder] = useState(false)
  const [showFileUpload, setShowFileUpload] = useState(queryAction === "subir")
  const [uploadTitle, setUploadTitle] = useState("")
  const [uploadNotes, setUploadNotes] = useState("")
  const [uploadLessonId, setUploadLessonId] = useState(queryLessonId || "")
  const [uploadingFile, setUploadingFile] = useState(false)

  const dates14 = useMemo(() => getNext14Days(), [])

  useEffect(() => {
    if (!authLoading && profile) {
      loadAll()
    }
  }, [authLoading, profile])

  useEffect(() => {
    if (!isTeacher && teacherId && selectedDate) {
      loadSlots(selectedDate, teacherId)
    }
  }, [isTeacher, teacherId, selectedDate])

  async function loadAll() {
    if (!profile) return
    setLoading(true)
    try {
      if (isTeacher && profile.teacherProfileId) {
        const [{ data: revData }, { data: subData }] = await Promise.all([
          supabase
            .from("ReviewSession")
            .select(`
              *,
              student:StudentProfile ( id, User:user_id ( name, email ) ),
              lesson:Lesson ( id, title ),
              product:Product ( id, title )
            `)
            .eq("teacher_id", profile.teacherProfileId)
            .order("date", { ascending: true })
            .order("start_time", { ascending: true }),
          supabase
            .from("ExerciseSubmission")
            .select(`
              *,
              student:StudentProfile ( id, User:user_id ( id, name, email ) ),
              lesson:Lesson ( id, title ),
              product:Product ( id, title )
            `)
            .eq("teacher_id", profile.teacherProfileId)
            .order("created_at", { ascending: false }),
        ])
        setReviews((revData as any) || [])
        setSubmissions((subData as any) || [])
      } else if (profile.studentProfileId) {
        const { data: st } = await supabase
          .from("StudentProfile")
          .select("teacher_id")
          .eq("id", profile.studentProfileId)
          .maybeSingle()

        const { data: purchases } = await supabase
          .from("Purchase")
          .select("product_id, Product ( id, title, teacher_id, description, type )")
          .eq("student_id", profile.studentProfileId)
          .eq("status", "COMPLETED")

        const studentCourses: CourseOption[] = (purchases || [])
          .map((p: any) => (Array.isArray(p.Product) ? p.Product[0] : p.Product))
          .filter((prod: any) => prod && prod.type === "COURSE")

        setCourses(studentCourses)
        const resolvedCourseId = queryProductId || studentCourses[0]?.id || ""
        setSelectedCourseId(resolvedCourseId)

        const resolvedTeacherId =
          st?.teacher_id ||
          studentCourses.find((c) => c.id === resolvedCourseId)?.teacher_id ||
          studentCourses[0]?.teacher_id ||
          null
        setTeacherId(resolvedTeacherId)

        if (resolvedCourseId) {
          const { data: mods } = await supabase
            .from("Module")
            .select("id")
            .eq("product_id", resolvedCourseId)
          const modIds = (mods || []).map((m: any) => m.id)
          if (modIds.length > 0) {
            const { data: lessData } = await supabase
              .from("Lesson")
              .select("id, title, module_id")
              .in("module_id", modIds)
              .order("sort_order", { ascending: true })
            setLessons((lessData as LessonOption[]) || [])
          }
        }

        const [{ data: revData }, { data: subData }] = await Promise.all([
          supabase
            .from("ReviewSession")
            .select(`
              *,
              lesson:Lesson ( id, title ),
              product:Product ( id, title )
            `)
            .eq("student_id", profile.studentProfileId)
            .order("date", { ascending: true })
            .order("start_time", { ascending: true }),
          supabase
            .from("ExerciseSubmission")
            .select(`
              *,
              lesson:Lesson ( id, title ),
              product:Product ( id, title )
            `)
            .eq("student_id", profile.studentProfileId)
            .order("created_at", { ascending: false }),
        ])
        setReviews((revData as any) || [])
        setSubmissions((subData as any) || [])
      }
    } catch (err: any) {
      toast(`Error cargando revisiones: ${err.message}`, "error")
    } finally {
      setLoading(false)
    }
  }

  async function loadSlots(dateStr: string, tId: string) {
    setLoadingSlots(true)
    setSelectedSlot(null)
    try {
      const slots = await getAvailableSlots(dateStr, tId, 20, { minDurationMinutes: 20 })
      setAvailableSlots(slots)
    } catch {
      setAvailableSlots([])
    } finally {
      setLoadingSlots(false)
    }
  }

  async function handleBookReview(e: React.FormEvent) {
    e.preventDefault()
    if (!profile?.studentProfileId || !teacherId || !selectedSlot) {
      toast("Selecciona un horario disponible", "error")
      return
    }
    setSubmittingBooking(true)
    try {
      const endTime = addMinutesToTime(selectedSlot, 20)
      const activeCourse = courses.find((c) => c.id === selectedCourseId)
      const meetingUrl = extractMeetingUrl(activeCourse?.description)

      const { error } = await supabase.rpc("book_review_session", {
        p_student_id: profile.studentProfileId,
        p_teacher_id: teacherId,
        p_date: selectedDate,
        p_start_time: selectedSlot,
        p_end_time: endTime,
        p_product_id: selectedCourseId || null,
        p_lesson_id: selectedLessonId || null,
        p_submission_id: selectedSubmissionId || null,
        p_meeting_url: meetingUrl,
        p_student_notes: bookingNotes.trim() || null,
      })

      if (error) throw error
      toast("Revisión 1 a 1 agendada", "success")
      setSelectedSlot(null)
      setBookingNotes("")
      await loadAll()
      await loadSlots(selectedDate, teacherId)
    } catch (err: any) {
      toast(err.message || "No se pudo agendar la revisión", "error")
    } finally {
      setSubmittingBooking(false)
    }
  }

  async function handleUpdateReviewStatus(id: string, status: "COMPLETED" | "CANCELLED") {
    try {
      const { error } = await supabase
        .from("ReviewSession")
        .update({ status, updated_at: new Date().toISOString() })
        .eq("id", id)
      if (error) throw error
      setReviews((prev) => prev.map((r) => (r.id === id ? { ...r, status } : r)))
      toast(status === "COMPLETED" ? "Revisión completada" : "Revisión cancelada", "success")
    } catch (err: any) {
      toast(err.message, "error")
    }
  }

  async function handleStudentFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !profile?.studentProfileId || !teacherId) return

    if (file.size > 40 * 1024 * 1024) {
      toast("El archivo no puede superar los 40 MB", "error")
      return
    }

    setUploadingFile(true)
    try {
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
      const path = `student-submissions/${profile.studentProfileId}/${Date.now()}_${cleanName}`
      const { error: upErr } = await supabase.storage
        .from("materials")
        .upload(path, file, { contentType: file.type || "application/octet-stream", upsert: true })
      if (upErr) throw upErr

      const {
        data: { publicUrl },
      } = supabase.storage.from("materials").getPublicUrl(path)

      const isVideo = file.type.startsWith("video/")
      const isAudio = file.type.startsWith("audio/")
      const subType: "VIDEO" | "AUDIO" | "FILE" = isVideo ? "VIDEO" : isAudio ? "AUDIO" : "FILE"

      const { error: insErr } = await supabase.from("ExerciseSubmission").insert({
        student_id: profile.studentProfileId,
        teacher_id: teacherId,
        product_id: selectedCourseId || null,
        lesson_id: uploadLessonId || null,
        title: uploadTitle.trim() || file.name,
        video_url: isVideo ? publicUrl : null,
        attachment_url: isVideo ? null : publicUrl,
        submission_type: subType,
        student_notes: uploadNotes.trim() || null,
        created_by: "STUDENT",
        status: "PENDING",
      })
      if (insErr) throw insErr

      toast("Material enviado para revisión", "success")
      setUploadTitle("")
      setUploadNotes("")
      setShowFileUpload(false)
      await loadAll()
    } catch (err: any) {
      toast(`Error al subir material: ${err.message}`, "error")
    } finally {
      setUploadingFile(false)
    }
  }

  async function handleSaveFileFeedback(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedFileSub) return
    setSavingFileFeedback(true)
    try {
      const { error } = await supabase
        .from("ExerciseSubmission")
        .update({
          status: fileFeedbackStatus,
          teacher_feedback_text: fileFeedbackText.trim() || null,
          reviewed_at: new Date().toISOString(),
        })
        .eq("id", selectedFileSub.id)
      if (error) throw error
      setSubmissions((prev) =>
        prev.map((s) =>
          s.id === selectedFileSub.id
            ? {
                ...s,
                status: fileFeedbackStatus,
                teacher_feedback_text: fileFeedbackText.trim() || null,
              }
            : s
        )
      )
      setSelectedFileSub(null)
      toast("Feedback guardado", "success")
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setSavingFileFeedback(false)
    }
  }

  const filteredSubmissions = useMemo(() => {
    return submissions.filter((s) => {
      if (subFilter === "pending") return s.status === "PENDING" || s.status === "IN_REVIEW"
      if (subFilter === "reviewed") return s.status === "APPROVED" || s.status === "NEEDS_WORK"
      return true
    })
  }, [submissions, subFilter])

  const upcomingReviews = reviews.filter((r) => r.status === "SCHEDULED")

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto pb-20 space-y-6 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200/80">
        <div className="flex items-center gap-3">
          <Link
            href="/dashboard/roadmap"
            className="p-2 rounded-xl hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-colors"
            title="Volver al Roadmap"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-neutral-900">
              {isTeacher ? "Revisiones 1 a 1 y Entregas" : "Tu Revisión 1 a 1 (20 min)"}
            </h1>
            <p className="text-xs text-neutral-500">
              {isTeacher
                ? "Gestiona tus sesiones agendadas de 20 min y revisa videos, audios o PDFs enviados."
                : "Sube tu video o material de práctica y agenda tu sesión semanal de 20 minutos."}
            </p>
          </div>
        </div>

        {!isTeacher && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowRecorder(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Video className="w-3.5 h-3.5" /> Grabar práctica
            </button>
            <button
              type="button"
              onClick={() => setShowFileUpload((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-neutral-700 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" /> Subir archivo
            </button>
          </div>
        )}
      </div>

      {/* ================= TEACHER VIEW ================= */}
      {isTeacher ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTeacherTab("agenda")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                teacherTab === "agenda"
                  ? "bg-neutral-900 text-white"
                  : "bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              Sesiones Agendadas ({upcomingReviews.length})
            </button>
            <button
              type="button"
              onClick={() => setTeacherTab("materiales")}
              className={`px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                teacherTab === "materiales"
                  ? "bg-neutral-900 text-white"
                  : "bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50"
              }`}
            >
              Materiales Enviados ({submissions.length})
            </button>
          </div>

          {teacherTab === "agenda" ? (
            <div className="space-y-3">
              {reviews.length === 0 ? (
                <div className="bg-white border border-dashed border-neutral-200 rounded-2xl p-12 text-center text-xs text-neutral-500">
                  Aún no hay revisiones 1 a 1 agendadas.
                </div>
              ) : (
                reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="bg-white border border-neutral-200/90 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-neutral-900 inline-flex items-center gap-1.5">
                          <UserIcon className="w-3.5 h-3.5 text-neutral-400" />
                          {rev.student?.User?.name || "Alumno"}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadge(
                            rev.status
                          )}`}
                        >
                          {statusLabel(rev.status)}
                        </span>
                        <span className="text-xs font-semibold text-violet-700 bg-violet-50 px-2 py-0.5 rounded-md">
                          {rev.date} · {rev.start_time} – {rev.end_time} (20 min)
                        </span>
                      </div>

                      {(rev.lesson?.title || rev.product?.title) && (
                        <p className="text-xs text-neutral-500">
                          {rev.product?.title ? `${rev.product.title} · ` : ""}
                          {rev.lesson?.title || ""}
                        </p>
                      )}
                      {rev.student_notes && (
                        <p className="text-xs text-neutral-600 bg-neutral-50 px-3 py-1.5 rounded-lg">
                          “{rev.student_notes}”
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-shrink-0 flex-wrap">
                      {rev.meeting_url && rev.status === "SCHEDULED" && (
                        <a
                          href={rev.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold"
                        >
                          Entrar <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                      {rev.status === "SCHEDULED" && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleUpdateReviewStatus(rev.id, "COMPLETED")}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Completar
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateReviewStatus(rev.id, "CANCELLED")}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-red-50 text-neutral-600 hover:text-red-600 text-xs font-semibold cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Cancelar
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                {(["pending", "reviewed", "all"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSubFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                      subFilter === f
                        ? "bg-neutral-900 text-white"
                        : "bg-white border border-neutral-200 text-neutral-600"
                    }`}
                  >
                    {f === "pending" ? "Pendientes" : f === "reviewed" ? "Revisados" : "Todos"}
                  </button>
                ))}
              </div>

              {filteredSubmissions.length === 0 ? (
                <div className="bg-white border border-dashed border-neutral-200 rounded-2xl p-12 text-center text-xs text-neutral-500">
                  No hay materiales en esta categoría.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSubmissions.map((sub) => {
                    const isVideo = sub.submission_type !== "AUDIO" && sub.submission_type !== "FILE" && Boolean(sub.video_url)
                    return (
                      <div
                        key={sub.id}
                        className="bg-white border border-neutral-200/90 rounded-2xl p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              {isVideo ? (
                                <Video className="w-4 h-4 text-violet-600 flex-shrink-0" />
                              ) : sub.submission_type === "AUDIO" ? (
                                <Music className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                              ) : (
                                <FileText className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                              )}
                              <h3 className="text-sm font-bold text-neutral-900 truncate">
                                {sub.title}
                              </h3>
                            </div>
                            <p className="text-xs text-neutral-500 mt-0.5">
                              {sub.student?.User?.name || "Alumno"}
                              {sub.lesson?.title ? ` · ${sub.lesson.title}` : ""}
                            </p>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border flex-shrink-0 ${statusBadge(
                              sub.status
                            )}`}
                          >
                            {statusLabel(sub.status)}
                          </span>
                        </div>

                        {sub.student_notes && (
                          <p className="text-xs text-neutral-600 bg-neutral-50 px-3 py-2 rounded-xl">
                            {sub.student_notes}
                          </p>
                        )}

                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[11px] text-neutral-400">
                            {new Date(sub.created_at).toLocaleDateString("es-CL")}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (isVideo) {
                                setSelectedVideoSub(sub)
                              } else {
                                setSelectedFileSub(sub)
                                setFileFeedbackText(sub.teacher_feedback_text || "")
                                setFileFeedbackStatus(
                                  sub.status === "NEEDS_WORK" ? "NEEDS_WORK" : "APPROVED"
                                )
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-semibold transition-colors cursor-pointer"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            Revisar
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        /* ================= STUDENT VIEW ================= */
        <div className="space-y-6">
          {/* Student File Upload Card */}
          {showFileUpload && (
            <div className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm space-y-4">
              <h2 className="text-sm font-bold text-neutral-900">
                Subir video, audio o PDF de práctica
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={uploadTitle}
                  onChange={(e) => setUploadTitle(e.target.value)}
                  placeholder="Título (ej: Groove Hi-Hat 80 BPM)"
                  className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm outline-none focus:border-violet-500"
                />
                <select
                  value={uploadLessonId}
                  onChange={(e) => setUploadLessonId(e.target.value)}
                  className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm outline-none focus:border-violet-500"
                >
                  <option value="">Clase relacionada (opcional)</option>
                  {lessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                value={uploadNotes}
                onChange={(e) => setUploadNotes(e.target.value)}
                placeholder="¿Qué quieres que revise el profesor?"
                className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm outline-none focus:border-violet-500"
              />
              <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50 hover:border-violet-400 text-xs font-semibold text-neutral-600 cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>{uploadingFile ? "Subiendo archivo..." : "Seleccionar Video, Audio o PDF (máx 40 MB)"}</span>
                <input
                  type="file"
                  accept="video/*,audio/*,.pdf,application/pdf"
                  disabled={uploadingFile}
                  onChange={handleStudentFileUpload}
                  className="hidden"
                />
              </label>
            </div>
          )}

          {/* Book 20-min Review Session */}
          <form
            onSubmit={handleBookReview}
            className="bg-white border border-neutral-200/90 rounded-2xl p-5 shadow-sm space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-neutral-900 flex items-center gap-2">
                <Calendar className="w-4 h-4 text-violet-600" />
                Agendar sesión de revisión (20 min)
              </h2>
            </div>

            {/* Date Strip */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {dates14.map((d) => {
                const { weekday, dayNum } = formatDayChip(d)
                const active = selectedDate === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`flex-shrink-0 w-14 py-2 rounded-xl border text-center transition-colors cursor-pointer ${
                      active
                        ? "bg-neutral-900 text-white border-neutral-900"
                        : "bg-white border-neutral-200 text-neutral-700 hover:border-violet-300"
                    }`}
                  >
                    <p className="text-[10px] uppercase font-semibold opacity-70">{weekday}</p>
                    <p className="text-sm font-bold">{dayNum}</p>
                  </button>
                )
              })}
            </div>

            {/* Slots */}
            <div>
              <p className="text-xs font-medium text-neutral-500 mb-2">
                Horarios disponibles (20 min)
              </p>
              {loadingSlots ? (
                <p className="text-xs text-neutral-400">Buscando horarios...</p>
              ) : availableSlots.length === 0 ? (
                <p className="text-xs text-neutral-400 bg-neutral-50 rounded-xl p-3">
                  No hay bloques disponibles este día. Prueba otra fecha.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {availableSlots.map((slot) => (
                    <button
                      key={slot}
                      type="button"
                      onClick={() => setSelectedSlot(slot)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        selectedSlot === slot
                          ? "bg-violet-600 text-white border-violet-600"
                          : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-violet-300"
                      }`}
                    >
                      {slot}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Optional Context */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <select
                value={selectedSubmissionId}
                onChange={(e) => setSelectedSubmissionId(e.target.value)}
                className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs outline-none focus:border-violet-500"
              >
                <option value="">Material enviado a revisar (opcional)</option>
                {submissions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={bookingNotes}
                onChange={(e) => setBookingNotes(e.target.value)}
                placeholder="Nota breve para tu revisión (opcional)"
                className="px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs outline-none focus:border-violet-500"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={submittingBooking || !selectedSlot}
                className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-violet-600 disabled:opacity-40 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {submittingBooking ? "Agendando..." : "Confirmar revisión 1 a 1"}
              </button>
            </div>
          </form>

          {/* Student History */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-neutral-900">Mis revisiones agendadas</h3>
              {reviews.length === 0 ? (
                <p className="text-xs text-neutral-400">Aún no tienes revisiones agendadas.</p>
              ) : (
                reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-3 rounded-xl border border-neutral-100 bg-neutral-50/70 flex items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-bold text-neutral-900">
                        {rev.date} · {rev.start_time} – {rev.end_time}
                      </p>
                      <span
                        className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadge(
                          rev.status
                        )}`}
                      >
                        {statusLabel(rev.status)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {rev.meeting_url && rev.status === "SCHEDULED" && (
                        <a
                          href={rev.meeting_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 rounded-lg bg-violet-600 text-white text-[11px] font-semibold"
                        >
                          Entrar
                        </a>
                      )}
                      {rev.status === "SCHEDULED" && (
                        <button
                          type="button"
                          onClick={() => handleUpdateReviewStatus(rev.id, "CANCELLED")}
                          className="text-[11px] text-neutral-400 hover:text-red-600 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="bg-white border border-neutral-200/80 rounded-2xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-neutral-900">Mis materiales enviados</h3>
              {submissions.length === 0 ? (
                <p className="text-xs text-neutral-400">Aún no has subido videos o archivos.</p>
              ) : (
                submissions.map((sub) => (
                  <div
                    key={sub.id}
                    className="p-3 rounded-xl border border-neutral-100 bg-neutral-50/70 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-neutral-900 truncate">{sub.title}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${statusBadge(
                          sub.status
                        )}`}
                      >
                        {statusLabel(sub.status)}
                      </span>
                    </div>
                    {sub.teacher_feedback_text && (
                      <p className="text-xs text-neutral-600 bg-white p-2 rounded-lg border border-neutral-100">
                        {sub.teacher_feedback_text}
                      </p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Student Video Recorder Modal */}
      {showRecorder && profile?.studentProfileId && teacherId && (
        <VideoExerciseRecorder
          studentId={profile.studentProfileId}
          teacherId={teacherId}
          isOpen={showRecorder}
          onClose={() => setShowRecorder(false)}
          onSuccess={() => {
            setShowRecorder(false)
            loadAll()
          }}
        />
      )}

      {/* Teacher Video Feedback Modal */}
      {selectedVideoSub && (
        <ExerciseFeedbackModal
          submission={{
            ...selectedVideoSub,
            video_url: selectedVideoSub.video_url || "",
            student_name: selectedVideoSub.student?.User?.name || "Alumno",
          } as SubmissionData}
          isTeacher={isTeacher}
          isOpen={Boolean(selectedVideoSub)}
          onClose={() => setSelectedVideoSub(null)}
          onUpdate={loadAll}
        />
      )}

      {/* Teacher Audio/PDF Feedback Modal */}
      {selectedFileSub && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveFileFeedback}
            className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-neutral-900">{selectedFileSub.title}</h3>
                <p className="text-xs text-neutral-500">
                  {selectedFileSub.student?.User?.name || "Alumno"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFileSub(null)}
                className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {selectedFileSub.attachment_url && (
              selectedFileSub.submission_type === "AUDIO" ? (
                <audio controls src={selectedFileSub.attachment_url} className="w-full" />
              ) : (
                <a
                  href={selectedFileSub.attachment_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-xs font-semibold text-neutral-800"
                >
                  <FileText className="w-4 h-4" /> Abrir archivo adjunto <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )
            )}

            <div>
              <label className="text-xs font-medium text-neutral-500 block mb-1">Resultado</label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFileFeedbackStatus("APPROVED")}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    fileFeedbackStatus === "APPROVED"
                      ? "bg-emerald-50 border-emerald-400 text-emerald-700"
                      : "border-neutral-200 text-neutral-600"
                  }`}
                >
                  Aprobado
                </button>
                <button
                  type="button"
                  onClick={() => setFileFeedbackStatus("NEEDS_WORK")}
                  className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                    fileFeedbackStatus === "NEEDS_WORK"
                      ? "bg-amber-50 border-amber-400 text-amber-700"
                      : "border-neutral-200 text-neutral-600"
                  }`}
                >
                  Por mejorar
                </button>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-neutral-500 block mb-1">
                Comentarios para el alumno
              </label>
              <textarea
                rows={3}
                value={fileFeedbackText}
                onChange={(e) => setFileFeedbackText(e.target.value)}
                placeholder="Qué salió bien y qué ajustar en la próxima práctica..."
                className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm outline-none focus:border-violet-500 resize-none"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSelectedFileSub(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingFileFeedback}
                className="px-5 py-2 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-semibold cursor-pointer"
              >
                {savingFileFeedback ? "Guardando..." : "Guardar feedback"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

export default function RevisionesPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-neutral-500">Cargando...</div>}>
      <RevisionesInner />
    </Suspense>
  )
}
