"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { formatCurrency } from "@/lib/utils"
import { landingConfig } from "./landingConfig"
import {
  Play,
  CheckCircle2,
  Sparkles,
  QrCode,
  ArrowRight,
  ShieldCheck,
  X,
  Store,
  CreditCard,
  Zap,
  UserCheck,
  XCircle,
  Info,
  Smartphone,
  Video,
  FileText,
  ChevronDown,
  Clock,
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

/**
 * Construye la URL de embed de Vimeo conservando el hash de privacidad (?h=HASH)
 * para videos no listados (ej. https://vimeo.com/1256547314/50f3e84b47).
 */
export function getVimeoEmbedUrl(rawUrl?: string | null): string | null {
  if (!rawUrl) return null
  const playerMatch = rawUrl.match(/player\.vimeo\.com\/video\/(\d+)(?:\?[^#]*h=([a-zA-Z0-9]+))?/i)
  if (playerMatch) {
    const id = playerMatch[1]
    const hash = playerMatch[2]
    return `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ""}autoplay=1&title=0&byline=0&portrait=0`
  }
  const vimeoMatch = rawUrl.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/([a-zA-Z0-9]+))?/i)
  if (vimeoMatch) {
    const id = vimeoMatch[1]
    const hash = vimeoMatch[2]
    return `https://player.vimeo.com/video/${id}?${hash ? `h=${hash}&` : ""}autoplay=1&title=0&byline=0&portrait=0`
  }
  return null
}

/**
 * Calcula el rango min–max de minutos desde las clases troncales ("Clase 1".."Clase 10")
 * cuando landingConfig.duracionMinMax es null.
 */
function computeDuracionMinMaxFromModules(
  mods: PublicModule[]
): { min: number; max: number } | null {
  const mins: number[] = []
  for (const mod of mods) {
    for (const lesson of mod.lessons) {
      if (!/clase\s+\d+/i.test(lesson.title)) continue
      const m = lesson.title.match(/\((\d{1,2}):(\d{2})\)\s*$/)
      if (m) {
        const totalMin = Math.round(Number(m[1]) + Number(m[2]) / 60)
        if (totalMin > 0) mins.push(totalMin)
      }
    }
  }
  if (mins.length < 2) return null
  return { min: Math.min(...mins), max: Math.max(...mins) }
}

const STAGE_META: Array<{
  cleanTitle: string
  outcome: string
}> = [
  {
    cleanTitle: "Bienvenida y primeros pasos",
    outcome: "contar y leer un ritmo básico.",
  },
  {
    cleanTitle: "Nomenclatura y coordinaciones",
    outcome: "tocar un ritmo simple con manos y pies coordinados.",
  },
  {
    cleanTitle: "Disociaciones: el hi-hat",
    outcome: "mantener el hi-hat con las otras extremidades independientes.",
  },
  {
    cleanTitle: "Rudimentos y fills",
    outcome: "tocar tus primeros fills con rudimentos.",
  },
  {
    cleanTitle: "Desplazamiento del bombo y cierre",
    outcome: "mover el bombo con control.",
  },
]

function cleanModuleStageTitle(rawTitle: string, idx: number): string {
  if (STAGE_META[idx]) return STAGE_META[idx].cleanTitle
  return String(rawTitle || "")
    .replace(/^etapa\s*\d+\s*[·\-:]\s*/i, "")
    .trim()
}

function parseLessonTitleAndDuration(rawTitle: string): {
  cleanTitle: string
  durationLabel: string | null
} {
  const match = String(rawTitle || "").match(/\((\d{1,2}:\d{2})\)\s*$/)
  const cleanTitle = String(rawTitle || "")
    .replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, "")
    .trim()
  if (!match) return { cleanTitle, durationLabel: null }
  const [mm, ss] = match[1].split(":").map(Number)
  if (mm === 0 && ss > 0) {
    return { cleanTitle, durationLabel: `${ss} s` }
  }
  return { cleanTitle, durationLabel: `${match[1]} min` }
}

export default function CursoLandingClient() {
  const [storeNameParam, setStoreNameParam] = useState<string | null>(null)
  const [course, setCourse] = useState<PublicCourse | null>(null)
  const [modules, setModules] = useState<PublicModule[]>(INITIAL_MODULES)
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(
    INITIAL_MODULES[0].lessons[0].preview_video_url || null
  )

  // Video cover & resilient fallback states (nunca muestra pantalla de error de Vimeo)
  const [posterThumbUrl, setPosterThumbUrl] = useState<string | null>(null)
  const [videoStatus, setVideoStatus] = useState<"idle" | "loading" | "ready" | "fallback">("idle")
  const videoTimeoutRef = useRef<number | null>(null)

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

  // Cargar miniatura real desde Vimeo oEmbed de forma silenciosa (si falla o se bloquea, queda el poster fijo local)
  useEffect(() => {
    if (!previewVideoUrl) return
    let cancelled = false
    fetch(`https://vimeo.com/api/oembed.json?url=${encodeURIComponent(previewVideoUrl)}&width=960`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.thumbnail_url) {
          setPosterThumbUrl(data.thumbnail_url)
        }
      })
      .catch(() => {
        // Silencioso: se usa /curso-portada-poster.svg como respaldo fijo
      })
    return () => {
      cancelled = true
    }
  }, [previewVideoUrl])

  // Escuchar evento "ready" o "error" del player de Vimeo cuando el usuario pulsa reproducir
  useEffect(() => {
    if (videoStatus !== "loading" && videoStatus !== "ready") return

    const onMessage = (event: MessageEvent) => {
      if (!event.origin || !/vimeo\.com$/i.test(new URL(event.origin).hostname)) return
      let payload: any = event.data
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload)
        } catch {
          return
        }
      }
      if (!payload) return
      if (payload.event === "error") {
        if (videoTimeoutRef.current) window.clearTimeout(videoTimeoutRef.current)
        setVideoStatus("fallback")
      } else if (payload.event === "ready") {
        if (videoTimeoutRef.current) window.clearTimeout(videoTimeoutRef.current)
        setVideoStatus("ready")
      }
    }

    window.addEventListener("message", onMessage)
    return () => {
      window.removeEventListener("message", onMessage)
    }
  }, [videoStatus])

  async function handlePlayHeroVideo() {
    const embed = getVimeoEmbedUrl(previewVideoUrl)
    if (!embed || !previewVideoUrl) {
      setVideoStatus("fallback")
      return
    }

    setVideoStatus("loading")
    if (videoTimeoutRef.current) window.clearTimeout(videoTimeoutRef.current)

    // Verificar conectividad a Vimeo antes/durante la carga para nunca dejar un iframe roto o con error
    try {
      const controller = new AbortController()
      const abortTimer = window.setTimeout(() => controller.abort(), 3200)
      const check = await fetch(
        `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(previewVideoUrl)}`,
        { signal: controller.signal }
      )
      window.clearTimeout(abortTimer)
      if (!check.ok) {
        setVideoStatus("fallback")
        return
      }
    } catch {
      setVideoStatus("fallback")
      return
    }

    // Si el iframe de player.vimeo.com está bloqueado y no emite "ready" en 4s, volver limpio a la imagen fija
    videoTimeoutRef.current = window.setTimeout(() => {
      setVideoStatus((curr) => (curr === "ready" ? "ready" : "fallback"))
    }, 4000)
  }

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
      // Mantiene datos iniciales prerenderizados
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
  const embedUrl = getVimeoEmbedUrl(previewVideoUrl)
  const duracionRange = useMemo(
    () => landingConfig.duracionMinMax ?? computeDuracionMinMaxFromModules(modules),
    [modules]
  )

  const faqItems = useMemo(() => {
    const items: Array<{ q: string; a: string }> = [
      {
        q: "¿Sirve si nunca he tocado?",
        a: "Sí: el programa parte desde cero con nomenclatura básica y primeros pasos, pensado para adultos.",
      },
      {
        q: "¿Puedo verlo desde el celular?",
        a: "Sí, puedes verlo desde el celular o el computador; la plataforma guarda el minuto exacto donde quedaste en cada clase.",
      },
      {
        q: "¿Qué pasa después de pagar?",
        a: "La activación es automática al confirmarse el pago y recibes el acceso directo en tu correo para entrar de inmediato.",
      },
      {
        q: "Tengo un código de tienda, ¿cómo lo uso?",
        a: `Usa el botón "Tengo código de tienda" arriba a la derecha para ingresar tu código.${
          landingConfig.queIncluyeCodigoTienda ? ` ${landingConfig.queIncluyeCodigoTienda}` : ""
        }`,
      },
      {
        q: "¿Puedo pedir correcciones personalizadas?",
        a: "Sí, desde la plataforma puedes sumar revisiones 1 a 1 de 20 minutos para recibir corrección sobre tus videos.",
      },
      {
        q: "¿Pueden tomarlo menores de edad?",
        a: `El curso está pensado para adultos, pero un menor puede tomarlo con la aprobación y el acompañamiento de un adulto responsable (madre, padre o apoderado), que realiza la compra y acepta los términos.${
          landingConfig.edadMinimaMenores ? ` ${landingConfig.edadMinimaMenores}` : ""
        }`,
      },
    ]

    if (landingConfig.claseVivoDiaHora || landingConfig.claseVivoSeGraba !== null) {
      const parts: string[] = []
      if (landingConfig.claseVivoDiaHora) {
        parts.push(`Horario: ${landingConfig.claseVivoDiaHora}.`)
      }
      if (landingConfig.claseVivoMaxPersonas) {
        parts.push(`Cupo máximo de ${landingConfig.claseVivoMaxPersonas} personas.`)
      }
      if (landingConfig.claseVivoSeGraba !== null) {
        parts.push(
          landingConfig.claseVivoSeGraba
            ? "Las sesiones quedan grabadas para que puedas revisarlas después."
            : "Las sesiones se realizan únicamente en vivo."
        )
      }
      items.push({
        q: "¿Cuándo es la clase grupal en vivo?",
        a: parts.join(" "),
      })
    }

    if (landingConfig.tiempoDeAcceso) {
      items.push({
        q: "¿Por cuánto tiempo tengo acceso al curso?",
        a: landingConfig.tiempoDeAcceso,
      })
    }

    if (landingConfig.cuotasMercadoPago) {
      items.push({
        q: "¿Puedo pagar en cuotas?",
        a: landingConfig.cuotasMercadoPago,
      })
    }

    if (landingConfig.garantiaTexto) {
      items.push({
        q: "¿Tiene garantía?",
        a: landingConfig.garantiaTexto,
      })
    }

    return items
  }, [])

  return (
    <div className="min-h-screen bg-neutral-950 text-white font-sans selection:bg-violet-500/30">
      {/* TOP BAR */}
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

      {/* STORE CO-BRANDING BANNER IF ?tienda=... */}
      {storeNameParam && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 py-2.5 px-4 text-center">
          <p className="text-xs font-semibold text-amber-200 inline-flex items-center gap-2">
            <Store className="w-3.5 h-3.5 text-amber-400" />
            Beneficio exclusivo para clientes de <strong>{storeNameParam}</strong>
          </p>
        </div>
      )}

      {/* 1. PORTADA */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-12 sm:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-200 text-xs font-bold">
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            Curso online · 12 semanas · Para adultos
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.12]">
            Aprende a tocar batería en 12 semanas, paso a paso y con una clase en vivo cada semana
          </h1>

          <p className="text-sm sm:text-base text-neutral-200 leading-relaxed max-w-xl">
            Un programa online para adultos: 12 clases cortas en video, partituras en PDF y una
            clase grupal en vivo cada semana para corregir tu técnica, resolver dudas y tocar
            juntos.
          </p>

          <ul className="space-y-2.5 text-sm text-neutral-200 font-medium">
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>Una ruta de 5 etapas: sabes qué practicar cada semana</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>
                {duracionRange
                  ? `Clases de ${duracionRange.min} a ${duracionRange.max} minutos para practicar el mismo día que las ves`
                  : "Clases cortas para practicar el mismo día que las ves"}
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>Clase grupal en vivo cada semana para corregir tu técnica</span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <span>Partituras y guías en PDF para llevar</span>
            </li>
          </ul>

          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#comprar"
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-sm transition-colors shadow-lg"
              >
                Quiero empezar
                <ArrowRight className="w-4 h-4" />
              </a>
              <button
                type="button"
                onClick={() => {
                  setDemoStep("preview_lms")
                  setShowStoreModal(true)
                }}
                className="inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 text-white text-xs sm:text-sm font-bold transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                Ver cómo se ve por dentro
              </button>
            </div>
            <p className="text-xs text-neutral-300 font-medium">
              Pago único de {formatCurrency(displayPrice)} · Sin mensualidades · Acceso inmediato
            </p>
          </div>
        </div>

        {/* VIDEO DE PORTADA CON ESTADO DE RESPALDO GARANTIZADO */}
        <div className="lg:col-span-6">
          <div className="rounded-3xl overflow-hidden border border-white/15 bg-neutral-900 shadow-2xl aspect-video relative flex items-center justify-center">
            {(videoStatus === "loading" || videoStatus === "ready") && embedUrl && (
              <iframe
                src={embedUrl}
                title="Introducción al curso de batería"
                className={`absolute inset-0 w-full h-full transition-opacity duration-300 ${
                  videoStatus === "ready" ? "opacity-100 z-20" : "opacity-0 pointer-events-none"
                }`}
                allow="autoplay; fullscreen; picture-in-picture"
                allowFullScreen
                onError={() => setVideoStatus("fallback")}
              />
            )}

            {videoStatus !== "ready" && (
              <div className="relative z-10 w-full h-full flex items-center justify-center">
                <img
                  src={posterThumbUrl || "/curso-portada-poster.svg"}
                  alt="Vista previa del curso de batería Khora"
                  onError={(e) => {
                    if (e.currentTarget.src && !e.currentTarget.src.endsWith("/curso-portada-poster.svg")) {
                      setPosterThumbUrl(null)
                    }
                  }}
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/90 via-neutral-950/45 to-neutral-950/30" />

                <div className="relative z-10 p-6 flex flex-col items-center justify-center text-center space-y-3">
                  <button
                    type="button"
                    aria-label="Reproducir introducción del curso"
                    onClick={handlePlayHeroVideo}
                    disabled={videoStatus === "loading"}
                    className="w-16 h-16 rounded-full bg-white text-neutral-950 flex items-center justify-center shadow-2xl hover:scale-105 transition-transform cursor-pointer disabled:opacity-80"
                  >
                    <Play className="w-6 h-6 fill-current ml-0.5" />
                  </button>
                  <div>
                    <p className="text-sm font-bold text-white">
                      {videoStatus === "loading"
                        ? "Cargando presentación..."
                        : "Ver presentación: Introducción al curso"}
                    </p>
                    <p className="text-xs text-neutral-200 mt-1">
                      Conoce la ruta de 12 semanas por dentro
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 2. FRANJA DE CONFIANZA */}
      <section aria-label="Garantías y respaldo" className="border-y border-white/10 bg-white/[0.03] py-4">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2.5 text-xs sm:text-sm text-neutral-200 font-medium text-center">
          <span className="inline-flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            Pago seguro con Mercado Pago
          </span>
          <span className="hidden sm:inline text-white/25">·</span>
          <span className="inline-flex items-center gap-2">
            <Zap className="w-4 h-4 text-violet-400 flex-shrink-0" />
            Acceso inmediato al confirmar el pago
          </span>
          <span className="hidden sm:inline text-white/25">·</span>
          <span className="inline-flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-amber-400 flex-shrink-0" />
            Hecho por Arnaldo Allende, baterista y profesor en Santiago
          </span>
          {landingConfig.garantiaTexto && (
            <>
              <span className="hidden sm:inline text-white/25">·</span>
              <span className="inline-flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                {landingConfig.garantiaTexto}
              </span>
            </>
          )}
        </div>
      </section>

      {/* 3. PARA QUIÉN ES */}
      <section aria-labelledby="para-quien-heading" className="max-w-5xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <h2 id="para-quien-heading" className="text-2xl sm:text-3xl font-black tracking-tight">
            ¿Para quién es este programa?
          </h2>
          <p className="text-sm text-neutral-300">
            Revisa si calza con lo que estás buscando antes de inscribirte.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="rounded-3xl bg-white/[0.04] border border-emerald-400/25 p-6 sm:p-7 space-y-4">
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              Es para ti si...
            </h3>
            <ul className="space-y-3 text-sm text-neutral-200 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>Eres adulto y quieres aprender batería desde cero con una ruta ordenada.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>Llevas tiempo tocando por tu cuenta y sientes que no avanzas.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>
                  Prefieres clases cortas que ves cuando puedes, más una clase en vivo semanal para
                  no quedarte solo.
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-3xl bg-white/[0.03] border border-white/15 p-6 sm:p-7 space-y-4">
            <h3 className="text-lg font-black text-white flex items-center gap-2">
              <XCircle className="w-5 h-5 text-neutral-300 flex-shrink-0" />
              No es para ti si...
            </h3>
            <ul className="space-y-3 text-sm text-neutral-200 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-neutral-300 flex-shrink-0 mt-1" />
                <span>Buscas clases individuales (este programa es grupal y online).</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-neutral-300 flex-shrink-0 mt-1" />
                <span>
                  Buscas un curso hecho para niños: este está pensado para adultos, aunque un menor
                  puede tomarlo con la aprobación de un adulto.
                </span>
              </li>
            </ul>
          </div>
        </div>

        <div className="rounded-2xl bg-white/[0.04] border border-white/15 p-4 sm:p-5 flex items-start gap-3 text-xs sm:text-sm text-neutral-200 leading-relaxed">
          <Info className="w-4 h-4 text-violet-300 flex-shrink-0 mt-0.5" />
          <p>
            <strong className="text-white">Aviso para menores de edad:</strong> el curso está
            pensado para adultos, pero un menor puede tomarlo con la aprobación y el acompañamiento
            de un adulto responsable (madre, padre o apoderado), que realiza la compra y acepta los
            términos.{landingConfig.edadMinimaMenores ? ` ${landingConfig.edadMinimaMenores}` : ""}
          </p>
        </div>
      </section>

      {/* 4. CÓMO FUNCIONA */}
      <section id="como-funciona" aria-labelledby="como-funciona-heading" className="border-y border-white/10 bg-white/[0.02] py-16">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-violet-300">
              Cómo funciona
            </p>
            <h2 id="como-funciona-heading" className="text-2xl sm:text-3xl font-black tracking-tight">
              Sin enredos: entras y sabes exactamente qué practicar
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 sm:p-7 rounded-3xl bg-white/[0.04] border border-white/15 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center">
                <Smartphone className="w-5 h-5 text-violet-300" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">1. Entras en segundos</h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Pagas online o canjeas tu código de tienda y entras directo desde el celular o el
                computador.
              </p>
            </div>

            <div className="p-6 sm:p-7 rounded-3xl bg-white/[0.04] border border-white/15 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-400/25 flex items-center justify-center">
                <Play className="w-5 h-5 text-emerald-300" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                2. Retomas donde quedaste
              </h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Cada clase guarda el minuto exacto en que pausaste y tu avance por etapa.
              </p>
            </div>

            <div className="p-6 sm:p-7 rounded-3xl bg-white/[0.04] border border-white/15 space-y-3">
              <div className="w-10 h-10 rounded-2xl bg-amber-500/15 border border-amber-400/25 flex items-center justify-center">
                <Video className="w-5 h-5 text-amber-300" />
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                3. Una clase en vivo cada semana
              </h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Corriges tu técnica, resuelves dudas y tocas con el grupo.
                {landingConfig.claseVivoDiaHora ? ` Horario: ${landingConfig.claseVivoDiaHora}.` : ""}
                {landingConfig.claseVivoSeGraba !== null
                  ? landingConfig.claseVivoSeGraba
                    ? " Las sesiones quedan grabadas."
                    : " Sesiones en vivo."
                  : ""}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 5. PROGRAMA (5 ETAPAS EXPANDIBLES EN HTML INICIAL) */}
      <section id="programa" aria-labelledby="programa-heading" className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-300">
            Programa paso a paso
          </p>
          <h2 id="programa-heading" className="text-2xl sm:text-3xl font-black tracking-tight">
            5 etapas, 12 clases en video más PDF
          </h2>
        </div>

        {/* En Khora LMS las 12 clases quedan disponibles al instante tras la compra (no por goteo semanal),
            por lo que no se muestra columna de semanas por etapa. */}
        <div className="space-y-3.5">
          {modules.map((mod, idx) => {
            const stageTitle = cleanModuleStageTitle(mod.title, idx)
            const outcome = STAGE_META[idx]?.outcome || mod.description || ""
            return (
              <details
                key={mod.id}
                open={idx === 0}
                className="group rounded-2xl border border-white/15 bg-white/[0.03] overflow-hidden"
              >
                <summary className="list-none [&::-webkit-details-marker]:hidden w-full px-5 sm:px-6 py-4 sm:py-5 flex items-start sm:items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer select-none">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-violet-300">
                      <span className="uppercase tracking-wider">Etapa {idx + 1}</span>
                      <span className="text-white/30">·</span>
                      <span className="text-neutral-200">
                        {mod.lessons.length} {mod.lessons.length === 1 ? "clase" : "clases"}
                      </span>
                    </div>
                    <span className="block text-base sm:text-lg font-bold text-white">
                      {stageTitle}
                    </span>
                    {outcome && (
                      <span className="block text-xs sm:text-sm text-neutral-300">
                        <strong className="text-neutral-100 font-semibold">
                          Al terminar podrás:
                        </strong>{" "}
                        {outcome}
                      </span>
                    )}
                  </div>
                  <ChevronDown className="w-5 h-5 text-neutral-300 flex-shrink-0 mt-1 sm:mt-0 transition-transform duration-200 group-open:rotate-180" />
                </summary>

                <div className="px-5 sm:px-6 pb-5 pt-2 border-t border-white/10 space-y-2">
                  {mod.lessons.map((lesson, lIdx) => {
                    const { cleanTitle, durationLabel } = parseLessonTitleAndDuration(lesson.title)
                    return (
                      <div
                        key={lesson.id}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-2.5 px-3.5 rounded-xl bg-black/40 border border-white/10 text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-neutral-300 font-bold tabular-nums">
                            {String(lIdx + 1).padStart(2, "0")}
                          </span>
                          <span className="text-neutral-100 font-medium">{cleanTitle}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0 ml-7 sm:ml-0">
                          {durationLabel && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 text-neutral-200 text-xs font-medium tabular-nums">
                              <Clock className="w-3 h-3 text-violet-300" />
                              {durationLabel}
                            </span>
                          )}
                          {lesson.has_pdf && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 text-xs font-semibold">
                              <FileText className="w-3 h-3" />
                              PDF
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </details>
            )
          })}
        </div>

        <p className="text-center text-xs sm:text-sm text-neutral-300 pt-2">
          ¿Quieres que revisen tus videos? Desde la plataforma puedes sumar revisiones 1 a 1 de 20
          minutos.
        </p>
      </section>

      {/* 6. QUIÉN ENSEÑA Y PRUEBA SOCIAL (SOLO SI HAY DATOS EN landingConfig) */}
      {(landingConfig.instructorBio || landingConfig.instructorFoto) && (
        <section
          aria-labelledby="quien-ensena-heading"
          className="max-w-4xl mx-auto px-4 sm:px-6 py-14"
        >
          <div className="rounded-3xl bg-white/[0.04] border border-white/15 p-6 sm:p-9 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
            {landingConfig.instructorFoto && (
              <div className="md:col-span-4 flex justify-center">
                <img
                  src={landingConfig.instructorFoto}
                  alt="Arnaldo Allende, baterista y profesor"
                  className="w-40 h-40 sm:w-48 sm:h-48 rounded-2xl object-cover border border-white/15"
                />
              </div>
            )}
            <div className={landingConfig.instructorFoto ? "md:col-span-8 space-y-3" : "md:col-span-12 space-y-3"}>
              <p className="text-xs font-black uppercase tracking-widest text-violet-300">
                Quién enseña
              </p>
              <h2 id="quien-ensena-heading" className="text-xl sm:text-2xl font-black text-white">
                Soy Arnaldo Allende, baterista y profesor en Santiago de Chile
              </h2>
              {landingConfig.instructorBio && (
                <p className="text-sm text-neutral-200 leading-relaxed">
                  {landingConfig.instructorBio}
                </p>
              )}
            </div>
          </div>
        </section>
      )}

      {landingConfig.testimonios && landingConfig.testimonios.length > 0 && (
        <section
          aria-labelledby="testimonios-heading"
          className="max-w-5xl mx-auto px-4 sm:px-6 py-14 space-y-8"
        >
          <div className="text-center space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-violet-300">
              Experiencias reales
            </p>
            <h2 id="testimonios-heading" className="text-2xl sm:text-3xl font-black text-white">
              Lo que dicen los alumnos
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {landingConfig.testimonios.map((t, idx) => (
              <blockquote
                key={`${t.nombre}-${idx}`}
                className="rounded-3xl bg-white/[0.04] border border-white/15 p-6 space-y-3"
              >
                <p className="text-sm text-neutral-200 leading-relaxed">“{t.texto}”</p>
                <footer className="text-xs font-bold text-white">
                  {t.nombre}
                  {t.perfil ? <span className="text-neutral-300 font-medium"> · {t.perfil}</span> : null}
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* 7. RECUADRO DE COMPRA + QUÉ PASA DESPUÉS DE PAGAR */}
      <section id="comprar" aria-labelledby="comprar-heading" className="max-w-4xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="rounded-3xl border border-violet-400/35 bg-gradient-to-br from-white/[0.06] to-violet-950/25 p-6 sm:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-6 space-y-4">
            <span className="inline-block px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 text-xs font-black uppercase tracking-wider">
              Pago único · Sin mensualidades
            </span>
            <h2 id="comprar-heading" className="text-2xl sm:text-3xl font-black leading-tight text-white">
              Accede hoy al curso completo
            </h2>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black text-white">
                {formatCurrency(displayPrice)}
              </span>
              <span className="text-xs font-semibold text-neutral-300">CLP</span>
            </div>

            <ul className="space-y-2.5 text-xs sm:text-sm text-neutral-200 pt-1">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>12 clases en video HD, en 5 etapas</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>
                  Clase grupal en vivo cada semana con Arnaldo
                  {landingConfig.claseVivoDiaHora || landingConfig.claseVivoMaxPersonas
                    ? ` (${[
                        landingConfig.claseVivoDiaHora,
                        landingConfig.claseVivoMaxPersonas
                          ? `cupo máx. ${landingConfig.claseVivoMaxPersonas} personas`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")})`
                    : ""}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>Partituras y guías en PDF descargables</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>Acceso desde el celular y el computador, con tu avance guardado</span>
              </li>
              {landingConfig.tiempoDeAcceso && (
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>{landingConfig.tiempoDeAcceso}</span>
                </li>
              )}
              {landingConfig.cuotasMercadoPago && (
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>{landingConfig.cuotasMercadoPago}</span>
                </li>
              )}
              {landingConfig.garantiaTexto && (
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>{landingConfig.garantiaTexto}</span>
                </li>
              )}
              {landingConfig.whatsappHorario && (
                <li className="flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>{landingConfig.whatsappHorario}</span>
                </li>
              )}
            </ul>
          </div>

          <form onSubmit={handleCheckout} className="md:col-span-6 space-y-3.5">
            {checkoutError && (
              <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
                {checkoutError}
              </div>
            )}

            <div>
              <label htmlFor="buyer-name" className="sr-only">
                Tu nombre completo
              </label>
              <input
                id="buyer-name"
                type="text"
                required
                autoComplete="name"
                value={form.name}
                onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Tu nombre completo *"
                className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/25 text-sm text-white placeholder:text-neutral-300 outline-none focus:border-violet-400"
              />
            </div>

            <div>
              <label htmlFor="buyer-email" className="sr-only">
                Tu correo electrónico
              </label>
              <input
                id="buyer-email"
                type="email"
                required
                autoComplete="email"
                value={form.email}
                onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Tu correo electrónico *"
                className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/25 text-sm text-white placeholder:text-neutral-300 outline-none focus:border-violet-400"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="buyer-phone" className="sr-only">
                WhatsApp
              </label>
              <input
                id="buyer-phone"
                type="tel"
                required
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                placeholder="WhatsApp (+56 9 ...) *"
                className="w-full px-4 py-3 rounded-xl bg-white/10 border border-white/25 text-sm text-white placeholder:text-neutral-300 outline-none focus:border-violet-400"
              />
              <p className="text-xs text-neutral-300 leading-snug px-1">
                Lo usamos solo para enviarte el acceso y los avisos de la clase en vivo.
              </p>
            </div>

            <button
              type="submit"
              disabled={checkoutLoading || !course}
              className="w-full py-3.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white text-sm font-black transition-colors flex items-center justify-center gap-2 cursor-pointer shadow-lg"
            >
              <CreditCard className="w-4 h-4" />
              {checkoutLoading ? "Conectando con Mercado Pago..." : "Pagar con Mercado Pago"}
            </button>

            <p className="text-xs text-neutral-200 text-center flex items-center justify-center gap-1.5 pt-0.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
              <span>Activación automática al confirmar el pago. Recibirás el acceso en tu correo.</span>
            </p>

            <div className="text-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setDemoStep("code")
                  setShowStoreModal(true)
                }}
                className="text-xs font-semibold text-amber-300 hover:text-amber-200 underline underline-offset-4 cursor-pointer"
              >
                ¿Tienes código de tienda? Canjéalo aquí
              </button>
            </div>
          </form>
        </div>

        {/* QUÉ PASA DESPUÉS DE PAGAR */}
        <div className="rounded-3xl bg-white/[0.03] border border-white/15 p-6 sm:p-7 space-y-5">
          <h3 className="text-sm sm:text-base font-black text-white text-center">
            Qué pasa después de pagar
          </h3>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs sm:text-sm">
            <li className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-1.5">
              <span className="inline-flex w-6 h-6 rounded-full bg-violet-500/25 text-violet-200 font-black text-xs items-center justify-center">
                1
              </span>
              <p className="font-bold text-white">Pagas con Mercado Pago</p>
              <p className="text-xs text-neutral-300">Proceso seguro en un solo pago sin suscripción.</p>
            </li>
            <li className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-1.5">
              <span className="inline-flex w-6 h-6 rounded-full bg-violet-500/25 text-violet-200 font-black text-xs items-center justify-center">
                2
              </span>
              <p className="font-bold text-white">Recibes el acceso en tu correo</p>
              <p className="text-xs text-neutral-300">Se activa tu cuenta de forma automática.</p>
            </li>
            <li className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-1.5">
              <span className="inline-flex w-6 h-6 rounded-full bg-violet-500/25 text-violet-200 font-black text-xs items-center justify-center">
                3
              </span>
              <p className="font-bold text-white">Entras y ves la primera clase</p>
              <p className="text-xs text-neutral-300">Con tus partituras en PDF listas para practicar.</p>
            </li>
            <li className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-1.5">
              <span className="inline-flex w-6 h-6 rounded-full bg-violet-500/25 text-violet-200 font-black text-xs items-center justify-center">
                4
              </span>
              <p className="font-bold text-white">Te unes a la clase en vivo</p>
              <p className="text-xs text-neutral-300">Cada semana corriges técnica y resuelves dudas.</p>
            </li>
          </ol>
        </div>
      </section>

      {/* 8. PREGUNTAS FRECUENTES (ACORDEÓN NATIVO EN HTML INICIAL) */}
      <section aria-labelledby="faq-heading" className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-8">
        <div className="text-center space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-300">
            Preguntas frecuentes
          </p>
          <h2 id="faq-heading" className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Resolvemos tus dudas antes de partir
          </h2>
        </div>

        <div className="space-y-3">
          {faqItems.map((item, idx) => (
            <details
              key={idx}
              className="group rounded-2xl border border-white/15 bg-white/[0.03] overflow-hidden"
            >
              <summary className="list-none [&::-webkit-details-marker]:hidden w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer select-none">
                <span className="text-sm sm:text-base font-bold text-white">{item.q}</span>
                <ChevronDown className="w-4 h-4 text-neutral-300 flex-shrink-0 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="px-5 sm:px-6 pb-5 pt-1 text-sm text-neutral-200 leading-relaxed border-t border-white/10">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* 9. CIERRE Y PIE DE PÁGINA */}
      <section aria-labelledby="cierre-heading" className="max-w-4xl mx-auto px-4 sm:px-6 pt-6 pb-20">
        <div className="rounded-3xl border border-white/15 bg-gradient-to-br from-violet-950/40 via-neutral-900 to-neutral-950 p-8 sm:p-12 text-center space-y-5">
          <h2 id="cierre-heading" className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            Empieza hoy con tu primera clase
          </h2>
          <p className="text-sm sm:text-base text-neutral-200 max-w-xl mx-auto leading-relaxed">
            12 clases en video, una clase en vivo cada semana y acceso inmediato. Pago único de{" "}
            {formatCurrency(displayPrice)}.
          </p>
          <div className="pt-1">
            <a
              href="#comprar"
              className="inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-sm transition-colors shadow-lg"
            >
              Quiero empezar
              <ArrowRight className="w-4 h-4" />
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-neutral-950 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-neutral-300">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center font-black text-xs text-white">
              K
            </div>
            <span className="font-bold text-white">Khora Academia de Batería</span>
          </div>

          <nav aria-label="Enlaces legales" className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
            <Link href="/terminos" className="hover:text-white underline-offset-4 hover:underline transition-colors">
              Términos
            </Link>
            <Link href="/privacidad" className="hover:text-white underline-offset-4 hover:underline transition-colors">
              Privacidad
            </Link>
            {/* Pendiente legal: /devolucion no existe aún en el repo; se omite hasta que se redacte la página oficial */}
            {landingConfig.correoContacto && (
              <a
                href={`mailto:${landingConfig.correoContacto}`}
                className="hover:text-white underline-offset-4 hover:underline transition-colors"
              >
                {landingConfig.correoContacto}
              </a>
            )}
          </nav>
        </div>
      </footer>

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
                {landingConfig.queIncluyeCodigoTienda && (
                  <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-500/25 rounded-xl p-3">
                    {landingConfig.queIncluyeCodigoTienda}
                  </p>
                )}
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
                    1. Entras en segundos desde celular o computador
                  </p>
                  <p className="text-xs text-neutral-200">
                    Cada clase guarda el minuto exacto en que pausaste y tu avance etapa por etapa.
                  </p>
                </div>
                <div className="p-4 rounded-2xl bg-violet-500/10 border border-violet-500/25 space-y-2">
                  <p className="text-xs font-bold text-violet-300">
                    2. {totalLessons} clases en video + PDFs + clase en vivo semanal
                  </p>
                  <p className="text-xs text-neutral-200">
                    Practicas en la semana con tu guía en PDF y te conectas a la clase grupal en vivo para corregir técnica y resolver dudas.
                  </p>
                </div>
                <div className="flex gap-2 pt-1">
                  <Link
                    href="/dashboard/roadmap"
                    className="flex-1 py-3 rounded-xl bg-white text-neutral-950 text-xs font-black text-center hover:bg-neutral-200 transition-colors"
                  >
                    Abrir vista interna →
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
