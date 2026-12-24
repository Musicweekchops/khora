"use client"

import React from "react"
import type { RhythmPattern16 } from "@/lib/rhythmGameData"
import { renderUnifiedDrumBeatSvg } from "@/components/rhythm-game/ContinuousStaffRibbon"

interface RhythmFigureSvgProps {
  pattern: RhythmPattern16
  activeStep?: number
  compact?: boolean
}

/**
 * Renderiza 1 compás 4/4 con la misma notación de plica unificada hacia arriba
 * (para resúmenes del Duelo de Eco y tarjetas de estudio).
 */
export function RhythmFigureSvg({
  pattern,
  activeStep = -1,
  compact = false,
}: RhythmFigureSvgProps) {
  const width = 600
  const height = compact ? 98 : 112
  const staffTop = compact ? 30 : 36
  const upperBeamY = compact ? 12 : 16
  const lines = [0, 1, 2, 3, 4].map((i) => staffTop + i * 10)

  const leftPad = 66
  const rightPad = 20
  const stepW = (width - leftPad - rightPad) / 16
  const getStepX = (s: number) => leftPad + s * stepW + stepW * 0.45

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Compás de batería en 4/4"
    >
      {lines.map((y, i) => (
        <line
          key={i}
          x1={14}
          y1={y}
          x2={width - rightPad + 4}
          y2={y}
          stroke="#cfc8b8"
          strokeWidth={1.15}
        />
      ))}

      <line x1={14} y1={lines[0]} x2={14} y2={lines[4]} stroke="#171717" strokeWidth={1.8} />
      <rect x={22} y={staffTop + 10} width={3.4} height={20} fill="#171717" />
      <rect x={29} y={staffTop + 10} width={3.4} height={20} fill="#171717" />
      <text x={46} y={staffTop + 18} textAnchor="middle" fontSize={18} fontWeight={900} fill="#171717">
        4
      </text>
      <text x={46} y={staffTop + 38} textAnchor="middle" fontSize={18} fontWeight={900} fill="#171717">
        4
      </text>

      {[0, 1, 2, 3].map((beat) =>
        renderUnifiedDrumBeatSvg({
          bar: pattern,
          beat,
          getStepX,
          staffTop,
          upperBeamY,
          highlightStepInBar: activeStep,
          keyPrefix: "single",
        })
      )}

      <line
        x1={width - rightPad}
        y1={lines[0]}
        x2={width - rightPad}
        y2={lines[4]}
        stroke="#262626"
        strokeWidth={1.2}
      />
      <line
        x1={width - rightPad + 4}
        y1={lines[0]}
        x2={width - rightPad + 4}
        y2={lines[4]}
        stroke="#171717"
        strokeWidth={3}
      />
    </svg>
  )
}
