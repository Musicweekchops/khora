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
  Sparkles,
  Settings,
  Play,
  FolderOpen,
  Layers,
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

interface ProductResource {
  id: string
  product_id: string
  title: string
  download_url: string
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

function CourseEditorInner() {
  const { profile } = useAuth()
  const { toast } = useToast()
  const searchParams = useSearchParams()
  const productId = searchParams.get("productId")
  const router = useRouter()

  const [course, setCourse] = useState<CourseProduct | null>(null)
  const [modules, setModules] = useState<Module[]>([])
  const [resources, setResources] = useState<ProductResource[]>([])
  const [thumbs, setThumbs] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)

  // Tabs
  const [activeTab, setActiveTab] = useState<"curriculum" | "resources">("curriculum")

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
  const [newModuleDesc, setNewModuleDesc] = useState("")
  const [creatingModule, setCreatingModule] = useState(false)

  // Inline module edit
  const [editingModuleId, setEditingModuleId] = useState<string | null>(null)
  const [editModTitle, setEditModTitle] = useState("")
  const [editModDesc, setEditModDesc] = useState("")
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
  const [formXp, setFormXp] = useState(50)
  const [savingLesson, setSavingLesson] = useState(false)

  // Resources form
  const [resTitle, setResTitle] = useState("")
  const [resUrl, setResUrl] = useState("")
  const [savingRes, setSavingRes] = useState(false)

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

      // Auto-select first lesson if nothing is selected
      const firstLesson = grouped.flatMap((m) => m.lessons)[0] || null
      if (firstLesson) {
        selectLesson(firstLesson)
      } else {
        setSelectedLessonId(null)
      }

      const { data: resData } = await supabase
        .from("ProductResource")
        .select("id, product_id, title, download_url")
        .eq("product_id", productId)
        .order("created_at", { ascending: false })
      setResources((resData || []) as ProductResource[])

      // Load Vimeo thumbnails in background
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
    setFormTitle(lesson.title || "")
    setFormModuleId(lesson.module_id)
    setFormVideoUrl(lesson.video_url || "")
    setFormDesc(lesson.description || "")
    setFormPdfUrl(lesson.pdf_url || "")
    setFormXp(lesson.xp_value ?? 50)
  }

  function startCreateLesson(moduleId: string) {
    setSelectedLessonId(null)
    setCreatingInModuleId(moduleId)
    setShowVideoPlayer(false)
    setFormTitle("")
    setFormModuleId(moduleId)
    setFormVideoUrl("")
    setFormDesc("")
    setFormPdfUrl("")
    setFormXp(50)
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
      formPdfUrl.trim() !== (selectedLesson.pdf_url || "").trim() ||
      Number(formXp) !== Number(selectedLesson.xp_value ?? 50)
    )
  }, [selectedLesson, formTitle, formModuleId, formVideoUrl, formDesc, formPdfUrl, formXp])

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
      toast("Configuración del curso actualizada", "success")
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
          description: newModuleDesc.trim() || null,
          sort_order: modules.length + 1,
        })
        .select()
        .single()
      if (error) throw error
      const newMod: Module = { ...data, lessons: [] }
      setModules((prev) => [...prev, newMod])
      setNewModuleTitle("")
      setNewModuleDesc("")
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
        .update({
          title: editModTitle.trim(),
          description: editModDesc.trim() || null,
        })
        .eq("id", moduleId)
      if (error) throw error
      setModules((prev) =>
        prev.map((m) =>
          m.id === moduleId
            ? { ...m, title: editModTitle.trim(), description: editModDesc.trim() || null }
            : m
        )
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
            xp_value: Number(formXp) || 50,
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
            xp_value: Number(formXp) || 50,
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

  async function handleAddResource(e: React.FormEvent) {
    e.preventDefault()
    if (!resTitle.trim() || !resUrl.trim() || !productId) return
    setSavingRes(true)
    try {
      const { data, error } = await supabase
        .from("ProductResource")
        .insert({
          product_id: productId,
          title: resTitle.trim(),
          download_url: resUrl.trim(),
        })
        .select()
        .single()
      if (error) throw error
      setResources((prev) => [data as ProductResource, ...prev])
      setResTitle("")
      setResUrl("")
      toast("Recurso agregado", "success")
    } catch (err: any) {
      toast(err.message, "error")
    } finally {
      setSavingRes(false)
    }
  }

  async function handleDeleteResource(id: string) {
    if (!confirm("¿Eliminar este recurso?")) return
    try {
      const { error } = await supabase.from("ProductResource").delete().eq("id", id)
      if (error) throw error
      setResources((prev) => prev.filter((r) => r.id !== id))
      toast("Recurso eliminado", "success")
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
        <p className="text-sm font-semibold text-neutral-600">No se encontró el curso solicitado.</p>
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
    <div className="max-w-7xl mx-auto pb-20 space-y-6 font-sans">
      {/* TOP STUDIO BAR */}
      <div className="bg-white border border-neutral-200/80 rounded-3xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start md:items-center gap-3.5 min-w-0">
          <button
            type="button"
            onClick={() => router.push("/dashboard/productos")}
            className="p-2.5 rounded-xl bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-neutral-700 transition-colors flex-shrink-0 cursor-pointer"
            title="Volver a Productos"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl md:text-2xl font-black text-neutral-900 tracking-tight truncate">
                {course.title}
              </h1>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  course.is_active
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : "bg-neutral-100 text-neutral-500"
                }`}
              >
                {course.is_active ? "Activo" : "Borrador"}
              </span>
            </div>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              {modules.length} {modules.length === 1 ? "módulo" : "módulos"} • {totalLessons}{" "}
              {totalLessons === 1 ? "clase" : "clases"} • ${Number(course.price || 0).toLocaleString("es-CL")} CLP
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setShowCourseSettings((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              showCourseSettings
                ? "bg-neutral-900 text-white border-neutral-900"
                : "bg-white hover:bg-neutral-50 text-neutral-700 border-neutral-200"
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
            Ajustes del curso
          </button>
          <Link
            href="/dashboard/roadmap"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-700 text-white transition-colors shadow-sm"
          >
            <Eye className="w-3.5 h-3.5" />
            Ver en Roadmap LMS
          </Link>
        </div>
      </div>

      {/* EXPANDABLE COURSE SETTINGS PANEL */}
      {showCourseSettings && (
        <form
          onSubmit={handleSaveCourseSettings}
          className="bg-white border border-neutral-200 rounded-3xl p-6 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-neutral-900 uppercase tracking-wider">
              Configuración general del curso
            </h2>
            <button
              type="button"
              onClick={() => setShowCourseSettings(false)}
              className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                Nombre del curso
              </label>
              <input
                type="text"
                required
                value={courseTitle}
                onChange={(e) => setCourseTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-semibold text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                Precio (CLP)
              </label>
              <input
                type="number"
                required
                value={coursePrice}
                onChange={(e) => setCoursePrice(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-bold text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                Descripción
              </label>
              <textarea
                rows={2}
                value={courseDesc}
                onChange={(e) => setCourseDesc(e.target.value)}
                placeholder="Promesa y descripción breve del programa..."
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium text-neutral-800 outline-none focus:border-violet-500 focus:bg-white resize-none"
              />
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                  Enlace de Sala Virtual / Clase en Vivo (opcional)
                </label>
                <input
                  type="url"
                  value={courseMeetingUrl}
                  onChange={(e) => setCourseMeetingUrl(e.target.value)}
                  placeholder="https://meet.google.com/..."
                  className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                />
              </div>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={courseActive}
                  onChange={(e) => setCourseActive(e.target.checked)}
                  className="w-4 h-4 accent-violet-600 rounded"
                />
                <span className="text-xs font-bold text-neutral-700">
                  Curso activo (disponible para compra y acceso)
                </span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowCourseSettings(false)}
              className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-600 hover:bg-neutral-100 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingCourse}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingCourse ? "Guardando..." : "Guardar ajustes"}
            </button>
          </div>
        </form>
      )}

      {/* TABS */}
      <div className="flex items-center gap-2 border-b border-neutral-200 pb-2">
        <button
          type="button"
          onClick={() => setActiveTab("curriculum")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "curriculum"
              ? "bg-neutral-900 text-white"
              : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          Currículum ({modules.length} módulos • {totalLessons} clases)
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("resources")}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
            activeTab === "resources"
              ? "bg-neutral-900 text-white"
              : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100"
          }`}
        >
          <FolderOpen className="w-3.5 h-3.5" />
          Materiales Generales ({resources.length})
        </button>
      </div>

      {activeTab === "resources" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleAddResource}
            className="lg:col-span-5 bg-white border border-neutral-200 rounded-3xl p-6 shadow-sm space-y-4 h-fit"
          >
            <h3 className="text-sm font-black text-neutral-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-emerald-600" />
              Agregar recurso descargable
            </h3>
            <p className="text-xs text-neutral-500">
              Guías en PDF, pistas de práctica o carpetas de Drive generales para todo el curso.
            </p>
            <div>
              <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                Nombre del material
              </label>
              <input
                type="text"
                required
                value={resTitle}
                onChange={(e) => setResTitle(e.target.value)}
                placeholder="Ej: Cuadernillo de Rudimentos PDF"
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                Enlace de descarga (Drive, Dropbox, etc.)
              </label>
              <input
                type="url"
                required
                value={resUrl}
                onChange={(e) => setResUrl(e.target.value)}
                placeholder="https://drive.google.com/..."
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
            <button
              type="submit"
              disabled={savingRes}
              className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-emerald-600 text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {savingRes ? "Guardando..." : "Agregar material"}
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-neutral-200 rounded-3xl p-6 shadow-sm space-y-3">
            <h3 className="text-sm font-black text-neutral-900">
              Materiales publicados ({resources.length})
            </h3>
            {resources.length === 0 ? (
              <p className="text-xs text-neutral-400 py-10 text-center">
                Aún no hay materiales generales cargados en este curso.
              </p>
            ) : (
              <div className="space-y-2.5">
                {resources.map((r) => (
                  <div
                    key={r.id}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-2xl border border-neutral-100 bg-neutral-50/70 hover:bg-neutral-50"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-neutral-900 truncate">{r.title}</p>
                      <a
                        href={r.download_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-violet-600 hover:underline truncate inline-flex items-center gap-1 mt-0.5"
                      >
                        {r.download_url}
                        <ExternalLink className="w-3 h-3 flex-shrink-0" />
                      </a>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteResource(r.id)}
                      className="p-2 text-neutral-400 hover:text-red-600 rounded-xl hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* MASTER-DETAIL CURRICULUM WORKSPACE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT: STRUCTURE TREE */}
          <div className="lg:col-span-5 space-y-4">
            {modules.map((mod, mIdx) => {
              const isEditingThisMod = editingModuleId === mod.id
              return (
                <div
                  key={mod.id}
                  className="bg-white border border-neutral-200/90 rounded-2xl overflow-hidden shadow-sm"
                >
                  {/* Module Header */}
                  <div className="bg-neutral-50/90 px-4 py-3 border-b border-neutral-200/70">
                    {isEditingThisMod ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={editModTitle}
                          onChange={(e) => setEditModTitle(e.target.value)}
                          placeholder="Nombre del módulo"
                          className="w-full px-3 py-1.5 bg-white border border-neutral-300 rounded-lg text-xs font-bold text-neutral-900 outline-none focus:border-violet-500"
                          autoFocus
                        />
                        <input
                          type="text"
                          value={editModDesc}
                          onChange={(e) => setEditModDesc(e.target.value)}
                          placeholder="Descripción breve (opcional)"
                          className="w-full px-3 py-1.5 bg-white border border-neutral-200 rounded-lg text-xs text-neutral-600 outline-none focus:border-violet-500"
                        />
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingModuleId(null)}
                            className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-neutral-500 hover:bg-neutral-200 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={savingModule}
                            onClick={() => handleSaveModuleEdit(mod.id)}
                            className="inline-flex items-center gap-1 px-3 py-1 rounded-lg text-[11px] font-bold bg-neutral-900 text-white hover:bg-violet-600 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Guardar
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-black uppercase tracking-wider text-violet-600 bg-violet-50 px-2 py-0.5 rounded-md">
                              Módulo {mIdx + 1}
                            </span>
                            <span className="text-[11px] font-semibold text-neutral-400">
                              {mod.lessons.length} {mod.lessons.length === 1 ? "clase" : "clases"}
                            </span>
                          </div>
                          <h3 className="text-sm font-black text-neutral-900 mt-1 truncate">
                            {mod.title}
                          </h3>
                          {mod.description && (
                            <p className="text-[11px] text-neutral-500 line-clamp-1 mt-0.5">
                              {mod.description}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-0.5 flex-shrink-0">
                          <button
                            type="button"
                            disabled={mIdx === 0}
                            onClick={() => handleMoveModule(mIdx, -1)}
                            className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-25 rounded-md hover:bg-neutral-200/60 cursor-pointer"
                            title="Subir módulo"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={mIdx === modules.length - 1}
                            onClick={() => handleMoveModule(mIdx, 1)}
                            className="p-1 text-neutral-400 hover:text-neutral-800 disabled:opacity-25 rounded-md hover:bg-neutral-200/60 cursor-pointer"
                            title="Bajar módulo"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingModuleId(mod.id)
                              setEditModTitle(mod.title)
                              setEditModDesc(mod.description || "")
                            }}
                            className="p-1 text-neutral-400 hover:text-violet-600 rounded-md hover:bg-violet-50 cursor-pointer"
                            title="Editar nombre del módulo"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteModule(mod.id)}
                            className="p-1 text-neutral-400 hover:text-red-600 rounded-md hover:bg-red-50 cursor-pointer"
                            title="Eliminar módulo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Lessons inside Module */}
                  <div className="p-2.5 space-y-1.5">
                    {mod.lessons.length === 0 ? (
                      <p className="text-xs text-neutral-400 text-center py-4">
                        Sin clases en este módulo todavía.
                      </p>
                    ) : (
                      mod.lessons.map((lesson, lIdx) => {
                        const isSelected = selectedLessonId === lesson.id && !creatingInModuleId
                        const thumb = thumbs[lesson.id]
                        return (
                          <div
                            key={lesson.id}
                            onClick={() => selectLesson(lesson)}
                            className={`group flex items-center gap-2.5 p-2 rounded-xl border transition-all cursor-pointer ${
                              isSelected
                                ? "bg-violet-50/70 border-violet-400 ring-1 ring-violet-300"
                                : "bg-white border-neutral-100 hover:border-neutral-300 hover:bg-neutral-50/60"
                            }`}
                          >
                            {/* Mini Thumbnail */}
                            <div className="w-16 h-10 rounded-lg bg-neutral-900 overflow-hidden flex-shrink-0 relative flex items-center justify-center">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={lesson.title}
                                  className="w-full h-full object-cover"
                                />
                              ) : (
                                <Video className="w-4 h-4 text-neutral-500" />
                              )}
                              <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-black/75 text-white text-[9px] font-bold">
                                {String(lIdx + 1).padStart(2, "0")}
                              </span>
                            </div>

                            {/* Lesson info */}
                            <div className="min-w-0 flex-1">
                              <p
                                className={`text-xs font-bold truncate ${
                                  isSelected ? "text-violet-950" : "text-neutral-800"
                                }`}
                              >
                                {lesson.title}
                              </p>
                              <div className="flex items-center gap-2 mt-0.5 text-[10px] text-neutral-400 font-medium">
                                <span className="inline-flex items-center gap-0.5">
                                  <Video className="w-2.5 h-2.5" /> Video
                                </span>
                                {lesson.pdf_url && (
                                  <span className="inline-flex items-center gap-0.5 text-emerald-600">
                                    <FileText className="w-2.5 h-2.5" /> PDF
                                  </span>
                                )}
                                {lesson.description && (
                                  <span className="text-neutral-400">• Notas</span>
                                )}
                              </div>
                            </div>

                            {/* Reorder arrows */}
                            <div
                              className="flex flex-col opacity-60 group-hover:opacity-100"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                disabled={lIdx === 0}
                                onClick={() => handleMoveLesson(mod.id, lIdx, -1)}
                                className="p-0.5 text-neutral-400 hover:text-neutral-800 disabled:opacity-20 cursor-pointer"
                                title="Subir clase"
                              >
                                <ChevronUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={lIdx === mod.lessons.length - 1}
                                onClick={() => handleMoveLesson(mod.id, lIdx, 1)}
                                className="p-0.5 text-neutral-400 hover:text-neutral-800 disabled:opacity-20 cursor-pointer"
                                title="Bajar clase"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        )
                      })
                    )}

                    <button
                      type="button"
                      onClick={() => startCreateLesson(mod.id)}
                      className={`w-full py-2 mt-1 rounded-xl border border-dashed text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                        creatingInModuleId === mod.id
                          ? "border-violet-500 bg-violet-50 text-violet-700"
                          : "border-neutral-200 text-neutral-500 hover:border-violet-300 hover:text-violet-700 hover:bg-violet-50/40"
                      }`}
                    >
                      <Plus className="w-3.5 h-3.5" /> Agregar clase aquí
                    </button>
                  </div>
                </div>
              )
            })}

            {/* Add Module */}
            {showNewModule ? (
              <form
                onSubmit={handleCreateModule}
                className="bg-white border border-violet-300 rounded-2xl p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-black text-neutral-900 uppercase tracking-wider">
                    Nuevo Módulo
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowNewModule(false)}
                    className="text-neutral-400 hover:text-neutral-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  value={newModuleTitle}
                  onChange={(e) => setNewModuleTitle(e.target.value)}
                  placeholder="Ej: Etapa 1 · Fundamentos y Pulso"
                  className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs font-semibold outline-none focus:border-violet-500 focus:bg-white"
                  autoFocus
                />
                <input
                  type="text"
                  value={newModuleDesc}
                  onChange={(e) => setNewModuleDesc(e.target.value)}
                  placeholder="Descripción breve (opcional)"
                  className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-xs outline-none focus:border-violet-500 focus:bg-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowNewModule(false)}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={creatingModule}
                    className="px-4 py-1.5 rounded-xl bg-neutral-900 hover:bg-violet-600 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    {creatingModule ? "Creando..." : "Crear módulo"}
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowNewModule(true)}
                className="w-full py-3.5 rounded-2xl border-2 border-dashed border-neutral-200 bg-white/60 hover:bg-white hover:border-violet-400 text-neutral-600 hover:text-violet-700 text-xs font-bold transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" /> Nuevo módulo
              </button>
            )}
          </div>

          {/* RIGHT: LESSON EDITOR / PREVIEW */}
          <div className="lg:col-span-7 lg:sticky lg:top-6">
            {creatingInModuleId || selectedLesson ? (
              <form
                onSubmit={handleSubmitLesson}
                className="bg-white border border-neutral-200/90 rounded-3xl overflow-hidden shadow-sm"
              >
                {/* Header */}
                <div className="px-6 py-4 border-b border-neutral-100 flex items-center justify-between gap-3 bg-neutral-50/60">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-violet-600">
                      {creatingInModuleId ? "Nueva clase" : "Editando clase"}
                    </span>
                    <h2 className="text-base font-black text-neutral-900 truncate">
                      {formTitle.trim() || "Sin título"}
                    </h2>
                  </div>

                  {!creatingInModuleId && selectedLesson && (
                    <button
                      type="button"
                      onClick={() => handleDeleteLesson(selectedLesson)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Eliminar
                    </button>
                  )}
                </div>

                <div className="p-6 space-y-5">
                  {/* Video Visual Preview */}
                  <div className="rounded-2xl overflow-hidden bg-neutral-950 aspect-video relative border border-neutral-800 flex items-center justify-center">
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
                          className="w-full h-full object-cover opacity-85"
                        />
                        {previewEmbed && (
                          <button
                            type="button"
                            onClick={() => setShowVideoPlayer(true)}
                            className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/35 hover:bg-black/45 transition-colors text-white cursor-pointer"
                          >
                            <span className="w-12 h-12 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-lg">
                              <Play className="w-5 h-5 fill-current ml-0.5" />
                            </span>
                            <span className="text-xs font-bold">Reproducir vista previa</span>
                          </button>
                        )}
                      </>
                    ) : previewEmbed ? (
                      <button
                        type="button"
                        onClick={() => setShowVideoPlayer(true)}
                        className="flex flex-col items-center gap-2 text-neutral-300 hover:text-white transition-colors cursor-pointer"
                      >
                        <span className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center">
                          <Play className="w-5 h-5 fill-current ml-0.5" />
                        </span>
                        <span className="text-xs font-semibold">Cargar vista previa del video</span>
                      </button>
                    ) : (
                      <div className="text-center text-neutral-500 space-y-1 px-4">
                        <Video className="w-7 h-7 mx-auto opacity-50" />
                        <p className="text-xs font-medium">
                          Pega un enlace de Vimeo o YouTube para previsualizar el video
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Fields */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="md:col-span-2">
                      <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                        Título de la clase *
                      </label>
                      <input
                        type="text"
                        required
                        value={formTitle}
                        onChange={(e) => setFormTitle(e.target.value)}
                        placeholder="Ej: Disociaciones · Uso del Hi-Hat en Negras"
                        className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-semibold text-neutral-900 outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                        Módulo
                      </label>
                      <select
                        value={formModuleId}
                        onChange={(e) => setFormModuleId(e.target.value)}
                        className="w-full px-3 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-semibold text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                      >
                        {modules.map((m, idx) => (
                          <option key={m.id} value={m.id}>
                            Módulo {idx + 1}: {m.title}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-[11px] font-bold text-neutral-500">
                        URL del Video (Vimeo o YouTube) *
                      </label>
                      {formVideoUrl && (
                        <a
                          href={formVideoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-bold text-violet-600 hover:underline inline-flex items-center gap-1"
                        >
                          Abrir enlace <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <input
                      type="url"
                      required
                      value={formVideoUrl}
                      onChange={(e) => setFormVideoUrl(e.target.value)}
                      placeholder="https://vimeo.com/..."
                      className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-medium text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                      Descripción / Qué practicar esta semana
                    </label>
                    <textarea
                      rows={3}
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      placeholder="Indicaciones claras para el alumno sobre qué enfocarse y qué grabar en su video de práctica..."
                      className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div className="md:col-span-3">
                      <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                        Material de apoyo / Partitura PDF (opcional)
                      </label>
                      <input
                        type="url"
                        value={formPdfUrl}
                        onChange={(e) => setFormPdfUrl(e.target.value)}
                        placeholder="https://drive.google.com/..."
                        className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-neutral-500 block mb-1">
                        XP al completar
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={formXp}
                        onChange={(e) => setFormXp(Number(e.target.value))}
                        className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-200 rounded-xl text-sm font-bold text-neutral-800 outline-none focus:border-violet-500 focus:bg-white"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-3">
                    {creatingInModuleId ? (
                      <button
                        type="button"
                        onClick={() => {
                          setCreatingInModuleId(null)
                          const first = modules.flatMap((m) => m.lessons)[0] || null
                          if (first) selectLesson(first)
                        }}
                        className="px-4 py-2.5 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    ) : (
                      <span className="text-xs font-medium text-neutral-400">
                        {hasLessonChanges ? "Tienes cambios sin guardar" : "Todo guardado"}
                      </span>
                    )}

                    <button
                      type="submit"
                      disabled={savingLesson || (!creatingInModuleId && !hasLessonChanges)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-neutral-900 hover:bg-violet-600 disabled:opacity-40 text-white text-xs font-bold transition-colors shadow-sm cursor-pointer"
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
              <div className="bg-white border border-dashed border-neutral-200 rounded-3xl p-12 text-center space-y-3">
                <Sparkles className="w-8 h-8 text-violet-400 mx-auto" />
                <h3 className="text-base font-black text-neutral-900">
                  Selecciona una clase o crea tu primer módulo
                </h3>
                <p className="text-xs text-neutral-500 max-w-sm mx-auto">
                  En el panel izquierdo puedes ordenar módulos y clases, renombrarlos y hacer clic
                  en cualquier clase para editar su video, notas y PDF aquí.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function CourseEditorPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-neutral-500">Cargando Studio...</div>}>
      <CourseEditorInner />
    </Suspense>
  )
}
