"use client"

import React, { Suspense, useEffect, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { formatCurrency } from "@/lib/utils"
import {
  Play,
  CheckCircle2,
  FileText,
  Lock,
  Sparkles,
  QrCode,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  Clock,
  ChevronDown,
  ChevronUp,
  X,
  Store,
  CreditCard,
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

interface PublicCourse {
  id: string
  teacher_id: string
  title: string
  description: string | null
  price: number
}

const FALLBACK_MODULES: PublicModule[] = [
  {
    id: "m1",
    title: "Bienvenida al curso",
    description: "Postura, agarre de baquetas y primeros movimientos en el pad o batería.",
    sort_order: 1,
    lessons: [
      { id: "l1", title: "Introducción al curso", sort_order: 1, has_pdf: false },
      { id: "l2", title: "Primeros Pasos · Nomenclatura Básica y Desarrollo de la Técnica", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m2",
    title: "Etapa 1 · Primeros Pasos",
    description: "Cómo contar compases y coordinar tu pulso desde el día uno.",
    sort_order: 2,
    lessons: [
      { id: "l3", title: "Contar Compases · La Clave para Organizar tu Ritmo", sort_order: 1, has_pdf: true },
      { id: "l4", title: "Eliminación del Bombo en el Tiempo 1 · Coordinación y Precisión", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m3",
    title: "Etapa 2 · Disociaciones e Independencia",
    description: "Control del Hi-Hat y separación real entre manos y pies.",
    sort_order: 3,
    lessons: [
      { id: "l5", title: "Disociaciones · Uso del Hi-Hat en Negras", sort_order: 1, has_pdf: true },
      { id: "l6", title: "Continuación del Hi-Hat en Negras · Coordinación Avanzada", sort_order: 2, has_pdf: true },
    ],
  },
  {
    id: "m4",
    title: "Etapa 3 · Rudimentos y Fills",
    description: "Golpes simples, dobles, paradiddles y tus primeros cortes musicales.",
    sort_order: 4,
    lessons: [
      { id: "l7", title: "Rudimentos Básicos · Single Stroke, Double Stroke y Paradiddles", sort_order: 1, has_pdf: true },
      { id: "l8", title: "Introducción a los Fills · Fills de 1 Tiempo con Single Stroke Roll", sort_order: 2, has_pdf: true },
      { id: "l9", title: "Fills de Dos Tiempos · Expandiendo tu Creatividad", sort_order: 3, has_pdf: true },
    ],
  },
  {
    id: "m5",
    title: "Etapa 4 · Desplazamiento del Bombo y Cierre",
    description: "Grooves modernos aplicando todo lo aprendido sobre pistas.",
    sort_order: 5,
    lessons: [
      { id: "l10", title: "Desplazamientos de Bombo · Control y Precisión", sort_order: 1, has_pdf: true },
      { id: "l11", title: "Desplazamientos de Bombo sobre Grooves · Aplicación Musical", sort_order: 2, has_pdf: true },
      { id: "l12", title: "Cierre de Curso · Felicitaciones y Siguientes Pasos", sort_order: 3, has_pdf: false },
    ],
  },
]

function stripMeetingUrl(desc?: string | null): string {
  return String(desc || "").replace(/\[MEETING_URL:https?:\/\/[^\]]+\]/g, "").trim()
}

function getVimeoEmbed(url?: string | null): string | null {
  if (!url) return null
  const m = url.match(/vimeo\.com\/(?:video\/)?(\d+)/)
  return m ? `https://player.vimeo.com/video/${m[1]}?autoplay=1` : null
}

function CursoB2CInner() {
  const searchParams = useSearchParams()
  const productIdParam = searchParams.get("id")
  const storeNameParam = searchParams.get("tienda")

  const [course, setCourse] = useState<PublicCourse | null>(null)
  const [modules, setModules] = useState<PublicModule[]>(FALLBACK_MODULES)
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(null)
  const [showIntroPlayer, setShowIntroPlayer] = useState(false)
  const [openModuleId, setOpenModuleId] = useState<string | null>("m1")
  const [loading, setLoading] = useState(true)

  // Checkout B2C inline
  const [form, setForm] = useState({ name: "", email: "", phone: "" })
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")

  // Store Demo / Redemption Modal
  const [showStoreModal, setShowStoreModal] = useState(false)
  const [storeCode, setStoreCode] = useState("")
  const [demoStep, setDemoStep] = useState<"code" | "preview_lms">("code")

  useEffect(() => {
    loadPublicCourse()
  }, [productIdParam])

  async function loadPublicCourse() {
    setLoading(true)
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc("get_public_course_syllabus", {
        p_product_id: productIdParam || null,
      })

      if (!rpcErr && rpcData?.product) {
        setCourse(rpcData.product as PublicCourse)
        const mods = (rpcData.modules || []) as PublicModule[]
        if (mods.length > 0) {
          setModules(mods)
          setOpenModuleId(mods[0].id)
          const firstPreview = mods
            .flatMap((m) => m.lessons)
            .find((l) => l.preview_video_url)?.preview_video_url
          if (firstPreview) setPreviewVideoUrl(firstPreview)
        }
        return
      }

      // Fallback: leer Product directamente (RLS público)
      let query = supabase
        .from("Product")
        .select("id, teacher_id, title, description, price")
        .eq("type", "COURSE")
        .eq("is_active", true)

      if (productIdParam) query = query.eq("id", productIdParam)
      else query = query.order("created_at", { ascending: false })

      const { data: prod } = await query.limit(1).maybeSingle()
      if (prod) {
        setCourse(prod as PublicCourse)
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault()
    if (!course || !form.name.trim() || !form.email.trim() || !form.phone.trim()) return
    setCheckoutLoading(true)
    setCheckoutError("")
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      const res = await fetch(`${supabaseUrl}/functions/v1/mercadopago-checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey || "",
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          teacher_id: course.teacher_id,
          student_id: null,
          item_type: "COURSE",
          item_id: course.id,
          prospect_name: form.name.trim(),
          prospect_email: form.email.trim().toLowerCase(),
          prospect_phone: form.phone.trim(),
        }),
      })
      const data = await res.json()
      if (res.ok && data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      } else {
        throw new Error(data.error || "No se pudo iniciar el pago.")
      }
    } catch (err: any) {
      setCheckoutError(err.message || "Error al conectar con Mercado Pago.")
      setCheckoutLoading(false)
    }
  }

  const totalLessons = modules.reduce((acc, m) => acc + m.lessons.length, 0)
  const displayPrice = course?.price ? Number(course.price) : 79000
  const cleanDesc =
    stripMeetingUrl(course?.description) ||
    "Domina coordinación, pulso, disociaciones y tus primeros grooves y fills desde cero con clases claras de 15 minutos."
  const embedUrl = getVimeoEmbed(previewVideoUrl)

  return (
    <div className="min-h-screen bg-neutral-950 text-white font-sans selection:bg-violet-500/30">
      {/* TOP BAR */}
      <header className="border-b border-white/10 bg-neutral-950/80 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center font-black text-sm">
              K
            </div>
            <div>
              <span className="text-sm font-black tracking-tight block leading-none">KHORA</span>
              <span className="text-[10px] text-neutral-400 font-medium">Academia de Batería</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setDemoStep("code")
                setShowStoreModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-neutral-200 transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Tengo código de tienda</span>
              <span className="sm:hidden">Código</span>
            </button>
            <a
              href="#comprar"
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
            >
              Comprar curso
            </a>
          </div>
        </div>
      </header>

      {/* STORE CO-BRANDING BANNER IF ?tienda=... */}
      {storeNameParam && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 py-2.5 px-4 text-center">
          <p className="text-xs font-semibold text-amber-200 inline-flex items-center gap-2">
            <Store className="w-3.5 h-3.5 text-amber-400" />
            Beneficio exclusivo para clientes de <strong>{storeNameParam}</strong>
          </p>
        </div>
      )}

      {/* HERO SECTION */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-12 pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-violet-500/15 border border-violet-500/30 text-violet-300 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5" />
            Curso Online · Acceso Inmediato 24/7
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.1]">
            {loading ? "Cargando programa..." : course?.title || "Curso Efectivo para Tocar Batería"}
          </h1>

          <p className="text-sm sm:text-base text-neutral-300 leading-relaxed max-w-xl">
            {cleanDesc}
          </p>

          <div className="flex flex-wrap items-center gap-4 text-xs text-neutral-300 font-medium">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" /> {modules.length} etapas progresivas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-violet-400" /> {totalLessons} clases cortas (15 min)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-amber-400" /> Partituras PDF incluidas
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <a
              href="#comprar"
              className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-sm transition-colors shadow-lg"
            >
              Empezar hoy · {formatCurrency(displayPrice)}
              <ArrowRight className="w-4 h-4" />
            </a>
            <button
              type="button"
              onClick={() => {
                setDemoStep("preview_lms")
                setShowStoreModal(true)
              }}
              className="inline-flex items-center gap-2 px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              Ver cómo entra el alumno
            </button>
          </div>
        </div>

        {/* HERO VISUAL / VIDEO PREVIEW */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl overflow-hidden border border-white/15 bg-neutral-900 shadow-2xl aspect-video relative flex items-center justify-center">
            {showIntroPlayer && embedUrl ? (
              <iframe
                src={embedUrl}
                className="w-full h-full"
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-neutral-900 via-violet-950/50 to-neutral-950 p-8 flex flex-col items-center justify-center text-center space-y-4">
                <button
                  type="button"
                  onClick={() => {
                    if (embedUrl) setShowIntroPlayer(true)
                    else {
                      setDemoStep("preview_lms")
                      setShowStoreModal(true)
                    }
                  }}
                  className="w-16 h-16 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-2xl hover:scale-105 transition-transform cursor-pointer"
                >
                  <Play className="w-6 h-6 fill-current ml-0.5" />
                </button>
                <div>
                  <p className="text-sm font-bold text-white">
                    {embedUrl ? "Ver Clase 1: Introducción al curso" : "Vista previa del Roadmap LMS"}
                  </p>
                  <p className="text-xs text-neutral-400 mt-1">
                    Método paso a paso para tocar desde cero en tu casa
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS (3 STEPS) */}
      <section className="border-y border-white/10 bg-white/[0.02] py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="text-center max-w-xl mx-auto space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-violet-400">
              Experiencia Khora LMS
            </p>
            <h2 className="text-2xl sm:text-3xl font-black">
              Sin enredos: entras y sabes exactamente qué practicar
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="p-6 rounded-3xl bg-white/[0.04] border border-white/10 space-y-2">
              <Smartphone className="w-6 h-6 text-violet-400" />
              <h3 className="text-base font-bold">1. Acceso inmediato en 10 seg</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Pagas online o canjeas tu código de tienda y entras directo a tu plataforma desde el
                celular o computador.
              </p>
            </div>
            <div className="p-6 rounded-3xl bg-white/[0.04] border border-white/10 space-y-2">
              <Play className="w-6 h-6 text-emerald-400" />
              <h3 className="text-base font-bold">2. Retoma donde quedaste</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Cada clase guarda el segundo exacto en que pausaste y marca tu progreso real etapa
                por etapa.
              </p>
            </div>
            <div className="p-6 rounded-3xl bg-white/[0.04] border border-white/10 space-y-2">
              <Lock className="w-6 h-6 text-amber-400" />
              <h3 className="text-base font-bold">3. Escala a Mentoría 1 a 1</h3>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Cuando quieras corrección personalizada de tus videos y sesiones semanales de 20 min,
                puedes hacer upgrade dentro de la misma app.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* SYLLABUS */}
      <section className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-400">
            Contenido del Programa
          </p>
          <h2 className="text-2xl sm:text-3xl font-black">
            {modules.length} Etapas · {totalLessons} Clases en Video + PDF
          </h2>
        </div>

        <div className="space-y-3">
          {modules.map((mod, idx) => {
            const isOpen = openModuleId === mod.id
            return (
              <div
                key={mod.id}
                className="rounded-2xl border border-white/10 bg-white/[0.03] overflow-hidden"
              >
                <button
                  type="button"
                  onClick={() => setOpenModuleId(isOpen ? null : mod.id)}
                  className="w-full px-5 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
                >
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-violet-400">
                      Etapa {idx + 1} · {mod.lessons.length} clases
                    </span>
                    <h3 className="text-sm sm:text-base font-bold text-white mt-0.5">{mod.title}</h3>
                  </div>
                  {isOpen ? (
                    <ChevronUp className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-neutral-400 flex-shrink-0" />
                  )}
                </button>

                {isOpen && (
                  <div className="px-5 pb-4 pt-1 border-t border-white/5 space-y-2">
                    {mod.lessons.map((l, lIdx) => (
                      <div
                        key={l.id}
                        className="flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-black/30 text-xs"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-neutral-500 font-bold">
                            {String(lIdx + 1).padStart(2, "0")}
                          </span>
                          <span className="text-neutral-200 font-medium truncate">{l.title}</span>
                        </div>
                        {l.has_pdf && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-semibold flex-shrink-0">
                            PDF
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </section>

      {/* CHECKOUT B2C SECTION */}
      <section id="comprar" className="max-w-3xl mx-auto px-4 sm:px-6 pb-20">
        <div className="rounded-3xl border border-violet-500/30 bg-gradient-to-br from-white/[0.06] to-violet-950/20 p-6 sm:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-5 space-y-4">
            <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/15 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
              Pago Único · Sin Mensualidades
            </span>
            <h2 className="text-2xl font-black leading-tight">
              Accede hoy al curso completo
            </h2>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black text-white">
                {formatCurrency(displayPrice)}
              </span>
              <span className="text-xs text-neutral-400">CLP</span>
            </div>
            <ul className="space-y-2 text-xs text-neutral-300">
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                Todas las etapas y {totalLessons} clases HD
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                Partituras y guías PDF descargables
              </li>
              <li className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                Acceso enviado directo a tu correo
              </li>
            </ul>
          </div>

          <form onSubmit={handleCheckout} className="md:col-span-7 space-y-3">
            {checkoutError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
                {checkoutError}
              </div>
            )}
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Tu nombre completo *"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-neutral-400 outline-none focus:border-violet-400"
            />
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="Tu correo electrónico *"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-neutral-400 outline-none focus:border-violet-400"
            />
            <input
              type="tel"
              required
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="WhatsApp (+56 9 ...) *"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-sm text-white placeholder:text-neutral-400 outline-none focus:border-violet-400"
            />
            <button
              type="submit"
              disabled={checkoutLoading || !course}
              className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-black transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              {checkoutLoading ? "Conectando con Mercado Pago..." : "Pagar con Mercado Pago"}
            </button>
            <p className="text-[11px] text-neutral-400 text-center flex items-center justify-center gap-1.5 pt-1">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Activación automática al confirmar el pago
            </p>
          </form>
        </div>
      </section>

      {/* MODAL: CANJE / DEMO FLUJO CLIENTE PARA TIENDAS */}
      {showStoreModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  {demoStep === "code" ? "Activar código de tienda" : "Así vive el flujo tu cliente"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStoreModal(false)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {demoStep === "code" ? (
              <div className="space-y-4">
                <p className="text-xs text-neutral-300 leading-relaxed">
                  Si compraste tu batería en una tienda asociada, ingresa el código de tu tarjeta QR
                  para activar el curso gratis.
                </p>
                <input
                  type="text"
                  value={storeCode}
                  onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                  placeholder="Ej: TIENDA-DEMO"
                  className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/15 text-sm font-bold tracking-widest text-white placeholder:text-neutral-500 outline-none focus:border-amber-400"
                />
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setDemoStep("preview_lms")}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-black uppercase tracking-wider cursor-pointer"
                  >
                    Simular activación del cliente
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowStoreModal(false)}
                    className="w-full py-2 text-xs text-neutral-400 hover:text-white cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                  <p className="text-xs font-bold text-emerald-300">
                    1. Canje en 10 segundos (sin fricción)
                  </p>
                  <p className="text-xs text-neutral-300">
                    El comprador escanea el QR de la caja, pone su nombre y correo, y Khora crea su
                    cuenta al instante.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-violet-500/10 border border-violet-500/25 space-y-2">
                  <p className="text-xs font-bold text-violet-300">
                    2. Entra directo al Roadmap LMS (3 botones)
                  </p>
                  <p className="text-xs text-neutral-300">
                    Ve las {totalLessons} clases + PDFs y promociones de tu tienda dentro de la clase.
                    Las sesiones 1 a 1 aparecen con candado 🔒 por si quiere hacer upgrade.
                  </p>
                </div>
                <div className="flex gap-2 pt-1">
                  <Link
                    href="/dashboard/roadmap"
                    className="flex-1 py-3 rounded-xl bg-white text-neutral-950 text-xs font-black text-center hover:bg-neutral-200 transition-colors"
                  >
                    Abrir Roadmap LMS real →
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default function CursoPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-neutral-950" />}>
      <CursoB2CInner />
    </Suspense>
  )
}
