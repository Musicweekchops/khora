"use client"

import React, { useEffect, useMemo, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import { useToast } from "@/components/ui/Toast"
import {
  ArrowLeft,
  Plus,
  Save,
  Trash2,
  Video,
  FileText,
  ChevronUp,
  ChevronDown,
  Pencil,
  Check,
  X,
  ExternalLink,
  Settings,
  Play,
  Upload,
  Eye,
} from "lucide-react"

interface CourseProduct {
  id: string
  title: string
  description: string | null
  price: number
  is_active: boolean
}

interface Module {
  id: string
  product_id: string
  title: string
  description: string | null
  sort_order: number
  lessons: Lesson[]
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
}

function extractMeetingUrl(desc?: string | null): string {
  const m = String(desc || "").match(/\[MEETING_URL:(https?:\/\/[^\]]+)\]/)
  return m ? m[1] : ""
}

function stripMeetingUrl(desc?: string | null): string {
  return String(desc || "").replace(/\[MEETING_URL:https?:\/\/[^\]]+\]/g, "").trim()
}

function buildDescriptionWithMeeting(cleanDesc: string, meetingUrl: string): string | null {
  const base = cleanDesc.trim()
  const url = meetingUrl.trim()
  if (!base && !url) return null
  if (!url) return base
  return base ? `${base}\n[MEETING_URL:${url}]` : `[MEETING_URL:${url}]`
}

function getEmbedUrl(url: string): string | null {
  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  if (vimeoMatch) return `https://player.vimeo.com/video/${vimeoMatch[1]}`
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]+)/)
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`
  return null
}

function getPdfDisplayName(url: string): string {
  try {
    const clean = url.split("?")[0]
    const last = clean.split("/").pop() || "Archivo PDF"
    return decodeURIComponent(last).replace(/^\d+_/, "")
  } catch {
    return "Archivo PDF"
  }
}

function CourseEditorInner() {
  const { profile } = useAuth()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const productId = searchParams.get("productId")
  const router = useRouter()

  const [course, setCourse] = useState<CourseProduct | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  // Course settings drawer
  const [showCourseSettings, setShowCourseSettings] = useState(false)
  const [courseTitle, setCourseTitle] = useState("")
  const [courseDesc, setCourseDesc] = useState("")
  const [coursePrice, setCoursePrice] = useState("")
  const [courseMeetingUrl, setCourseMeetingUrl] = useState("")
  const [courseActive, setCourseActive] = useState(true)
  const [savingCourse, setSavingCourse] = useState(false)

  // New module
  const [showNewModule, setShowNewModule] = useState(false)
  const [newModuleTitle, setNewModuleTitle] = useState("")
  const [creatingModule, setCreatingModule] = useState(false)

  // Inline module edit
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [editModTitle, setEditModTitle] = useState("")
  const [savingModule, setSavingModule] = useState(false)

  // Right panel: selected lesson OR creating new lesson
  const [selectedLessonId, setSelectedLessonId] = useState<string | null>(null)
  const [creatingInModuleId, setCreatingInModuleId] = useState<string | null>(null)
  const [showVideoPlayer, setShowVideoPlayer] = useState(false)

  // Lesson form state
  const [formTitle, setFormTitle] = useState("")
  const [formModuleId, setFormModuleId] = useState("")
  const [formVideoUrl, setFormVideoUrl] = useState("")
  const [formDesc, setFormDesc] = useState("")
  const [formPdfUrl, setFormPdfUrl] = useState("")
  const [showPdfUrlInput, setShowPdfUrlInput] = useState(false)
  const [uploadingPdf, setUploadingPdf] = useState(false)
  const [savingLesson, setSavingLesson] = useState(false)

  useEffect(() => {
    if (productId && profile) {
      loadCourseData()
    }
  }, [productId, profile])

  async function loadCourseData() {
    setLoading(true)
    try {
      const { data: prodData, error: prodErr } = await supabase
        .from("Product")
        .select("id, title, description, price, is_active")
        .eq("id", productId)
        .single()

      if (prodErr) throw prodErr
      setCourse(prodData)
      setCourseTitle(prodData.title)
      setCourseDesc(stripMeetingUrl(prodData.description))
      setCourseMeetingUrl(extractMeetingUrl(prodData.description))
      setCoursePrice(String(prodData.price ?? 0))
      setCourseActive(Boolean(prodData.is_active))

      const { data: modData, error: modErr } = await supabase
        .from("Module")
        .select("*")
        .eq("product_id", productId)
        .order("sort_order", { ascending: true })

      if (modErr) throw modErr

      const modIds = (modData || []).map((m: any) => m.id)
      let lessData: any[] = []
      if (modIds.length > 0) {
        const { data: lData, error: lessErr } = await supabase
          .from("Lesson")
          .select("*")
          .in("module_id", modIds)
          .order("sort_order", { ascending: true })
        if (lessErr) throw lessErr
        lessData = lData || []
      }

      const grouped: Module[] = (modData || []).map((m: any) => ({
        ...m,
        lessons: lessData
          .filter((l) => l.module_id === m.id)
          .sort((a, b) => a.sort_order - b.sort_order),
      }))
      setModules(grouped)

      const firstLesson = grouped.flatMap((m) => m.lessons)[0] || null
      if (firstLesson) {
        selectLesson(firstLesson)
      } else {
        setSelectedLessonId(null)
      }

      loadThumbnails(lessData)
    } catch (err: any) {
      toast(`Error al cargar curso: ${err.message}`, "error")
    } finally {
      setLoading(false)
    }
  }

  async function loadThumbnails(lessonsList: Lesson[]) {
    const map: Record<string, string> = {}
    await Promise.all(
      lessonsList.map(async (l) => {
        if (!l.video_url) return
        if (l.video_url.includes("vimeo.com")) {
          try {
            const res = await fetch(
              `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(l.video_url)}&width=640`
            )
            if (res.ok) {
              const json = await res.json()
              if (json.thumbnail_url) map[l.id] = json.thumbnail_url
            }
          } catch {
            // ignore
          }
        } else {
          const yt = l.video_url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]+)/)
          if (yt) map[l.id] = `https://img.youtube.com/vi/${yt[1]}/hqdefault.jpg`
        }
      })
    )
    setThumbs((prev) => ({ ...prev, ...map }))
  }

  function selectLesson(lesson: Lesson) {
    setCreatingInModuleId(null)
    setSelectedLessonId(lesson.id)
    setShowVideoPlayer(false)
    setShowPdfUrlInput(false)
    setFormTitle(lesson.title || "")
    setFormModuleId(lesson.module_id)
    setFormVideoUrl(lesson.video_url || "")
    setFormDesc(lesson.description || "")
    setFormPdfUrl(lesson.pdf_url || "")
  }

  function startCreateLesson(moduleId: string) {
    setSelectedLessonId(null)
    setCreatingInModuleId(moduleId)
    setShowVideoPlayer(false)
    setShowPdfUrlInput(false)
    setFormTitle("")
    setFormModuleId(moduleId)
    setFormVideoUrl("")
    setFormDesc("")
    setFormPdfUrl("")
  }

  const selectedLesson = useMemo(() => {
    for (const m of modules) {
      const found = m.lessons.find((l) => l.id === selectedLessonId)
      if (found) return found
    }
    return null
  }, [modules, selectedLessonId])

  const hasLessonChanges = useMemo(() => {
    if (!selectedLesson) return false
    return (
      formTitle.trim() !== (selectedLesson.title || "").trim() ||
      formModuleId !== selectedLesson.module_id ||
      formVideoUrl.trim() !== (selectedLesson.video_url || "").trim() ||
      formDesc.trim() !== (selectedLesson.description || "").trim() ||
      formPdfUrl.trim() !== (selectedLesson.pdf_url || "").trim()
    )
  }, [selectedLesson, formTitle, formModuleId, formVideoUrl, formDesc, formPdfUrl])

  async function handlePdfUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file || !productId) return
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      toast("Selecciona un archivo PDF válido", "error")
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      toast("El PDF no puede superar los 25 MB", "error")
      return
    }

    setUploadingPdf(true)
    try {
      const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
      const path = `course-pdfs/${productId}/${Date.now()}_${cleanName}`
      const { error: uploadError } = await supabase.storage
        .from("materials")
        .upload(path, file, { contentType: "application/pdf", upsert: true })

      if (uploadError) throw uploadError

      const {
        data: { publicUrl },
      } = supabase.storage.from("materials").getPublicUrl(path)

      setFormPdfUrl(publicUrl)
      setShowPdfUrlInput(false)
      toast("PDF cargado. Recuerda guardar la clase.", "success")
    } catch (err: any) {
      toast(`No se pudo subir el PDF: ${err.message}`, "error")
    } finally {
      setUploadingPdf(false)
    }
  }

  async function handleSaveCourseSettings(e: React.FormEvent) {
    e.preventDefault()
    if (!course || !courseTitle.trim()) return
    setSavingCourse(true)
    try {
      const fullDesc = buildDescriptionWithMeeting(courseDesc, courseMeetingUrl)
      const numericPrice = Math.max(0, Number(coursePrice) || 0)
      const { error } = await supabase
        .from("Product")
        .update({
          title: courseTitle.trim(),
          description: fullDesc,
          price: numericPrice,
          is_active: courseActive,
        })
        .eq("id", course.id)
      if (error) throw error
      setCourse({
        ...course,
        title: courseTitle.trim(),
        description: fullDesc,
        price: numericPrice,
        is_active: courseActive,
      })
      setShowCourseSettings(false)
      toast("Ajustes guardados", "success")
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setSavingCourse(false)
    }
  }

  async function handleCreateModule(e: React.FormEvent) {
    e.preventDefault()
    if (!newModuleTitle.trim() || !productId) return
    setCreatingModule(true)
    try {
      const { data, error } = await supabase
        .from("Module")
        .insert({
          product_id: productId,
          title: newModuleTitle.trim(),
          sort_order: modules.length + 1,
        })
        .select()
        .single()
      if (error) throw error
      const newMod: Module = { ...data, lessons: [] }
      setModules((prev) => [...prev, newMod])
      setNewModuleTitle("")
      setShowNewModule(false)
      toast("Módulo creado", "success")
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setCreatingModule(false)
    }
  }

  async function handleSaveModuleEdit(moduleId: string) {
    if (!editModTitle.trim()) return
    setSavingModule(true)
    try {
      const { error } = await supabase
        .from("Module")
        .update({ title: editModTitle.trim() })
        .eq("id", moduleId)
      if (error) throw error
      setModules((prev) =>
        prev.map((m) => (m.id === moduleId ? { ...m, title: editModTitle.trim() } : m))
      )
      setEditingModuleId(null)
      toast("Módulo actualizado", "success")
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setSavingModule(false)
    }
  }

  async function handleDeleteModule(id: string) {
    if (!confirm("¿Eliminar este módulo y todas sus clases?")) return
    try {
      const { error } = await supabase.from("Module").delete().eq("id", id)
      if (error) throw error
      const nextModules = modules.filter((m) => m.id !== id)
      setModules(nextModules)
      if (selectedLesson?.module_id === id) {
        const first = nextModules.flatMap((m) => m.lessons)[0] || null
        if (first) selectLesson(first)
        else setSelectedLessonId(null)
      }
      toast("Módulo eliminado", "success")
    } catch (err: any) {
      toast(err.message, "error")
    }
  }

  async function handleMoveModule(index: number, dir: -1 | 1) {
    const target = index + dir
    if (target < 0 || target >= modules.length) return
    const copy = [...modules]
    const [moved] = copy.splice(index, 1)
    copy.splice(target, 0, moved)
    const reindexed = copy.map((m, i) => ({ ...m, sort_order: i + 1 }))
    setModules(reindexed)
    await Promise.all(
      reindexed.map((m) =>
        supabase.from("Module").update({ sort_order: m.sort_order }).eq("id", m.id)
      )
    )
  }

  async function handleMoveLesson(moduleId: string, lIndex: number, dir: -1 | 1) {
    const mod = modules.find((m) => m.id === moduleId)
    if (!mod) return
    const target = lIndex + dir
    if (target < 0 || target >= mod.lessons.length) return
    const copy = [...mod.lessons]
    const [moved] = copy.splice(lIndex, 1)
    copy.splice(target, 0, moved)
    const reindexed = copy.map((l, i) => ({ ...l, sort_order: i + 1 }))
    setModules((prev) =>
      prev.map((m) => (m.id === moduleId ? { ...m, lessons: reindexed } : m))
    )
    await Promise.all(
      reindexed.map((l) =>
        supabase.from("Lesson").update({ sort_order: l.sort_order }).eq("id", l.id)
      )
    )
  }

  async function handleSubmitLesson(e: React.FormEvent) {
    e.preventDefault()
    if (!formTitle.trim() || !formVideoUrl.trim()) {
      toast("El título y la URL del video son obligatorios", "error")
      return
    }
    setSavingLesson(true)
    try {
      if (creatingInModuleId) {
        const targetModId = formModuleId || creatingInModuleId
        const targetMod = modules.find((m) => m.id === targetModId)
        const nextOrder = (targetMod?.lessons.length || 0) + 1
        const { data, error } = await supabase
          .from("Lesson")
          .insert({
            module_id: targetModId,
            title: formTitle.trim(),
            description: formDesc.trim() || null,
            video_url: formVideoUrl.trim(),
            pdf_url: formPdfUrl.trim() || null,
            xp_value: 50,
            sort_order: nextOrder,
          })
          .select()
          .single()
        if (error) throw error
        const created = data as Lesson
        setModules((prev) =>
          prev.map((m) =>
            m.id === targetModId ? { ...m, lessons: [...m.lessons, created] } : m
          )
        )
        loadThumbnails([created])
        selectLesson(created)
        toast("Clase creada", "success")
      } else if (selectedLesson) {
        const movedModule = formModuleId !== selectedLesson.module_id
        const targetMod = modules.find((m) => m.id === formModuleId)
        const nextSortOrder = movedModule
          ? (targetMod?.lessons.length || 0) + 1
          : selectedLesson.sort_order

        const { data, error } = await supabase
          .from("Lesson")
          .update({
            module_id: formModuleId,
            title: formTitle.trim(),
            description: formDesc.trim() || null,
            video_url: formVideoUrl.trim(),
            pdf_url: formPdfUrl.trim() || null,
            sort_order: nextSortOrder,
          })
          .eq("id", selectedLesson.id)
          .select()
          .single()
        if (error) throw error
        const updated = data as Lesson
        setModules((prev) =>
          prev.map((m) => {
            if (movedModule) {
              if (m.id === selectedLesson.module_id) {
                return { ...m, lessons: m.lessons.filter((l) => l.id !== updated.id) }
              }
              if (m.id === formModuleId) {
                return { ...m, lessons: [...m.lessons, updated] }
              }
              return m
            }
            if (m.id === updated.module_id) {
              return {
                ...m,
                lessons: m.lessons.map((l) => (l.id === updated.id ? updated : l)),
              }
            }
            return m
          })
        )
        loadThumbnails([updated])
        selectLesson(updated)
        toast("Cambios guardados", "success")
      }
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setSavingLesson(false)
    }
  }

  async function handleDeleteLesson(lesson: Lesson) {
    if (!confirm(`¿Eliminar la clase "${lesson.title}"?`)) return
    try {
      const { error } = await supabase.from("Lesson").delete().eq("id", lesson.id)
      if (error) throw error
      const nextModules = modules.map((m) =>
        m.id === lesson.module_id
          ? { ...m, lessons: m.lessons.filter((l) => l.id !== lesson.id) }
          : m
      )
      setModules(nextModules)
      const fallback = nextModules.flatMap((m) => m.lessons)[0] || null
      if (fallback) selectLesson(fallback)
      else setSelectedLessonId(null)
      toast("Clase eliminada", "success")
    } catch (err: any) {
      toast(err.message, "error")
    }
  }

  const totalLessons = modules.reduce((acc, m) => acc + m.lessons.length, 0)
  const activeThumb = selectedLesson ? thumbs[selectedLesson.id] : undefined
  const previewEmbed = getEmbedUrl(formVideoUrl)

  if (loading) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="w-8 h-8 border-4 border-violet-500/20 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!course) {
    return (
      <div className="max-w-lg mx-auto py-20 text-center space-y-4">
        <p className="text-sm font-semibold text-neutral-600">No se encontró el curso.</p>
        <Link
          href="/dashboard/productos"
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-bold"
        >
          <ArrowLeft className="w-4 h-4" /> Volver a Productos
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto pb-20 space-y-5 font-sans">
      {/* CLEAN TOP HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-neutral-200/80">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => router.push("/dashboard/productos")}
            className="p-2 rounded-xl hover:bg-neutral-100 text-neutral-500 hover:text-neutral-900 transition-colors cursor-pointer"
            title="Volver a Productos"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg md:text-xl font-bold text-neutral-900 truncate">
              {course.title}
            </h1>
            <p className="text-xs text-neutral-400">
              {modules.length} módulos · {totalLessons} clases
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCourseSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
              showCourseSettings
                ? "bg-neutral-900 text-white border-neutral-900"
                : "bg-white hover:bg-neutral-50 text-neutral-600 border-neutral-200"
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Ajustes
          </button>
          <Link
            href="/dashboard/roadmap"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-neutral-900 hover:bg-violet-600 text-white transition-colors"
          >
            <Eye className="w-3.5 h-3.5" />
            Ver Roadmap
          </Link>
        </div>
      </div>

      {/* COURSE SETTINGS (COLLAPSIBLE) */}
      {showCourseSettings && (
        <form
          onSubmit={handleSaveCourseSettings}
          className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm space-y-4"
        >
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="text-xs font-medium text-neutral-500 block mb-1">
                Nombre del curso
              </label>
              <input
                type="text"
                required
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
              />
            </div>
            <div>
              <label className="text-xs font-medium text-neutral-500 block mb-1">
                Precio (CLP)
              </label>
              <input
                type="number"
                required
                value={coursePrice}
                onChange={(e) => setCoursePrice(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-xs font-medium text-neutral-500 block mb-1">
                Descripción
              </label>
              <textarea
                rows={2}
                value={courseDesc}
                onChange={(e) => setCourseDesc(e.target.value)}
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white resize-none"
              />
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-neutral-500 block mb-1">
                  Enlace Sala Virtual (opcional)
                </label>
                <input
                  type="url"
                  value={courseMeetingUrl}
                  onChange={(e) => setCourseMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={courseActive}
                  onChange={(e) => setCourseActive(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 rounded"
                />
                <span className="text-xs text-neutral-700">Curso activo</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCourseSettings(false)}
              className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-neutral-500 hover:bg-neutral-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingCourse}
              className="px-4 py-1.5 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingCourse ? "Guardando..." : "Guardar"}
            </button>
          </div>
        </form>
      )}

      {/* MINIMAL MASTER-DETAIL WORKSPACE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT: CLEAN MODULE & LESSON LIST */}
        <div className="lg:col-span-5 space-y-3">
          {modules.map((mod, mIdx) => {
            const isEditingThisMod = editingModuleId === mod.id
            return (
              <div
                key={mod.id}
                className="bg-white border border-neutral-200/80 rounded-2xl overflow-hidden"
              >
                {/* Module Header */}
                <div className="group px-4 py-3 bg-neutral-50/70 border-b border-neutral-100 flex items-center justify-between gap-2">
                  {isEditingThisMod ? (
                    <div className="flex items-center gap-1.5 w-full">
                      <input
                        type="text"
                        value={editModTitle}
                        onChange={(e) => setEditModTitle(e.target.value)}
                        className="flex-1 px-2.5 py-1 bg-white border border-neutral-300 rounded-lg text-xs font-semibold text-neutral-900 outline-none focus:border-violet-500"
                        autoFocus
                      />
                      <button
                        type="button"
                        disabled={savingModule}
                        onClick={() => handleSaveModuleEdit(mod.id)}
                        className="p-1.5 rounded-lg bg-neutral-900 text-white hover:bg-violet-600 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingModuleId(null)}
                        className="p-1.5 rounded-lg text-neutral-400 hover:bg-neutral-200 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0">
                        <h3 className="text-xs font-bold text-neutral-900 truncate">
                          {mIdx + 1}. {mod.title}
                        </h3>
                      </div>
                      <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                        <button
                          type="button"
                          disabled={mIdx === 0}
                          onClick={() => handleMoveModule(mIdx, -1)}
                          className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-25 rounded cursor-pointer"
                          title="Subir"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={mIdx === modules.length - 1}
                          onClick={() => handleMoveModule(mIdx, 1)}
                          className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-25 rounded cursor-pointer"
                          title="Bajar"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingModuleId(mod.id)
                            setEditModTitle(mod.title)
                          }}
                          className="p-1 text-neutral-400 hover:text-violet-600 rounded cursor-pointer"
                          title="Renombrar"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteModule(mod.id)}
                          className="p-1 text-neutral-400 hover:text-red-600 rounded cursor-pointer"
                          title="Eliminar módulo"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </>
                  )}
                </div>

                {/* Lessons */}
                <div className="p-1.5 space-y-0.5">
                  {mod.lessons.map((lesson, lIdx) => {
                    const isSelected = selectedLessonId === lesson.id && !creatingInModuleId
                    return (
                      <div
                        key={lesson.id}
                        onClick={() => selectLesson(lesson)}
                        className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-xl transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-violet-50 text-violet-950"
                            : "hover:bg-neutral-50 text-neutral-700"
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`text-[11px] font-semibold w-5 flex-shrink-0 ${
                              isSelected ? "text-violet-600" : "text-neutral-400"
                            }`}
                          >
                            {String(lIdx + 1).padStart(2, "0")}
                          </span>
                          <span className="text-xs font-medium truncate">{lesson.title}</span>
                          {lesson.pdf_url && (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[9px] font-semibold flex-shrink-0">
                              PDF
                            </span>
                          )}
                        </div>

                        <div
                          className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            disabled={lIdx === 0}
                            onClick={() => handleMoveLesson(mod.id, lIdx, -1)}
                            className="p-0.5 text-neutral-400 hover:text-neutral-800 disabled:opacity-20 cursor-pointer"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={lIdx === mod.lessons.length - 1}
                            onClick={() => handleMoveLesson(mod.id, lIdx, 1)}
                            className="p-0.5 text-neutral-400 hover:text-neutral-800 disabled:opacity-20 cursor-pointer"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )
                  })}

                  <button
                    type="button"
                    onClick={() => startCreateLesson(mod.id)}
                    className={`w-full py-1.5 px-3 rounded-xl text-xs font-medium transition-colors flex items-center gap-1.5 cursor-pointer ${
                      creatingInModuleId === mod.id
                        ? "bg-violet-50 text-violet-700"
                        : "text-neutral-400 hover:text-violet-600 hover:bg-neutral-50"
                    }`}
                  >
                    <Plus className="w-3.5 h-3.5" /> Nueva clase
                  </button>
                </div>
              </div>
            )
          })}

          {showNewModule ? (
            <form
              onSubmit={handleCreateModule}
              className="bg-white border border-neutral-200 rounded-2xl p-3.5 space-y-2.5"
            >
              <input
                type="text"
                required
                value={newModuleTitle}
                onChange={(e) => setNewModuleTitle(e.target.value)}
                placeholder="Nombre del nuevo módulo..."
                className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-xs outline-none focus:border-violet-500 focus:bg-white"
                autoFocus
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewModule(false)}
                  className="px-3 py-1.5 rounded-lg text-xs text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingModule}
                  className="px-3.5 py-1.5 rounded-lg bg-neutral-900 hover:bg-violet-600 text-white text-xs font-semibold cursor-pointer"
                >
                  {creatingModule ? "Creando..." : "Crear"}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setShowNewModule(true)}
              className="w-full py-2.5 rounded-2xl border border-dashed border-neutral-300 text-xs font-medium text-neutral-500 hover:border-violet-400 hover:text-violet-700 hover:bg-white transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Nuevo módulo
            </button>
          )}
        </div>

        {/* RIGHT: FOCUSED LESSON EDITOR */}
        <div className="lg:col-span-7 lg:sticky lg:top-6">
          {creatingInModuleId || selectedLesson ? (
            <form
              onSubmit={handleSubmitLesson}
              className="bg-white border border-neutral-200/90 rounded-2xl overflow-hidden shadow-sm"
            >
              {/* Compact Header */}
              <div className="px-5 py-3.5 border-b border-neutral-100 flex items-center justify-between gap-3">
                <span className="text-xs font-semibold text-neutral-400">
                  {creatingInModuleId ? "Nueva clase" : "Editar clase"}
                </span>
                {!creatingInModuleId && selectedLesson && (
                  <button
                    type="button"
                    onClick={() => handleDeleteLesson(selectedLesson)}
                    className="text-xs font-medium text-neutral-400 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    Eliminar clase
                  </button>
                )}
              </div>

              <div className="p-5 space-y-4">
                {/* Video Preview */}
                <div className="rounded-xl overflow-hidden bg-neutral-950 aspect-video relative flex items-center justify-center">
                  {showVideoPlayer && previewEmbed ? (
                    <iframe
                      src={previewEmbed}
                      className="w-full h-full"
                      allow="autoplay; fullscreen; picture-in-picture"
                      allowFullScreen
                    />
                  ) : activeThumb && !creatingInModuleId ? (
                    <>
                      <img
                        src={activeThumb}
                        alt={formTitle}
                        className="w-full h-full object-cover opacity-90"
                      />
                      {previewEmbed && (
                        <button
                          type="button"
                          onClick={() => setShowVideoPlayer(true)}
                          className="absolute inset-0 flex items-center justify-center bg-black/25 hover:bg-black/40 transition-colors cursor-pointer"
                        >
                          <span className="w-11 h-11 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-lg">
                            <Play className="w-4 h-4 fill-current ml-0.5" />
                          </span>
                        </button>
                      )}
                    </>
                  ) : previewEmbed ? (
                    <button
                      type="button"
                      onClick={() => setShowVideoPlayer(true)}
                      className="flex items-center gap-2 text-xs font-medium text-neutral-300 hover:text-white cursor-pointer"
                    >
                      <Play className="w-4 h-4 fill-current" /> Ver video
                    </button>
                  ) : (
                    <div className="text-center text-neutral-500 space-y-1">
                      <Video className="w-6 h-6 mx-auto opacity-50" />
                      <p className="text-xs">Vista previa del video</p>
                    </div>
                  )}
                </div>

                {/* Title (+ Module selector if >1 module) */}
                <div className={modules.length > 1 ? "grid grid-cols-1 sm:grid-cols-3 gap-3" : ""}>
                  <div className={modules.length > 1 ? "sm:col-span-2" : ""}>
                    <label className="text-xs font-medium text-neutral-500 block mb-1">
                      Título
                    </label>
                    <input
                      type="text"
                      required
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="Nombre de la clase"
                      className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
                    />
                  </div>
                  {modules.length > 1 && (
                    <div>
                      <label className="text-xs font-medium text-neutral-500 block mb-1">
                        Módulo
                      </label>
                      <select
                        value={formModuleId}
                        onChange={(e) => setFormModuleId(e.target.value)}
                        className="w-full px-3 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                      >
                        {modules.map((m, idx) => (
                          <option key={m.id} value={m.id}>
                            {idx + 1}. {m.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* Video URL */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="text-xs font-medium text-neutral-500">
                      Video (Vimeo o YouTube)
                    </label>
                    {formVideoUrl && (
                      <a
                        href={formVideoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium text-violet-600 hover:underline inline-flex items-center gap-1"
                      >
                        Abrir <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    required
                    value={formVideoUrl}
                    onChange={(e) => setFormVideoUrl(e.target.value)}
                    placeholder="https://vimeo.com/..."
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                  />
                </div>

                {/* Notes */}
                <div>
                  <label className="text-xs font-medium text-neutral-500 block mb-1">
                    Notas de la clase
                  </label>
                  <textarea
                    rows={3}
                    value={formDesc}
                    onChange={(e) => setFormDesc(e.target.value)}
                    placeholder="Qué practicar esta semana..."
                    className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white resize-none"
                  />
                </div>

                {/* PDF Upload */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-neutral-500">
                      PDF de apoyo (opcional)
                    </label>
                    {!formPdfUrl && (
                      <button
                        type="button"
                        onClick={() => setShowPdfUrlInput((v) => !v)}
                        className="text-[11px] text-neutral-400 hover:text-neutral-700 cursor-pointer"
                      >
                        {showPdfUrlInput ? "Subir archivo" : "o pegar enlace"}
                      </button>
                    )}
                  </div>

                  {formPdfUrl ? (
                    <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl">
                      <a
                        href={formPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-xs font-medium text-emerald-800 hover:underline min-w-0 truncate"
                      >
                        <FileText className="w-4 h-4 flex-shrink-0 text-emerald-600" />
                        <span className="truncate">{getPdfDisplayName(formPdfUrl)}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setFormPdfUrl("")}
                        className="p-1 text-emerald-700/70 hover:text-red-600 rounded cursor-pointer"
                        title="Quitar PDF"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : showPdfUrlInput ? (
                    <input
                      type="url"
                      value={formPdfUrl}
                      onChange={(e) => setFormPdfUrl(e.target.value)}
                      placeholder="https://drive.google.com/..."
                      className="w-full px-3.5 py-2 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                    />
                  ) : (
                    <label className="flex items-center justify-center gap-2 px-4 py-3 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/60 hover:bg-neutral-50 hover:border-violet-400 text-xs font-medium text-neutral-600 transition-colors cursor-pointer">
                      <Upload className="w-4 h-4 text-neutral-400" />
                      <span>{uploadingPdf ? "Subiendo PDF..." : "Cargar archivo PDF"}</span>
                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        disabled={uploadingPdf}
                        onChange={handlePdfUpload}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Footer Action */}
                <div className="pt-2 flex items-center justify-end gap-2">
                  {creatingInModuleId && (
                    <button
                      type="button"
                      onClick={() => {
                        setCreatingInModuleId(null)
                        const first = modules.flatMap((m) => m.lessons)[0] || null
                        if (first) selectLesson(first)
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-medium text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                    >
                      Cancelar
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={savingLesson || uploadingPdf || (!creatingInModuleId && !hasLessonChanges)}
                    className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-neutral-900 hover:bg-violet-600 disabled:opacity-35 text-white text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingLesson
                      ? "Guardando..."
                      : creatingInModuleId
                        ? "Crear clase"
                        : "Guardar cambios"}
                  </button>
                </div>
              </div>
            </form>
          ) : (
            <div className="bg-white border border-dashed border-neutral-200 rounded-2xl p-12 text-center">
              <p className="text-xs text-neutral-500">
                Selecciona una clase a la izquierda o crea un módulo para empezar.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function CourseEditorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-neutral-500">Cargando...</div>}>
      <CourseEditorInner />
    </Suspense>
  )
}
