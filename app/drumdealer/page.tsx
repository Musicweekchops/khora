"use client"

import React, { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import {
  Play,
  Lock,
  FileText,
  CheckCircle2,
  Calendar,
  ExternalLink,
  X,
  ArrowRight,
  Sparkles,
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

export default function DrumDealerPage() {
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
    <div className="min-h-screen bg-white text-neutral-900 font-sans pb-16">
      {/* 1. TOP WHITE ANNOUNCEMENT BAR (ESTILO DRUM DEALER) */}
      <div className="bg-white border-b border-neutral-200 py-2 px-4 text-center">
        <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-neutral-900">
          ACCESO EXCLUSIVO POR TU COMPRA EN DRUM DEALER 🥁{" "}
          <a href="#ruta" className="underline underline-offset-2 hover:text-red-700 ml-1">
            Comienza tu primera clase aquí →
          </a>
        </p>
      </div>

      {/* 2. BLACK MAIN NAVBAR CON LOGO CAJA DRUM DEALER */}
      <header className="bg-black text-white sticky top-0 z-30 border-b border-neutral-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {/* Drum Dealer Box Logo */}
            <div className="border-2 border-white px-2.5 py-1 leading-none select-none">
              <span className="block text-[11px] font-black tracking-widest uppercase">DRUM</span>
              <span className="block text-[11px] font-black tracking-widest uppercase">
                DEALER<sup className="text-[7px] ml-0.5">®</sup>
              </span>
            </div>

            <span className="text-neutral-500 text-xs font-bold">×</span>

            <div className="flex items-center gap-2">
              <span className="text-xs sm:text-sm font-black tracking-tight text-white">
                ACADEMIA KHORA
              </span>
              <span className="hidden sm:inline-block px-2.5 py-1 rounded bg-[#991b1b] text-white text-[10px] font-extrabold tracking-wide">
                ¡Curso Incluido!
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <a
              href="https://www.drumdealerpercusion.cl"
              target="_blank"
              rel="noopener noreferrer"
              className="hidden md:inline-flex items-center gap-1 text-xs font-medium text-neutral-300 hover:text-white transition-colors"
            >
              Volver a la tienda <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href="#ruta"
              className="px-3.5 py-2 rounded-lg bg-white text-black hover:bg-neutral-200 text-xs font-black transition-colors"
            >
              Ir a las clases
            </a>
          </div>
        </div>
      </header>

      {/* 3. HERO OSCURO DE BIENVENIDA AL CLIENTE */}
      <section className="bg-neutral-950 text-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 sm:py-14 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-1 rounded bg-[#991b1b] text-white text-[10px] font-black uppercase tracking-wider">
                Exclusivo Drum Dealer
              </span>
              <span className="px-2.5 py-1 rounded bg-white/10 text-neutral-300 text-[10px] font-bold uppercase tracking-wider">
                {modules.length} Etapas · {totalLessons} Clases HD
              </span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-widest text-neutral-400">
                {courseTitle}
              </p>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight leading-tight">
                Ya tienes tu batería. Ahora toca tu primer ritmo hoy.
              </h1>
            </div>

            <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed max-w-lg">
              Por haber comprado en <strong className="text-white">Drum Dealer</strong>, tienes
              acceso liberado al método paso a paso con clases de 15 minutos y partituras en PDF
              para practicar desde tu casa.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setPlayingIntro(true)}
                className="inline-flex items-center gap-2 px-5 py-3.5 rounded-xl bg-white text-black hover:bg-neutral-200 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Comenzar Clase 1
              </button>

              <button
                type="button"
                onClick={() => setShowUpgradeInfo(true)}
                className="inline-flex items-center gap-2 px-4 py-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-neutral-200 text-xs font-bold transition-colors cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5 text-amber-400" />
                Subir video para revisión
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="aspect-video rounded-2xl overflow-hidden bg-black border border-neutral-800 shadow-2xl flex items-center justify-center">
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
                  className="w-full h-full bg-gradient-to-br from-neutral-900 via-black to-neutral-900 flex flex-col items-center justify-center gap-3 p-6 text-center cursor-pointer group"
                >
                  <span className="w-16 h-16 rounded-full bg-white text-black flex items-center justify-center shadow-2xl group-hover:scale-105 transition-transform">
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  </span>
                  <div>
                    <p className="text-sm font-bold text-white">
                      Clase 1 · Introducción al curso
                    </p>
                    <p className="text-xs text-neutral-400 mt-0.5">
                      {embedUrl
                        ? "Haz clic para reproducir ahora"
                        : "Vista previa del reproductor"}
                    </p>
                  </div>
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 4. FRANJA VERDE BOSQUE DRUM DEALER (PROMO RECOMPRA EN TIENDA) */}
      <div className="bg-[#1b4d2e] text-white py-3 px-4">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-center gap-3 text-center">
          <span className="px-2.5 py-0.5 rounded bg-[#991b1b] text-white text-[10px] font-black uppercase tracking-wider">
            BENEFICIO ALUMNOS
          </span>
          <p className="text-xs sm:text-sm font-medium">
            ¿Necesitas baquetas, parches Evans o platillos Istanbul?{" "}
            <strong className="font-bold">15% dcto en accesorios</strong> mostrando tu acceso.
          </p>
          <a
            href="https://www.drumdealerpercusion.cl"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-[#a3e635] underline underline-offset-4 hover:text-white inline-flex items-center gap-1"
          >
            Ir a drumdealer.cl <ArrowRight className="w-3 h-3" />
          </a>
        </div>
      </div>

      {/* 5. CONTENIDO DEL PROGRAMA + CANDADO MENTORÍA 1 A 1 */}
      <main id="ruta" className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 space-y-8">
        {/* Franja de Mentoría 1 a 1 con candado para Upsell */}
        <div className="rounded-2xl border border-neutral-200 bg-neutral-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-black text-white flex items-center justify-center flex-shrink-0">
              <Calendar className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black text-neutral-900">
                  Sesión de Revisión 1 a 1 (20 min semanales)
                </h2>
                <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                  Upgrade opcional
                </span>
              </div>
              <p className="text-xs text-neutral-600">
                ¿Quieres que un profesor corrija tu técnica en video cada semana? Desbloquea la
                Mentoría 1 a 1.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setShowUpgradeInfo(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-black hover:bg-[#991b1b] text-white text-xs font-bold transition-colors flex-shrink-0 w-fit cursor-pointer"
          >
            <Lock className="w-3.5 h-3.5 text-amber-400" />
            Ver Mentoría 1 a 1
          </button>
        </div>

        {/* Grilla limpia de módulos y clases */}
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-xl font-black tracking-tight text-neutral-900">
              Tu Ruta de Aprendizaje ({modules.length} Etapas)
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-500">
              <Sparkles className="w-3.5 h-3.5 text-[#991b1b]" />
              {totalLessons} clases grabadas + PDFs descargables
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {modules.map((mod, mIdx) => (
              <div
                key={mod.id}
                className="bg-white border border-neutral-200 rounded-2xl p-5 shadow-sm hover:border-neutral-400 transition-colors flex flex-col justify-between space-y-4"
              >
                <div className="space-y-1.5">
                  <span className="inline-block text-[10px] font-black uppercase tracking-wider text-[#991b1b] bg-red-50 px-2.5 py-0.5 rounded">
                    Etapa {mIdx + 1} · {mod.lessons.length} clases
                  </span>
                  <h3 className="text-base font-black text-neutral-900">{mod.title}</h3>
                  {mod.description && (
                    <p className="text-xs text-neutral-500 leading-relaxed">{mod.description}</p>
                  )}
                </div>

                <div className="space-y-1.5 pt-3 border-t border-neutral-100">
                  {mod.lessons.map((lesson, lIdx) => (
                    <div
                      key={lesson.id}
                      className="flex items-center justify-between gap-2 text-xs py-1.5 px-2 rounded-lg hover:bg-neutral-50"
                    >
                      <span className="text-neutral-800 font-medium truncate">
                        <span className="text-neutral-400 font-bold mr-1.5">
                          {String(lIdx + 1).padStart(2, "0")}
                        </span>
                        {lesson.title}
                      </span>
                      {lesson.has_pdf && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-neutral-100 text-neutral-700 text-[10px] font-bold flex-shrink-0">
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
      </main>

      {/* MODAL DE UPGRADE MENTORÍA 1 A 1 */}
      {showUpgradeInfo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-neutral-200">
            <div className="flex items-start justify-between gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => setShowUpgradeInfo(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-800 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-1">
              <h3 className="text-lg font-black text-neutral-900">
                Mentoría 1 a 1 · Academia Khora
              </h3>
              <p className="text-xs text-neutral-600 leading-relaxed">
                Tu acceso de <strong>Drum Dealer</strong> incluye las {totalLessons} clases
                grabadas y partituras PDF. Si quieres seguimiento semanal personalizado:
              </p>
            </div>

            <ul className="space-y-2 text-xs text-neutral-700 bg-neutral-50 p-4 rounded-xl">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1b4d2e] flex-shrink-0" />
                Envía tus videos de práctica y recibe corrección directa
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1b4d2e] flex-shrink-0" />
                Sesión semanal 1 a 1 de 20 minutos en vivo
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#1b4d2e] flex-shrink-0" />
                Plan de 12 semanas hasta grabar tu primera canción
              </li>
            </ul>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowUpgradeInfo(false)}
                className="px-4 py-2 rounded-xl text-xs font-bold text-neutral-500 hover:bg-neutral-100 cursor-pointer"
              >
                Seguir con el curso
              </button>
              <a
                href="https://wa.me/56982071485?text=Hola%20Arnaldo%2C%20vengo%20de%20Drum%20Dealer%20y%20quiero%20informaci%C3%B3n%20sobre%20la%20Mentor%C3%ADa%201%20a%201"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-black hover:bg-[#991b1b] text-white text-xs font-bold transition-colors"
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
