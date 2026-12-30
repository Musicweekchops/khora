"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { formatCurrency } from "@/lib/utils"
import { landingConfig } from "./landingConfig"
import LmsAnimatedShowcase from "./LmsAnimatedShowcase"
import {
  Play,
  CheckCircle2,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  X,
  CreditCard,
  Zap,
  UserCheck,
  XCircle,
  Smartphone,
  Video,
  FileText,
  ChevronDown,
  Clock,
  Eye,
  Lock,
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
    outcome: "contar el tiempo y leer tu primer ritmo.",
  },
  {
    cleanTitle: "Nomenclatura y coordinaciones",
    outcome: "tocar un ritmo completo con manos y pies coordinados.",
  },
  {
    cleanTitle: "Disociaciones: el hi-hat",
    outcome: "mantener el hi-hat firme sin que tus manos y pies se enreden.",
  },
  {
    cleanTitle: "Rudimentos y fills",
    outcome: "tocar tus primeros fills (los redobles que unen las partes de una canción).",
  },
  {
    cleanTitle: "Desplazamiento del bombo y cierre",
    outcome: "mover el bombo con control y usarlo en grooves de verdad.",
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
  isCoreClass: boolean
} {
  const match = String(rawTitle || "").match(/\((\d{1,2}:\d{2})\)\s*$/)
  const cleanTitle = String(rawTitle || "")
    .replace(/\s*\(\d{1,2}:\d{2}\)\s*$/, "")
    .trim()
  const isCoreClass = /^clase\s+\d+/i.test(cleanTitle)
  if (!match) return { cleanTitle, durationLabel: null, isCoreClass }
  const [mm, ss] = match[1].split(":").map(Number)
  if (mm === 0 && ss > 0) {
    return { cleanTitle, durationLabel: `${ss} s`, isCoreClass }
  }
  return { cleanTitle, durationLabel: `${match[1]} min`, isCoreClass }
}

export default function CursoLandingClient() {
  const [course, setCourse] = useState<PublicCourse | null>(null)
  const [modules, setModules] = useState<PublicModule[]>(INITIAL_MODULES)
  const [previewVideoUrl, setPreviewVideoUrl] = useState<string | null>(
    INITIAL_MODULES[0].lessons[0].preview_video_url || null
  )

  const [posterThumbUrl, setPosterThumbUrl] = useState<string | null>("/images/curso/hero-stage.jpg")
  const [videoStatus, setVideoStatus] = useState<"idle" | "loading" | "ready" | "fallback">("idle")
  const videoTimeoutRef = useRef<number | null>(null)

  // Checkout B2C inline (intacto)
  const [form, setForm] = useState({ name: "", email: "", phone: "" })
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [checkoutError, setCheckoutError] = useState("")

  // Vista previa por dentro y reproductor de adelantos (Bienvenida directa + Clase 1 con registro)
  const [showPreviewModal, setShowPreviewModal] = useState(false)
  const [unlockedPreviewEmail, setUnlockedPreviewEmail] = useState<string | null>(null)
  const [pendingGateLesson, setPendingGateLesson] = useState<{
    title: string
    durationLabel: string | null
    videoUrl: string | null
  } | null>(null)
  const [leadForm, setLeadForm] = useState({ name: "", email: "" })
  const [leadSubmitting, setLeadSubmitting] = useState(false)
  const [leadError, setLeadError] = useState("")
  const [activePreviewLesson, setActivePreviewLesson] = useState<{
    title: string
    durationLabel: string | null
    videoUrl: string | null
  } | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const idParam = params.get("id")
    loadPublicCourse(idParam)
    try {
      const savedEmail = window.localStorage.getItem("khora_curso_preview_email")
      if (savedEmail) setUnlockedPreviewEmail(savedEmail)
    } catch {
      // ignore storage errors
    }
  }, [])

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

  async function handleUnlockClass1Lead(e: React.FormEvent) {
    e.preventDefault()
    const cleanName = leadForm.name.trim()
    const cleanEmail = leadForm.email.trim().toLowerCase()
    if (!cleanName || !cleanEmail || !pendingGateLesson) return

    setLeadSubmitting(true)
    setLeadError("")
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
      if (supabaseUrl && anonKey && course?.teacher_id) {
        const randomPass = `Khora#${Math.random().toString(36).slice(2, 10)}A1`
        await fetch(`${supabaseUrl}/functions/v1/create-student`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${anonKey}`,
          },
          body: JSON.stringify({
            email: cleanEmail,
            password: randomPass,
            name: cleanName,
            teacher_id: course.teacher_id,
            initial_status: "PROSPECT",
            source: "curso_preview_clase1",
            skipWelcomeEmail: true,
          }),
        }).catch(() => {})
      }

      try {
        window.localStorage.setItem("khora_curso_preview_email", cleanEmail)
      } catch {
        // ignore storage errors
      }
      setUnlockedPreviewEmail(cleanEmail)
      setPendingGateLesson(null)
      window.location.href = "/curso/explorar"
    } catch {
      setLeadError("No pudimos registrar tu correo. Intenta nuevamente.")
    } finally {
      setLeadSubmitting(false)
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
        a: "Sí. Partimos desde cero, con lo básico: cómo leer un ritmo y tus primeros movimientos. No necesitas experiencia previa.",
      },
      {
        q: "¿Necesito tener batería en casa para empezar?",
        a: "Al ser un curso 100% online, vas a necesitar un instrumento para practicar. Pero no tienes que partir con una batería completa: puedes comenzar perfectamente con un pad de práctica o una batería de pads.",
      },
      {
        q: "¿Puedo verlo desde el celular?",
        a: "Sí. Puedes verlo desde el celular o el computador, y cada clase recuerda el minuto donde quedaste.",
      },
      {
        q: "¿Qué pasa después de pagar?",
        a: "Se activa automáticamente al confirmarse el pago y te llega el acceso a tu correo. Puedes entrar de inmediato.",
      },
      {
        q: "¿Puedo pedir correcciones personalizadas?",
        a: "Sí. Desde la plataforma puedes sumar revisiones 1 a 1 de 20 minutos, donde Arnaldo revisa tus videos y te corrige.",
      },
      {
        q: "¿Pueden tomarlo menores de edad?",
        a: `Sí. Un menor puede tomarlo con la aprobación y el acompañamiento de su madre, padre o apoderado, quien hace la compra y acepta los términos.${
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
        q: "¿Cuándo es la junta semanal en comunidad?",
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
    <div className="min-h-screen bg-[#09090d] text-white font-sans selection:bg-violet-500/30 overflow-x-clip">
      {/* TOP BAR */}
      <header className="border-b border-white/10 bg-[#09090d]/90 backdrop-blur-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2.5 sm:gap-4">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center font-black text-sm shadow-md shadow-violet-600/20 flex-shrink-0">
              K
            </div>
            <div className="min-w-0">
              <span className="text-sm font-black tracking-tight block leading-none">KHORA</span>
              <span className="text-[10px] sm:text-[11px] text-neutral-300 font-medium block truncate mt-0.5">
                Academia de Batería
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 flex-shrink-0">
            <a
              href="#programa"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/15 text-xs font-semibold text-neutral-100 transition-colors whitespace-nowrap"
            >
              Ver programa
            </a>
            <a
              href="#comprar"
              className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold transition-colors shadow-md shadow-violet-600/25 whitespace-nowrap"
            >
              Quiero empezar
            </a>
          </div>
        </div>
      </header>

      {/* 1. PORTADA CINEMATOGRÁFICA ESTILO MASTERCLASS */}
      <div className="relative overflow-hidden">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <img
            src="/images/curso/hero-stage.jpg"
            alt=""
            className="w-full h-full object-cover object-center opacity-[0.12] scale-105 blur-[2px]"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#09090d]/70 via-[#09090d]/85 to-[#09090d]" />
          <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[900px] h-[520px] rounded-full bg-amber-500/[0.08] blur-[140px]" />
        </div>

        <section className="relative max-w-6xl mx-auto px-4 sm:px-6 pt-7 sm:pt-16 pb-10 sm:pb-16 grid grid-cols-1 lg:grid-cols-12 gap-7 sm:gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6 space-y-4 sm:space-y-5">
            <div className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-3.5 py-1.5 rounded-full bg-violet-500/15 border border-violet-400/30 text-violet-200 text-[11px] sm:text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5 text-violet-300 flex-shrink-0" />
              <span>Curso online · Desde cero</span>
            </div>

            <h1 className="text-[34px] sm:text-5xl lg:text-[56px] font-black tracking-tight leading-[1.06] text-balance">
              Aprende batería desde cero en{" "}
              <span className="bg-gradient-to-r from-violet-300 to-indigo-300 bg-clip-text text-transparent">
                12 semanas
              </span>
            </h1>

            <p className="text-sm sm:text-base text-neutral-200 leading-relaxed max-w-xl">
              Aunque nunca hayas agarrado baquetas ni sepas leer partituras. Clases cortas paso a paso y juntas semanales en comunidad para que no estudies solo.
            </p>

            <ul className="space-y-2 sm:space-y-2.5 text-[13px] sm:text-sm text-neutral-100 font-medium pt-0.5">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>Hecho para principiantes: sin experiencia previa ni teoría</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>5 etapas: cada semana sabes qué practicar</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>
                  {duracionRange
                    ? `Clases de ${duracionRange.min} a ${duracionRange.max} min: las ves y tocas el mismo día`
                    : "Clases cortas: las ves y tocas el mismo día"}
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>Partituras en PDF para descargar</span>
              </li>
            </ul>

            <div className="space-y-2.5 sm:space-y-3 pt-1.5 sm:pt-2">
              <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
                <a
                  href="#comprar"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 sm:py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-sm transition-colors shadow-xl shadow-white/10"
                >
                  Quiero empezar
                  <ArrowRight className="w-4 h-4" />
                </a>
                <Link
                  href="/curso/explorar"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/20 text-white text-sm font-bold transition-colors"
                >
                  <Eye className="w-4 h-4 text-violet-300" />
                  Ver cómo se ve por dentro
                </Link>
              </div>
              <p className="text-xs text-neutral-300 font-medium text-center sm:text-left">
                Pago único de {formatCurrency(displayPrice)} · Sin mensualidades · Acceso inmediato
              </p>
            </div>
          </div>

          {/* VIDEO DE PORTADA CINEMATOGRÁFICO (FOTO REAL DE ESCENARIO SIN TEXTO SUPERPUESTO) */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl p-2 bg-gradient-to-b from-amber-200/[0.14] via-white/[0.06] to-white/[0.02] border border-white/15 shadow-2xl shadow-black/60">
              <div className="rounded-2xl overflow-hidden bg-neutral-950 aspect-video relative flex items-center justify-center">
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
                  <button
                    type="button"
                    aria-label="Reproducir presentación del curso"
                    onClick={handlePlayHeroVideo}
                    disabled={videoStatus === "loading"}
                    className="group relative z-10 w-full h-full flex items-center justify-center cursor-pointer focus:outline-none"
                  >
                    <img
                      src={posterThumbUrl || "/curso-portada-poster.svg"}
                      alt="Arnaldo Allende tocando batería en escenario"
                      onError={(e) => {
                        if (
                          e.currentTarget.src &&
                          !e.currentTarget.src.endsWith("/curso-portada-poster.svg")
                        ) {
                          setPosterThumbUrl(null)
                        }
                      }}
                      className="absolute inset-0 w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-700"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/25 group-hover:via-black/25 transition-colors" />

                    <span className="relative z-10 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-white/95 text-neutral-950 flex items-center justify-center shadow-2xl ring-8 ring-black/35 group-hover:scale-105 transition-transform">
                      <Play className="w-6 h-6 sm:w-7 sm:h-7 fill-current ml-1" />
                    </span>

                    <span className="absolute bottom-3 left-3 z-10 px-2.5 py-1 rounded-lg bg-black/70 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-white tracking-wide">
                      Ver presentación · 0:55
                    </span>
                  </button>
                )}
              </div>

              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs text-neutral-200">
                <span className="font-semibold flex items-center gap-2 truncate">
                  <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
                  {videoStatus === "loading"
                    ? "Cargando presentación..."
                    : "Presentación oficial del programa"}
                </span>
                <span className="text-neutral-300 font-medium tabular-nums flex-shrink-0">
                  HD · Audio de estudio
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* 2. FRANJA DE CONFIANZA */}
      <section
        aria-label="Garantías y respaldo"
        className="border-y border-white/10 bg-white/[0.03] py-4"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row sm:flex-wrap items-start sm:items-center sm:justify-center gap-x-6 gap-y-2.5 text-xs sm:text-sm text-neutral-200 font-medium text-left sm:text-center">
          <span className="inline-flex items-start sm:items-center gap-2.5 sm:gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5 sm:mt-0" />
            <span>Pago seguro con Mercado Pago</span>
          </span>
          <span className="hidden sm:inline text-white/25">·</span>
          <span className="inline-flex items-start sm:items-center gap-2.5 sm:gap-2">
            <Zap className="w-4 h-4 text-violet-400 flex-shrink-0 mt-0.5 sm:mt-0" />
            <span>Acceso inmediato al confirmar el pago</span>
          </span>
          <span className="hidden sm:inline text-white/25">·</span>
          <span className="inline-flex items-start sm:items-center gap-2.5 sm:gap-2">
            <UserCheck className="w-4 h-4 text-amber-400 flex-shrink-0 mt-0.5 sm:mt-0" />
            <span>Creado por Arnaldo Allende, baterista y profesor en Santiago</span>
          </span>
          {landingConfig.garantiaTexto && (
            <>
              <span className="hidden sm:inline text-white/25">·</span>
              <span className="inline-flex items-start sm:items-center gap-2.5 sm:gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5 sm:mt-0" />
                <span>{landingConfig.garantiaTexto}</span>
              </span>
            </>
          )}
        </div>
      </section>

      {/* 3. PARA QUIÉN ES */}
      <section
        aria-labelledby="para-quien-heading"
        className="max-w-5xl mx-auto px-4 sm:px-6 py-11 sm:py-20 space-y-6 sm:space-y-8"
      >
        <div className="text-center max-w-2xl mx-auto space-y-1.5 sm:space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-300">
            Antes de decidir
          </p>
          <h2 id="para-quien-heading" className="text-2xl sm:text-3xl font-black tracking-tight">
            ¿Es este curso para ti?
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 items-stretch">
          <div className="rounded-2xl sm:rounded-3xl bg-gradient-to-b from-emerald-500/[0.08] to-white/[0.03] border border-emerald-400/30 p-5 sm:p-8 space-y-3.5 sm:space-y-4">
            <h3 className="text-lg font-black text-white flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-emerald-400 flex-shrink-0" />
              Es para ti si...
            </h3>
            <ul className="space-y-3.5 text-sm text-neutral-100 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>
                  Partes desde cero: nunca has tocado o no sabes por dónde empezar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>
                  No sabes leer partituras ni conoces los nombres de los golpes todavía.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-1" />
                <span>
                  Prefieres clases cortas y claras que puedes ver cuando te acomode.
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl sm:rounded-3xl bg-white/[0.03] border border-white/15 p-5 sm:p-8 space-y-3.5 sm:space-y-4">
            <h3 className="text-lg font-black text-white flex items-center gap-2.5">
              <XCircle className="w-5 h-5 text-neutral-300 flex-shrink-0" />
              No es para ti si...
            </h3>
            <ul className="space-y-3.5 text-sm text-neutral-200 leading-relaxed">
              <li className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                <span>Ya tocas en bandas o buscas técnica intermedia o avanzada.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                <span>Buscas clases individuales: este programa es online y grupal.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <XCircle className="w-4 h-4 text-neutral-400 flex-shrink-0 mt-1" />
                <span>
                  Esperas aprender sin practicar: las clases son cortas, pero avanzar depende de que te sientes a tocar.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* 4. CÓMO FUNCIONA */}
      <section
        id="como-funciona"
        aria-labelledby="como-funciona-heading"
        className="scroll-mt-16 border-y border-white/10 bg-[#0e0e15] py-11 sm:py-20"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 space-y-7 sm:space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-1.5 sm:space-y-2">
            <p className="text-xs font-black uppercase tracking-widest text-violet-300">
              Cómo funciona
            </p>
            <h2
              id="como-funciona-heading"
              className="text-2xl sm:text-3xl font-black tracking-tight text-balance"
            >
              Entras, ves una clase corta y tocas. Cada semana.
            </h2>
          </div>

          {/* RECORRIDO ANIMADO DE LA PLATAFORMA + PARTITURA PDF REAL */}
          <LmsAnimatedShowcase />

          {/* PRODUCCIÓN REAL DE ESTUDIO (VISUAL EDITORIAL) */}
          <div className="rounded-2xl sm:rounded-3xl overflow-hidden border border-white/15 bg-black/45 grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 relative min-h-[240px] sm:min-h-[320px]">
              <img
                src="/images/curso/estudio-arnaldo.jpg"
                alt="Arnaldo Allende en su estudio de batería con micrófonos y paneles acústicos"
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent lg:bg-gradient-to-r lg:from-transparent lg:via-transparent lg:to-black/75" />
            </div>
            <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-center space-y-3.5">
              <p className="text-[11px] font-black uppercase tracking-[0.2em] text-amber-300">
                Hecho en estudio
              </p>
              <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
                Sonido real y ángulo claro
              </h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Grabamos cada clase con micrófonos y varias cámaras para que no te pierdas ni un
                detalle de manos o pies. La ves y te sientas a practicar con tu PDF en mano.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
            <div className="p-5 sm:p-7 rounded-2xl sm:rounded-3xl bg-white/[0.04] border border-white/15 space-y-2.5 sm:space-y-3 relative overflow-hidden">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-violet-500/15 border border-violet-400/30 flex items-center justify-center">
                  <Smartphone className="w-5 h-5 text-violet-300" />
                </div>
                <span className="text-xl sm:text-2xl font-black text-white/15 select-none">01</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">Entras apenas pagas</h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Pagas online y entras directo desde el celular o el computador, sin pasos raros.
              </p>
            </div>

            <div className="p-5 sm:p-7 rounded-2xl sm:rounded-3xl bg-white/[0.04] border border-white/15 space-y-2.5 sm:space-y-3 relative overflow-hidden">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
                  <Play className="w-5 h-5 text-emerald-300" />
                </div>
                <span className="text-xl sm:text-2xl font-black text-white/15 select-none">02</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">Retomas donde quedaste</h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Si pausas una clase, vuelves justo al minuto donde la dejaste. Y ves tu avance etapa por etapa.
              </p>
            </div>

            <div className="p-5 sm:p-7 rounded-2xl sm:rounded-3xl bg-white/[0.04] border border-white/15 space-y-2.5 sm:space-y-3 relative overflow-hidden">
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl bg-amber-500/15 border border-amber-400/30 flex items-center justify-center">
                  <Video className="w-5 h-5 text-amber-300" />
                </div>
                <span className="text-xl sm:text-2xl font-black text-white/15 select-none">03</span>
              </div>
              <h3 className="text-base sm:text-lg font-bold text-white">
                Juntas semanales en comunidad
              </h3>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Nos juntamos en vivo con el grupo para compartir cómo vas, escuchar a otros alumnos y resolver tus dudas para que nunca te quedes pegado practicando solo.
                {landingConfig.claseVivoDiaHora
                  ? ` Horario: ${landingConfig.claseVivoDiaHora}.`
                  : ""}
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

      {/* 5. PROGRAMA */}
      <section
        id="programa"
        aria-labelledby="programa-heading"
        className="scroll-mt-16 max-w-4xl mx-auto px-4 sm:px-6 py-11 sm:py-20 space-y-6 sm:space-y-8"
      >
        <div className="text-center space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-300">
            Programa paso a paso
          </p>
          <h2 id="programa-heading" className="text-2xl sm:text-3xl font-black tracking-tight">
            Un camino claro: 5 etapas, 10 clases
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300">
            Mira la bienvenida y la Clase 1 antes de inscribirte. El resto se abre cuando entras al programa.
          </p>
        </div>

        <div className="space-y-3.5">
          {modules.map((mod, idx) => {
            const stageTitle = cleanModuleStageTitle(mod.title, idx)
            const outcome = STAGE_META[idx]?.outcome || mod.description || ""
            return (
              <details
                key={mod.id}
                open={idx === 0}
                className="group rounded-2xl border border-white/15 bg-white/[0.03] open:bg-white/[0.05] open:border-violet-400/35 transition-colors overflow-hidden"
              >
                <summary className="list-none [&::-webkit-details-marker]:hidden w-full px-4 sm:px-6 py-4 sm:py-5 flex items-start sm:items-center justify-between gap-3 sm:gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer select-none">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <span className="px-2.5 py-0.5 rounded-md bg-violet-500/20 text-violet-200 uppercase tracking-wider">
                        Etapa {idx + 1}
                      </span>
                      <span className="text-neutral-300">
                        {mod.lessons.length} {mod.lessons.length === 1 ? "clase" : "clases"}
                      </span>
                      {idx === 0 && (
                        <span className="px-2 py-0.5 rounded-md bg-white/10 border border-white/15 text-neutral-200 text-[11px] font-semibold">
                          Adelanto disponible
                        </span>
                      )}
                    </div>
                    <span className="block text-base sm:text-lg font-bold text-white pt-0.5">
                      {stageTitle}
                    </span>
                    {outcome && (
                      <span className="block text-xs sm:text-sm text-neutral-200">
                        <strong className="text-white font-semibold">Al terminar podrás:</strong>{" "}
                        {outcome}
                      </span>
                    )}
                  </div>
                  <ChevronDown className="w-5 h-5 text-neutral-300 flex-shrink-0 mt-1 sm:mt-0 transition-transform duration-200 group-open:rotate-180" />
                </summary>

                <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-3 border-t border-white/10 space-y-2">
                  {mod.lessons.map((lesson, lessonIdx) => {
                    const { cleanTitle, durationLabel, isCoreClass } = parseLessonTitleAndDuration(
                      lesson.title
                    )
                    const showPdfBadge = Boolean(lesson.has_pdf || isCoreClass)
                    const isWelcomePreview = idx === 0 && lessonIdx === 0 && Boolean(lesson.preview_video_url)
                    const isClass1Gate = idx === 0 && lessonIdx === 1

                    if (isWelcomePreview || isClass1Gate) {
                      const handleOpenPreview = () => {
                        if (isClass1Gate && !unlockedPreviewEmail) {
                          setLeadError("")
                          setPendingGateLesson({
                            title: cleanTitle,
                            durationLabel,
                            videoUrl: lesson.preview_video_url || null,
                          })
                          return
                        }
                        setActivePreviewLesson({
                          title: cleanTitle,
                          durationLabel,
                          videoUrl: lesson.preview_video_url || null,
                        })
                      }

                      return (
                        <button
                          key={lesson.id}
                          type="button"
                          onClick={handleOpenPreview}
                          className="w-full text-left flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-3 px-3.5 rounded-xl bg-violet-500/[0.08] hover:bg-violet-500/[0.15] border border-violet-400/35 hover:border-violet-300/60 transition-colors text-xs sm:text-sm cursor-pointer"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className="w-7 h-7 rounded-full bg-violet-500 text-white flex items-center justify-center flex-shrink-0 shadow-md shadow-violet-600/30">
                              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                            </span>
                            <span className="text-white font-semibold">{cleanTitle}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 flex-shrink-0 ml-10 sm:ml-0">
                            {durationLabel && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white/10 text-neutral-200 text-xs font-medium tabular-nums">
                                <Clock className="w-3 h-3 text-violet-300" />
                                {durationLabel}
                              </span>
                            )}
                            {showPdfBadge && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/25 text-emerald-200 text-xs font-semibold">
                                <FileText className="w-3 h-3" />
                                PDF
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white text-neutral-950 text-xs font-bold">
                              {isClass1Gate && !unlockedPreviewEmail ? "Desbloquear Clase 1" : "Ver adelanto"}
                            </span>
                          </div>
                        </button>
                      )
                    }

                    return (
                      <a
                        key={lesson.id}
                        href="#comprar"
                        title="Inscríbete para desbloquear esta clase"
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 py-2.5 px-3.5 rounded-xl bg-black/40 hover:bg-white/[0.04] border border-white/10 transition-colors text-xs sm:text-sm"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-white/[0.06] text-neutral-400 flex items-center justify-center flex-shrink-0">
                            <Lock className="w-3 h-3" />
                          </span>
                          <span className="text-neutral-200 font-medium">{cleanTitle}</span>
                        </div>
                        <div className="flex items-center gap-2 flex-shrink-0 ml-9 sm:ml-0">
                          {durationLabel && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-white/[0.07] text-neutral-300 text-xs font-medium tabular-nums">
                              <Clock className="w-3 h-3 text-neutral-400" />
                              {durationLabel}
                            </span>
                          )}
                          {showPdfBadge && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/10 text-neutral-300 text-xs font-semibold">
                              <FileText className="w-3 h-3" />
                              PDF
                            </span>
                          )}
                        </div>
                      </a>
                    )
                  })}
                </div>
              </details>
            )
          })}
        </div>

        <div className="rounded-2xl bg-white/[0.03] border border-white/10 px-5 py-3.5 text-center">
          <p className="text-xs sm:text-sm text-neutral-200">
            ¿Quieres que Arnaldo revise cómo tocas? Dentro de la plataforma puedes sumar revisiones 1 a 1 de 20
            minutos.
          </p>
        </div>
      </section>

      {/* 6. TU PROFESOR (BLOQUE EDITORIAL HIGH-TICKET SIEMPRE VISIBLE) */}
      <section
        aria-labelledby="quien-ensena-heading"
        className="border-y border-white/10 bg-[#0d0d13] py-12 sm:py-20"
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 grid grid-cols-1 md:grid-cols-12 gap-7 sm:gap-10 items-center">
          <div className="md:col-span-5">
            <div className="relative rounded-2xl sm:rounded-3xl overflow-hidden border border-white/15 shadow-2xl shadow-black/60 aspect-[4/5]">
              <img
                src={landingConfig.instructorFoto || "/images/curso/profesor-accion.jpg"}
                alt="Arnaldo Allende tocando batería en vivo"
                loading="lazy"
                className="w-full h-full object-cover object-top"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-300">
                  Baterista & Profesor
                </p>
                <p className="text-base font-black text-white">Arnaldo Allende · Santiago</p>
              </div>
            </div>
          </div>

          <div className="md:col-span-7 space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">
                Tu profesor
              </p>
              <h2
                id="quien-ensena-heading"
                className="text-2xl sm:text-4xl font-black tracking-tight text-white leading-tight"
              >
                Aprende con alguien que toca en escenarios y sabe enseñarlo
              </h2>
            </div>

            <p className="text-sm sm:text-base text-neutral-200 leading-relaxed">
              {landingConfig.instructorBio ||
                "Soy Arnaldo Allende, baterista y profesor en Santiago de Chile. Este curso reúne lo que trabajo con mis alumnos: partir de lo básico, avanzar de a poco y llegar a tocar con seguridad. Clases directas, sin rodeos, y juntas semanales en comunidad para compartir el proceso y resolver dudas juntos."}
            </p>

            <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/10">
              <div className="space-y-0.5">
                <p className="text-xl sm:text-2xl font-black text-white">5</p>
                <p className="text-[11px] sm:text-xs text-neutral-300 leading-snug">
                  Etapas, de menos a más
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-xl sm:text-2xl font-black text-white">10</p>
                <p className="text-[11px] sm:text-xs text-neutral-300 leading-snug">
                  Clases en video con PDF
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="text-xl sm:text-2xl font-black text-amber-300">12</p>
                <p className="text-[11px] sm:text-xs text-neutral-300 leading-snug">
                  Juntas en comunidad
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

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
                  {t.perfil ? (
                    <span className="text-neutral-300 font-medium"> · {t.perfil}</span>
                  ) : null}
                </footer>
              </blockquote>
            ))}
          </div>
        </section>
      )}

      {/* 7. RECUADRO DE COMPRA + QUÉ PASA DESPUÉS DE PAGAR */}
      <section
        id="comprar"
        aria-labelledby="comprar-heading"
        className="scroll-mt-16 relative max-w-4xl mx-auto px-4 sm:px-6 py-11 sm:py-16 space-y-6 sm:space-y-8"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[650px] h-[420px] rounded-full bg-violet-600/15 blur-[120px]"
        />

        <div className="relative rounded-2xl sm:rounded-3xl border border-white/15 bg-gradient-to-br from-[#161428] via-[#100f1b] to-[#17122b] p-5 sm:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Columna izquierda: Oferta + Beneficios (Jerarquía limpia en 2 bloques) */}
          <div className="md:col-span-6 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 text-[11px] font-black uppercase tracking-wider">
                Pago único · Sin mensualidades
              </span>
              <h2
                id="comprar-heading"
                className="text-2xl sm:text-3xl font-black leading-[1.15] tracking-tight text-white"
              >
                Tu primer curso de batería desde cero, listo para partir hoy
              </h2>

              {/* Anclaje de precio con respiración */}
              <div className="space-y-2 pb-5 border-b border-white/10">
                <div className="flex items-baseline gap-2.5">
                  <span className="text-4xl sm:text-5xl font-black text-white tracking-tight tabular-nums">
                    {formatCurrency(displayPrice)}
                  </span>
                  <span className="text-xs font-bold text-neutral-400 uppercase tracking-wider">CLP</span>
                </div>
                <p className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400/10 border border-amber-400/20 text-xs font-semibold text-amber-200">
                  {formatCurrency(Math.round(displayPrice / 10))} por clase · 10 clases + comunidad semanal
                </p>
              </div>

              {/* Grupo 1: Qué incluye el curso (máx. 4 ítems de alto valor) */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-widest text-neutral-400">
                  Qué incluye
                </p>
                <ul className="space-y-3 text-sm text-neutral-100">
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span><strong className="text-white">10 clases en video HD</strong>, ordenadas paso a paso en 5 etapas</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>
                      <strong className="text-white">Juntas semanales en comunidad</strong> con Arnaldo y el grupo para compartir avances y resolver dudas
                      {landingConfig.claseVivoDiaHora || landingConfig.claseVivoMaxPersonas
                        ? ` (${[
                            landingConfig.claseVivoDiaHora,
                            landingConfig.claseVivoMaxPersonas
                              ? `cupo máx. ${landingConfig.claseVivoMaxPersonas}`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")})`
                        : ""}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>Partituras en PDF descargables para practicar</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>Acceso desde celular y computador con avance guardado</span>
                  </li>
                </ul>
              </div>
            </div>

            {/* Grupo 2: Condiciones y respaldo (separado visualmente por proximidad) */}
            {(landingConfig.tiempoDeAcceso ||
              landingConfig.cuotasMercadoPago ||
              landingConfig.garantiaTexto ||
              landingConfig.whatsappHorario) && (
              <div className="pt-4 border-t border-white/10 space-y-2 text-xs text-neutral-300">
                {landingConfig.tiempoDeAcceso && (
                  <p className="flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-violet-300 flex-shrink-0 mt-0.5" />
                    <span>{landingConfig.tiempoDeAcceso}</span>
                  </p>
                )}
                {landingConfig.cuotasMercadoPago && (
                  <p className="flex items-start gap-2">
                    <CreditCard className="w-3.5 h-3.5 text-violet-300 flex-shrink-0 mt-0.5" />
                    <span>{landingConfig.cuotasMercadoPago}</span>
                  </p>
                )}
                {landingConfig.garantiaTexto && (
                  <p className="flex items-start gap-2">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>{landingConfig.garantiaTexto}</span>
                  </p>
                )}
                {landingConfig.whatsappHorario && (
                  <p className="flex items-start gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0 mt-0.5" />
                    <span>{landingConfig.whatsappHorario}</span>
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Columna derecha: Checkout enfocado (equilibrio + resumen de total + CTA alto contraste) */}
          <form
            onSubmit={handleCheckout}
            className="md:col-span-6 bg-black/45 border border-white/15 rounded-2xl p-5 sm:p-7 flex flex-col justify-between gap-4 shadow-inner"
          >
            <div className="space-y-4">
              {/* Resumen de pago junto al formulario (evita salto diagonal del ojo) */}
              <div className="flex items-center justify-between gap-3 pb-3.5 border-b border-white/10">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                    Inscripción inmediata
                  </p>
                  <p className="text-sm font-black text-white">Curso Batería Khora</p>
                </div>
                <div className="text-right">
                  <p className="text-lg font-black text-white tabular-nums leading-none">
                    {formatCurrency(displayPrice)}
                  </p>
                  <p className="text-[10px] font-semibold text-emerald-300 mt-1">Pago único</p>
                </div>
              </div>

              {checkoutError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
                  {checkoutError}
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="buyer-name" className="block text-xs font-semibold text-neutral-200">
                  Nombre completo
                </label>
                <input
                  id="buyer-name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={form.name}
                  onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ej: Martín Rojas"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.07] border border-white/15 text-base sm:text-sm text-white placeholder:text-neutral-500 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 focus:bg-white/[0.11] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="buyer-email" className="block text-xs font-semibold text-neutral-200">
                  Correo electrónico
                </label>
                <input
                  id="buyer-email"
                  type="email"
                  inputMode="email"
                  required
                  autoComplete="email"
                  enterKeyHint="next"
                  value={form.email}
                  onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="tu@correo.com"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.07] border border-white/15 text-base sm:text-sm text-white placeholder:text-neutral-500 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 focus:bg-white/[0.11] transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="buyer-phone" className="block text-xs font-semibold text-neutral-200">
                  WhatsApp
                </label>
                <input
                  id="buyer-phone"
                  type="tel"
                  inputMode="tel"
                  required
                  autoComplete="tel"
                  enterKeyHint="done"
                  value={form.phone}
                  onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+56 9 1234 5678"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.07] border border-white/15 text-base sm:text-sm text-white placeholder:text-neutral-500 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/20 focus:bg-white/[0.11] transition-all"
                />
                <p className="text-[11px] text-neutral-400 leading-snug pt-0.5">
                  Solo para enviarte tu acceso y los avisos de la junta semanal.
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2">
              {/* CTA principal de alto contraste (Fitts's Law + WCAG AAA) */}
              <button
                type="submit"
                disabled={checkoutLoading || !course}
                className="w-full py-4 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 text-neutral-950 text-sm font-black tracking-tight transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-emerald-500/25 active:scale-[0.99]"
              >
                <CreditCard className="w-4 h-4" />
                {checkoutLoading ? "Conectando con Mercado Pago..." : "Pagar con Mercado Pago"}
              </button>

              <div className="flex items-start gap-2 rounded-xl bg-white/[0.04] border border-white/10 px-3 py-2.5 text-[11px] text-neutral-300 leading-snug">
                <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
                <span>
                  Pago seguro (débito, crédito o cuotas). <strong className="text-white">Activación automática</strong> en tu correo.
                </span>
              </div>
            </div>
          </form>
        </div>

        {/* QUÉ PASA DESPUÉS DE PAGAR (Línea de flujo visual 1 → 2 → 3 → 4) */}
        <div className="relative rounded-2xl sm:rounded-3xl bg-white/[0.025] border border-white/10 p-5 sm:p-8 space-y-5">
          <h3 className="text-sm sm:text-base font-black text-white text-center">
            Y después de pagar, ¿qué sigue?
          </h3>
          <div className="relative">
            <div
              aria-hidden="true"
              className="hidden lg:block absolute top-[22px] left-[12%] right-[12%] h-[1px] bg-gradient-to-r from-violet-400/10 via-violet-400/40 to-emerald-400/30"
            />
            <ol className="relative grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <li className="rounded-2xl bg-black/40 border border-white/10 p-4 flex lg:flex-col items-start lg:items-center lg:text-center gap-3">
                <span className="inline-flex w-8 h-8 rounded-full bg-[#1a1630] border border-violet-400/50 text-violet-200 font-black text-xs items-center justify-center flex-shrink-0 relative z-10">
                  1
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white leading-snug">Pagas con Mercado Pago</p>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Seguro y en un solo pago.
                  </p>
                </div>
              </li>
              <li className="rounded-2xl bg-black/40 border border-white/10 p-4 flex lg:flex-col items-start lg:items-center lg:text-center gap-3">
                <span className="inline-flex w-8 h-8 rounded-full bg-[#1a1630] border border-violet-400/50 text-violet-200 font-black text-xs items-center justify-center flex-shrink-0 relative z-10">
                  2
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white leading-snug">Te llega el acceso</p>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Tu cuenta se activa al instante.
                  </p>
                </div>
              </li>
              <li className="rounded-2xl bg-black/40 border border-white/10 p-4 flex lg:flex-col items-start lg:items-center lg:text-center gap-3">
                <span className="inline-flex w-8 h-8 rounded-full bg-[#1a1630] border border-violet-400/50 text-violet-200 font-black text-xs items-center justify-center flex-shrink-0 relative z-10">
                  3
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white leading-snug">Ves tu primera clase</p>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Descargas la partitura y practicas.
                  </p>
                </div>
              </li>
              <li className="rounded-2xl bg-black/40 border border-emerald-400/25 p-4 flex lg:flex-col items-start lg:items-center lg:text-center gap-3">
                <span className="inline-flex w-8 h-8 rounded-full bg-emerald-500/20 border border-emerald-400/60 text-emerald-300 font-black text-xs items-center justify-center flex-shrink-0 relative z-10">
                  4
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-white leading-snug">Te sumas a la comunidad</p>
                  <p className="text-xs text-neutral-400 leading-relaxed">
                    Juntas semanales para compartir avances y salir de dudas.
                  </p>
                </div>
              </li>
            </ol>
          </div>
        </div>
      </section>

      {/* 8. PREGUNTAS FRECUENTES */}
      <section
        aria-labelledby="faq-heading"
        className="max-w-3xl mx-auto px-4 sm:px-6 py-11 sm:py-16 space-y-6 sm:space-y-8"
      >
        <div className="text-center space-y-1.5 sm:space-y-2">
          <p className="text-xs font-black uppercase tracking-widest text-violet-300">
            Preguntas frecuentes
          </p>
          <h2 id="faq-heading" className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            Lo que casi todos preguntan antes de empezar
          </h2>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          {faqItems.map((item, idx) => (
            <details
              key={idx}
              className="group rounded-2xl border border-white/15 bg-white/[0.03] open:bg-white/[0.05] open:border-violet-400/30 transition-colors overflow-hidden"
            >
              <summary className="list-none [&::-webkit-details-marker]:hidden w-full px-4 sm:px-6 py-4 flex items-center justify-between gap-3 sm:gap-4 text-left hover:bg-white/[0.03] transition-colors cursor-pointer select-none">
                <span className="text-sm sm:text-base font-bold text-white">{item.q}</span>
                <ChevronDown className="w-4 h-4 text-neutral-300 flex-shrink-0 transition-transform duration-200 group-open:rotate-180" />
              </summary>
              <div className="px-4 sm:px-6 pb-4 sm:pb-5 pt-3 text-sm text-neutral-200 leading-relaxed border-t border-white/10">
                {item.a}
              </div>
            </details>
          ))}
        </div>
      </section>

      {/* 9. CIERRE CINEMATOGRÁFICO CON FOTO DE ESCENARIO */}
      <section aria-labelledby="cierre-heading" className="max-w-5xl mx-auto px-4 sm:px-6 pt-2 pb-14 sm:pb-20">
        <div className="relative overflow-hidden rounded-2xl sm:rounded-3xl border border-white/20 p-7 sm:p-14 text-center shadow-2xl">
          <img
            src="/images/curso/cierre-concierto.jpg"
            alt=""
            aria-hidden="true"
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#09090d]/95 via-[#09090d]/78 to-[#09090d]/70"
          />

          <div className="relative z-10 space-y-4 sm:space-y-5">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-amber-300">
              Programa completo · 12 semanas
            </p>
            <h2
              id="cierre-heading"
              className="text-2xl sm:text-4xl font-black tracking-tight text-white"
            >
              En 12 semanas puedes estar tocando. Empieza hoy.
            </h2>
            <p className="text-sm sm:text-base text-neutral-100 max-w-xl mx-auto leading-relaxed">
              10 clases en video HD, juntas semanales en comunidad y acceso desde hoy. Un solo pago de{" "}
              {formatCurrency(displayPrice)}.
            </p>
            <div className="pt-1">
              <a
                href="#comprar"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-4 sm:py-3.5 rounded-2xl bg-white text-neutral-950 hover:bg-neutral-200 font-black text-sm transition-colors shadow-2xl"
              >
                Quiero empezar
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/10 bg-[#07070b] py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs sm:text-sm text-neutral-300">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-500 to-indigo-600 flex items-center justify-center font-black text-xs text-white">
              K
            </div>
            <span className="font-bold text-white">Khora Academia de Batería</span>
          </div>

          <nav
            aria-label="Enlaces legales"
            className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2"
          >
            <Link
              href="/terminos"
              className="hover:text-white underline-offset-4 hover:underline transition-colors"
            >
              Términos
            </Link>
            <Link
              href="/privacidad"
              className="hover:text-white underline-offset-4 hover:underline transition-colors"
            >
              Privacidad
            </Link>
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

      {/* MODAL: REGISTRO RÁPIDO PARA DESBLOQUEAR LA CLASE 1 (CAPTURA DE CORREO EN CRM KHORA) */}
      {pendingGateLesson && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPendingGateLesson(null)}
        >
          <div
            className="bg-[#12121a] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-md p-5 sm:p-6 pb-7 sm:pb-6 space-y-5 shadow-2xl max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <span className="inline-block px-2.5 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold">
                  Adelanto exclusivo · Clase 1
                </span>
                <h3 className="text-base sm:text-lg font-black text-white leading-snug">
                  Desbloquea la primera clase completa
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar registro"
                onClick={() => setPendingGateLesson(null)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
              Ingresa tu nombre y correo para acceder al instante a{" "}
              <strong className="text-white">{pendingGateLesson.title}</strong>
              {pendingGateLesson.durationLabel ? ` (${pendingGateLesson.durationLabel})` : ""}.
            </p>

            <form onSubmit={handleUnlockClass1Lead} className="space-y-3.5">
              {leadError && (
                <div className="p-3 rounded-xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs">
                  {leadError}
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="preview-lead-name" className="block text-xs font-semibold text-neutral-200">
                  Tu nombre
                </label>
                <input
                  id="preview-lead-name"
                  type="text"
                  required
                  autoComplete="name"
                  enterKeyHint="next"
                  value={leadForm.name}
                  onChange={(e) => setLeadForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Ej: Martín Rojas"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.08] border border-white/20 text-base sm:text-sm text-white placeholder:text-neutral-400 outline-none focus:border-amber-400 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="preview-lead-email" className="block text-xs font-semibold text-neutral-200">
                  Tu correo electrónico
                </label>
                <input
                  id="preview-lead-email"
                  type="email"
                  inputMode="email"
                  required
                  autoComplete="email"
                  enterKeyHint="done"
                  value={leadForm.email}
                  onChange={(e) => setLeadForm((p) => ({ ...p, email: e.target.value }))}
                  placeholder="tu@correo.com"
                  className="w-full px-4 py-3 rounded-xl bg-white/[0.08] border border-white/20 text-base sm:text-sm text-white placeholder:text-neutral-400 outline-none focus:border-amber-400 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={leadSubmitting}
                className="w-full py-3.5 rounded-xl bg-white hover:bg-neutral-200 disabled:opacity-60 text-neutral-950 text-sm font-black transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                {leadSubmitting ? "Desbloqueando clase..." : "Ver Clase 1 ahora"}
              </button>

              <p className="text-[11px] text-neutral-400 text-center">
                Sin tarjeta ni compromiso. Usaremos tu correo para enviarte material de batería y novedades del curso.
              </p>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: REPRODUCTOR DE ADELANTO (BIENVENIDA / CLASE 1) */}
      {activePreviewLesson && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setActivePreviewLesson(null)}
        >
          <div
            className="bg-[#12121a] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl p-4 sm:p-6 pb-6 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/35 text-violet-200 text-[11px] font-bold">
                    Adelanto del programa
                  </span>
                  {activePreviewLesson.durationLabel && (
                    <span className="text-xs text-neutral-300 tabular-nums">
                      {activePreviewLesson.durationLabel}
                    </span>
                  )}
                </div>
                <h3 className="text-sm sm:text-base font-bold text-white leading-snug">
                  {activePreviewLesson.title}
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar reproductor"
                onClick={() => setActivePreviewLesson(null)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-black aspect-video border border-white/10">
              {getVimeoEmbedUrl(activePreviewLesson.videoUrl) ? (
                <iframe
                  src={getVimeoEmbedUrl(activePreviewLesson.videoUrl)!}
                  title={activePreviewLesson.title}
                  className="w-full h-full"
                  allow="autoplay; fullscreen; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-sm text-neutral-300 p-6 text-center">
                  No se pudo cargar el video en este momento.
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
              <p className="text-xs text-neutral-300">
                ¿Te gustó cómo enseño? Desbloquea las 10 clases en video, los PDF y las juntas semanales en comunidad.
              </p>
              <a
                href="#comprar"
                onClick={() => setActivePreviewLesson(null)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-3 sm:py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black transition-colors whitespace-nowrap"
              >
                Desbloquear curso completo <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: VISTA PREVIA VISUAL DE KHORA LMS POR DENTRO */}
      {showPreviewModal && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowPreviewModal(false)}
        >
          <div
            className="bg-[#12121a] border-t sm:border border-white/15 rounded-t-3xl sm:rounded-3xl w-full sm:max-w-3xl p-4 sm:p-6 pb-7 sm:pb-6 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Eye className="w-5 h-5 text-amber-300" />
                <h3 className="text-base font-bold text-white">
                  Así funciona la plataforma por dentro
                </h3>
              </div>
              <button
                type="button"
                aria-label="Cerrar vista previa"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 text-neutral-300 hover:text-white rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <LmsAnimatedShowcase compact />

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
              >
                Cerrar
              </button>
              <a
                href="#comprar"
                onClick={() => setShowPreviewModal(false)}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-black transition-colors"
              >
                Quiero empezar <ArrowRight className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
