"use client"

import React, { useState } from "react"
import { Play, Video, FileText, ZoomIn, X, CheckCircle2, Calendar } from "lucide-react"

interface LmsAnimatedShowcaseProps {
  compact?: boolean
}

export default function LmsAnimatedShowcase({ compact = false }: LmsAnimatedShowcaseProps) {
  const [showPdfLightbox, setShowPdfLightbox] = useState(false)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* IZQUIERDA: INTERFAZ REAL DE KHORA LMS (CLARA, LIMPIA, FIEL AL SISTEMA) */}
        <div className="lg:col-span-8 rounded-2xl sm:rounded-3xl border border-white/15 bg-[#f7f7fa] text-neutral-950 shadow-2xl shadow-black/60 overflow-hidden flex flex-col">
          {/* Barra superior real de Khora */}
          <div className="px-4 py-2.5 bg-white border-b border-neutral-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <span className="w-6 h-6 rounded-lg bg-gradient-to-br from-violet-600 to-indigo-600 text-white font-black text-[11px] flex items-center justify-center">
                K
              </span>
              <span className="text-xs font-extrabold tracking-tight text-neutral-900">
                Khora
              </span>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                Acceso activo
              </span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] font-bold">
              <span className="px-2.5 py-1 rounded-full bg-neutral-950 text-white">Serie</span>
              <span className="px-2.5 py-1 rounded-full bg-neutral-100 text-neutral-600">Lista</span>
            </div>
          </div>

          {/* Contenido interior fiel al LMS real */}
          <div className="p-3.5 sm:p-5 space-y-3.5 flex-1">
            {/* Hero oscuro redondeado (idéntico al LMS real) */}
            <div className="relative rounded-2xl overflow-hidden bg-neutral-950 text-white p-4 sm:p-6 min-h-[175px] sm:min-h-[205px] flex flex-col justify-between">
              <img
                src="/images/curso/estudio-arnaldo.jpg"
                alt="Clase de batería en Khora"
                loading="lazy"
                className="absolute inset-0 w-full h-full object-cover object-right opacity-55"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#09090d] via-[#09090d]/85 to-transparent" />

              <div className="relative z-10 max-w-sm space-y-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-2 py-0.5 rounded-full bg-violet-600 text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-white">
                    Continuar viendo
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[9px] sm:text-[10px] font-bold text-neutral-200">
                    Etapa 1 de 5
                  </span>
                </div>
                <p className="text-base sm:text-xl font-black leading-tight">
                  Clase 1 · Primeros Pasos y Desarrollo de la Cuenta
                </p>
                <div className="pt-1 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white text-neutral-950 text-[11px] font-black shadow">
                    <Play className="w-3 h-3 fill-current" />
                    COMENZAR AHORA
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-[10px] font-semibold text-neutral-200">
                    <FileText className="w-3 h-3 text-emerald-300" />
                    PDF de la clase
                  </span>
                </div>
              </div>

              <div className="relative z-10 pt-3 max-w-xs space-y-1">
                <div className="flex items-center justify-between text-[10px] text-neutral-300 font-semibold">
                  <span>1 de 12 clases completadas</span>
                  <span className="text-white">8%</span>
                </div>
                <div className="h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div className="h-full w-[16%] rounded-full bg-violet-400" />
                </div>
              </div>
            </div>

            {/* Tarjetas reales debajo del Hero: Sala en Vivo + Revisión */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="rounded-xl bg-white border border-neutral-200/90 p-3 flex items-center justify-between gap-2.5 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-violet-100 text-violet-700 flex items-center justify-center flex-shrink-0">
                    <Video className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-neutral-900 truncate">
                      Clase en Vivo / Sala Virtual
                    </p>
                    <p className="text-[10px] text-neutral-500 truncate">
                      Acceso semanal en vivo con Arnaldo
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-violet-700 text-[10px] font-bold whitespace-nowrap">
                  Entrar →
                </span>
              </div>

              <div className="rounded-xl bg-white border border-neutral-200/90 p-3 flex items-center justify-between gap-2.5 shadow-sm">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-lg bg-neutral-100 text-neutral-700 flex items-center justify-center flex-shrink-0">
                    <Calendar className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-neutral-900 truncate">
                      Tu avance por etapas
                    </p>
                    <p className="text-[10px] text-neutral-500 truncate">
                      Guarda el minuto exacto de cada video
                    </p>
                  </div>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-500 flex-shrink-0" />
              </div>
            </div>

            {/* Fila real de clases (Etapa 1) */}
            {!compact && (
              <div className="space-y-2 pt-0.5">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-black uppercase tracking-wider text-violet-700">
                    ETAPA 1 · Bienvenido al curso
                  </p>
                  <span className="text-[10px] font-bold text-neutral-500">1 / 2 vistas</span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="rounded-xl bg-white border border-neutral-200 overflow-hidden shadow-sm">
                    <div className="relative aspect-video bg-neutral-900">
                      <img
                        src="/images/curso/hero-stage.jpg"
                        alt="Introducción al curso"
                        loading="lazy"
                        className="w-full h-full object-cover opacity-85"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold">
                        Clase 1
                      </span>
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center">
                        <CheckCircle2 className="w-3 h-3" />
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-bold text-neutral-900 truncate">
                        Introducción al curso
                      </p>
                      <p className="text-[10px] text-neutral-500">00:55 min</p>
                    </div>
                  </div>

                  <div className="rounded-xl bg-white border border-neutral-200 overflow-hidden shadow-sm">
                    <div className="relative aspect-video bg-neutral-900">
                      <img
                        src="/images/curso/estudio-arnaldo.jpg"
                        alt="Clase 1 Primeros Pasos"
                        loading="lazy"
                        className="w-full h-full object-cover opacity-85"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/75 text-white text-[9px] font-bold">
                        Clase 2
                      </span>
                    </div>
                    <div className="p-2">
                      <p className="text-[11px] font-bold text-neutral-900 truncate">
                        Primeros Pasos y Cuenta
                      </p>
                      <p className="text-[10px] text-neutral-500">26:21 min · PDF</p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* DERECHA: PARTITURA PDF REAL (AMPLIABLE EN 1 CLIC) */}
        <div className="lg:col-span-4 rounded-2xl sm:rounded-3xl border border-white/15 bg-white/[0.04] p-4 sm:p-5 flex flex-col justify-between gap-3.5">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-amber-300">
              <FileText className="w-3.5 h-3.5" />
              Material real incluido
            </span>
            <h3 className="text-base font-black text-white leading-snug">
              Partituras claras en PDF para imprimir o leer en tablet
            </h3>
          </div>

          <button
            type="button"
            onClick={() => setShowPdfLightbox(true)}
            aria-label="Ampliar partitura real del curso"
            className="group relative rounded-xl overflow-hidden bg-white border border-white/20 aspect-[3/4] max-h-[340px] w-full cursor-pointer shadow-xl"
          >
            <img
              src="/images/curso/partitura-muestra.jpg"
              alt="Partitura real: Ritmos básicos - Introducción a los fills con paradiddle"
              loading="lazy"
              className="w-full h-full object-cover object-top group-hover:scale-[1.03] transition-transform duration-500"
            />
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/40 to-transparent p-3 flex items-center justify-between text-xs text-white font-bold">
              <span className="truncate">Ritmos básicos · Paradiddle</span>
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white text-neutral-950 text-[11px] font-black flex-shrink-0">
                <ZoomIn className="w-3 h-3" />
                Ampliar
              </span>
            </div>
          </button>

          <p className="text-xs text-neutral-300 leading-relaxed">
            Cada clase trae su guía descargable con digitación y ejercicios paso a paso.
          </p>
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
