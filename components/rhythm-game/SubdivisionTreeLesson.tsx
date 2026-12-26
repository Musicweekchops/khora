"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { getPulseAudioCtx, playNoteTone, playTicClick } from "@/lib/pulseTourAudio"
import { MusicGlyphSvg, type MusicGlyphKind } from "@/components/rhythm-game/MusicGlyphSvg"
import { ChevronRight, Play, Square, X } from "lucide-react"

interface FigureRow {
  id: string
  fraction: string
  name: string
  glyph: MusicGlyphKind
  countInWhole: number
  beatsPerNote: number
  color: string
  note: string
}

const FIGURES: FigureRow[] = [
  {
    id: "whole",
    fraction: "1 barra entera",
    name: "Redonda",
    glyph: "whole",
    countInWhole: 1,
    beatsPerNote: 4,
    color: "#38bdf8",
    note: "Es la barra de chocolate sin partir. Suena «TAA-AA-AA-AA» (los 4 pasos).",
  },
  {
    id: "half",
    fraction: "En 2 mitades (1/2)",
    name: "Blanca",
    glyph: "half",
    countInWhole: 2,
    beatsPerNote: 2,
    color: "#818cf8",
    note: "La partes en 2 pedazos iguales. Suena «TAA-AA, TAA-AA» (2 pasos c/u).",
  },
  {
    id: "quarter",
    fraction: "En 4 partes (1/4)",
    name: "Negra",
    glyph: "quarter",
    countInWhole: 4,
    beatsPerNote: 1,
    color: "#f59e0b",
    note: "La partes en 4 pedazos: «TA · TA · TA · TA». Por eso 4/4 son 4 negras.",
  },
  {
    id: "eighth",
    fraction: "En 8 partes (1/8)",
    name: "Corchea",
    glyph: "eighth_pair",
    countInWhole: 8,
    beatsPerNote: 0.5,
    color: "#10b981",
    note: "Cada negra se parte en 2: «TI-TI» en cada paso (8 en total).",
  },
  {
    id: "sixteenth",
    fraction: "En 16 partes (1/16)",
    name: "Semicorchea",
    glyph: "sixteenth_quad",
    countInWhole: 16,
    beatsPerNote: 0.25,
    color: "#f472b6",
    note: "4 golpecitos por paso: «TI-KI-TI-KI» (como un tren rápido).",
  },
  {
    id: "thirtysecond",
    fraction: "En 32 partes (1/32)",
    name: "Fusa",
    glyph: "thirtysecond",
    countInWhole: 32,
    beatsPerNote: 0.125,
    color: "#c084fc",
    note: "8 golpecitos por paso: la barra partida en trocitos bien chiquitos.",
  },
]

interface SubdivisionTreeLessonProps {
  onClose: () => void
  onStartLevelZero?: () => void
}

export function SubdivisionTreeLesson({ onClose, onStartLevelZero }: SubdivisionTreeLessonProps) {
  const [playingId, setPlayingId] = useState<string | null>(null)
  const [activeBlock, setActiveBlock] = useState<number>(-1)
  const timersRef = useRef<number[]>([])

  const stopPlayback = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
    setPlayingId(null)
    setActiveBlock(-1)
  }, [])

  useEffect(() => () => stopPlayback(), [stopPlayback])

  const playRow = (fig: FigureRow) => {
    if (playingId === fig.id) {
      stopPlayback()
      return
    }
    stopPlayback()
    getPulseAudioCtx()
    setPlayingId(fig.id)

    // 1 whole bar at 60 BPM = 4.0 seconds (1 beat = 1000ms) -> crystal clear!
    const totalMs = 4000
    const stepMs = totalMs / fig.countInWhole

    // Soft reference pulse (Tic on beats 1, 2, 3, 4)
    for (let b = 0; b < 4; b++) {
      const id = window.setTimeout(() => {
        playTicClick(b === 0)
      }, b * 1000)
      timersRef.current.push(id)
    }

    // Play every subdivided block from left to right
    for (let i = 0; i < fig.countInWhole; i++) {
      const id = window.setTimeout(() => {
        setActiveBlock(i)
        const durSec = Math.min(2.2, Math.max(0.08, (stepMs / 1000) * 0.8))
        playNoteTone(durSec, i === 0 || (fig.countInWhole >= 4 && i % (fig.countInWhole / 4) === 0), true)
      }, i * stepMs)
      timersRef.current.push(id)
    }

    const endId = window.setTimeout(() => {
      stopPlayback()
    }, totalMs + 180)
    timersRef.current.push(endId)
  }

  return (
    <div className="max-w-4xl mx-auto rounded-3xl overflow-hidden border border-neutral-800 bg-neutral-950 text-white shadow-2xl">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
        <div>
          <span className="text-[10px] font-black uppercase tracking-widest text-amber-400">
            Fundamento · Antes de tocar
          </span>
          <h2 className="text-lg sm:text-xl font-black tracking-tight mt-0.5">
            Imagina una barra de chocolate que partes a la mitad
          </h2>
          <p className="text-xs text-neutral-400 mt-0.5">
            Todas duran lo mismo en total (4 pasos). Toca cualquier fila para <strong>verla y escucharla</strong> — y repite la palabra en voz alta.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopPlayback()
            onClose()
          }}
          className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer shrink-0"
          aria-label="Cerrar"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Beat reference ruler (1 - 2 - 3 - 4) */}
      <div className="px-5 pt-4">
        <div className="sm:pl-[210px] grid grid-cols-4 gap-1 text-[10px] font-black text-neutral-500 uppercase tracking-widest pb-1.5">
          <span>Pulso 1</span>
          <span>Pulso 2</span>
          <span>Pulso 3</span>
          <span>Pulso 4</span>
        </div>
      </div>

      {/* Interactive fraction pyramid */}
      <div className="px-5 pb-5 space-y-2.5">
        {FIGURES.map((fig) => {
          const isPlaying = playingId === fig.id
          return (
            <button
              key={fig.id}
              type="button"
              onClick={() => playRow(fig)}
              className={`w-full text-left rounded-2xl border p-3 transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center gap-3 ${
                isPlaying
                  ? "bg-white/10 border-amber-400/70"
                  : "bg-white/[0.03] border-white/10 hover:bg-white/[0.07]"
              }`}
            >
              {/* Left label column */}
              <div className="sm:w-[198px] shrink-0 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0 border"
                    style={{
                      backgroundColor: `${fig.color}22`,
                      borderColor: `${fig.color}66`,
                      color: fig.color,
                    }}
                  >
                    <MusicGlyphSvg kind={fig.glyph} className="w-8 h-8" color={fig.color} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-black text-white truncate">{fig.name}</p>
                    <p className="text-[10px] font-bold text-neutral-400 truncate">{fig.fraction}</p>
                  </div>
                </div>
                <span className="w-7 h-7 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  {isPlaying ? (
                    <Square className="w-3 h-3 fill-current text-amber-300" />
                  ) : (
                    <Play className="w-3 h-3 fill-current text-white" />
                  )}
                </span>
              </div>

              {/* Right proportional voxel bar */}
              <div className="flex-1 space-y-1.5">
                <div
                  className="grid h-9 gap-[2px]"
                  style={{ gridTemplateColumns: `repeat(${fig.countInWhole}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: fig.countInWhole }).map((_, idx) => {
                    const lit = isPlaying && activeBlock === idx
                    const isDownbeat =
                      fig.countInWhole >= 4 && idx % (fig.countInWhole / 4) === 0
                    return (
                      <div
                        key={idx}
                        className="rounded-[4px] transition-all duration-75 border"
                        style={{
                          backgroundColor: lit
                            ? fig.color
                            : isDownbeat
                              ? `${fig.color}48`
                              : `${fig.color}22`,
                          borderColor: lit ? "#ffffff" : `${fig.color}55`,
                          transform: lit ? "scaleY(1.08)" : "scaleY(1)",
                        }}
                      />
                    )
                  })}
                </div>
                <p className="text-[10px] text-neutral-400 font-medium">{fig.note}</p>
              </div>
            </button>
          )
        })}
      </div>

      {/* Bottom takeaway + CTA */}
      <div className="px-5 py-4 border-t border-white/10 bg-black/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="text-xs text-neutral-300">
          <strong className="text-amber-300">Truco clave:</strong> cada fila parte la anterior exactamente <strong>a la mitad</strong> (`1 → 2 → 4 → 8 → 16 → 32`).
        </p>
        {onStartLevelZero && (
          <button
            type="button"
            onClick={() => {
              stopPlayback()
              onStartLevelZero()
            }}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-xs uppercase tracking-wider cursor-pointer shrink-0"
          >
            Entendido · Ir al Nivel 1.0 <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  )
}
