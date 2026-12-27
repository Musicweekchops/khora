"use client"

// =============================================================================
// Audio Engine real para el Modo Historia de Khora
// Usa los samples reales de la batería Gretsch (/audio/drumkit) vía AudioBuffer
// con fallback instantáneo a síntesis cálida si los audios aún están cargando.
// =============================================================================

let sharedCtx: AudioContext | null = null
const buffers = new Map<string, AudioBuffer>()
let loadStarted = false

const SAMPLE_URLS: Record<string, string[]> = {
  kick: ["/audio/drumkit/kick.mp3", "/audio/drumkit/kick.wav", "/audio/drumkit/kick.m4a"],
  snare: ["/audio/drumkit/snare.mp3", "/audio/drumkit/snare.wav", "/audio/drumkit/snare.m4a"],
  hihat: [
    "/audio/drumkit/hihat_closed.mp3",
    "/audio/drumkit/hihat_closed.wav",
    "/audio/drumkit/hihat_closed.m4a",
  ],
  crash: ["/audio/drumkit/crash.mp3", "/audio/drumkit/crash.wav", "/audio/drumkit/crash.m4a"],
}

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
  if (!loadStarted && sharedCtx) {
    loadStarted = true
    preloadGretschSamples(sharedCtx)
  }
  return sharedCtx
}

async function preloadGretschSamples(ctx: AudioContext) {
  await Promise.all(
    Object.entries(SAMPLE_URLS).map(async ([key, urls]) => {
      for (const url of urls) {
        try {
          const res = await fetch(url)
          if (!res.ok) continue
          const arr = await res.arrayBuffer()
          const decoded = await ctx.decodeAudioData(arr)
          buffers.set(key, decoded)
          return
        } catch {
          // Try next extension
        }
      }
    })
  )
}

function playBuffer(key: string, gainLevel = 0.85, playbackRate = 1): boolean {
  const ctx = getPulseAudioCtx()
  const buf = buffers.get(key)
  if (!ctx || !buf) return false
  const src = ctx.createBufferSource()
  src.buffer = buf
  src.playbackRate.value = playbackRate
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(gainLevel, ctx.currentTime)
  src.connect(gain)
  gain.connect(ctx.destination)
  src.start(ctx.currentTime)
  return true
}

/** Pulso de Tic: usa Hi-Hat real suave + woodblock cálido en el tiempo 1 */
export function playTicClick(accent = false) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return

  // Intenta Hi-Hat real para un feel de banda real
  if (accent) {
    playBuffer("hihat", 0.34, 1.06)
  } else {
    playBuffer("hihat", 0.16, 0.96)
  }

  // Click sutil de madera (Tic) para precisión clara al oído
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = "triangle"
  osc.frequency.setValueAtTime(accent ? 1040 : 720, t)
  osc.frequency.exponentialRampToValueAtTime(accent ? 520 : 390, t + 0.032)
  gain.gain.setValueAtTime(accent ? 0.16 : 0.09, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.04)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.045)
}

/** Sonido musical de cada nota (Demo o Jugador): Gretsch real + cuerpo cálido si se sostiene */
export function playNoteTone(durationSec = 0.22, accent = false, isPlayer = false) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return

  // Ataque real de batería Gretsch
  if (isPlayer) {
    const played = playBuffer(accent ? "kick" : "snare", accent ? 0.95 : 0.72)
    if (accent) playBuffer("snare", 0.35, 1.02)
    if (!played) {
      // Fallback mientras cargan samples
      playWarmTone(ctx, durationSec, accent ? 196 : 293.66, 0.24)
    }
  } else {
    playBuffer("snare", accent ? 0.62 : 0.45, accent ? 1.0 : 0.97)
    if (accent) playBuffer("kick", 0.52)
  }

  // Si es nota larga (blanca / puntillo / redonda), agrega colchón cálido sostenido para SENTIR la duración
  if (durationSec >= 0.65) {
    playWarmTone(ctx, durationSec, accent ? 220 : 261.63, isPlayer ? 0.14 : 0.11)
  }
}

function playWarmTone(ctx: AudioContext, durationSec: number, freq: number, volume: number) {
  const t = ctx.currentTime
  const end = t + Math.max(0.2, Math.min(3.5, durationSec))
  const osc = ctx.createOscillator()
  const filter = ctx.createBiquadFilter()
  const gain = ctx.createGain()

  osc.type = "triangle"
  osc.frequency.setValueAtTime(freq, t)
  filter.type = "lowpass"
  filter.frequency.setValueAtTime(920, t)

  gain.gain.setValueAtTime(0.001, t)
  gain.gain.linearRampToValueAtTime(volume, t + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.001, end)

  osc.connect(filter)
  filter.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(end + 0.03)
}

/** Interferencia sutil de El Desfase cuando tocas en silencio o fallas */
export function playDesfaseGlitch() {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  const t = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = "sawtooth"
  osc.frequency.setValueAtTime(145, t)
  osc.frequency.linearRampToValueAtTime(84, t + 0.12)
  gain.gain.setValueAtTime(0.09, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.13)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(t)
  osc.stop(t + 0.14)
}

/** Fanfarria cálida + crash Gretsch real al dominar un nivel */
export function playStageClearFanfare(stars: number) {
  const ctx = getPulseAudioCtx()
  if (!ctx) return
  if (stars >= 2) playBuffer("crash", 0.32)
  const notes = stars >= 3 ? [261.63, 329.63, 392.0, 523.25] : [261.63, 329.63, 392.0]
  notes.forEach((freq, i) => {
    const t = ctx.currentTime + i * 0.09
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = "triangle"
    osc.frequency.setValueAtTime(freq, t)
    gain.gain.setValueAtTime(0.001, t)
    gain.gain.linearRampToValueAtTime(0.14, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(t)
    osc.stop(t + 0.46)
  })
}
