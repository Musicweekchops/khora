"use client"

import React, { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import {
  Play,
  Lock,
  FileText,
  Store,
  CheckCircle2,
  Sparkles,
  Calendar,
  Upload,
  ExternalLink,
  X,
  Tag,
} from "lucide-react"

interface PublicLesson {
  id: string
  title: string
  sort_order: number
  has_pdf?: boolean
  preview_video_url?: string | null
}

interface PublicModule {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: PublicLesson[]
}

const FALLBACK_MODULES: PublicModule[] = [
  {
    id: "m1",
    title: "Bienvenida al curso",
    description: "Postura, agarre de baquetas y primeros movimientos.",
    sort_order: 1,
    lessons: [
      { id: "l1", title: "Introducción al curso", sort_order: 1, has_pdf: false },
      { id: "l2", title: "Primeros Pasos · Nomenclatura Básica", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m2",
    title: "Etapa 1 · Primeros Pasos",
    description: "Contar compases y coordinar tu pulso desde el día uno.",
    sort_order: 2,
    lessons: [
      { id: "l3", title: "Contar Compases · Organiza tu Ritmo", sort_order: 1, has_pdf: true },
      { id: "l4", title: "Eliminación del Bombo en el Tiempo 1", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m3",
    title: "Etapa 2 · Disociaciones e Independencia",
    description: "Control del Hi-Hat y separación entre manos y pies.",
    sort_order: 3,
    lessons: [
      { id: "l5", title: "Disociaciones · Uso del Hi-Hat en Negras", sort_order: 1, has_pdf: true },
      { id: "l6", title: "Continuación del Hi-Hat en Negras", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m4",
    title: "Etapa 3 · Rudimentos y Fills",
    description: "Golpes simples, dobles, paradiddles y primeros cortes.",
    sort_order: 4,
    lessons: [
      { id: "l7", title: "Rudimentos Básicos · Single, Double y Paradiddles", sort_order: 1, has_pdf: true },
      { id: "l8", title: "Fills de 1 Tiempo con Single Stroke Roll", sort_order: 2, has_pdf: true },
      { id: "l9", title: "Fills de Dos Tiempos · Creatividad", sort_order: 3, has_pdf: true },
    ],
  },
  {
    id: "m5",
    title: "Etapa 4 · Desplazamiento del Bombo y Cierre",
    description: "Grooves musicales aplicando todo lo aprendido.",
    sort_order: 5,
    lessons: [
      { id: "l10", title: "Desplazamientos de Bombo · Control y Precisión", sort_order: 1, has_pdf: true },
      { id: "l11", title: "Desplazamientos sobre Grooves · Aplicación", sort_order: 2, has_pdf: true },
      { id: "l12", title: "Cierre de Curso · Siguientes Pasos", sort_order: 3, has_pdf: false },
    ],
  },
]

function getVimeoEmbed(url?: string | null): string | null {
  if (!url) return null
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1` : null
}

function MuestraInner() {
  const searchParams = useSearchParams()
  const storeName = searchParams.get("tienda") || "Tu Tienda de Música"
  const storeLogo = searchParams.get("logo") || ""
  const storePromo =
    searchParams.get("promo") || "15% dcto en baquetas 5A y pad de práctica para alumnos de esta tienda"

  const [courseTitle, setCourseTitle] = useState("Curso Efectivo para Tocar Batería")
  const [modules, setModules] = useState<PublicModule[]>(FALLBACK_MODULES)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [playingIntro, setPlayingIntro] = useState(false)
  const [showUpgradeInfo, setShowUpgradeInfo] = useState(false)

  useEffect(() => {
    async function load() {
      const { data, error } = await supabase.rpc("get_public_course_syllabus", {
        p_product_id: null,
      })
      if (!error && data?.product) {
        setCourseTitle(data.product.title || courseTitle)
        const mods = (data.modules || []) as PublicModule[]
        if (mods.length > 0) {
          setModules(mods)
          const firstPreview = mods
            .flatMap((m) => m.lessons)
            .find((l) => l.preview_video_url)?.preview_video_url
          if (firstPreview) setPreviewUrl(firstPreview)
        }
      }
    }
    load()
  }, [])

  const totalLessons = modules.reduce((acc, m) => acc + m.lessons.length, 0)
  const embedUrl = getVimeoEmbed(previewUrl)

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 font-sans pb-16">
      {/* BANNER SUPERIOR PERSONALIZADO DE LA TIENDA */}
      <div className="bg-neutral-950 text-white border-b border-white/10 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {storeLogo ? (
              <img
                src={storeLogo}
                alt={storeName}
                className="h-10 w-10 rounded-xl object-cover bg-white p-0.5 border border-white/20 flex-shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/30 text-amber-300 flex items-center justify-center flex-shrink-0">
                <Store className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
                  Vista previa cliente · Alianza Tienda
                </span>
              </div>
              <p className="text-sm font-bold text-white truncate">
                {storeName} × Khora Batería
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 text-[11px] font-semibold text-neutral-200">
              <Sparkles className="w-3.5 h-3.5 text-violet-300" />
              Modo Muestra (sin registro)
            </span>
          </div>
        </div>
      </div>

      {/* CONTENIDO PRINCIPAL: EXPERIENCIA REAL DEL ALUMNO */}
      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-8 space-y-6">
        {/* HERO NETFLIX-STYLE */}
        <div className="rounded-[28px] bg-neutral-950 text-white p-6 sm:p-10 shadow-2xl border border-neutral-800 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-3 py-1 rounded-full bg-violet-600 text-white text-[10px] font-black uppercase tracking-wider">
                Empieza aquí
              </span>
              <span className="px-3 py-1 rounded-full bg-white/10 text-neutral-300 text-[10px] font-bold uppercase tracking-wider">
                {modules.length} Etapas · {totalLessons} Clases
              </span>
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-violet-300 mb-1">
                {courseTitle}
              </p>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight">
                {modules[0]?.lessons[0]?.title || "Introducción al curso"}
              </h1>
            </div>

            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
              Así ve el curso tu cliente apenas canjea su tarjeta QR: clases grabadas paso a paso,
              partituras PDF y seguimiento automático de su avance.
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setPlayingIntro(true)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Ver Clase 1 ahora
              </button>

              <button
                type="button"
                onClick={() => setShowUpgradeInfo(true)}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/10 text-neutral-300 text-xs font-bold transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Subir video de práctica
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-video rounded-2xl overflow-hidden bg-black border border-white/15 flex items-center justify-center relative">
              {playingIntro && embedUrl ? (
                <iframe
                  src={embedUrl}
                  className="w-full h-full"
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (embedUrl) setPlayingIntro(true)
                  }}
                  className="flex flex-col items-center gap-3 text-white p-6 text-center cursor-pointer group"
                >
                  <span className="w-14 h-14 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-xl group-hover:scale-105 transition-transform">
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </span>
                  <span className="text-xs font-bold text-neutral-300">
                    {embedUrl
                      ? "Haz clic para reproducir la Clase 1 real"
                      : "Reproductor HD de la Clase 1"}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* BANNER PROMO DE LA TIENDA DENTRO DE LA CLASE (DEMO) */}
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            {storeLogo ? (
              <img
                src={storeLogo}
                alt={storeName}
                className="w-10 h-10 rounded-xl object-cover border border-amber-200 bg-white flex-shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center flex-shrink-0">
                <Tag className="w-5 h-5" />
              </div>
            )}
            <div>
              <p className="text-[10px] font-black uppercase tracking-wider text-amber-700">
                Espacio promocional de tu tienda dentro de la clase
              </p>
              <p className="text-sm font-bold text-neutral-900">
                {storeName}: <span className="font-semibold text-neutral-700">{storePromo}</span>
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-900 text-white text-xs font-bold flex-shrink-0 w-fit">
            Ir a la oferta <ExternalLink className="w-3.5 h-3.5" />
          </span>
        </div>

        {/* FRANJA DE UPGRADE VISIBLE (CANDADO 1 A 1) */}
        <div className="bg-white border border-neutral-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center flex-shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">
                Sesión de Revisión 1 a 1 (20 min semanales)
              </h2>
              <p className="text-xs text-neutral-500">
                Visible con candado para que tus clientes conozcan la mentoría si quieren escalar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowUpgradeInfo(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-neutral-100 hover:bg-amber-50 text-neutral-600 hover:text-amber-800 border border-neutral-200 text-xs font-bold transition-colors flex-shrink-0 w-fit cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-amber-500" />
            Upgrade 1 a 1
          </button>
        </div>

        {/* TEMARIO COMPLETO DEL ROADMAP */}
        <div className="space-y-4 pt-2">
          <h2 className="text-lg font-black text-neutral-900">
            Ruta completa de aprendizaje ({modules.length} Etapas)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {modules.map((mod, mIdx) => (
              <div
                key={mod.id}
                className="bg-white border border-neutral-200/90 rounded-2xl p-5 shadow-sm space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-2">
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider text-violet-600 bg-violet-50 px-2.5 py-0.5 rounded-md">
                    Etapa {mIdx + 1} · {mod.lessons.length} clases
                  </span>
                  <h3 className="text-sm font-black text-neutral-900">{mod.title}</h3>
                  {mod.description && (
                    <p className="text-xs text-neutral-500 leading-relaxed">{mod.description}</p>
                  )}
                </div>

                <div className="space-y-1.5 pt-2 border-t border-neutral-100">
                  {mod.lessons.map((lesson, lIdx) => (
                    <div
                      key={lesson.id}
                      className="flex items-center justify-between gap-2 text-xs py-1"
                    >
                      <span className="text-neutral-700 font-medium truncate">
                        <span className="text-neutral-400 font-bold mr-1.5">
                          {String(lIdx + 1).padStart(2, "0")}
                        </span>
                        {lesson.title}
                      </span>
                      {lesson.has_pdf && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-semibold flex-shrink-0">
                          <FileText className="w-2.5 h-2.5" /> PDF
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* MODAL EXPLICATIVO DEL CANDADO DE UPGRADE */}
      {showUpgradeInfo && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowUpgradeInfo(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <h3 className="text-base font-black text-neutral-900">
              Así funciona el candado de Mentoría 1 a 1
            </h3>
            <p className="text-xs text-neutral-600 leading-relaxed">
              El comprador que entra con el código de <strong>{storeName}</strong> tiene acceso total
              a las {totalLessons} clases grabadas y PDFs sin costo adicional. Si quiere corrección
              personalizada en video y sesiones 1 a 1, solicita el upgrade directo desde aquí.
            </p>
            <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 p-3 rounded-xl font-medium">
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              La tienda no gestiona ni paga nada extra por esto.
            </div>
            <button
              type="button"
              onClick={() => setShowUpgradeInfo(false)}
              className="w-full py-2.5 rounded-xl bg-neutral-900 text-white text-xs font-bold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

export default function MuestraPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-neutral-50" />}>
      <MuestraInner />
    </Suspense>
  )
}
