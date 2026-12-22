"use client"

import React, { useEffect, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { formatCurrency } from "@/lib/utils"
import { landingConfig } from "./landingConfig"
import {
  Play,
  CheckCircle2,
  FileText,
  Sparkles,
  QrCode,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  Clock,
  X,
  Store,
  CreditCard,
} from "lucide-react"

export interface PublicLesson {
  id: string
  title: string
  sort_order: number
  has_pdf?: boolean
  preview_video_url?: string | null
}

export interface PublicModule {
  id: string
  title: string
  description: string | null
  sort_order: number
  lessons: PublicLesson[]
}

export interface PublicCourse {
  id: string
  teacher_id: string
  title: string
  description: string | null
  price: number
}

export const INITIAL_MODULES: PublicModule[] = [
  {
    id: "m1",
    title: "Bienvenida y primeros pasos",
    description: "Postura, agarre de baquetas y primeros movimientos en el pad o batería.",
    sort_order: 1,
    lessons: [
      {
        id: "l1",
        title: "Introducción al curso (00:55)",
        sort_order: 1,
        has_pdf: false,
        preview_video_url: "https://vimeo.com/1256547314/50f3e84b47",
      },
      {
        id: "l2",
        title: "Clase 1 · Primeros Pasos - Nomenclatura Básica y Desarrollo de la Cuenta (26:21)",
        sort_order: 2,
        has_pdf: true,
      },
    ],
  },
  {
    id: "m2",
    title: "Nomenclatura y coordinaciones",
    description: "Cómo contar compases y coordinar tu pulso desde el día uno.",
    sort_order: 2,
    lessons: [
      {
        id: "l3",
        title: "Clase 2 · Contar Compases - La Clave para Organizar tu Ritmo (20:10)",
        sort_order: 1,
        has_pdf: true,
      },
      {
        id: "l4",
        title: "Clase 3 · Eliminación del Bombo en el Tiempo 1 - Coordinación y Precisión (14:21)",
        sort_order: 2,
        has_pdf: true,
      },
    ],
  },
  {
    id: "m3",
    title: "Disociaciones: el hi-hat",
    description: "Control del Hi-Hat y separación real entre manos y pies.",
    sort_order: 3,
    lessons: [
      {
        id: "l5",
        title: "Clase 4 · Disociaciones - Uso del Hi-Hat en Negras (15:04)",
        sort_order: 1,
        has_pdf: true,
      },
      {
        id: "l6",
        title: "Clase 5 · Continuación del Hi-Hat en Negras - Coordinación Avanzada (14:40)",
        sort_order: 2,
        has_pdf: true,
      },
    ],
  },
  {
    id: "m4",
    title: "Rudimentos y fills",
    description: "Golpes simples, dobles, paradiddles y tus primeros cortes musicales.",
    sort_order: 4,
    lessons: [
      {
        id: "l7",
        title: "Clase 6 · Rudimentos Básicos - Single Stroke, Double Stroke y Paradiddle (28:32)",
        sort_order: 1,
        has_pdf: true,
      },
      {
        id: "l8",
        title: "Clase 7 · Introducción a los Fills - Fills de 1 Tiempo con Single Stroke Roll (12:55)",
        sort_order: 2,
        has_pdf: true,
      },
      {
        id: "l9",
        title: "Clase 8 · Fills de Dos Tiempos - Expandiendo la Creatividad (09:05)",
        sort_order: 3,
        has_pdf: true,
      },
    ],
  },
  {
    id: "m5",
    title: "Desplazamiento del bombo y cierre",
    description: "Grooves modernos aplicando todo lo aprendido sobre pistas.",
    sort_order: 5,
    lessons: [
      {
        id: "l10",
        title: "Clase 9 · Desplazamientos de Bombo - Control y Precisión (11:04)",
        sort_order: 1,
        has_pdf: true,
      },
      {
        id: "l11",
        title: "Clase 10 · Desplazamientos de Bombo sobre Grooves - Aplicación Musical (12:05)",
        sort_order: 2,
        has_pdf: true,
      },
      {
        id: "l12",
        title: "Cierre de Curso - Felicitaciones (01:23)",
        sort_order: 3,
        has_pdf: false,
      },
    ],
  },
]

export default function CursoLandingClient() {
  const [storeNameParam, setStoreNameParam] = useState<string | null>(null)
  const [course, setCourse] = useState<PublicCourse | null>(null)
  const [modules, setModules] = useState<PublicModule[]>(INITIAL_MODULES)
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(
    INITIAL_MODULES[0].lessons[0].preview_video_url || null
  )

  // Checkout B2C inline (intacto)
  const [form, setForm] = useState({ name: "", email: "", phone: "" })
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")

  // Store Demo / Redemption Modal (intacto)
  const [showStoreModal, setShowStoreModal] = useState(false)
  const [storeCode, setStoreCode] = useState("")
  const [demoStep, setDemoStep] = useState<"code" | "preview_lms">("code")

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const idParam = params.get("id")
    const tiendaParam = params.get("tienda")
    if (tiendaParam) setStoreNameParam(tiendaParam)
    loadPublicCourse(idParam)
  }, [])

  async function loadPublicCourse(productIdParam: string | null) {
    try {
      const { data: rpcData, error: rpcErr } = await supabase.rpc("get_public_course_syllabus", {
        p_product_id: productIdParam || null,
      })

      if (!rpcErr && rpcData?.product) {
        setCourse(rpcData.product as PublicCourse)
        const mods = (rpcData.modules || []) as PublicModule[]
        if (mods.length > 0) {
          setModules(mods)
          const firstPreview = mods
            .flatMap((m) => m.lessons)
            .find((l) => l.preview_video_url)?.preview_video_url
          if (firstPreview) setPreviewVideoUrl(firstPreview)
        }
        return
      }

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
    } catch {
      // mantiene datos iniciales prerenderizados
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
  const displayPrice = course?.price ? Number(course.price) : 240000

  return (
    <div className="min-h-screen bg-neutral-950 text-white font-sans selection:bg-violet-500/30">
      <header className="border-b border-white/10 bg-neutral-950/85 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center font-black text-sm">
              K
            </div>
            <div>
              <span className="text-sm font-black tracking-tight block leading-none">KHORA</span>
              <span className="text-[11px] text-neutral-300 font-medium">Academia de Batería</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setDemoStep("code")
                setShowStoreModal(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-neutral-100 transition-colors cursor-pointer"
            >
              <QrCode className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Tengo código de tienda</span>
              <span className="sm:hidden">Código</span>
            </button>
            <a
              href="#comprar"
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors"
            >
              Quiero empezar
            </a>
          </div>
        </div>
      </header>

      {storeNameParam && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 py-2.5 px-4 text-center">
          <p className="text-xs font-semibold text-amber-200 inline-flex items-center gap-2">
            <Store className="w-3.5 h-3.5 text-amber-400" />
            Beneficio exclusivo para clientes de <strong>{storeNameParam}</strong>
          </p>
        </div>
      )}

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-12 space-y-12" data-preview={Boolean(previewVideoUrl)} data-cfg={Boolean(landingConfig)}>
        <section className="space-y-4">
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">
            Aprende a tocar batería en 12 semanas, paso a paso y con una clase en vivo cada semana
          </h1>
          <p className="text-base text-neutral-200 max-w-2xl">
            Pago único de {formatCurrency(displayPrice)} · {totalLessons} clases en video.
          </p>
        </section>

        <section id="comprar" className="max-w-3xl mx-auto">
          <form onSubmit={handleCheckout} className="space-y-3">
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
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-sm text-white"
            />
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
              placeholder="Tu correo electrónico *"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-sm text-white"
            />
            <input
              type="tel"
              required
              value={form.phone}
              onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
              placeholder="WhatsApp (+56 9 ...) *"
              className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-sm text-white"
            />
            <button
              type="submit"
              disabled={checkoutLoading || !course}
              className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-black flex items-center justify-center gap-2 cursor-pointer"
            >
              <CreditCard className="w-4 h-4" />
              {checkoutLoading ? "Conectando con Mercado Pago..." : "Pagar con Mercado Pago"}
            </button>
          </form>
        </section>
      </main>

      {showStoreModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-neutral-900 border border-white/15 rounded-3xl max-w-md w-full p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <QrCode className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">
                  {demoStep === "code" ? "Activar código de tienda" : "Así se ve el curso por dentro"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowStoreModal(false)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {demoStep === "code" ? (
              <div className="space-y-4">
                <p className="text-xs text-neutral-200 leading-relaxed">
                  Si compraste tu batería en una tienda asociada, ingresa el código de tu tarjeta QR
                  para activar el curso gratis.
                </p>
                <input
                  type="text"
                  value={storeCode}
                  onChange={(e) => setStoreCode(e.target.value.toUpperCase())}
                  placeholder="Ej: TIENDA-DEMO"
                  className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-sm font-bold tracking-widest text-white placeholder:text-neutral-400 outline-none focus:border-amber-400"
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
                    className="w-full py-2 text-xs text-neutral-300 hover:text-white cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2">
                  <p className="text-xs font-bold text-emerald-300">
                    1. Acceso inmediato en segundos
                  </p>
                  <p className="text-xs text-neutral-200">
                    Entras desde el celular o el computador con tu avance guardado automáticamente.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-violet-500/10 border border-violet-500/25 space-y-2">
                  <p className="text-xs font-bold text-violet-300">
                    2. Ruta ordenada en 5 etapas
                  </p>
                  <p className="text-xs text-neutral-200">
                    {totalLessons} clases en video con partituras descargables en PDF y clase en vivo semanal.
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
