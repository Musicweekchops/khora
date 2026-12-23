"use client"

import React, { useState } from "react"
import { FileText, ZoomIn, X, Monitor, ChevronDown } from "lucide-react"

interface LmsAnimatedShowcaseProps {
  compact?: boolean
}

export default function LmsAnimatedShowcase({ compact = false }: LmsAnimatedShowcaseProps) {
  const [lightbox, setLightbox] = useState<"plataforma" | "partitura" | null>(null)

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* IZQUIERDA: CAPTURA REAL DE LA PLATAFORMA KHORA POR DENTRO */}
        <div className="lg:col-span-8 rounded-2xl sm:rounded-3xl border border-white/15 bg-[#12121a] shadow-2xl shadow-black/60 overflow-hidden flex flex-col">
          {/* Barra superior tipo navegador */}
          <div className="px-3.5 sm:px-4 py-2.5 border-b border-white/10 bg-white/[0.04] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <div className="hidden sm:flex items-center gap-1.5 flex-shrink-0">
                <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
                <span className="w-2.5 h-2.5 rounded-full bg-white/20" />
              </div>
              <span className="inline-flex items-center gap-1.5 text-[11px] sm:text-xs font-semibold text-neutral-200 truncate">
                <Monitor className="w-3.5 h-3.5 text-amber-300 flex-shrink-0" />
                <span className="truncate">Así se ve tu plataforma por dentro</span>
              </span>
            </div>

            <button
              type="button"
              onClick={() => setLightbox("plataforma")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-bold text-white transition-colors cursor-pointer flex-shrink-0"
            >
              <ZoomIn className="w-3 h-3" />
              <span>Ampliar</span>
            </button>
          </div>

          {/* Viewport responsive:
              - En mobile (< sm): altura fija sin atrapar el scroll del dedo + botón claro para abrir completa
              - En tablet/desktop (sm+): scrollable dentro del marco para recorrer las 5 etapas reales */}
          <div className="relative bg-[#f7f7fa] flex-1">
            <div
              className={`${
                compact ? "h-[280px] sm:h-[360px]" : "h-[310px] sm:h-[450px]"
              } overflow-hidden sm:overflow-y-auto overscroll-contain`}
            >
              <img
                src="/images/curso/khora-plataforma-real.jpg"
                alt="Captura real de la plataforma Khora por dentro: portada del curso, avance guardado y las 5 etapas"
                loading="lazy"
                className="w-full h-auto block"
              />
            </div>

            {/* Gradiente inferior + CTA táctil en mobile / pista de scroll en desktop */}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#09090d]/90 via-[#09090d]/45 to-transparent flex items-end justify-center pb-3 px-3">
              <button
                type="button"
                onClick={() => setLightbox("plataforma")}
                className="pointer-events-auto sm:hidden inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-neutral-950 text-xs font-black shadow-xl cursor-pointer"
              >
                <ZoomIn className="w-3.5 h-3.5" />
                Explorar plataforma completa
              </button>
              <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/75 backdrop-blur-md border border-white/15 text-[11px] font-semibold text-neutral-100">
                <ChevronDown className="w-3.5 h-3.5 text-amber-300" />
                Desliza aquí para recorrer las 5 etapas
              </span>
            </div>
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

      {/* LIGHTBOX FULL-SCREEN RESPONSIVE (PLATAFORMA REAL O PARTITURA PDF REAL) */}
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
                  {lightbox === "plataforma"
                    ? "Captura real de Khora"
                    : "Material real incluido en el curso"}
                </p>
                <h4 className="text-sm sm:text-base font-bold text-white truncate">
                  {lightbox === "plataforma"
                    ? "Tu plataforma de clases paso a paso"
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
              <div className="rounded-xl overflow-hidden bg-white shadow-xl">
                <img
                  src={
                    lightbox === "plataforma"
                      ? "/images/curso/khora-plataforma-real.jpg"
                      : "/images/curso/partitura-muestra.jpg"
                  }
                  alt={
                    lightbox === "plataforma"
                      ? "Captura real completa de la plataforma Khora por dentro"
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
