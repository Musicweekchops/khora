"use client"

// =============================================================================
// Audio Engine liviano basado en Web Audio API (AudioContext.currentTime)
// Precisión de estudio para el Modo Historia de Khora (sin drift de setInterval)
// =============================================================================

let sharedCtx: AudioContext | null = null

export function getPulseAudioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  if (!sharedCtx) sharedCtx = new Ctor()
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {})
  }
  return sharedCtx
}

/** Click de Tic (metrónomo madera/ámbar): tiempo 1 más agudo */
export function playTicClick(accent = false, atTime?: number) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  const t = atTime ?? ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = "triangle"
  osc.frequency.setValueAtTime(accent ? 1180 : 820, t)
  osc.frequency.exponentialRampToValueAtTime(accent ? 520 : 390, t + 0.045)

  gain.gain.setValueAtTime(accent ? 0.24 : 0.14, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.055)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.06)
}

/** Sonido cálido de nota / golpe del jugador (sostiene si durationSec > 0.25) */
export function playNoteTone(durationSec = 0.22, accent = false, isPlayer = false) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  const t = ctx.currentTime
  const end = t + Math.max(0.14, durationSec)

  // Ataque percusivo sutil
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = isPlayer ? "sine" : "triangle"
  const baseFreq = isPlayer ? (accent ? 330 : 293.66) : accent ? 261.63 : 220
  osc.frequency.setValueAtTime(baseFreq, t)
  osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.99, end)

  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(accent ? 0.28 : 0.2, t + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.001, end)

  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(end + 0.02)
}

/** Ruido corto de interferencia cuando El Desfase detecta apuro o golpe en silencio */
export function playDesfaseGlitch() {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = "sawtooth"
  osc.frequency.setValueAtTime(160, t)
  osc.frequency.linearRampToValueAtTime(92, t + 0.14)
  gain.gain.setValueAtTime(0.11, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.16)
}

/** Acorde corto cálido al pasar un nivel */
export function playStageClearFanfare(stars: number) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  const notes = stars >= 3 ? [261.63, 329.63, 392.0, 523.25] : [261.63, 329.63, 392.0]
  notes.forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.09
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(freq, t)
    gain.gain.setValueAtTime(0.001, t)
    gain.gain.linearRampToValueAtTime(0.16, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.44)
  })
}
