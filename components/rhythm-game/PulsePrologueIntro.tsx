"use client"

import React, { useEffect, useState } from "react"
import { CHARACTERS } from "@/lib/pulseTourData"
import { getPulseAudioCtx, playDesfaseGlitch, playNoteTone, playTicClick } from "@/lib/pulseTourAudio"
import { ChevronRight, Play, Sparkles, Volume2 } from "lucide-react"

interface Scene {
  id: number
  tag: string
  speaker: "narrator" | "tic" | "clave" | "player" | "desfase"
  title: string
  body: string
  action?: "tap_to_wake"
  mood: "glitch" | "dust" | "wake" | "clave" | "ready"
}

const SCENES: Scene[] = [
  {
    id: 0,
    tag: "PRÓLOGO · 1 / 5",
    speaker: "desfase",
    title: "Una noche, la ciudad perdió el tiempo.",
    body: "Los relojes se detuvieron, los semáforos parpadean al azar y las canciones se cortan a la mitad. El culpable es el Desfase: un ruido que crece cada vez que alguien adivina el ritmo en vez de leerlo.",
    mood: "glitch",
  },
  {
    id: 1,
    tag: "PRÓLOGO · 2 / 5",
    speaker: "player",
    title: "No sabes leer música… todavía.",
    body: "En una sala de ensayo abandonada encuentras un cuaderno viejo con rayitas y puntos. No eres un genio ni tienes que saber teoría. Solo tienes que escuchar y no apurarte.",
    mood: "dust",
  },
  {
    id: 2,
    tag: "PRÓLOGO · 3 / 5",
    speaker: "tic",
    title: "Un metrónomo con patas despierta.",
    body: "«¡Por fin alguien abre esa hoja! Soy Tic. Cuando el reloj se detuvo, me dormí aquí. Si logras tocar UNA sola nota a tiempo, quizás la sala vuelva a encenderse.»",
    mood: "wake",
    action: "tap_to_wake",
  },
  {
    id: 3,
    tag: "PRÓLOGO · 4 / 5",
    speaker: "clave",
    title: "El reloj volvió a moverse.",
    body: "Desde la puerta, una baterista veterana te observa con su café en la mano. «Bien. Lento no es malo. Lento es verdadero. Yo soy la Profe Clave. Te voy a enseñar desde cero.»",
    mood: "clave",
  },
  {
    id: 4,
    tag: "PRÓLOGO · 5 / 5",
    speaker: "tic",
    title: "12 escenarios. Una banda. El pulso de vuelta.",
    body: "Primero aprenderás qué es un pulso (no hace falta saber nada antes). Luego cada nivel te sumará una figura nueva, a tu ritmo, hasta leer música de verdad.",
    mood: "ready",
  },
]

interface PulsePrologueIntroProps {
  onComplete: () => void
}

export function PulsePrologueIntro({ onComplete }: PulsePrologueIntroProps) {
  const [sceneIdx, setSceneIdx] = useState(0)
  const [wokeClock, setWokeClock] = useState(false)
  const [typedLen, setTypedLen] = useState(0)

  const scene = SCENES[sceneIdx]

  // Typewriter reveal for smooth animated storytelling
  useEffect(() => {
    setTypedLen(0)
    const full = scene.body
    let i = 0
    const id = window.setInterval(() => {
      i += 3
      if (i >= full.length) {
        setTypedLen(full.length)
        window.clearInterval(id)
      } else {
        setTypedLen(i)
      }
    }, 18)
    return () => window.clearInterval(id)
  }, [sceneIdx, scene.body])

  // Subtle cue SFX when advancing scenes
  useEffect(() => {
    if (scene.mood === "glitch") return
    if (scene.mood === "wake") playTicClick(true)
  }, [scene.mood])

  const handleWakeTap = () => {
    getPulseAudioCtx()
    playNoteTone(0.55, true, true)
    setTimeout(() => playTicClick(true), 260)
    setTimeout(() => playTicClick(false), 760)
    setWokeClock(true)
    setTimeout(() => {
      setSceneIdx((prev) => Math.min(SCENES.length - 1, prev + 1))
    }, 650)
  }

  const handleNext = () => {
    getPulseAudioCtx()
    if (sceneIdx === 0) playDesfaseGlitch()
    if (sceneIdx < SCENES.length - 1) {
      setSceneIdx((prev) => prev + 1)
    } else {
      onComplete()
    }
  }

  const charMeta = scene.speaker === "narrator" ? null : CHARACTERS[scene.speaker]

  return (
    <div className="relative rounded-3xl overflow-hidden border border-neutral-800 bg-neutral-950 text-white min-h-[520px] flex flex-col justify-between shadow-2xl">
      <style jsx>{`
        @keyframes slowZoom {
          0% { transform: scale(1) translateY(0px); }
          100% { transform: scale(1.09) translateY(-10px); }
        }
        @keyframes floatChar {
          0%, 100% { transform: translateY(0px); }
          50% { transform: translateY(-7px); }
        }
        @keyframes glitchPulse {
          0%, 100% { opacity: 0.22; }
          50% { opacity: 0.45; }
        }
        @keyframes dustDrift {
          0% { transform: translateY(20px) translateX(0px); opacity: 0; }
          25% { opacity: 0.85; }
          100% { transform: translateY(-160px) translateX(28px); opacity: 0; }
        }
      `}</style>

      {/* Animated Ken Burns diorama background */}
      <img
        src="/images/pulse-tour/world1-rehearsal.jpg"
        alt="La sala de ensayo"
        className="absolute inset-0 w-full h-full object-cover pointer-events-none opacity-45"
        style={{
          animation: "slowZoom 22s ease-in-out infinite alternate",
          filter:
            scene.mood === "glitch"
              ? "hue-rotate(25deg) contrast(1.15) saturate(0.75)"
              : scene.mood === "ready" || scene.mood === "clave"
                ? "brightness(1.08) saturate(1.12)"
                : "brightness(0.88)",
        }}
      />

      {/* Atmospheric overlay */}
      <div
        className="absolute inset-0 pointer-events-none transition-all duration-700"
        style={{
          background:
            scene.mood === "glitch"
              ? "radial-gradient(circle at 60% 35%, rgba(168,85,247,0.38), rgba(8,8,12,0.92))"
              : scene.mood === "ready"
                ? "linear-gradient(180deg, rgba(12,10,8,0.45) 0%, rgba(10,10,14,0.92) 100%)"
                : "linear-gradient(180deg, rgba(10,10,14,0.62) 0%, rgba(10,10,14,0.93) 100%)",
        }}
      />

      {/* Floating voxel particles */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {[12, 24, 38, 52, 66, 78, 88].map((leftPct, i) => (
          <div
            key={leftPct}
            className="absolute w-1.5 h-1.5 rounded-[2px]"
            style={{
              left: `${leftPct}%`,
              bottom: `${8 + (i % 3) * 14}%`,
              backgroundColor:
                scene.mood === "glitch" ? "#c084fc" : scene.mood === "wake" ? "#fbbf24" : "#fde68a",
              animation: `dustDrift ${5 + (i % 4) * 1.4}s linear ${i * 0.7}s infinite`,
            }}
          />
        ))}
      </div>

      {/* Top bar */}
      <div className="relative z-10 flex items-center justify-between gap-2 px-5 pt-5">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/60 border border-white/15 text-[10px] font-black uppercase tracking-widest text-amber-300">
          <Sparkles className="w-3 h-3" />
          {scene.tag}
        </span>

        <button
          type="button"
          onClick={onComplete}
          className="px-3 py-1.5 rounded-lg bg-black/50 hover:bg-white/15 border border-white/10 text-[11px] font-bold text-neutral-300 hover:text-white cursor-pointer"
        >
          Saltar intro →
        </button>
      </div>

      {/* Center animated character stage */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 py-6 gap-5">
        <div className="flex items-end justify-center gap-3 sm:gap-5">
          {/* Show Tic + Player + Clave dynamically by scene */}
          {(scene.mood === "dust" || scene.mood === "ready") && (
            <div
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-sky-400/70 bg-neutral-900 shadow-2xl"
              style={{ animation: "floatChar 3.4s ease-in-out infinite" }}
            >
              <img
                src="/images/pulse-tour/char-player.jpg"
                alt="Tú"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {(scene.mood === "wake" || scene.mood === "ready") && (
            <div
              className={`w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 bg-neutral-900 shadow-2xl transition-transform ${
                wokeClock ? "scale-110 border-emerald-400" : "border-amber-400"
              }`}
              style={{ animation: "floatChar 2.2s ease-in-out infinite" }}
            >
              <img
                src="/images/pulse-tour/char-tic.jpg"
                alt="Tic"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {(scene.mood === "clave" || scene.mood === "ready") && (
            <div
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-rose-400/80 bg-neutral-900 shadow-2xl"
              style={{ animation: "floatChar 3.8s ease-in-out infinite" }}
            >
              <img
                src="/images/pulse-tour/char-clave.jpg"
                alt="La Profe Clave"
                className="w-full h-full object-cover"
              />
            </div>
          )}

          {scene.mood === "glitch" && (
            <div
              className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl border-2 border-purple-400/70 bg-purple-950/60 flex items-center justify-center shadow-[0_0_40px_rgba(168,85,247,0.45)]"
              style={{ animation: "glitchPulse 1.3s ease-in-out infinite" }}
            >
              <span className="text-4xl font-black text-purple-300 tracking-tighter">~?!</span>
            </div>
          )}
        </div>

        {/* Story dialogue card */}
        <div className="w-full max-w-xl rounded-2xl bg-neutral-950/90 border border-white/15 p-5 sm:p-6 shadow-2xl space-y-2.5 text-center">
          {charMeta && (
            <div className="inline-flex items-center gap-2">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: charMeta.accent }}
              />
              <span
                className="text-[11px] font-black uppercase tracking-widest"
                style={{ color: charMeta.accent }}
              >
                {charMeta.name}
              </span>
            </div>
          )}
          <h2 className="text-lg sm:text-2xl font-black tracking-tight text-white">
            {scene.title}
          </h2>
          <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed min-h-[54px]">
            {scene.body.slice(0, typedLen)}
            {typedLen < scene.body.length && (
              <span className="inline-block w-1.5 h-3.5 bg-amber-400 ml-0.5 align-middle animate-pulse" />
            )}
          </p>
        </div>

        {/* Progress dots + primary action */}
        <div className="flex flex-col items-center gap-3 w-full max-w-sm">
          {scene.action === "tap_to_wake" && !wokeClock ? (
            <button
              type="button"
              onClick={handleWakeTap}
              className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-sm uppercase tracking-wider cursor-pointer shadow-[0_0_24px_rgba(245,158,11,0.45)] inline-flex items-center justify-center gap-2"
            >
              <Volume2 className="w-4 h-4" />
              Tocar la primera nota (despertar el reloj)
            </button>
          ) : (
            <button
              type="button"
              onClick={handleNext}
              className="w-full py-3.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-neutral-950 font-black text-sm uppercase tracking-wider cursor-pointer inline-flex items-center justify-center gap-2"
            >
              {sceneIdx < SCENES.length - 1 ? (
                <>
                  Continuar <ChevronRight className="w-4 h-4" />
                </>
              ) : (
                <>
                  <Play className="w-4 h-4 fill-current" />
                  Empezar desde cero (Nivel 1.0)
                </>
              )}
            </button>
          )}

          <div className="flex items-center gap-1.5">
            {SCENES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSceneIdx(i)}
                aria-label={`Escena ${i + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  i === sceneIdx ? "w-6 bg-amber-400" : "w-1.5 bg-white/25 hover:bg-white/45"
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
