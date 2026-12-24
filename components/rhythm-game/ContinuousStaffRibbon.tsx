"use client"

import React from "react"
import type { RhythmPattern16 } from "@/lib/rhythmGameData"

export interface MultiBarPattern extends RhythmPattern16 {
  tom?: number[] // 16 pasos opcionales para 3er carril Guitar Hero (Tom/Plato en 4to espacio)
}

interface ContinuousStaffRibbonProps {
  bars: MultiBarPattern[]
  /**
   * Tiempo musical actual en "pasos de semicorchea continuos" desde el inicio del Compás 1:
   * - Durante la cuenta previa (4 negras = 16 semicorcheas): va de -16 a 0
   * - Durante la canción (ej. 4 compases = 64 semicorcheas): va de 0 a 64
   * - Cuando está en modo lectura previa ("ready"), pasar `null` para ver todos los compases completos
   */
  continuousStepFloat: number | null
  isPlaying: boolean
}

const SUB_SYLLABLES = ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a", "4", "e", "&", "a"]

/**
 * Dibuja un tiempo (4 semicorcheas) con notación de batería de plica unificada hacia arriba
 * (idéntica a las partituras reales de las clases en video de Arnaldo):
 * - Cero saltos ni cambios bruscos: todos los compases viven en un solo pentagrama continuo.
 * - Silencios exactos: negra (𝄽), corchea a tierra (𝄾), semicorchea a tierra (𝄿), puntillo (♩. ♬).
 * - Barras exactas: par de corcheas (♫), cuartina (♬♬), galopa (♪♬), galopa inversa (♬♪) y síncopa (1 e a).
 */
export function renderUnifiedDrumBeatSvg({
  bar,
  beat,
  getStepX,
  staffTop,
  upperBeamY,
  highlightStepInBar = -1,
  keyPrefix,
}: {
  bar: MultiBarPattern
  beat: number
  getStepX: (stepInBar: number) => number
  staffTop: number
  upperBeamY: number
  highlightStepInBar?: number
  keyPrefix: string
}) {
  const base = beat * 4
  const tomY = staffTop + 5 // 4to espacio (verde / tom)
  const snareY = staffTop + 15 // 3er espacio (ámbar-rojo / caja)
  const kickY = staffTop + 35 // 1er espacio (azul / bombo)

  const subInfo = [0, 1, 2, 3].map((i) => {
    const s = base + i
    const hasTom = (bar.tom?.[s] || 0) > 0
    const hasSnare = (bar.snare?.[s] || 0) > 0
    const hasKick = (bar.kick?.[s] || 0) > 0
    const isTnt = Boolean(bar.tntRests?.includes(s))
    const active = hasTom || hasSnare || hasKick
    const lowestY = hasKick ? kickY : hasSnare ? snareY : tomY
    return { i, s, hasTom, hasSnare, hasKick, isTnt, active, lowestY }
  })

  const activeSubs = subInfo.filter((x) => x.active)
  const mask =
    (subInfo[0].active ? 8 : 0) |
    (subInfo[1].active ? 4 : 0) |
    (subInfo[2].active ? 2 : 0) |
    (subInfo[3].active ? 1 : 0)

  // Tiempo completo en silencio -> Silencio de Negra (𝄽)
  if (mask === 0) {
    const rx = getStepX(base)
    const ry = snareY - 1
    const hasTntOnBeat = subInfo.some((x) => x.isTnt)
    return (
      <g key={`${keyPrefix}-rest-${beat}`}>
        {hasTntOnBeat && (
          <rect
            x={rx - 11}
            y={staffTop - 2}
            width={22}
            height={44}
            rx={4}
            fill="#ef4444"
            fillOpacity={0.14}
            stroke="#dc2626"
            strokeWidth={1}
            strokeDasharray="2 2"
          />
        )}
        <path
          d={`M ${rx - 2} ${ry - 11} L ${rx + 4} ${ry - 4} L ${rx - 3} ${ry + 2} L ${rx + 4} ${ry + 9} Q ${rx - 4} ${ry + 8} ${rx - 2} ${ry + 14}`}
          fill="none"
          stroke={hasTntOnBeat ? "#dc2626" : "#404040"}
          strokeWidth={2.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {hasTntOnBeat && (
          <text
            x={rx}
            y={staffTop + 57}
            textAnchor="middle"
            fontSize={9.5}
            fontWeight={900}
            fontFamily="ui-monospace, monospace"
            fill="#dc2626"
          >
            TNT
          </text>
        )}
      </g>
    )
  }

  const firstX = getStepX(activeSubs[0].s) + 4.4
  const lastX = getStepX(activeSubs[activeSubs.length - 1].s) + 4.4

  // Silencio a tierra cuando el golpe entra después del pulso
  const needsEighthRestAt0 = !subInfo[0].active && !subInfo[1].active && subInfo[2].active
  const needsSixteenthRestAt0 = !subInfo[0].active && subInfo[1].active
  const needsDottedEighthAt0 = mask === 0b1001 // 1 . . a

  return (
    <g key={`${keyPrefix}-beat-${beat}`}>
      {/* Silencio de corchea a tierra (𝄾) */}
      {needsEighthRestAt0 && (
        <g>
          <circle cx={getStepX(base) - 2} cy={snareY - 4} r={2.4} fill="#404040" />
          <path
            d={`M ${getStepX(base) - 1} ${snareY - 4} Q ${getStepX(base) + 4} ${snareY - 6} ${getStepX(base) + 1} ${snareY + 7}`}
            fill="none"
            stroke="#404040"
            strokeWidth={2}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Silencio de semicorchea a tierra (𝄿) */}
      {needsSixteenthRestAt0 && (
        <g>
          <circle cx={getStepX(base) - 1.5} cy={snareY - 6} r={2.1} fill="#404040" />
          <circle cx={getStepX(base) - 2.5} cy={snareY} r={2.1} fill="#404040" />
          <path
            d={`M ${getStepX(base) + 2} ${snareY - 7} L ${getStepX(base) - 1} ${snareY + 9}`}
            stroke="#404040"
            strokeWidth={1.8}
            strokeLinecap="round"
          />
        </g>
      )}

      {/* Plicas verticales unificadas hacia arriba */}
      {activeSubs.map((item) => {
        const x = getStepX(item.s)
        return (
          <line
            key={`stem-${item.s}`}
            x1={x + 4.4}
            y1={item.lowestY}
            x2={x + 4.4}
            y2={upperBeamY}
            stroke="#171717"
            strokeWidth={1.55}
          />
        )
      })}

      {/* Barra primaria (une todas las notas activas del pulso cuando hay 2 o más) */}
      {activeSubs.length >= 2 && (
        <line
          x1={firstX - 0.7}
          y1={upperBeamY}
          x2={lastX + 0.7}
          y2={upperBeamY}
          stroke="#171717"
          strokeWidth={3.8}
        />
      )}

      {/* Barras secundarias de semicorchea exactas según la figura */}
      {mask === 0b1111 && (
        // Cuartina 1 e & a
        <line
          x1={firstX - 0.7}
          y1={upperBeamY + 6.2}
          x2={lastX + 0.7}
          y2={upperBeamY + 6.2}
          stroke="#171717"
          strokeWidth={3.2}
        />
      )}
      {(mask === 0b1011 || mask === 0b0011) && (
        // Galopa (1 & a) o (& a)
        <line
          x1={getStepX(base + 2) + 3.7}
          y1={upperBeamY + 6.2}
          x2={getStepX(base + 3) + 5.1}
          y2={upperBeamY + 6.2}
          stroke="#171717"
          strokeWidth={3.2}
        />
      )}
      {(mask === 0b1110 || mask === 0b1100) && (
        // Galopa inversa (1 e &) o (1 e)
        <line
          x1={getStepX(base + 0) + 3.7}
          y1={upperBeamY + 6.2}
          x2={getStepX(base + 1) + 5.1}
          y2={upperBeamY + 6.2}
          stroke="#171717"
          strokeWidth={3.2}
        />
      )}
      {mask === 0b1101 && (
        // Síncopa 1 e a
        <>
          <line
            x1={getStepX(base + 0) + 3.7}
            y1={upperBeamY + 6.2}
            x2={getStepX(base + 1) + 5.1}
            y2={upperBeamY + 6.2}
            stroke="#171717"
            strokeWidth={3.2}
          />
          <line
            x1={getStepX(base + 3) - 4.5}
            y1={upperBeamY + 6.2}
            x2={getStepX(base + 3) + 5.1}
            y2={upperBeamY + 6.2}
            stroke="#171717"
            strokeWidth={3.2}
          />
        </>
      )}
      {mask === 0b0111 && (
        // e & a
        <line
          x1={getStepX(base + 1) + 3.7}
          y1={upperBeamY + 6.2}
          x2={getStepX(base + 3) + 5.1}
          y2={upperBeamY + 6.2}
          stroke="#171717"
          strokeWidth={3.2}
        />
      )}
      {needsDottedEighthAt0 && (
        // Saltillo 1 . . a (corchea con puntillo + semicorchea)
        <>
          <circle cx={getStepX(base) + 9.5} cy={activeSubs[0].lowestY - 2} r={2} fill="#171717" />
          <line
            x1={getStepX(base + 3) - 4.5}
            y1={upperBeamY + 6.2}
            x2={getStepX(base + 3) + 5.1}
            y2={upperBeamY + 6.2}
            stroke="#171717"
            strokeWidth={3.2}
          />
        </>
      )}

      {/* Corchete simple o doble si solo hay 1 nota aislada fuera del tiempo a tierra */}
      {activeSubs.length === 1 && activeSubs[0].i !== 0 && (
        <>
          <path
            d={`M ${firstX} ${upperBeamY} Q ${firstX + 9} ${upperBeamY + 4} ${firstX + 7} ${upperBeamY + 13}`}
            fill="none"
            stroke="#171717"
            strokeWidth={2.1}
            strokeLinecap="round"
          />
          {(activeSubs[0].i === 1 || activeSubs[0].i === 3) && (
            <path
              d={`M ${firstX} ${upperBeamY + 6} Q ${firstX + 9} ${upperBeamY + 10} ${firstX + 7} ${upperBeamY + 18}`}
              fill="none"
              stroke="#171717"
              strokeWidth={2}
              strokeLinecap="round"
            />
          )}
        </>
      )}

      {/* Cabezas de Nota coloreadas sutilmente según el carril Guitar Hero + sílaba abajo */}
      {activeSubs.map((item) => {
        const x = getStepX(item.s)
        const isNow = highlightStepInBar === item.s
        return (
          <g key={`heads-${item.s}`}>
            {item.hasTom && (
              <ellipse
                cx={x}
                cy={tomY}
                rx={5.3}
                ry={3.9}
                transform={`rotate(-18 ${x} ${tomY})`}
                fill={isNow ? "#22c55e" : "#15803d"}
              />
            )}
            {item.hasSnare && (
              <ellipse
                cx={x}
                cy={snareY}
                rx={5.3}
                ry={3.9}
                transform={`rotate(-18 ${x} ${snareY})`}
                fill={isNow ? "#f59e0b" : "#171717"}
              />
            )}
            {item.hasKick && (
              <ellipse
                cx={x}
                cy={kickY}
                rx={5.3}
                ry={3.9}
                transform={`rotate(-18 ${x} ${kickY})`}
                fill={isNow ? "#38bdf8" : "#0369a1"}
              />
            )}
            {/* Sílaba rítmica (1, e, &, a) debajo del pentagrama para lectura fluida */}
            <text
              x={x}
              y={staffTop + 57}
              textAnchor="middle"
              fontSize={10}
              fontWeight={900}
              fontFamily="ui-monospace, monospace"
              fill={
                isNow
                  ? "#d97706"
                  : item.i === 0
                    ? "#171717"
                    : "#78716c"
              }
            >
              {SUB_SYLLABLES[item.s]}
            </text>
          </g>
        )
      })}
    </g>
  )
}

export function ContinuousStaffRibbon({
  bars,
  continuousStepFloat,
  isPlaying,
}: ContinuousStaffRibbonProps) {
  const staffTop = 32
  const lineGap = 10
  const lines = [0, 1, 2, 3, 4].map((i) => staffTop + i * lineGap) // 32..72
  const upperBeamY = 13
  const svgHeight = 96

  // Ancho generoso por compás para que las semicorcheas se lean súper limpias
  const clefWidth = 64
  const countInLeadWidth = 140 // espacio previo para los 4 clicks (1-2-3-4) antes del Compás 1
  const barWidth = 340
  const stepWidth = barWidth / 16
  const totalWidth = clefWidth + countInLeadWidth + bars.length * barWidth + 80

  const bar1StartX = clefWidth + countInLeadWidth

  // Modo 1: Antes de jugar (Vista panorámica completa de los 4 compases para estudiarlos sin prisa)
  if (!isPlaying || continuousStepFloat === null) {
    const previewClefW = 56
    const previewBarW = 248
    const previewStepW = previewBarW / 16
    const previewTotalW = previewClefW + bars.length * previewBarW + 20

    return (
      <div className="bg-[#f7f2e4] border-4 border-[#451a03] shadow-[inset_2px_2px_0_#fef3c7] p-2.5 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] font-black text-[#78350f]">
          <span>📖 VISTA PREVIA COMPLETA ({bars.length} COMPASES · DESLIZA PARA ESTUDIAR)</span>
          <span className="flex items-center gap-3 text-[10px]">
            <span className="text-[#0369a1]">● Azul = Bombo</span>
            <span className="text-[#171717]">● Negro = Caja</span>
          </span>
        </div>

        <div
          className="w-full overflow-x-auto pb-1"
          role="region"
          aria-label="Partitura completa de la etapa"
          tabIndex={0}
        >
          <svg
            viewBox={`0 0 ${previewTotalW} ${svgHeight}`}
            style={{ minWidth: Math.min(920, bars.length * 235) }}
            className="w-full h-auto block select-none"
          >
            {lines.map((y, idx) => (
              <line
                key={idx}
                x1={10}
                y1={y}
                x2={previewTotalW - 12}
                y2={y}
                stroke="#cfc8b8"
                strokeWidth={1.1}
              />
            ))}

            {/* Clave de percusión || + 4/4 */}
            <line x1={10} y1={lines[0]} x2={10} y2={lines[4]} stroke="#171717" strokeWidth={1.8} />
            <rect x={17} y={staffTop + 10} width={3.2} height={20} fill="#171717" />
            <rect x={23} y={staffTop + 10} width={3.2} height={20} fill="#171717" />
            <text x={39} y={staffTop + 18} textAnchor="middle" fontSize={17} fontWeight={900} fill="#171717">
              4
            </text>
            <text x={39} y={staffTop + 38} textAnchor="middle" fontSize={17} fontWeight={900} fill="#171717">
              4
            </text>

            {bars.map((bar, bIdx) => {
              const bx = previewClefW + bIdx * previewBarW
              const getStepX = (s: number) => bx + s * previewStepW + previewStepW * 0.48
              return (
                <g key={`pbar-${bIdx}`}>
                  {/* Barra divisoria e identificador del Compás */}
                  <line
                    x1={bx}
                    y1={lines[0]}
                    x2={bx}
                    y2={lines[4]}
                    stroke="#262626"
                    strokeWidth={1.5}
                  />
                  <text
                    x={bx + 4}
                    y={11}
                    fontSize={9.5}
                    fontWeight={900}
                    fontFamily="ui-monospace, monospace"
                    fill="#92400e"
                  >
                    C{bIdx + 1}
                  </text>

                  {[0, 1, 2, 3].map((beat) =>
                    renderUnifiedDrumBeatSvg({
                      bar,
                      beat,
                      getStepX,
                      staffTop,
                      upperBeamY,
                      keyPrefix: `prev-${bIdx}`,
                    })
                  )}
                </g>
              )
            })}

            {/* Doble barra final */}
            <line
              x1={previewTotalW - 16}
              y1={lines[0]}
              x2={previewTotalW - 16}
              y2={lines[4]}
              stroke="#262626"
              strokeWidth={1.2}
            />
            <line
              x1={previewTotalW - 12}
              y1={lines[0]}
              x2={previewTotalW - 12}
              y2={lines[4]}
              stroke="#171717"
              strokeWidth={3}
            />
          </svg>
        </div>
      </div>
    )
  }

  // Modo 2: En juego -> Cinta continua con desplazamiento suave (Look-Ahead constante, CERO saltos)
  // El cursor de lectura está anclado fijo en x = 135px de un viewport lógico de 680px,
  // de modo que SIEMPRE ves ~1.6 compases completos hacia adelante acercándose suavemente.
  const viewportW = 680
  const fixedCursorScreenX = 138
  const currentWorldX = bar1StartX + continuousStepFloat * stepWidth
  const translateX = fixedCursorScreenX - currentWorldX

  const globalActiveStep = Math.floor(continuousStepFloat)

  return (
    <div className="bg-[#f7f2e4] border-4 border-[#451a03] shadow-[inset_2px_2px_0_#fef3c7] overflow-hidden">
      <div className="px-3 pt-1.5 flex items-center justify-between text-[10px] font-black text-[#78350f]">
        <span>📜 LECTURA CONTINUA (SIEMPRE VES EL COMPÁS SIGUIENTE ADELANTE)</span>
        <span>
          {continuousStepFloat < 0
            ? "CUENTA 1 · 2 · 3 · 4 → ENTRA EN C1"
            : `COMPÁS ${Math.min(bars.length, Math.floor(continuousStepFloat / 16) + 1)} DE ${bars.length}`}
        </span>
      </div>

      <svg
        viewBox={`0 0 ${viewportW} ${svgHeight}`}
        className="w-full h-auto block select-none overflow-hidden"
      >
        {/* Banda fija del Cursor de Lectura (20% desde la izquierda) */}
        <rect
          x={fixedCursorScreenX - 11}
          y={6}
          width={22}
          height={svgHeight - 10}
          rx={4}
          fill="#f59e0b"
          fillOpacity={0.22}
        />

        {/* Grupo continuo de todos los compases desplazándose suavemente a 60fps */}
        <g transform={`translate(${translateX}, 0)`}>
          {/* 5 líneas continuas a lo largo de toda la canción */}
          {lines.map((y, idx) => (
            <line
              key={idx}
              x1={12}
              y1={y}
              x2={totalWidth - 40}
              y2={y}
              stroke="#cfc8b8"
              strokeWidth={1.15}
            />
          ))}

          {/* Clave inicial + 4 marcas de Cuenta Previa (1 · 2 · 3 · 4) antes de la barra del Compás 1 */}
          <line x1={12} y1={lines[0]} x2={12} y2={lines[4]} stroke="#171717" strokeWidth={1.8} />
          <rect x={20} y={staffTop + 10} width={3.4} height={20} fill="#171717" />
          <rect x={27} y={staffTop + 10} width={3.4} height={20} fill="#171717" />
          <text x={44} y={staffTop + 18} textAnchor="middle" fontSize={17} fontWeight={900} fill="#171717">
            4
          </text>
          <text x={44} y={staffTop + 38} textAnchor="middle" fontSize={17} fontWeight={900} fill="#171717">
            4
          </text>

          {/* Marcas guía de los 4 tiempos de Cuenta Previa (-16, -12, -8, -4) */}
          {[1, 2, 3, 4].map((ciBeat) => {
            const stepPos = (ciBeat - 5) * 4 // -16, -12, -8, -4
            const cx = bar1StartX + stepPos * stepWidth + stepWidth * 0.45
            return (
              <g key={`ci-${ciBeat}`}>
                <circle cx={cx} cy={staffTop + 20} r={3} fill="#a8a29e" />
                <text
                  x={cx}
                  y={staffTop + 57}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={900}
                  fontFamily="ui-monospace, monospace"
                  fill="#a8a29e"
                >
                  ({ciBeat})
                </text>
              </g>
            )
          })}

          {/* Todos los Compases unidos sin saltos */}
          {bars.map((bar, bIdx) => {
            const bx = bar1StartX + bIdx * barWidth
            const getStepX = (s: number) => bx + s * stepWidth + stepWidth * 0.45
            const localHighlight =
              globalActiveStep >= bIdx * 16 && globalActiveStep < (bIdx + 1) * 16
                ? globalActiveStep - bIdx * 16
                : -1

            return (
              <g key={`ribbon-bar-${bIdx}`}>
                {/* Línea divisoria de compás bien visible */}
                <line
                  x1={bx}
                  y1={lines[0] - 4}
                  x2={bx}
                  y2={lines[4] + 4}
                  stroke="#171717"
                  strokeWidth={2}
                />
                <rect x={bx - 1} y={2} width={34} height={13} rx={3} fill="#78350f" />
                <text
                  x={bx + 16}
                  y={11.5}
                  textAnchor="middle"
                  fontSize={9.5}
                  fontWeight={900}
                  fontFamily="ui-monospace, monospace"
                  fill="#fef3c7"
                >
                  C{bIdx + 1}
                </text>

                {[0, 1, 2, 3].map((beat) =>
                  renderUnifiedDrumBeatSvg({
                    bar,
                    beat,
                    getStepX,
                    staffTop,
                    upperBeamY,
                    highlightStepInBar: localHighlight,
                    keyPrefix: `rib-${bIdx}`,
                  })
                )}
              </g>
            )
          })}

          {/* Doble barra de cierre al final del último compás */}
          <line
            x1={bar1StartX + bars.length * barWidth}
            y1={lines[0]}
            x2={bar1StartX + bars.length * barWidth}
            y2={lines[4]}
            stroke="#171717"
            strokeWidth={1.4}
          />
          <line
            x1={bar1StartX + bars.length * barWidth + 5}
            y1={lines[0]}
            x2={bar1StartX + bars.length * barWidth + 5}
            y2={lines[4]}
            stroke="#171717"
            strokeWidth={3.2}
          />
        </g>

        {/* Línea vertical fija del Cursor sobre las notas */}
        <line
          x1={fixedCursorScreenX}
          y1={6}
          x2={fixedCursorScreenX}
          y2={svgHeight - 4}
          stroke="#d97706"
          strokeWidth={2.6}
        />
        <polygon
          points={`${fixedCursorScreenX - 6},4 ${fixedCursorScreenX + 6},4 ${fixedCursorScreenX},11`}
          fill="#d97706"
        />
      </svg>
    </div>
  )
}
