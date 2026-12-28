"use client"

import React, { useCallback, useEffect, useRef, useState } from "react"
import { MusicGlyphSvg, type MusicGlyphKind } from "@/components/rhythm-game/MusicGlyphSvg"
import {
  getPulseAudioCtx,
  playDesfaseGlitch,
  playNoteTone,
  playStageClearFanfare,
  playTicClick,
} from "@/lib/pulseTourAudio"
import { CheckCircle2, ChevronRight, Lightbulb, Play, RotateCcw, Volume2, X } from "lucide-react"

export type MissionPatternItem = {
  type: "note" | "rest"
  duration: number
  glyph: MusicGlyphKind
  cue: string
}

interface ListenChallenge {
  id: string
  kind: "listen"
  title: string
  prompt: string
  bpm: number
  correctIndex: number
  options: MissionPatternItem[][]
  explanation: string
}

interface CompleteChallenge {
  id: string
  kind: "complete"
  title: string
  prompt: string
  totalBeats: number
  before: MissionPatternItem[]
  after: MissionPatternItem[]
  correctIndex: number
  options: Array<{ label: string; duration: number; glyph: MusicGlyphKind; type: "note" | "rest" }>
  explanation: string
}

interface SpotErrorChallenge {
  id: string
  kind: "spot_error"
  title: string
  prompt: string
  bpm: number
  shown: MissionPatternItem[]
  /** Índice dentro de `shown` donde el audio se equivoca a propósito */
  errorIndex: number
  /** Audio que suena (con el error incluido) */
  playedEvents: Array<{ beat: number; duration: number; type: "note" | "rest"; glitch?: boolean }>
  explanation: string
}

export type MissionChallenge = ListenChallenge | CompleteChallenge | SpotErrorChallenge

const MISSIONS_BY_LEVEL: Record<string, MissionChallenge[]> = {
  "1.1": [
    {
      id: "1.1-listen",
      kind: "listen",
      title: "Escucha y elige",
      prompt: "Escucha este compás de 4 pasos. ¿Cuál de los tres dibujos sonó?",
      bpm: 72,
      correctIndex: 1,
      options: [
        [
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
        [
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
        [
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
      ],
      explanation: "Hubo un «SHHH» (silencio) justo en el paso 3 y volvió a tocar en el 4.",
    },
    {
      id: "1.1-complete",
      kind: "complete",
      title: "Completa el compás",
      prompt: "La fila debe sumar exactamente 4 pasos. ¿Qué figura falta en el hueco?",
      totalBeats: 4,
      before: [
        { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
      ],
      after: [{ type: "note", duration: 1, glyph: "quarter", cue: "TA" }],
      correctIndex: 0,
      options: [
        { label: "Negra (1 paso)", duration: 1, glyph: "quarter", type: "note" },
        { label: "Blanca (2 pasos)", duration: 2, glyph: "half", type: "note" },
        { label: "Redonda (4 pasos)", duration: 4, glyph: "whole", type: "note" },
      ],
      explanation: "Ya tenías 2 + 1 = 3 pasos. Faltaba exactamente 1 paso (una negra) para completar 4.",
    },
    {
      id: "1.1-error",
      kind: "spot_error",
      title: "Encuentra el error",
      prompt: "Alguien leyó mal esta partitura. Escucha y toca la caja donde se equivocó.",
      bpm: 72,
      shown: [
        { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
        { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
      ],
      errorIndex: 1,
      playedEvents: [
        { beat: 0, duration: 1, type: "note" },
        { beat: 1, duration: 1, type: "note", glitch: true }, // Error: tocó durante el silencio!
        { beat: 2, duration: 1, type: "note" },
        { beat: 3, duration: 1, type: "note" },
      ],
      explanation: "En el paso 2 había un silencio (SHHH), pero tocó un golpe encima.",
    },
    {
      id: "1.1-listen-hard",
      kind: "listen",
      title: "Escucha sin texto (variante)",
      prompt: "Sin leer sílabas: ¿cuál partitura real corresponde a lo que sonó?",
      bpm: 76,
      correctIndex: 2,
      options: [
        [
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
        ],
        [
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
        ],
        [
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "rest", duration: 1, glyph: "rest_quarter", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
      ],
      explanation: "Sonó en los pasos 2 y 4, dejando en silencio los pasos 1 y 3.",
    },
  ],
  "1.2": [
    {
      id: "1.2-listen",
      kind: "listen",
      title: "Escucha y elige",
      prompt: "¿Qué dibujo corresponde al sonido largo que acabas de escuchar?",
      bpm: 72,
      correctIndex: 0,
      options: [
        [
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
        [
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
        ],
        [
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
          { type: "rest", duration: 2, glyph: "rest_half", cue: "SHHH" },
        ],
      ],
      explanation: "Partió con una blanca larga de 2 pasos («TAA-AA») y cerró con dos negras cortas.",
    },
    {
      id: "1.2-complete",
      kind: "complete",
      title: "Completa el compás",
      prompt: "La fila debe sumar exactamente 4 pasos. ¿Cuál figura cabe en el hueco?",
      totalBeats: 4,
      before: [{ type: "note", duration: 2, glyph: "half", cue: "TAA-AA" }],
      after: [],
      correctIndex: 1,
      options: [
        { label: "Negra (1 paso)", duration: 1, glyph: "quarter", type: "note" },
        { label: "Blanca (2 pasos)", duration: 2, glyph: "half", type: "note" },
        { label: "Silencio de negra (1)", duration: 1, glyph: "rest_quarter", type: "rest" },
      ],
      explanation: "Una blanca ocupa 2 pasos. Para llegar a 4, faltan otros 2 pasos (otra blanca).",
    },
    {
      id: "1.2-error",
      kind: "spot_error",
      title: "Encuentra el error",
      prompt: "Escucha atento: una caja NO respetó el silencio de 2 pasos. Toca cuál fue.",
      bpm: 72,
      shown: [
        { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
        { type: "rest", duration: 2, glyph: "rest_half", cue: "SHHH-HH" },
      ],
      errorIndex: 1,
      playedEvents: [
        { beat: 0, duration: 2, type: "note" },
        { beat: 2, duration: 1, type: "note", glitch: true }, // Tocó en el silencio de blanca!
      ],
      explanation: "En los pasos 3 y 4 había un silencio de blanca (2 pasos callado), pero sonó un golpe.",
    },
    {
      id: "1.2-listen-hard",
      kind: "listen",
      title: "Escucha sin texto (variante)",
      prompt: "Ahora sin ayudas escritas: reconoce el dibujo real que acaba de sonar.",
      bpm: 76,
      correctIndex: 1,
      options: [
        [
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
        ],
        [
          { type: "rest", duration: 2, glyph: "rest_half", cue: "SHHH" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
          { type: "note", duration: 1, glyph: "quarter", cue: "TA" },
        ],
        [
          { type: "rest", duration: 2, glyph: "rest_half", cue: "SHHH" },
          { type: "note", duration: 2, glyph: "half", cue: "TAA-AA" },
        ],
      ],
      explanation: "Empezó con 2 pasos de silencio (blanca) y cerró con dos negras seguidas.",
    },
  ],
}

function shuffleChallenge(ch: MissionChallenge): MissionChallenge {
  const suffix = `${ch.id}-retry-${Date.now()}`
  if (ch.kind === "listen") {
    const tagged = ch.options.map((opt, idx) => ({ opt, isCorrect: idx === ch.correctIndex }))
    // Rotate/shuffle deterministically ensuring answer index changes when possible
    for (let i = tagged.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = tagged[i]
      tagged[i] = tagged[j]
      tagged[j] = tmp
    }
    return {
      ...ch,
      id: suffix,
      options: tagged.map((t) => t.opt),
      correctIndex: tagged.findIndex((t) => t.isCorrect),
    }
  }
  if (ch.kind === "complete") {
    const tagged = ch.options.map((opt, idx) => ({ opt, isCorrect: idx === ch.correctIndex }))
    for (let i = tagged.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      const tmp = tagged[i]
      tagged[i] = tagged[j]
      tagged[j] = tmp
    }
    return {
      ...ch,
      id: suffix,
      options: tagged.map((t) => t.opt),
      correctIndex: tagged.findIndex((t) => t.isCorrect),
    }
  }
  return { ...ch, id: suffix }
}

export function hasLearningMission(levelId: string): boolean {
  return Boolean(MISSIONS_BY_LEVEL[levelId]?.length)
}

interface LearningMissionStageProps {
  levelId: string
  levelTitle: string
  onCompleteToPlay: () => void
  onSkipToPlay: () => void
  onClose: () => void
}

export function LearningMissionStage({
  levelId,
  levelTitle,
  onCompleteToPlay,
  onSkipToPlay,
  onClose,
}: LearningMissionStageProps) {
  const initialQueue = MISSIONS_BY_LEVEL[levelId] || []
  const [queue, setQueue] = useState<MissionChallenge[]>(initialQueue)
  const [currentIdx, setCurrentIdx] = useState(0)
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [status, setStatus] = useState<"idle" | "correct" | "wrong">("idle")
  const [completedCount, setCompletedCount] = useState(0)
  const [playingAudio, setPlayingAudio] = useState(false)
  const [playingBeat, setPlayingBeat] = useState(-1)
  const timersRef = useRef<number[]>([])

  const stopAudio = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id))
    timersRef.current = []
    setPlayingAudio(false)
    setPlayingBeat(-1)
  }, [])

  useEffect(() => () => stopAudio(), [stopAudio])

  const challenge = queue[currentIdx]
  const isRetry = Boolean(challenge?.id.includes("-retry-"))
  // Retiro gradual de ayudas: solo muestra sílabas (TA/SHHH) en el primer reto, NUNCA en reintentos ni en variantes avanzadas
  const hideSyllables = currentIdx > 0 || isRetry
  const totalMissionSteps = initialQueue.length + 1 // +1 por "Tócalo en vivo"

  const playPatternAudio = useCallback(
    (
      items: Array<{ beat: number; duration: number; type: "note" | "rest"; glitch?: boolean }>,
      bpm = 72
    ) => {
      stopAudio()
      getPulseAudioCtx()
      setPlayingAudio(true)
      const msPerBeat = (60 / bpm) * 1000

      // 4 clicks de pulso de referencia
      for (let b = 0; b < 4; b++) {
        const tid = window.setTimeout(() => {
          setPlayingBeat(b)
          playTicClick(b === 0)
        }, b * msPerBeat)
        timersRef.current.push(tid)
      }

      items.forEach((it) => {
        if (it.type !== "note") return
        const tid = window.setTimeout(() => {
          if (it.glitch) {
            playDesfaseGlitch()
            playNoteTone(0.22, false, true)
          } else {
            playNoteTone(Math.min(2.0, (it.duration * msPerBeat) / 1000 * 0.85), it.beat === 0, true)
          }
        }, it.beat * msPerBeat)
        timersRef.current.push(tid)
      })

      const endId = window.setTimeout(() => {
        stopAudio()
      }, 4 * msPerBeat + 220)
      timersRef.current.push(endId)
    },
    [stopAudio]
  )

  // Auto-play audio cue once when entering a listen or spot_error challenge
  useEffect(() => {
    if (!challenge) return
    if (challenge.kind === "listen") {
      const target = challenge.options[challenge.correctIndex]
      let cursor = 0
      const events = target.map((it) => {
        const ev = { beat: cursor, duration: it.duration, type: it.type }
        cursor += it.duration
        return ev
      })
      const id = window.setTimeout(() => playPatternAudio(events, challenge.bpm), 280)
      return () => window.clearTimeout(id)
    }
    if (challenge.kind === "spot_error") {
      const id = window.setTimeout(
        () => playPatternAudio(challenge.playedEvents, challenge.bpm),
        280
      )
      return () => window.clearTimeout(id)
    }
  }, [challenge, playPatternAudio])

  const handleReplay = () => {
    if (!challenge) return
    if (challenge.kind === "listen") {
      const target = challenge.options[challenge.correctIndex]
      let cursor = 0
      const events = target.map((it) => {
        const ev = { beat: cursor, duration: it.duration, type: it.type }
        cursor += it.duration
        return ev
      })
      playPatternAudio(events, challenge.bpm)
    } else if (challenge.kind === "spot_error") {
      playPatternAudio(challenge.playedEvents, challenge.bpm)
    }
  }

  const handleAnswer = (idx: number) => {
    if (status !== "idle" || !challenge) return
    stopAudio()
    setSelectedIdx(idx)

    const isRight =
      challenge.kind === "spot_error"
        ? idx === challenge.errorIndex
        : idx === challenge.correctIndex

    if (isRight) {
      setStatus("correct")
      setCompletedCount((c) => c + 1)
      playStageClearFanfare(2)
    } else {
      setStatus("wrong")
      playDesfaseGlitch()
      // Repetición inteligente real: baraja las opciones para que NO puedas memorizar la letra A/B/C
      setQueue((prev) => [...prev, shuffleChallenge(challenge)])
    }
  }

  const handleNext = () => {
    stopAudio()
    if (currentIdx + 1 >= queue.length) {
      onCompleteToPlay()
      return
    }
    setCurrentIdx((i) => i + 1)
    setSelectedIdx(null)
    setStatus("idle")
  }

  if (!challenge) return null

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-12">
      {/* Mission Header */}
      <div className="bg-neutral-950 text-white rounded-2xl px-4 py-3.5 border border-neutral-800 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-black uppercase tracking-widest text-amber-400">
            Misión de aprendizaje · Nivel {levelId}
          </p>
          <h2 className="text-sm sm:text-base font-black truncate">{levelTitle}</h2>
        </div>

        {/* 4 Mission bulbs */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center gap-1.5">
            {Array.from({ length: totalMissionSteps }).map((_, i) => {
              const lit = i < completedCount
              return (
                <span
                  key={i}
                  className={`w-3 h-3 rounded-full transition-all ${
                    lit
                      ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.9)]"
                      : "bg-white/15"
                  }`}
                />
              )
            })}
          </div>
          <span className="text-[11px] font-black text-neutral-400">
            {Math.min(completedCount + 1, totalMissionSteps)}/{totalMissionSteps}
          </span>
          <button
            type="button"
            onClick={() => {
              stopAudio()
              onClose()
            }}
            className="w-8 h-8 rounded-lg bg-neutral-800 hover:bg-neutral-700 flex items-center justify-center cursor-pointer"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Challenge card */}
      <div className="rounded-3xl bg-neutral-950 border border-neutral-800 text-white p-5 sm:p-7 space-y-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 border border-amber-400/30 text-[10px] font-black uppercase tracking-widest text-amber-300">
              {isRetry
                ? "Repaso · Sin ayudas (opciones barajadas)"
                : challenge.kind === "listen"
                  ? "Escucha y elige"
                  : challenge.kind === "complete"
                    ? "Completa el compás"
                    : "Encuentra el error"}
            </span>
            <h3 className="text-lg sm:text-xl font-black">{challenge.title}</h3>
            <p className="text-xs sm:text-sm text-neutral-300">{challenge.prompt}</p>
          </div>

          {(challenge.kind === "listen" || challenge.kind === "spot_error") && (
            <button
              type="button"
              onClick={handleReplay}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-black cursor-pointer shrink-0"
            >
              <Volume2 className={`w-4 h-4 ${playingAudio ? "animate-pulse" : ""}`} />
              {playingAudio ? "Sonando…" : "Escuchar de nuevo"}
            </button>
          )}
        </div>

        {/* TIPO 1: ESCUCHA Y ELIGE */}
        {challenge.kind === "listen" && (
          <div className="space-y-3">
            {challenge.options.map((pattern, oi) => {
              const isSelected = selectedIdx === oi
              const isRight = oi === challenge.correctIndex
              const styleClass =
                status === "idle"
                  ? "bg-white/[0.04] border-white/15 hover:border-amber-400/60 hover:bg-white/[0.08]"
                  : isRight
                    ? "bg-emerald-500/20 border-emerald-400"
                    : isSelected
                      ? "bg-rose-500/20 border-rose-400"
                      : "bg-white/[0.02] border-white/10 opacity-45"

              return (
                <button
                  key={oi}
                  type="button"
                  disabled={status !== "idle"}
                  onClick={() => handleAnswer(oi)}
                  className={`w-full rounded-2xl border-2 p-3 sm:p-4 transition-all cursor-pointer flex items-center gap-3 ${styleClass}`}
                >
                  <span className="w-7 h-7 rounded-lg bg-black/50 border border-white/15 text-xs font-black flex items-center justify-center shrink-0">
                    {["A", "B", "C"][oi]}
                  </span>
                  <div className="flex-1 grid grid-cols-4 gap-1.5">
                    {pattern.map((it, idx) => (
                      <div
                        key={idx}
                        style={{ gridColumn: `span ${it.duration}` }}
                        className={`rounded-xl border py-2 px-1 flex flex-col items-center justify-center ${
                          it.type === "rest"
                            ? "border-dashed border-neutral-600 bg-black/40 text-neutral-400"
                            : "border-amber-300/40 bg-amber-500/15 text-amber-200"
                        }`}
                      >
                        <MusicGlyphSvg kind={it.glyph} className="w-8 h-8" color="currentColor" />
                        {!hideSyllables && (
                          <span className="text-[9px] font-black uppercase mt-0.5">{it.cue}</span>
                        )}
                      </div>
                    ))}
                  </div>
                </button>
              )
            })}
          </div>
        )}

        {/* TIPO 2: COMPLETA EL COMPÁS */}
        {challenge.kind === "complete" && (
          <div className="space-y-5">
            {/* Bar with missing slot */}
            <div className="rounded-2xl bg-black/50 border border-white/15 p-3 sm:p-4">
              <div className="flex items-center gap-2 mb-2 text-[10px] font-black uppercase tracking-wider text-neutral-400">
                <span className="px-2 py-0.5 rounded bg-amber-400 text-neutral-950">4/4</span>
                <span>Debe sumar 4 pasos exactos</span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {challenge.before.map((it, i) => (
                  <div
                    key={`b-${i}`}
                    style={{ gridColumn: `span ${it.duration}` }}
                    className="rounded-xl border border-amber-300/40 bg-amber-500/15 py-3 flex flex-col items-center justify-center text-amber-200"
                  >
                    <MusicGlyphSvg kind={it.glyph} className="w-9 h-9" color="currentColor" />
                    <span className="text-[9px] font-black uppercase">{it.duration} paso{it.duration > 1 ? "s" : ""}</span>
                  </div>
                ))}

                {/* Missing slot */}
                {(() => {
                  const used =
                    challenge.before.reduce((a, b) => a + b.duration, 0) +
                    challenge.after.reduce((a, b) => a + b.duration, 0)
                  const gap = challenge.totalBeats - used
                  return (
                    <div
                      style={{ gridColumn: `span ${gap}` }}
                      className="rounded-xl border-2 border-dashed border-sky-400/80 bg-sky-500/10 py-3 flex flex-col items-center justify-center text-sky-300"
                    >
                      <span className="text-xl font-black">?</span>
                      <span className="text-[9px] font-black uppercase">¿Qué falta?</span>
                    </div>
                  )
                })()}

                {challenge.after.map((it, i) => (
                  <div
                    key={`a-${i}`}
                    style={{ gridColumn: `span ${it.duration}` }}
                    className="rounded-xl border border-amber-300/40 bg-amber-500/15 py-3 flex flex-col items-center justify-center text-amber-200"
                  >
                    <MusicGlyphSvg kind={it.glyph} className="w-9 h-9" color="currentColor" />
                    <span className="text-[9px] font-black uppercase">{it.duration} paso{it.duration > 1 ? "s" : ""}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Answer tiles */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {challenge.options.map((opt, oi) => {
                const isSelected = selectedIdx === oi
                const isRight = oi === challenge.correctIndex
                const styleClass =
                  status === "idle"
                    ? "bg-white/[0.04] border-white/15 hover:border-sky-400 hover:bg-white/[0.08]"
                    : isRight
                      ? "bg-emerald-500/20 border-emerald-400"
                      : isSelected
                        ? "bg-rose-500/20 border-rose-400"
                        : "bg-white/[0.02] border-white/10 opacity-45"
                return (
                  <button
                    key={oi}
                    type="button"
                    disabled={status !== "idle"}
                    onClick={() => handleAnswer(oi)}
                    className={`rounded-2xl border-2 p-4 flex flex-col items-center gap-1.5 cursor-pointer transition-all ${styleClass}`}
                  >
                    <MusicGlyphSvg kind={opt.glyph} className="w-10 h-10" color="currentColor" />
                    <span className="text-xs font-black">{opt.label}</span>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* TIPO 3: ENCUENTRA EL ERROR */}
        {challenge.kind === "spot_error" && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-2">
              {challenge.shown.map((it, idx) => {
                const isSelected = selectedIdx === idx
                const isErrorBox = idx === challenge.errorIndex
                const beatStart = challenge.shown.slice(0, idx).reduce((a, b) => a + b.duration, 0)
                const isLit = playingBeat >= beatStart && playingBeat < beatStart + it.duration

                const styleClass =
                  status === "idle"
                    ? isLit
                      ? "bg-amber-500/30 border-amber-300 scale-[1.03]"
                      : "bg-white/[0.05] border-white/15 hover:border-rose-400/70"
                    : isErrorBox
                      ? "bg-emerald-500/25 border-emerald-400"
                      : isSelected
                        ? "bg-rose-500/25 border-rose-400"
                        : "bg-white/[0.02] border-white/10 opacity-50"

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={status !== "idle"}
                    onClick={() => handleAnswer(idx)}
                    style={{ gridColumn: `span ${it.duration}` }}
                    className={`rounded-2xl border-2 py-4 px-2 flex flex-col items-center justify-center gap-1 cursor-pointer transition-all ${styleClass}`}
                  >
                    <MusicGlyphSvg kind={it.glyph} className="w-10 h-10" color="currentColor" />
                    {!hideSyllables && (
                      <span className="text-[10px] font-black uppercase tracking-wider opacity-85">
                        {it.cue}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
            <p className="text-[11px] text-neutral-400 text-center">
              Toca la caja donde el sonido <strong>no coincidió</strong> con lo escrito.
            </p>
          </div>
        )}

        {/* Feedback panel */}
        {status !== "idle" && (
          <div
            className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              status === "correct"
                ? "bg-emerald-500/15 border-emerald-400/50"
                : "bg-rose-500/15 border-rose-400/50"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {status === "correct" ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-300 shrink-0 mt-0.5" />
              ) : (
                <Lightbulb className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="text-xs font-black uppercase tracking-wider">
                  {status === "correct"
                    ? "¡Exacto! Lo entendiste"
                    : "Casi — este reto volverá al final para reforzarlo"}
                </p>
                <p className="text-xs text-neutral-200 mt-0.5">{challenge.explanation}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-white text-neutral-950 font-black text-xs cursor-pointer shrink-0"
            >
              {currentIdx + 1 >= queue.length ? (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Paso 4: Tócalo en vivo
                </>
              ) : (
                <>
                  Siguiente <ChevronRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        )}

        {/* Footer quick skip */}
        <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-neutral-400">
          <span className="inline-flex items-center gap-1">
            <RotateCcw className="w-3 h-3" />
            Los errores se repiten al final
          </span>
          <button
            type="button"
            onClick={() => {
              stopAudio()
              onSkipToPlay()
            }}
            className="hover:text-white font-bold cursor-pointer"
          >
            Saltar directo a tocar →
          </button>
        </div>
      </div>
    </div>
  )
}
