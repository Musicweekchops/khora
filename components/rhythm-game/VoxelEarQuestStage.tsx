"use client"

import React, { useEffect, useRef, useState } from "react"
import { drumAudioEngine } from "@/lib/drumAudioEngine"
import {
  playArcadeSfx,
  type EarQuestQuestion,
  type RhythmPattern16,
} from "@/lib/rhythmGameData"
import { RhythmFigureSvg } from "@/components/rhythm-game/RhythmFigureSvg"
import {
  PixelHeart,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
} from "@/components/rhythm-game/VoxelPixelArt"
import type { TapStageResult } from "@/components/rhythm-game/RhythmTapStage"

interface VoxelEarQuestStageProps {
  arenaImage: string
  enemyName: string
  enemyKind: Parameters<typeof VoxelEnemySprite>[0]["kind"]
  senseiTip: string
  questions: EarQuestQuestion[]
  stickTier: "wood" | "iron" | "diamond" | "netherite"
  isBossShieldPhase?: boolean
  onFinish: (result: TapStageResult) => void
}

/**
 * Reproduce 1 compás con 2 clicks previos o 4 tiempos claros en la batería Gretsch real,
 * iluminando los tiempos 1-2-3-4 para que el alumno sienta dónde cae cada figura respecto al pulso.
 */
function playDictationBar(
  pattern: RhythmPattern16,
  bpm: number,
  onBeat: (beat: number, hasHit: boolean) => void,
  onStepForReveal?: (step: number) => void
): () => void {
  const ctx = drumAudioEngine.ensureContext()
  drumAudioEngine.loadRealSamples().catch(() => {})
  const secPerBeat = 60 / bpm
  const secPer16 = secPerBeat / 4
  const startAt = ctx.currentTime + 0.08
  const timers: number[] = []

  for (let step = 0; step < 16; step++) {
    const t = startAt + step * secPer16

    // Click claro de pulso en 1, 2, 3, 4
    if (step % 4 === 0) {
      const osc = ctx.createOscillator()
      const g = ctx.createGain()
      osc.type = "square"
      osc.frequency.value = step === 0 ? 1174.66 : 783.99
      g.gain.setValueAtTime(step === 0 ? 0.09 : 0.06, t)
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.035)
      osc.connect(g)
      g.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.04)
    }

    const hh = pattern.hihat?.[step] || 0
    const kk = pattern.kick?.[step] || 0
    const sn = pattern.snare?.[step] || 0
    const tm = pattern.tom?.[step] || 0
    const anyHit = kk > 0 || sn > 0 || tm > 0

    if (hh > 0) drumAudioEngine.triggerPiece("hihat_closed", t, 0.45)
    if (kk > 0) drumAudioEngine.triggerPiece("kick", t, 0.96)
    if (sn > 0) drumAudioEngine.triggerPiece("snare", t, 0.96)
    if (tm > 0) drumAudioEngine.triggerPiece("tom1", t, 0.96)

    const delayMs = Math.max(0, (t - ctx.currentTime) * 1000)
    if (step % 4 === 0 || anyHit) {
      const beatNum = Math.floor(step / 4) + 1
      timers.push(window.setTimeout(() => onBeat(beatNum, anyHit), delayMs))
    }
    if (onStepForReveal) {
      timers.push(window.setTimeout(() => onStepForReveal(step), delayMs))
    }
  }

  const endMs = Math.max(0, (startAt + 16 * secPer16 - ctx.currentTime) * 1000)
  timers.push(
    window.setTimeout(() => {
      onBeat(0, false)
      onStepForReveal?.(-1)
    }, endMs)
  )

  return () => {
    timers.forEach((id) => window.clearTimeout(id))
    onBeat(0, false)
    onStepForReveal?.(-1)
  }
}

export function VoxelEarQuestStage({
  arenaImage,
  enemyName,
  enemyKind,
  senseiTip,
  questions,
  stickTier,
  isBossShieldPhase = false,
  onFinish,
}: VoxelEarQuestStageProps) {
  const [started, setStarted] = useState(false)
  const [qIdx, setQIdx] = useState(0)
  const [hearts, setHearts] = useState(3)
  const [enemyHpPct, setEnemyHpPct] = useState(100)
  const [correctCount, setCorrectCount] = useState(0)
  const [score, setScore] = useState(0)
  const [pickedIdx, setPickedIdx] = useState<number | null>(null)
  const [activeBeat, setActiveBeat] = useState(0)
  const [noteFlash, setNoteFlash] = useState(false)
  const [revealStep, setRevealStep] = useState(-1)
  const [heroAnim, setHeroAnim] = useState<"idle" | "hit" | "hurt">("idle")
  const [enemyHurt, setEnemyHurt] = useState(false)

  const stopAudioRef = useRef<(() => void) | null>(null)
  const currentQ = questions[qIdx]

  useEffect(() => {
    drumAudioEngine.loadRealSamples().catch(() => {})
    return () => stopAudioRef.current?.()
  }, [])

  function handleListen(slow = false, showRevealCursor = false) {
    if (!currentQ) return
    stopAudioRef.current?.()
    const targetBpm = slow ? Math.max(50, Math.round(currentQ.bpm * 0.74)) : currentQ.bpm
    stopAudioRef.current = playDictationBar(
      currentQ.targetPattern,
      targetBpm,
      (beat, hasHit) => {
        setActiveBeat(beat)
        if (hasHit) {
          setNoteFlash(true)
          window.setTimeout(() => setNoteFlash(false), 110)
        }
      },
      showRevealCursor ? (s) => setRevealStep(s) : undefined
    )
  }

  function handleStartChallenge() {
    setStarted(true)
    window.setTimeout(() => handleListen(false, false), 220)
  }

  function handlePickOption(idx: number) {
    if (!currentQ || pickedIdx !== null) return
    stopAudioRef.current?.()
    setPickedIdx(idx)

    const isRight = idx === currentQ.correctIndex
    if (isRight) {
      const nextCorrect = correctCount + 1
      setCorrectCount(nextCorrect)
      setScore((s) => s + 300)
      setHeroAnim("hit")
      setEnemyHurt(true)
      setEnemyHpPct(
        Math.max(0, Math.round(100 - (nextCorrect / questions.length) * 100))
      )
      playArcadeSfx("correct")
      window.setTimeout(() => {
        setHeroAnim("idle")
        setEnemyHurt(false)
        // Reproducir la partitura correcta siguiendo el cursor para fijar vista + oído
        handleListen(false, true)
      }, 240)
    } else {
      const nextH = Math.max(0, hearts - 1)
      setHearts(nextH)
      setHeroAnim("hurt")
      playArcadeSfx("wrong")
      window.setTimeout(() => setHeroAnim("idle"), 300)
    }
  }

  function handleNextQuestion() {
    stopAudioRef.current?.()
    setRevealStep(-1)

    if (hearts <= 0) {
      onFinish({
        passed: false,
        accuracyPct: Math.round((correctCount / Math.max(1, questions.length)) * 100),
        score,
        maxCombo: correctCount,
        perfectCount: correctCount,
        goodCount: 0,
        missCount: 3,
        starsEarned: 0,
      })
      return
    }

    const next = qIdx + 1
    if (next < questions.length) {
      setQIdx(next)
      setPickedIdx(null)
      window.setTimeout(() => {
        const nq = questions[next]
        if (!nq) return
        stopAudioRef.current = playDictationBar(
          nq.targetPattern,
          nq.bpm,
          (beat, hasHit) => {
            setActiveBeat(beat)
            if (hasHit) {
              setNoteFlash(true)
              window.setTimeout(() => setNoteFlash(false), 110)
            }
          }
        )
      }, 240)
      return
    }

    // Etapa completada
    const acc = Math.round((correctCount / Math.max(1, questions.length)) * 100)
    const passed = correctCount >= Math.ceil(questions.length * 0.6) && hearts > 0
    const stars: 0 | 1 | 2 | 3 = !passed
      ? 0
      : correctCount === questions.length && hearts === 3
        ? 3
        : acc >= 66
          ? 2
          : 1

    if (passed) playArcadeSfx("victory")
    onFinish({
      passed,
      accuracyPct: acc,
      score: score + hearts * 50,
      maxCombo: correctCount,
      perfectCount: correctCount,
      goodCount: 0,
      missCount: questions.length - correctCount,
      starsEarned: stars,
    })
  }

  // Pantalla clara de instrucciones 1-2-3 antes de partir
  if (!started) {
    return (
      <div className="space-y-3 font-mono select-none">
        <div className="bg-[#18181b] border-4 border-black p-4 text-white space-y-3">
          <div className="inline-block px-2.5 py-1 bg-sky-400 text-black border-2 border-black text-xs font-black uppercase">
            {isBossShieldPhase
              ? "🛡️ Fase 1 del Jefe · Rompe su Escudo a Oído"
              : "🎧 Cómo jugar · Desafío Auditivo de Lectura"}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-amber-300 font-black">1️⃣ ESCUCHA EL RITMO</div>
              <p className="text-zinc-300">
                Suena 1 compás de batería con las 4 luces del pulso (1-2-3-4).
              </p>
            </div>
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-cyan-300 font-black">2️⃣ MIRA LOS 3 PERGAMINOS</div>
              <p className="text-zinc-300">
                Compara las figuras escritas (puedes repetir el audio o ponerlo 🐢 Lento).
              </p>
            </div>
            <div className="bg-[#27272a] border-2 border-black p-3 space-y-1">
              <div className="text-emerald-300 font-black">3️⃣ ELIGE EL CORRECTO</div>
              <p className="text-zinc-300">
                Toca la partitura exacta para golpear al enemigo y quitarle vida.
              </p>
            </div>
          </div>

          <div className="bg-[#27272a] border-2 border-amber-400/60 p-3 flex items-center gap-3">
            <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0">
              <SenseiArnaldoPixelAvatar size={44} />
            </div>
            <p className="text-xs text-zinc-100 leading-relaxed">
              <strong className="text-amber-300">Sensei Arnaldo:</strong> {senseiTip}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleStartChallenge}
          className="w-full min-h-15 bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black border-4 border-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#09090b] font-black text-base uppercase cursor-pointer"
        >
          🎧 ¡Comenzar Desafío Auditivo!
        </button>
      </div>
    )
  }

  if (!currentQ) return null

  return (
    <div className="space-y-3 font-mono select-none">
      {/* HUD Superior: Vidas + Barra HP Enemigo + Ronda */}
      <div className="bg-[#18181b] border-2 border-black px-3.5 py-2 text-white flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1" aria-label={`${hearts} vidas`}>
          {[1, 2, 3].map((h) => (
            <PixelHeart key={h} filled={h <= hearts} size={19} />
          ))}
        </div>

        <div className="flex items-center gap-2 flex-1 max-w-xs">
          <span className="text-xs font-black text-sky-300 truncate">
            {isBossShieldPhase ? "🛡️ Escudo " : ""}
            {enemyName}
          </span>
          <div className="flex-1 h-3 bg-black border-2 border-zinc-600 p-0.5">
            <div
              className="h-full bg-sky-400 transition-all duration-300"
              style={{ width: `${enemyHpPct}%` }}
            />
          </div>
        </div>

        <span className="text-xs font-black text-amber-300">
          RITMO {qIdx + 1}/{questions.length}
        </span>
      </div>

      {/* Escenario Voxel + Bloque Musical + Controles de Escucha */}
      <div
        className="relative w-full border-4 border-black overflow-hidden shadow-[0_5px_0_#09090b]"
        style={{
          backgroundImage: `url(${arenaImage})`,
          backgroundSize: "cover",
          backgroundPosition: "center bottom",
          imageRendering: "pixelated",
        }}
      >
        <div className="absolute inset-0 bg-black/70" />

        <div className="relative z-10 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
          {/* Personajes + Pulso 1-2-3-4 */}
          <div className="flex items-center gap-4">
            <VoxelHeroSprite state={heroAnim} stickTier={stickTier} scale={2.8} />

            <div className="space-y-1.5 text-center">
              <div className="text-[10px] font-black uppercase text-amber-300">
                {activeBeat > 0 ? "🔊 SONANDO EN 4/4…" : "ESCUCHA EL PULSO:"}
              </div>
              <div className="flex items-center gap-1.5">
                {[1, 2, 3, 4].map((b) => {
                  const isBeat = activeBeat === b
                  return (
                    <span
                      key={b}
                      className={`w-9 h-9 border-2 border-black flex items-center justify-center text-xs font-black transition-transform ${
                        isBeat && noteFlash
                          ? "bg-amber-300 text-black scale-115 shadow-[0_0_12px_#fde047]"
                          : isBeat
                            ? "bg-sky-500 text-white scale-105"
                            : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {b}
                    </span>
                  )
                })}
              </div>
            </div>

            <div className={noteFlash ? "-translate-y-1 transition-transform" : ""}>
              <VoxelEnemySprite kind={enemyKind} hurt={enemyHurt} scale={3.3} />
            </div>
          </div>

          {/* Botones de Audio (Normal y Lento) */}
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => handleListen(false, pickedIdx !== null)}
              className="flex-1 sm:flex-initial min-h-11 px-4 py-2 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black font-black text-xs uppercase cursor-pointer"
            >
              🔊 Escuchar
            </button>
            <button
              type="button"
              onClick={() => handleListen(true, pickedIdx !== null)}
              className="flex-1 sm:flex-initial min-h-11 px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-cyan-300 border-2 border-black font-black text-xs uppercase cursor-pointer"
            >
              🐢 Lento
            </button>
          </div>
        </div>
      </div>

      {/* Pregunta clara */}
      <div className="px-1 text-xs sm:text-sm font-black text-neutral-900">
        {currentQ.prompt}
      </div>

      {/* 3 PERGAMINOS CON PARTITURA ESCRITA */}
      <div className="space-y-2.5">
        {currentQ.options.map((optPattern, idx) => {
          const isPicked = pickedIdx === idx
          const isRight = idx === currentQ.correctIndex

          let frameClass =
            "bg-[#f7f2e4] border-[#451a03] hover:border-violet-600 hover:-translate-y-0.5"
          let badgeClass = "bg-[#451a03] text-amber-200"
          let badgeText = `PERGAMINO ${String.fromCharCode(65 + idx)}`

          if (pickedIdx !== null) {
            if (isRight) {
              frameClass = "bg-emerald-50 border-emerald-600 shadow-[0_0_0_2px_#16a34a]"
              badgeClass = "bg-emerald-600 text-white"
              badgeText = `✅ PERGAMINO ${String.fromCharCode(65 + idx)} · ¡CORRECTO!`
            } else if (isPicked) {
              frameClass = "bg-rose-50 border-rose-600"
              badgeClass = "bg-rose-600 text-white"
              badgeText = `✕ PERGAMINO ${String.fromCharCode(65 + idx)} · NO COINCIDE`
            } else {
              frameClass = "bg-[#f7f2e4] border-zinc-400 opacity-50"
            }
          }

          return (
            <button
              key={idx}
              type="button"
              disabled={pickedIdx !== null}
              onClick={() => handlePickOption(idx)}
              className={`w-full border-4 p-2.5 text-left transition-all cursor-pointer ${frameClass}`}
            >
              <div className="flex items-center justify-between mb-1">
                <span className={`px-2 py-0.5 text-[10px] font-black uppercase ${badgeClass}`}>
                  {badgeText}
                </span>
                {pickedIdx === null && (
                  <span className="text-[10px] font-bold text-[#78350f]">
                    Toca para elegir →
                  </span>
                )}
              </div>
              <RhythmFigureSvg
                pattern={optPattern}
                activeStep={pickedIdx !== null && isRight ? revealStep : -1}
                compact
              />
            </button>
          )
        })}
      </div>

      {/* Explicación pedagógica + Siguiente */}
      {pickedIdx !== null && (
        <div
          className={`border-4 border-black p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            pickedIdx === currentQ.correctIndex
              ? "bg-emerald-950 text-emerald-100"
              : "bg-amber-950 text-amber-100"
          }`}
        >
          <div className="space-y-0.5">
            <div className="text-xs font-black uppercase text-amber-300">
              {pickedIdx === currentQ.correctIndex
                ? "⚡ ¡Oído clavado!"
                : "💡 Fíjate en la escritura:"}
            </div>
            <p className="text-xs leading-relaxed">{currentQ.explanation}</p>
          </div>

          <button
            type="button"
            onClick={handleNextQuestion}
            className="min-h-11 px-5 py-2.5 bg-[#22c55e] hover:bg-[#16a34a] text-black border-2 border-black font-black text-xs uppercase whitespace-nowrap cursor-pointer"
          >
            {qIdx + 1 < questions.length
              ? "Siguiente Ritmo ▶"
              : isBossShieldPhase
                ? "¡Escudo Roto: Ir a Guitar Hero! 🎸"
                : "¡Terminar Etapa! 🏆"}
          </button>
        </div>
      )}
    </div>
  )
}
