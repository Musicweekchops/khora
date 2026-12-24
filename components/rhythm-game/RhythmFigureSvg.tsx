"use client"

import React from "react"
import type { RhythmPattern16 } from "@/lib/rhythmGameData"

interface RhythmFigureSvgProps {
  pattern: RhythmPattern16
  activeStep?: number
  showSubdivisionGuide?: boolean
  compact?: boolean
}

/**
 * Renderiza un compás 4/4 con notación rítmica pedagógica real:
 * - Dibuja silencios de negra (𝄽) cuando un tiempo completo está vacío
 * - Dibuja silencios de corchea (𝄾) cuando el tiempo a tierra está vacío pero suena el '&'
 * - Dibuja barras exactas de corchea, cuartina (doble barra), galopa (♪♬) y galopa inversa (♬♪)
 * - Soporta 1 voz (Caja) o 2 voces (Caja arriba + Bombo abajo) + Sticking R/L
 */
export function RhythmFigureSvg({
  pattern,
  activeStep = -1,
  showSubdivisionGuide = true,
  compact = false,
}: RhythmFigureSvgProps) {
  const hasKick = Boolean(pattern.kick && pattern.kick.some((v) => v > 0))
  const hasSticking = Boolean(pattern.sticking && pattern.sticking.some(Boolean))

  const width = 620
  const height = compact ? 116 : hasSticking ? 150 : 134

  const staffTop = compact ? 36 : 44
  const lineGap = 10
  const lines = [0, 1, 2, 3, 4].map((i) => staffTop + i * lineGap) // 44, 54, 64, 74, 84
  const snareY = staffTop + 15 // 3er espacio
  const kickY = staffTop + 35 // 1er espacio
  const upperBeamY = staffTop - 16
  const lowerBeamY = staffTop + 56

  const leftPad = 68
  const rightPad = 20
  const usableW = width - leftPad - rightPad
  const stepW = usableW / 16

  const getX = (step: number) => leftPad + step * stepW + stepW * 0.45

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-auto block select-none"
      role="img"
      aria-label="Compás rítmico en 4/4"
    >
      {/* 5 líneas suaves del pentagrama */}
      {lines.map((y, i) => (
        <line
          key={i}
          x1={16}
          y1={y}
          x2={width - rightPad + 4}
          y2={y}
          stroke="#D4D0C8"
          strokeWidth={1.1}
        />
      ))}

      {/* Barra inicial + Clave de percusión || + 4/4 */}
      <line
        x1={16}
        y1={lines[0]}
        x2={16}
        y2={lines[4]}
        stroke="#171717"
        strokeWidth={1.8}
      />
      <rect x={24} y={staffTop + 10} width={3.5} height={20} rx={0.8} fill="#171717" />
      <rect x={31} y={staffTop + 10} width={3.5} height={20} rx={0.8} fill="#171717" />

      <text
        x={48}
        y={staffTop + 18}
        textAnchor="middle"
        fontSize={18}
        fontWeight={900}
        fontFamily="ui-serif, Georgia, serif"
        fill="#171717"
      >
        4
      </text>
      <text
        x={48}
        y={staffTop + 38}
        textAnchor="middle"
        fontSize={18}
        fontWeight={900}
        fontFamily="ui-serif, Georgia, serif"
        fill="#171717"
      >
        4
      </text>

      {/* Doble barra final */}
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

      {/* Guías verticales sutiles por cada tiempo (1, 2, 3, 4) */}
      {[0, 1, 2, 3].map((beat) => {
        const x = getX(beat * 4)
        const isBeatActive = activeStep >= beat * 4 && activeStep < beat * 4 + 4
        return (
          <g key={`guide-${beat}`}>
            {beat > 0 && (
              <line
                x1={leftPad + beat * 4 * stepW}
                y1={lines[0] - 4}
                x2={leftPad + beat * 4 * stepW}
                y2={lines[4] + 4}
                stroke="#E7E5E0"
                strokeDasharray="2 3"
                strokeWidth={1}
              />
            )}
            {showSubdivisionGuide && (
              <text
                x={x}
                y={15}
                textAnchor="middle"
                fontSize={10.5}
                fontWeight={900}
                fontFamily="ui-monospace, monospace"
                fill={isBeatActive ? "#7C3AED" : "#A3A3A3"}
              >
                {beat + 1}
              </text>
            )}
          </g>
        )
      })}

      {/* Cursor Playhead sincronizado */}
      {activeStep >= 0 && activeStep < 16 && (
        <g>
          <rect
            x={getX(activeStep) - 11}
            y={18}
            width={22}
            height={height - 26}
            rx={6}
            fill="#7C3AED"
            fillOpacity={0.14}
          />
          <line
            x1={getX(activeStep)}
            y1={18}
            x2={getX(activeStep)}
            y2={height - 10}
            stroke="#7C3AED"
            strokeWidth={2}
          />
        </g>
      )}

      {/* Renderizado tiempo por tiempo (4 pulsos) con figuras, barras y silencios reales */}
      {[0, 1, 2, 3].map((beat) => {
        const base = beat * 4
        const sub = [0, 1, 2, 3].map((i) => (pattern.snare?.[base + i] || 0) > 0)
        const activeLocal = [0, 1, 2, 3].filter((i) => sub[i])
        const kickActiveLocal = hasKick
          ? [0, 1, 2, 3].filter((i) => (pattern.kick?.[base + i] || 0) > 0)
          : []
        const beatCompletelyEmpty =
          activeLocal.length === 0 && kickActiveLocal.length === 0

        // Silencio de negra si todo el tiempo está en silencio
        if (beatCompletelyEmpty) {
          const rx = getX(base)
          const ry = snareY - 2
          return (
            <path
              key={`qrest-${beat}`}
              d={`M ${rx - 2} ${ry - 11} L ${rx + 4} ${ry - 4} L ${rx - 3} ${ry + 2} L ${rx + 4} ${ry + 9} Q ${rx - 4} ${ry + 8} ${rx - 2} ${ry + 14}`}
              fill="none"
              stroke="#525252"
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )
        }

        // Silencio de corchea a tierra si la caja entra recién en el '&' (sub = [false, false, true, false])
        const showEighthRestOnDownbeat =
          !hasKick && !sub[0] && !sub[1] && sub[2]

        // Determinar barras exactas para patrones clásicos de semicorchea:
        // - Cuartina [0,1,2,3]: barra primaria 0..3 + barra secundaria 0..3
        // - Galopa [0,2,3]: barra primaria 0..3 + barra secundaria 2..3
        // - Galopa inversa [0,1,2]: barra primaria 0..2 + barra secundaria 0..1
        // - Par de corcheas [0,2]: barra primaria 0..2
        const firstX = activeLocal.length > 0 ? getX(base + activeLocal[0]) + 4.3 : 0
        const lastX =
          activeLocal.length > 0
            ? getX(base + activeLocal[activeLocal.length - 1]) + 4.3
            : 0

        const isGallop =
          activeLocal.length === 3 && sub[0] && !sub[1] && sub[2] && sub[3]
        const isReverseGallop =
          activeLocal.length === 3 && sub[0] && sub[1] && sub[2] && !sub[3]
        const hasAny16th = sub[1] || sub[3]

        return (
          <g key={`beat-notes-${beat}`}>
            {showEighthRestOnDownbeat && (
              <g>
                <circle cx={getX(base) - 2} cy={snareY - 4} r={2.4} fill="#525252" />
                <path
                  d={`M ${getX(base) - 1} ${snareY - 4} Q ${getX(base) + 4} ${snareY - 6} ${getX(base) + 1} ${snareY + 7}`}
                  fill="none"
                  stroke="#525252"
                  strokeWidth={1.9}
                  strokeLinecap="round"
                />
              </g>
            )}

            {/* Plicas superiores (Caja) */}
            {activeLocal.map((i) => {
              const stepIdx = base + i
              const x = getX(stepIdx)
              return (
                <line
                  key={`s-stem-${stepIdx}`}
                  x1={x + 4.3}
                  y1={snareY}
                  x2={x + 4.3}
                  y2={upperBeamY}
                  stroke="#171717"
                  strokeWidth={1.5}
                />
              )
            })}

            {/* Barra primaria de corcheas */}
            {activeLocal.length >= 2 && (
              <line
                x1={firstX - 0.7}
                y1={upperBeamY}
                x2={lastX + 0.7}
                y2={upperBeamY}
                stroke="#171717"
                strokeWidth={3.8}
              />
            )}

            {/* Barra secundaria exacta (semicorcheas / galopa / galopa inversa) */}
            {isGallop ? (
              <line
                x1={getX(base + 2) + 3.6}
                y1={upperBeamY + 6.2}
                x2={getX(base + 3) + 5.0}
                y2={upperBeamY + 6.2}
                stroke="#171717"
                strokeWidth={3.2}
              />
            ) : isReverseGallop ? (
              <line
                x1={getX(base + 0) + 3.6}
                y1={upperBeamY + 6.2}
                x2={getX(base + 1) + 5.0}
                y2={upperBeamY + 6.2}
                stroke="#171717"
                strokeWidth={3.2}
              />
            ) : (
              activeLocal.length >= 2 &&
              hasAny16th && (
                <line
                  x1={firstX - 0.7}
                  y1={upperBeamY + 6.2}
                  x2={lastX + 0.7}
                  y2={upperBeamY + 6.2}
                  stroke="#171717"
                  strokeWidth={3.2}
                />
              )
            )}

            {/* Corchete individual cuando hay 1 sola nota en contratiempo ('&' o 'e'/'a') */}
            {activeLocal.length === 1 && activeLocal[0] !== 0 && (
              <path
                d={`M ${firstX} ${upperBeamY} Q ${firstX + 9} ${upperBeamY + 4} ${firstX + 7} ${upperBeamY + 13}`}
                fill="none"
                stroke="#171717"
                strokeWidth={2.1}
                strokeLinecap="round"
              />
            )}
            {activeLocal.length === 1 && (activeLocal[0] === 1 || activeLocal[0] === 3) && (
              <path
                d={`M ${firstX} ${upperBeamY + 6} Q ${firstX + 9} ${upperBeamY + 10} ${firstX + 7} ${upperBeamY + 18}`}
                fill="none"
                stroke="#171717"
                strokeWidth={2}
                strokeLinecap="round"
              />
            )}

            {/* Cabezas de nota de Caja */}
            {activeLocal.map((i) => {
              const stepIdx = base + i
              const x = getX(stepIdx)
              const vel = pattern.snare[stepIdx] || 0
              const isGhost = vel === 1
              const isNow = activeStep === stepIdx
              return (
                <g key={`s-head-${stepIdx}`}>
                  <ellipse
                    cx={x}
                    cy={snareY}
                    rx={isGhost ? 4.3 : 5.3}
                    ry={isGhost ? 3.1 : 3.9}
                    transform={`rotate(-18 ${x} ${snareY})`}
                    fill={isNow ? "#7C3AED" : "#171717"}
                  />
                  {isGhost && (
                    <>
                      <text x={x - 8} y={snareY + 3.5} fontSize={10.5} fontWeight={700} fill="#737373">
                        (
                      </text>
                      <text x={x + 5} y={snareY + 3.5} fontSize={10.5} fontWeight={700} fill="#737373">
                        )
                      </text>
                    </>
                  )}
                </g>
              )
            })}

            {/* Voz inferior: Bombo */}
            {kickActiveLocal.map((i) => {
              const stepIdx = base + i
              const x = getX(stepIdx)
              const isNow = activeStep === stepIdx
              return (
                <g key={`k-note-${stepIdx}`}>
                  <line
                    x1={x - 4.3}
                    y1={kickY}
                    x2={x - 4.3}
                    y2={lowerBeamY}
                    stroke="#171717"
                    strokeWidth={1.5}
                  />
                  <ellipse
                    cx={x}
                    cy={kickY}
                    rx={5.3}
                    ry={3.9}
                    transform={`rotate(-18 ${x} ${kickY})`}
                    fill={isNow ? "#0284C7" : "#171717"}
                  />
                </g>
              )
            })}

            {kickActiveLocal.length >= 2 && (
              <line
                x1={getX(base + kickActiveLocal[0]) - 5}
                y1={lowerBeamY}
                x2={getX(base + kickActiveLocal[kickActiveLocal.length - 1]) - 3.6}
                y2={lowerBeamY}
                stroke="#171717"
                strokeWidth={3.6}
              />
            )}
            {kickActiveLocal.length >= 2 &&
              kickActiveLocal.some((i) => i % 2 === 1) && (
                <line
                  x1={getX(base + kickActiveLocal[0]) - 5}
                  y1={lowerBeamY - 5.8}
                  x2={getX(base + kickActiveLocal[kickActiveLocal.length - 1]) - 3.6}
                  y2={lowerBeamY - 5.8}
                  stroke="#171717"
                  strokeWidth={3}
                />
              )}
            {kickActiveLocal.length === 1 && kickActiveLocal[0] !== 0 && (
              <path
                d={`M ${getX(base + kickActiveLocal[0]) - 4.3} ${lowerBeamY} Q ${getX(base + kickActiveLocal[0]) + 5} ${lowerBeamY - 3} ${getX(base + kickActiveLocal[0]) + 3} ${lowerBeamY - 12}`}
                fill="none"
                stroke="#171717"
                strokeWidth={2}
                strokeLinecap="round"
              />
            )}
          </g>
        )
      })}

      {/* Digitación R / L opcional abajo */}
      {hasSticking &&
        Array.from({ length: 16 }).map((_, idx) => {
          const hand = pattern.sticking?.[idx]
          if (!hand) return null
          return (
            <text
              key={`st-${idx}`}
              x={getX(idx)}
              y={height - 8}
              textAnchor="middle"
              fontSize={11.5}
              fontWeight={900}
              fontFamily="ui-monospace, monospace"
              fill={hand === "R" ? "#171717" : "#7C3AED"}
            >
              {hand}
            </text>
          )
        })}
    </svg>
  )
}
