"use client"

import React, { useState } from "react"
import { FileText, ZoomIn, X, Video, CheckCircle2 } from "lucide-react"

interface LmsAnimatedShowcaseProps {
  compact?: boolean
}

export default function LmsAnimatedShowcase({ compact = false }: LmsAnimatedShowcaseProps) {
  const [lightbox, setLightbox] = useState<"clase" | "partitura" | null>(null)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* IZQUIERDA: CAPTURA REAL DE CLASE MULTICÁMARA + PARTITURA SINCRONIZADA */}
        <div className="lg:col-span-8 rounded-2xl sm:rounded-3xl border border-white/15 bg-[#12121a] shadow-2xl shadow-black/60 overflow-hidden flex flex-col justify-between">
          {/* Barra superior limpia */}
          <div className="px-3.5 sm:px-4 py-2.5 border-b border-white/10 bg-white/[0.04] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
              <span className="text-[11px] sm:text-xs font-bold text-white truncate">
                Así se ve una clase real por dentro
              </span>
            </div>

            <button
              type="button"
              onClick={() => setLightbox("clase")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition-colors cursor-pointer flex-shrink-0"
            >
              <ZoomIn className="w-3 h-3" />
              <span>Ampliar</span>
            </button>
          </div>

          {/* Frame 16:9 exacto de la clase real animada (3 cámaras + partitura con cursor) */}
          <button
            type="button"
            onClick={() => setLightbox("clase")}
            aria-label="Ampliar muestra animada de clase multicámara con partitura sincronizada"
            className="group relative w-full bg-black aspect-video overflow-hidden cursor-pointer block"
          >
            {/* Poster liviano instantáneo detrás mientras carga el GIF */}
            <img
              src="/images/curso/clase-multicamara.jpg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
            <img
              src="/images/curso/muestra_clase.gif"
              alt="Muestra real animada de una clase grabada a 3 cámaras (pedales, vista aérea y plano general) con partitura sincronizada en pantalla"
              loading="lazy"
              decoding="async"
              className="relative z-10 w-full h-full object-cover object-center"
            />
          </button>

          {/* Pie explicativo claro y escaneable en mobile y desktop */}
          <div className="p-4 sm:p-5 bg-white/[0.02] border-t border-white/10 space-y-3">
            {!compact && (
              <p className="text-xs sm:text-sm text-neutral-200 leading-relaxed">
                Cada ejercicio está filmado a <strong className="text-white">3 cámaras simultáneas</strong>{" "}
                (pies en pedales, vista aérea de manos y plano general) con{" "}
                <strong className="text-white">partitura sincronizada en vivo</strong> para que
                veas exactamente qué golpear en cada tiempo.
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2 text-[11px] sm:text-xs font-semibold text-neutral-100">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10">
                <Video className="w-3.5 h-3.5 text-amber-300" />
                3 cámaras (pies, manos y general)
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.06] border border-white/10">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                Partitura sincronizada en pantalla
              </span>
            </div>
          </div>
        </div>

        {/* DERECHA: PARTITURA PDF REAL DESCARGABLE (AMPLIABLE EN 1 CLIC) */}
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
            onClick={() => setLightbox("partitura")}
            aria-label="Ampliar partitura real del curso"
            className="group relative rounded-xl overflow-hidden bg-white border border-white/20 aspect-[4/3] lg:aspect-[3/4] max-h-[340px] w-full cursor-pointer shadow-xl"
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

      {/* LIGHTBOX FULL-SCREEN RESPONSIVE */}
      {lightbox && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative bg-[#12121a] border-t sm:border border-white/20 rounded-t-3xl sm:rounded-3xl max-w-3xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-white/10 bg-[#12121a] flex items-center justify-between gap-3 flex-shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] font-black uppercase tracking-wider text-amber-300">
                  {lightbox === "clase"
                    ? "Producción real de las clases"
                    : "Material real incluido en el curso"}
                </p>
                <h4 className="text-sm sm:text-base font-bold text-white truncate">
                  {lightbox === "clase"
                    ? "3 cámaras simultáneas + partitura sincronizada en pantalla"
                    : "Ritmos básicos · Introducción a los fills (Paradiddle)"}
                </h4>
              </div>
              <button
                type="button"
                aria-label="Cerrar vista ampliada"
                onClick={() => setLightbox(null)}
                className="p-2 rounded-lg text-neutral-200 hover:text-white hover:bg-white/10 cursor-pointer flex-shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto p-3 sm:p-5 bg-black/40">
              <div className="rounded-xl overflow-hidden bg-black shadow-xl">
                <img
                  src={
                    lightbox === "clase"
                      ? "/images/curso/muestra_clase.gif"
                      : "/images/curso/partitura-muestra.jpg"
                  }
                  alt={
                    lightbox === "clase"
                      ? "Muestra real animada de clase multicámara con partitura sincronizada"
                      : "Partitura real completa: Ritmos básicos e introducción a los fills con paradiddle"
                  }
                  className="w-full h-auto block"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
