"use client"

import React, { useEffect, useState } from "react"
import {
  Play,
  FileText,
  Video,
  CheckCircle2,
  Clock,
  ZoomIn,
  X,
  Lock,
  Sparkles,
} from "lucide-react"

interface LmsAnimatedShowcaseProps {
  compact?: boolean
}

const STEPS = [
  {
    id: "biblioteca",
    label: "1. Tu biblioteca",
    caption: "Entras y retomas exactamente en el minuto donde quedaste",
  },
  {
    id: "partitura",
    label: "2. Video + Partitura PDF",
    caption: "Cada clase incluye su partitura descargable en PDF",
  },
  {
    id: "vivo",
    label: "3. Clase en vivo semanal",
    caption: "Practicas en la semana y corriges técnica en vivo conmigo",
  },
] as const

export default function LmsAnimatedShowcase({ compact = false }: LmsAnimatedShowcaseProps) {
  const [activeStep, setActiveStep] = useState(0)
  const [isPaused, setIsPaused] = useState(false)
  const [showPdfLightbox, setShowPdfLightbox] = useState(false)
  const [playProgress, setPlayProgress] = useState(34)

  // Ciclo automático suave cada 5 segundos (se pausa al interactuar o abrir el PDF)
  useEffect(() => {
    if (isPaused || showPdfLightbox) return
    const timer = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % STEPS.length)
    }, 5200)
    return () => window.clearInterval(timer)
  }, [isPaused, showPdfLightbox])

  // Animación sutil del playhead en el paso de Video + Partitura
  useEffect(() => {
    if (activeStep !== 1 || showPdfLightbox) return
    setPlayProgress(28)
    const tick = window.setInterval(() => {
      setPlayProgress((p) => (p >= 82 ? 28 : p + 1.5))
    }, 180)
    return () => window.clearInterval(tick)
  }, [activeStep, showPdfLightbox])

  return (
    <div
      className="space-y-4"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
    >
      {/* Selector de pasos interactivo */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        {STEPS.map((step, i) => {
          const active = i === activeStep
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => {
                setActiveStep(i)
                setIsPaused(true)
              }}
              className={`text-left rounded-xl px-3.5 py-2.5 border transition-all cursor-pointer ${
                active
                  ? "bg-white/[0.09] border-amber-400/50 text-white shadow-lg shadow-black/30"
                  : "bg-white/[0.02] border-white/10 text-neutral-300 hover:bg-white/[0.05] hover:text-white"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold">{step.label}</span>
                {active && (
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse flex-shrink-0" />
                )}
              </div>
              {!compact && (
                <p className="text-[11px] text-neutral-300 mt-0.5 leading-snug line-clamp-1">
                  {step.caption}
                </p>
              )}
            </button>
          )
        })}
      </div>

      {/* Marco interactivo estilo plataforma Khora LMS */}
      <div className="rounded-2xl sm:rounded-3xl border border-white/15 bg-[#0c0c12] shadow-2xl shadow-black/70 overflow-hidden">
        {/* Barra superior tipo navegador/app */}
        <div className="px-4 py-2.5 border-b border-white/10 bg-white/[0.03] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
            <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
            <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
          </div>
          <div className="px-3 py-0.5 rounded-md bg-black/50 border border-white/10 text-[11px] text-neutral-300 font-medium truncate">
            khora.cl · Mi programa de batería
          </div>
          <span className="hidden sm:inline-flex items-center gap-1 text-[10px] font-bold text-emerald-300">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            En vivo
          </span>
        </div>

        {/* Escena animada según paso activo */}
        <div className="p-4 sm:p-6 min-h-[340px] sm:min-h-[390px] flex flex-col justify-between transition-all duration-500">
          {activeStep === 0 && (
            <div className="space-y-4 animate-[fadeIn_0.35s_ease-out]">
              {/* Hero interno del LMS */}
              <div className="relative rounded-2xl overflow-hidden border border-white/15 min-h-[185px] sm:min-h-[210px] flex items-end p-4 sm:p-5">
                <img
                  src="/images/curso/estudio-arnaldo.jpg"
                  alt="Vista interior del curso en Khora"
                  className="absolute inset-0 w-full h-full object-cover object-center"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#09090d]/95 via-[#09090d]/75 to-[#09090d]/25" />

                <div className="relative z-10 max-w-md space-y-2.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-full bg-violet-600 text-[10px] font-black uppercase tracking-wider text-white">
                      Continuar viendo
                    </span>
                    <span className="text-[11px] font-semibold text-amber-200">
                      Etapa 1 de 5
                    </span>
                  </div>
                  <p className="text-base sm:text-lg font-black text-white leading-tight">
                    Clase 1 · Primeros Pasos y Desarrollo de la Cuenta
                  </p>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px] text-neutral-200">
                      <span>Retomas en el minuto 12:40</span>
                      <span className="font-bold text-white">48%</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                      <div className="h-full w-[48%] rounded-full bg-gradient-to-r from-violet-400 to-amber-300 transition-all duration-700" />
                    </div>
                  </div>
                </div>
              </div>

              {/* Fila de módulos tipo Netflix */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="rounded-xl bg-white/[0.05] border border-emerald-400/30 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-emerald-300">Etapa 1 · Completada</span>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  </div>
                  <p className="text-xs font-bold text-white">Bienvenida y primeros pasos</p>
                </div>
                <div className="rounded-xl bg-violet-500/15 border border-violet-400/40 p-3 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-violet-200">Etapa 2 · En curso</span>
                    <Play className="w-3.5 h-3.5 text-violet-300 fill-current" />
                  </div>
                  <p className="text-xs font-bold text-white">Nomenclatura y coordinaciones</p>
                </div>
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3 space-y-1.5 opacity-80">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-neutral-400">Etapa 3 · Siguiente</span>
                    <Lock className="w-3 h-3 text-neutral-400" />
                  </div>
                  <p className="text-xs font-semibold text-neutral-200">Disociaciones: el hi-hat</p>
                </div>
              </div>
            </div>
          )}

          {activeStep === 1 && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch animate-[fadeIn_0.35s_ease-out]">
              {/* Video reproduciéndose */}
              <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl overflow-hidden border border-white/15 bg-black">
                <div className="relative aspect-video bg-neutral-950 overflow-hidden">
                  <img
                    src="/images/curso/hero-stage.jpg"
                    alt="Clase de batería en video HD"
                    className="w-full h-full object-cover object-center opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-black/30" />

                  <div className="absolute top-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/70 border border-white/15 text-[10px] font-bold text-white">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Reproduciendo · HD 1080p
                  </div>

                  {/* Barra de reproducción animada */}
                  <div className="absolute bottom-3 left-3 right-3 space-y-1.5">
                    <div className="flex items-center justify-between text-[11px] text-neutral-200 font-medium">
                      <span className="truncate">Clase 7 · Introducción a los Fills</span>
                      <span className="tabular-nums text-amber-200 flex-shrink-0 ml-2">
                        06:14 / 12:55
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-violet-400 to-amber-300 transition-all duration-200"
                        style={{ width: `${playProgress}%` }}
                      />
                    </div>
                  </div>
                </div>
                <div className="px-3.5 py-2.5 bg-white/[0.03] border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-violet-300" />
                    Avance guardado automáticamente
                  </span>
                  <span className="text-emerald-300 font-semibold">PDF adjunto ✓</span>
                </div>
              </div>

              {/* Partitura REAL subida por Arnaldo */}
              <div className="lg:col-span-5 rounded-2xl border border-amber-400/35 bg-white/[0.04] p-3 flex flex-col justify-between gap-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
                    <FileText className="w-3.5 h-3.5" />
                    Partitura real del curso (PDF)
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowPdfLightbox(true)}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <ZoomIn className="w-3 h-3" />
                    Ampliar
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPdfLightbox(true)}
                  aria-label="Ampliar partitura real del curso"
                  className="group relative rounded-xl overflow-hidden bg-white border border-white/20 aspect-[4/3] lg:aspect-[3/4] max-h-[245px] w-full cursor-pointer"
                >
                  <img
                    src="/images/curso/partitura-muestra.jpg"
                    alt="Partitura real: Ritmos básicos - Introducción a los fills con paradiddle"
                    loading="lazy"
                    className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
                  />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-2.5 flex items-center justify-between text-[11px] text-white font-semibold">
                    <span>Ritmos básicos · Paradiddle</span>
                    <span className="px-2 py-0.5 rounded bg-white/20 backdrop-blur-sm">
                      Ver hoja completa
                    </span>
                  </div>
                </button>
              </div>
            </div>
          )}

          {activeStep === 2 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-stretch animate-[fadeIn_0.35s_ease-out]">
              <div className="rounded-2xl bg-gradient-to-br from-violet-600/20 via-white/[0.04] to-transparent border border-violet-400/35 p-5 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold">
                    <Video className="w-3.5 h-3.5" />
                    Clase grupal en vivo semanal
                  </div>
                  <h4 className="text-base sm:text-lg font-black text-white leading-snug">
                    No estudias solo: cada semana revisamos técnica y tocamos juntos
                  </h4>
                  <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
                    Desde el mismo panel entras con un clic a la sala en vivo semanal con Arnaldo
                    para corregir postura, agarre, pulso y resolver dudas en directo.
                  </p>
                </div>
                <div className="rounded-xl bg-black/45 border border-white/10 px-3.5 py-2.5 flex items-center justify-between text-xs">
                  <span className="text-neutral-200 font-semibold">12 sesiones en vivo incluidas</span>
                  <span className="text-emerald-300 font-bold">1 por semana</span>
                </div>
              </div>

              <div className="rounded-2xl bg-white/[0.03] border border-white/15 p-5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                    Tu progreso en tiempo real
                  </span>
                  <span className="text-xs font-black text-emerald-300">Sincronizado</span>
                </div>
                <ul className="space-y-2.5 text-xs">
                  <li className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2.5">
                    <span className="flex items-center gap-2 text-white font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      Introducción al curso
                    </span>
                    <span className="text-emerald-200 font-bold">Vista</span>
                  </li>
                  <li className="flex items-center justify-between gap-2 rounded-xl bg-emerald-500/10 border border-emerald-400/25 px-3 py-2.5">
                    <span className="flex items-center gap-2 text-white font-semibold">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                      Clase 1 + Partitura PDF
                    </span>
                    <span className="text-emerald-200 font-bold">Completada</span>
                  </li>
                  <li className="flex items-center justify-between gap-2 rounded-xl bg-violet-500/15 border border-violet-400/35 px-3 py-2.5">
                    <span className="flex items-center gap-2 text-white font-semibold">
                      <Play className="w-3.5 h-3.5 text-violet-300 fill-current flex-shrink-0" />
                      Clase 2 · Contar compases
                    </span>
                    <span className="text-violet-200 font-bold">Min 08:15</span>
                  </li>
                </ul>
              </div>
            </div>
          )}

          {/* Barra inferior sutil con estado del tour */}
          <div className="pt-4 mt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-300">
            <span>{STEPS[activeStep].caption}</span>
            <button
              type="button"
              onClick={() => setShowPdfLightbox(true)}
              className="inline-flex items-center gap-1.5 text-amber-300 hover:text-amber-200 font-bold cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Ver muestra de partitura PDF
            </button>
          </div>
        </div>
      </div>

      {/* Lightbox de Partitura PDF Real */}
      {showPdfLightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
          onClick={() => setShowPdfLightbox(false)}
        >
          <div
            className="relative bg-[#12121a] border border-white/20 rounded-2xl sm:rounded-3xl max-w-2xl w-full p-4 sm:p-5 space-y-3 max-h-[92dvh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  Material real incluido en el curso
                </p>
                <h4 className="text-sm sm:text-base font-bold text-white">
                  Ritmos básicos · Introducción a los fills (Paradiddle)
                </h4>
              </div>
              <button
                type="button"
                aria-label="Cerrar partitura"
                onClick={() => setShowPdfLightbox(false)}
                className="p-1.5 rounded-lg text-neutral-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="rounded-xl overflow-hidden bg-white">
              <img
                src="/images/curso/partitura-muestra.jpg"
                alt="Partitura real completa: Ritmos básicos e introducción a los fills con paradiddle"
                className="w-full h-auto"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
