"use client"

import React from "react"
import type { DrumExercise, DrumPiece } from "@/lib/drumAudioEngine"

interface DrumStaffNotationProps {
  exercise: DrumExercise
  activeStep: number
  countInBeat?: number
  mutedPieces?: Set<DrumPiece>
  editingBar?: 0 | 1
  onSelectBar?: (bar: 0 | 1) => void
}

const STAFF_TOP = 54
const LINE_GAP = 12
const STAFF_LINES = [0, 1, 2, 3, 4].map((i) => STAFF_TOP + i * LINE_GAP) // 54, 66, 78, 90, 102

const UPPER_PIECES: DrumPiece[] = [
  "crash",
  "hihat_open",
  "hihat_closed",
  "ride",
  "tom1",
  "tom2",
  "snare",
  "floor",
]

const PIECE_Y: Record<DrumPiece, number> = {
  crash: STAFF_TOP - 12, // 42 (línea adicional superior)
  hihat_open: STAFF_TOP - 6, // 48 (espacio sobre línea 5)
  hihat_closed: STAFF_TOP - 6, // 48
  ride: STAFF_TOP, // 54 (línea 5)
  tom1: STAFF_TOP + 6, // 60 (espacio 4)
  tom2: STAFF_TOP + 12, // 66 (línea 4)
  snare: STAFF_TOP + 18, // 72 (espacio 3)
  floor: STAFF_TOP + 30, // 84 (espacio 2)
  kick: STAFF_TOP + 42, // 96 (espacio 1)
}

const IS_CYMBAL: Record<DrumPiece, boolean> = {
  crash: true,
  hihat_open: true,
  hihat_closed: true,
  ride: true,
  tom1: false,
  tom2: false,
  snare: false,
  floor: false,
  kick: false,
}

export function DrumStaffNotation({
  exercise,
  activeStep,
  countInBeat = 0,
  mutedPieces = new Set(),
  editingBar = 0,
  onSelectBar,
}: DrumStaffNotationProps) {
  const totalSteps = exercise.totalSteps === 32 ? 32 : 16
  const totalBars = totalSteps === 32 ? 2 : 1

  const leftPad = 82
  const rightPad = 24
  const barGap = 24
  const stepWidth = totalBars === 2 ? 27 : 44
  const barWidth = stepWidth * 16
  const svgWidth =
    leftPad + barWidth * totalBars + (totalBars === 2 ? barGap : 0) + rightPad
  const svgHeight = 162

  const getStepX = (stepIdx: number) => {
    const barIdx = Math.floor(stepIdx / 16)
    const inBar = stepIdx % 16
    return leftPad + barIdx * (barWidth + barGap) + inBar * stepWidth + stepWidth * 0.5
  }

  const steps = exercise.steps || {}
  const sticking = exercise.sticking || []

  const upperBeamY = 22
  const lowerBeamY = 128

  const totalBeats = totalSteps / 4

  return (
    <div className="relative w-full overflow-x-auto bg-[#FCFBF8] border-b border-neutral-200/80 select-none">
      {/* Banner flotante de Cuenta Previa (Count-In) */}
      {countInBeat > 0 && (
        <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/80 backdrop-blur-[2px]">
          <div className="flex items-center gap-4 px-6 py-3 rounded-2xl bg-neutral-950 text-white shadow-xl">
            <span className="text-xs font-bold uppercase tracking-widest text-violet-300">
              Cuenta previa
            </span>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  className={`w-8 h-8 rounded-lg flex items-center justify-center text-sm font-black transition-all ${
                    countInBeat === n
                      ? "bg-violet-500 text-white scale-110 shadow-md"
                      : n < countInBeat
                        ? "bg-neutral-800 text-neutral-400"
                        : "bg-neutral-900 text-neutral-600"
                  }`}
                >
                  {n}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="px-4 sm:px-6 pt-3 pb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-black uppercase tracking-widest text-neutral-400">
            Partitura en vivo
          </span>
          {totalBars === 2 && (
            <div className="inline-flex items-center rounded-lg bg-neutral-200/70 p-0.5 text-[11px] font-bold">
              {([0, 1] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => onSelectBar?.(b)}
                  className={`px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                    editingBar === b
                      ? "bg-white text-neutral-900 shadow-xs"
                      : "text-neutral-500 hover:text-neutral-800"
                  }`}
                >
                  Compás {b + 1}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="text-[11px] font-medium text-neutral-400 hidden sm:inline">
          Notación estándar de batería · 4/4
        </span>
      </div>

      <div className="px-2 sm:px-4 pb-3 min-w-[680px]">
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="w-full h-auto block"
          role="img"
          aria-label={`Partitura de batería: ${exercise.title || "Ejercicio actual"}`}
        >
          {/* Resaltado suave del compás en edición cuando hay 2 compases */}
          {totalBars === 2 && (
            <rect
              x={leftPad - 8 + editingBar * (barWidth + barGap)}
              y={10}
              width={barWidth + 12}
              height={svgHeight - 16}
              rx={10}
              fill="#7C3AED"
              fillOpacity={0.04}
              className="cursor-pointer"
              onClick={() => onSelectBar?.(editingBar)}
            />
          )}

          {/* Área clickeable del compás inactivo para cambiar rápido */}
          {totalBars === 2 && (
            <rect
              x={leftPad - 8 + (editingBar === 0 ? 1 : 0) * (barWidth + barGap)}
              y={10}
              width={barWidth + 12}
              height={svgHeight - 16}
              rx={10}
              fill="transparent"
              className="cursor-pointer"
              onClick={() => onSelectBar?.(editingBar === 0 ? 1 : 0)}
            />
          )}

          {/* 5 líneas del pentagrama */}
          {STAFF_LINES.map((y, idx) => (
            <line
              key={idx}
              x1={18}
              y1={y}
              x2={svgWidth - rightPad + 6}
              y2={y}
              stroke="#C9C5BC"
              strokeWidth={1.15}
            />
          ))}

          {/* Barra inicial */}
          <line
            x1={18}
            y1={STAFF_LINES[0]}
            x2={18}
            y2={STAFF_LINES[4]}
            stroke="#262626"
            strokeWidth={1.8}
          />

          {/* Clave de percusión (||) */}
          <rect x={28} y={STAFF_TOP + 12} width={4} height={24} rx={0.8} fill="#171717" />
          <rect x={36} y={STAFF_TOP + 12} width={4} height={24} rx={0.8} fill="#171717" />

          {/* Cifra de compás 4/4 */}
          <text
            x={55}
            y={STAFF_TOP + 21}
            textAnchor="middle"
            fontSize={22}
            fontWeight={900}
            fontFamily="ui-serif, Georgia, serif"
            fill="#171717"
          >
            4
          </text>
          <text
            x={55}
            y={STAFF_TOP + 45}
            textAnchor="middle"
            fontSize={22}
            fontWeight={900}
            fontFamily="ui-serif, Georgia, serif"
            fill="#171717"
          >
            4
          </text>

          {/* Línea divisoria entre compás 1 y compás 2 */}
          {totalBars === 2 && (
            <line
              x1={leftPad + barWidth + barGap * 0.5}
              y1={STAFF_LINES[0]}
              x2={leftPad + barWidth + barGap * 0.5}
              y2={STAFF_LINES[4]}
              stroke="#262626"
              strokeWidth={1.6}
            />
          )}

          {/* Doble barra final (repetición visual limpia) */}
          <line
            x1={svgWidth - rightPad}
            y1={STAFF_LINES[0]}
            x2={svgWidth - rightPad}
            y2={STAFF_LINES[4]}
            stroke="#262626"
            strokeWidth={1.2}
          />
          <line
            x1={svgWidth - rightPad + 5}
            y1={STAFF_LINES[0]}
            x2={svgWidth - rightPad + 5}
            y2={STAFF_LINES[4]}
            stroke="#171717"
            strokeWidth={3.2}
          />

          {/* Cursor vertical sincronizado en vivo (Playhead) */}
          {activeStep >= 0 && activeStep < totalSteps && (
            <g>
              <rect
                x={getStepX(activeStep) - 10}
                y={12}
                width={20}
                height={138}
                rx={6}
                fill="#7C3AED"
                fillOpacity={0.14}
              />
              <line
                x1={getStepX(activeStep)}
                y1={12}
                x2={getStepX(activeStep)}
                y2={150}
                stroke="#7C3AED"
                strokeWidth={2}
                strokeLinecap="round"
              />
              <circle cx={getStepX(activeStep)} cy={12} r={3.5} fill="#7C3AED" />
            </g>
          )}

          {/* Etiquetas de tiempo (1, 2, 3, 4) sobre cada pulso */}
          {Array.from({ length: totalBeats }).map((_, beatIdx) => {
            const stepIdx = beatIdx * 4
            const beatNumber = (beatIdx % 4) + 1
            const isBeatActive =
              activeStep >= stepIdx && activeStep < stepIdx + 4
            return (
              <text
                key={`beat-lbl-${beatIdx}`}
                x={getStepX(stepIdx)}
                y={13}
                textAnchor="middle"
                fontSize={10}
                fontWeight={isBeatActive ? 900 : 700}
                fontFamily="ui-monospace, monospace"
                fill={isBeatActive ? "#7C3AED" : "#A3A3A3"}
              >
                {beatNumber}
              </text>
            )
          })}

          {/* Plicas y barras de unión (Beams) por cada tiempo */}
          {Array.from({ length: totalBeats }).map((_, beatIdx) => {
            const base = beatIdx * 4
            const beatIndices = [base, base + 1, base + 2, base + 3]

            // Voz superior (manos: platos, toms, caja)
            const upperActive = beatIndices
              .map((idx) => {
                const activePieces = UPPER_PIECES.filter(
                  (p) => (steps[p]?.[idx] || 0) > 0
                )
                if (activePieces.length === 0) return null
                const lowestY = Math.max(...activePieces.map((p) => PIECE_Y[p]))
                const allMuted = activePieces.every((p) => mutedPieces.has(p))
                return { idx, x: getStepX(idx), lowestY, allMuted }
              })
              .filter(Boolean) as Array<{
              idx: number
              x: number
              lowestY: number
              allMuted: boolean
            }>

            // Voz inferior (bombo)
            const kickActive = beatIndices
              .filter((idx) => (steps.kick?.[idx] || 0) > 0)
              .map((idx) => ({ idx, x: getStepX(idx) }))

            const upperHas16th = upperActive.some((n) => n.idx % 2 === 1)
            const kickHas16th = kickActive.some((n) => n.idx % 2 === 1)
            const kickMuted = mutedPieces.has("kick")

            return (
              <g key={`beams-${beatIdx}`}>
                {/* Plicas superiores */}
                {upperActive.map((n) => (
                  <line
                    key={`ustem-${n.idx}`}
                    x1={n.x + 4.4}
                    y1={n.lowestY}
                    x2={n.x + 4.4}
                    y2={upperBeamY}
                    stroke="#171717"
                    strokeWidth={1.45}
                    opacity={n.allMuted ? 0.25 : 1}
                  />
                ))}

                {/* Barra principal (corcheas) de voz superior */}
                {upperActive.length >= 2 && (
                  <line
                    x1={upperActive[0].x + 3.7}
                    y1={upperBeamY}
                    x2={upperActive[upperActive.length - 1].x + 5.1}
                    y2={upperBeamY}
                    stroke="#171717"
                    strokeWidth={4}
                  />
                )}

                {/* Barra secundaria (semicorcheas) de voz superior */}
                {upperActive.length >= 2 && upperHas16th && (
                  <line
                    x1={upperActive[0].x + 3.7}
                    y1={upperBeamY + 6.5}
                    x2={upperActive[upperActive.length - 1].x + 5.1}
                    y2={upperBeamY + 6.5}
                    stroke="#171717"
                    strokeWidth={3.2}
                  />
                )}

                {/* Corchete simple si hay 1 sola nota fuera del pulso */}
                {upperActive.length === 1 && upperActive[0].idx % 4 !== 0 && (
                  <path
                    d={`M ${upperActive[0].x + 4.4} ${upperBeamY} Q ${upperActive[0].x + 13} ${upperBeamY + 4} ${upperActive[0].x + 11} ${upperBeamY + 13}`}
                    fill="none"
                    stroke="#171717"
                    strokeWidth={2}
                    strokeLinecap="round"
                  />
                )}

                {/* Plicas inferiores (Bombo) */}
                {kickActive.map((n) => (
                  <line
                    key={`kstem-${n.idx}`}
                    x1={n.x - 4.4}
                    y1={PIECE_Y.kick}
                    x2={n.x - 4.4}
                    y2={lowerBeamY}
                    stroke="#171717"
                    strokeWidth={1.45}
                    opacity={kickMuted ? 0.25 : 1}
                  />
                ))}

                {/* Barras de unión del Bombo */}
                {kickActive.length >= 2 && (
                  <line
                    x1={kickActive[0].x - 5.1}
                    y1={lowerBeamY}
                    x2={kickActive[kickActive.length - 1].x - 3.7}
                    y2={lowerBeamY}
                    stroke="#171717"
                    strokeWidth={3.8}
                    opacity={kickMuted ? 0.25 : 1}
                  />
                )}
                {kickActive.length >= 2 && kickHas16th && (
                  <line
                    x1={kickActive[0].x - 5.1}
                    y1={lowerBeamY - 6}
                    x2={kickActive[kickActive.length - 1].x - 3.7}
                    y2={lowerBeamY - 6}
                    stroke="#171717"
                    strokeWidth={3}
                    opacity={kickMuted ? 0.25 : 1}
                  />
                )}
              </g>
            )
          })}

          {/* Cabezas de nota (× y ●), líneas adicionales, ghost notes y acentos */}
          {Array.from({ length: totalSteps }).map((_, stepIdx) => {
            const x = getStepX(stepIdx)
            const isNow = activeStep === stepIdx
            const allPieces: DrumPiece[] = [...UPPER_PIECES, "kick"]

            return (
              <g key={`step-notes-${stepIdx}`}>
                {allPieces.map((piece) => {
                  const vel = steps[piece]?.[stepIdx] || 0
                  if (vel <= 0) return null
                  const y = PIECE_Y[piece]
                  const isMuted = mutedPieces.has(piece)
                  const color = isNow ? "#7C3AED" : "#171717"
                  const opacity = isMuted ? 0.25 : 1

                  if (IS_CYMBAL[piece]) {
                    return (
                      <g key={`${piece}-${stepIdx}`} opacity={opacity}>
                        {/* Línea adicional para Crash */}
                        {piece === "crash" && (
                          <line
                            x1={x - 9}
                            y1={y}
                            x2={x + 9}
                            y2={y}
                            stroke="#8A867E"
                            strokeWidth={1.3}
                          />
                        )}
                        {/* Nota en cruz (×) */}
                        <line
                          x1={x - 4.5}
                          y1={y - 4.2}
                          x2={x + 4.5}
                          y2={y + 4.2}
                          stroke={color}
                          strokeWidth={1.9}
                          strokeLinecap="round"
                        />
                        <line
                          x1={x + 4.5}
                          y1={y - 4.2}
                          x2={x - 4.5}
                          y2={y + 4.2}
                          stroke={color}
                          strokeWidth={1.9}
                          strokeLinecap="round"
                        />
                        {piece === "hihat_open" && (
                          <circle
                            cx={x}
                            cy={y - 10}
                            r={2.8}
                            fill="none"
                            stroke={color}
                            strokeWidth={1.3}
                          />
                        )}
                      </g>
                    )
                  }

                  // Nota ovalada inclinada (●) para tambores
                  const isGhost = vel === 1
                  return (
                    <g key={`${piece}-${stepIdx}`} opacity={opacity}>
                      <ellipse
                        cx={x}
                        cy={y}
                        rx={isGhost ? 4.4 : 5.4}
                        ry={isGhost ? 3.2 : 4.0}
                        transform={`rotate(-18 ${x} ${y})`}
                        fill={color}
                      />
                      {/* Paréntesis estándar para ghost notes / golpes suaves */}
                      {isGhost && (
                        <>
                          <text
                            x={x - 8}
                            y={y + 3.5}
                            fontSize={11}
                            fontWeight={700}
                            fill="#737373"
                          >
                            (
                          </text>
                          <text
                            x={x + 5.2}
                            y={y + 3.5}
                            fontSize={11}
                            fontWeight={700}
                            fill="#737373"
                          >
                            )
                          </text>
                        </>
                      )}
                    </g>
                  )
                })}

                {/* Digitación R / L debajo del pentagrama */}
                {sticking[stepIdx] && (
                  <text
                    x={x}
                    y={150}
                    textAnchor="middle"
                    fontSize={11.5}
                    fontWeight={900}
                    fontFamily="ui-monospace, monospace"
                    fill={
                      isNow
                        ? "#7C3AED"
                        : sticking[stepIdx] === "R"
                          ? "#171717"
                          : "#6D28D9"
                    }
                  >
                    {sticking[stepIdx]}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    </div>
  )
}
