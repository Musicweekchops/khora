"use client"

export type DrumPiece =
  | "crash"
  | "ride"
  | "hihat_open"
  | "hihat_closed"
  | "hihat_pedal"
  | "cowbell"
  | "tom1"
  | "tom2"
  | "floor"
  | "snare"
  | "kick"

export type DrumSubdivision = "16th" | "triplet"

export interface DrumExercise {
  id: string
  number: number
  page?: number
  title: string
  bpm: number
  /** Arreglo de pasos (16 o 32 en semicorcheas; 12 o 24 en tresillos). Valor: 0 = silencio, 1 = suave/ghost, 2 = medio/normal, 3 = fuerte/acento */
  steps: Partial<Record<DrumPiece, number[]>>
  /** Total de pasos (16 = 1 compás 4/4 semicorcheas, 32 = 2 compases, 12 = 1 compás tresillos, 24 = 2 compases tresillos) */
  totalSteps?: 12 | 16 | 24 | 32
  /** Subdivisión del compás */
  subdivision?: DrumSubdivision
  /** Digitación opcional por paso (ej. "R", "L", "") */
  sticking?: string[]
  notes?: string
  /** Referencia opcional al libro/guía en Biblioteca */
  bookId?: string
  sourceUrl?: string
  tempoRange?: string
}

export const DRUM_PIECES_META: Array<{
  key: DrumPiece
  label: string
  short: string
  symbol: "×" | "●" | "▲"
  sampleBase: string
}> = [
  { key: "crash", label: "Crash", short: "CR", symbol: "×", sampleBase: "crash" },
  { key: "ride", label: "Ride", short: "RD", symbol: "×", sampleBase: "ride" },
  { key: "cowbell", label: "Cencerro", short: "CB", symbol: "▲", sampleBase: "cowbell" },
  { key: "hihat_open", label: "Hi-Hat Abierto", short: "HO", symbol: "×", sampleBase: "hihat_open" },
  { key: "hihat_closed", label: "Hi-Hat", short: "HH", symbol: "×", sampleBase: "hihat_closed" },
  { key: "hihat_pedal", label: "Hi-Hat Pie", short: "HP", symbol: "×", sampleBase: "hihat_pedal" },
  { key: "tom1", label: "Tom 1", short: "T1", symbol: "●", sampleBase: "tom1" },
  { key: "tom2", label: "Tom 2", short: "T2", symbol: "●", sampleBase: "tom2" },
  { key: "floor", label: "Tom Piso", short: "FT", symbol: "●", sampleBase: "floor" },
  { key: "snare", label: "Caja", short: "SD", symbol: "●", sampleBase: "snare" },
  { key: "kick", label: "Bombo", short: "BD", symbol: "●", sampleBase: "kick" },
]

const SAMPLE_FILES: Array<{ key: DrumPiece; file: string }> = [
  { key: "kick", file: "kick.m4a" },
  { key: "snare", file: "snare.m4a" },
  { key: "hihat_closed", file: "hihat_closed.m4a" },
  { key: "ride", file: "ride.m4a" },
  { key: "crash", file: "crash.m4a" },
  { key: "tom1", file: "tom1.m4a" },
  { key: "floor", file: "floor.m4a" },
]

class DrumAudioEngine {
  private ctx: AudioContext | null = null
  private noiseBuffer: AudioBuffer | null = null
  private buffers = new Map<string, AudioBuffer>()
  private samplesPromise: Promise<number> | null = null
  private openHihatGain: GainNode | null = null

  // Scheduler state (precisión de reloj de estudio con lookahead)
  private isPlaying = false
  private currentStep = 0
  private countInRemaining = 0
  private nextNoteTime = 0
  private schedulerId: number | null = null
  private bpm = 80
  private metronome = true
  private mutedPieces = new Set<DrumPiece>()
  private activeExercise: DrumExercise | null = null
  private onStepCallback: ((step: number, countInBeat?: number) => void) | null = null
  private onLoopCompleteCallback: (() => void) | null = null

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      this.ctx = new AudioCtx()
      const len = this.ctx.sampleRate * 1.5
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate)
      const data = this.noiseBuffer.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  /** Carga automáticamente los samples reales de /audio/drumkit/*.mp3 (o .wav) si existen */
  async loadRealSamples(): Promise<number> {
    if (this.samplesPromise) return this.samplesPromise
    const ctx = this.ensureContext()

    this.samplesPromise = (async () => {
      let loaded = 0
      await Promise.all(
        SAMPLE_FILES.map(async ({ key, file }) => {
          try {
            const res = await fetch(`/audio/drumkit/${file}`)
            if (!res.ok) return
            const contentType = res.headers.get("content-type") || ""
            if (contentType.includes("text/html")) return
            const arrayBuf = await res.arrayBuffer()
            if (arrayBuf.byteLength < 1000) return
            const decoded = await ctx.decodeAudioData(arrayBuf.slice(0))
            this.buffers.set(key, decoded)
            loaded++
          } catch {
            // Fallback silencioso a síntesis
          }
        })
      )
      return loaded
    })()

    return this.samplesPromise
  }

  getLoadedSampleCount(): number {
    return this.buffers.size
  }

  setBpm(nextBpm: number) {
    this.bpm = Math.max(40, Math.min(180, Math.round(nextBpm)))
  }

  setMetronome(enabled: boolean) {
    this.metronome = enabled
  }

  setExercise(ex: DrumExercise) {
    this.activeExercise = ex
  }

  setMutedPieces(muted: Set<DrumPiece>) {
    this.mutedPieces = new Set(muted)
  }

  start(
    ex: DrumExercise,
    bpm: number,
    metronome: boolean,
    onStep: (step: number, countInBeat?: number) => void,
    options?: { countIn?: boolean; muted?: Set<DrumPiece>; onLoopComplete?: () => void }
  ) {
    const ctx = this.ensureContext()
    this.activeExercise = ex
    this.bpm = Math.max(40, Math.min(180, Math.round(bpm)))
    this.metronome = metronome
    this.mutedPieces = new Set(options?.muted || [])
    this.onStepCallback = onStep
    this.onLoopCompleteCallback = options?.onLoopComplete || null
    this.currentStep = 0
    this.countInRemaining = options?.countIn ? 4 : 0
    this.nextNoteTime = ctx.currentTime + 0.05
    this.isPlaying = true

    if (this.schedulerId !== null) window.clearInterval(this.schedulerId)
    this.schedulerId = window.setInterval(() => this.scheduler(), 25)
  }

  stop() {
    this.isPlaying = false
    this.countInRemaining = 0
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId)
      this.schedulerId = null
    }
    this.onStepCallback?.(-1, 0)
  }

  private getTotalSteps(ex: DrumExercise): number {
    if (ex.totalSteps) return ex.totalSteps
    return ex.subdivision === "triplet" ? 12 : 16
  }

  private getStepsPerBeat(ex: DrumExercise): number {
    return ex.subdivision === "triplet" || ex.totalSteps === 12 || ex.totalSteps === 24 ? 3 : 4
  }

  private scheduler() {
    if (!this.isPlaying || !this.ctx || !this.activeExercise) return
    const lookaheadSec = 0.1
    const totalSteps = this.getTotalSteps(this.activeExercise)
    const stepsPerBeat = this.getStepsPerBeat(this.activeExercise)

    while (this.nextNoteTime < this.ctx.currentTime + lookaheadSec) {
      if (this.countInRemaining > 0) {
        const beatNum = 5 - this.countInRemaining // 1, 2, 3, 4
        const time = this.nextNoteTime
        this.playClick(time, beatNum === 1)
        const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000)
        window.setTimeout(() => {
          if (this.isPlaying) this.onStepCallback?.(-1, beatNum)
        }, delayMs)
        this.nextNoteTime += 60 / this.bpm
        this.countInRemaining--
        continue
      }

      const step = this.currentStep
      this.scheduleStep(step, this.nextNoteTime, stepsPerBeat)
      const secondsPerSub = 60 / this.bpm / stepsPerBeat
      this.nextNoteTime += secondsPerSub
      this.currentStep = (this.currentStep + 1) % totalSteps

      if (this.currentStep === 0 && this.onLoopCompleteCallback) {
        const delayMs = Math.max(0, (this.nextNoteTime - this.ctx.currentTime) * 1000)
        const cb = this.onLoopCompleteCallback
        window.setTimeout(() => {
          if (this.isPlaying) cb()
        }, delayMs)
      }
    }
  }

  private scheduleStep(step: number, time: number, stepsPerBeat = 4) {
    if (!this.activeExercise || !this.ctx) return

    // Sincronizar UI visual justo en el instante exacto del golpe
    const delayMs = Math.max(0, (time - this.ctx.currentTime) * 1000)
    window.setTimeout(() => {
      if (this.isPlaying) this.onStepCallback?.(step, 0)
    }, delayMs)

    const stepsPerBar = stepsPerBeat * 4
    if (this.metronome && step % stepsPerBeat === 0) {
      this.playClick(time, step % stepsPerBar === 0)
    }

    const steps = this.activeExercise.steps || {}
    for (const meta of DRUM_PIECES_META) {
      if (this.mutedPieces.has(meta.key)) continue
      const row = steps[meta.key]
      const vel = row?.[step] || 0
      if (vel > 0) {
        const mappedVel = vel >= 3 ? 1.0 : vel === 2 ? 0.78 : 0.45
        this.triggerPiece(meta.key, time, mappedVel)
      }
    }
  }

  triggerPiece(piece: DrumPiece, time?: number, velocity = 0.9) {
    const ctx = this.ensureContext()
    const t = time ?? ctx.currentTime + 0.01

    // Choke de hi-hat abierto al pisar hi-hat cerrado o hi-hat con pie
    if ((piece === "hihat_closed" || piece === "hihat_pedal") && this.openHihatGain) {
      try {
        this.openHihatGain.gain.cancelScheduledValues(t)
        this.openHihatGain.gain.setValueAtTime(this.openHihatGain.gain.value || 0.25, t)
        this.openHihatGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.018)
      } catch {
        // ignore
      }
      this.openHihatGain = null
    }

    // Si es nota suave de caja y existe snare_ghost.mp3, usar esa capa real
    const bufferKey =
      piece === "snare" && velocity < 0.8 && this.buffers.has("snare_ghost")
        ? "snare_ghost"
        : piece

    const buf =
      this.buffers.get(bufferKey) ||
      (piece === "tom2" ? this.buffers.get("tom1") : undefined)
    if (buf) {
      const src = ctx.createBufferSource()
      src.buffer = buf
      const basePitch = piece === "tom2" && !this.buffers.has("tom2") ? 0.84 : 1
      // Micro-humanización de pitch (±0.8%) para evitar efecto metralleta en dobles
      src.playbackRate.value = basePitch * (1 + (Math.random() - 0.5) * 0.016)
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(Math.min(1, Math.max(0.15, velocity)), t)
      src.connect(gain)
      gain.connect(ctx.destination)
      src.start(t)
      if (piece === "hihat_open") {
        this.openHihatGain = gain
      }
      return
    }

    // Fallback sintetizado de alta calidad mientras no existan los .mp3 en /audio/drumkit/
    this.playSynthFallback(piece, t, velocity)
  }

  private playSynthFallback(piece: DrumPiece, t: number, velocity: number) {
    if (!this.ctx || !this.noiseBuffer) return
    const ctx = this.ctx

    if (piece === "kick") {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(148, t)
      osc.frequency.exponentialRampToValueAtTime(42, t + 0.11)
      gain.gain.setValueAtTime(0.95 * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.3)
      return
    }

    if (piece === "snare") {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const hp = ctx.createBiquadFilter()
      hp.type = "highpass"
      hp.frequency.value = 1400
      const nGain = ctx.createGain()
      nGain.gain.setValueAtTime(0.46 * velocity, t)
      nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.16)
      noise.connect(hp)
      hp.connect(nGain)
      nGain.connect(ctx.destination)
      noise.start(t)
      noise.stop(t + 0.18)

      const osc = ctx.createOscillator()
      const oGain = ctx.createGain()
      osc.type = "triangle"
      osc.frequency.setValueAtTime(215, t)
      osc.frequency.exponentialRampToValueAtTime(115, t + 0.08)
      oGain.gain.setValueAtTime(0.45 * velocity, t)
      oGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12)
      osc.connect(oGain)
      oGain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.13)
      return
    }

    if (piece === "tom1" || piece === "tom2" || piece === "floor") {
      const startFreq = piece === "tom1" ? 195 : piece === "tom2" ? 155 : 108
      const endFreq = piece === "tom1" ? 115 : piece === "tom2" ? 88 : 62
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = "sine"
      osc.frequency.setValueAtTime(startFreq, t)
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + 0.14)
      gain.gain.setValueAtTime(0.65 * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.3)
      return
    }

    if (piece === "hihat_closed" || piece === "hihat_open" || piece === "hihat_pedal") {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const hp = ctx.createBiquadFilter()
      hp.type = "highpass"
      hp.frequency.value = piece === "hihat_pedal" ? 5600 : 6800
      const gain = ctx.createGain()
      const dur = piece === "hihat_open" ? 0.34 : piece === "hihat_pedal" ? 0.042 : 0.055
      gain.gain.setValueAtTime((piece === "hihat_pedal" ? 0.24 : 0.3) * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur)
      noise.connect(hp)
      hp.connect(gain)
      gain.connect(ctx.destination)
      noise.start(t)
      noise.stop(t + dur + 0.02)
      if (piece === "hihat_open") this.openHihatGain = gain
      return
    }

    if (piece === "cowbell") {
      // Cencerro clásico (dos ondas cuadradas desafinadas + filtro pasabanda)
      const freqs = [560, 845]
      const bp = ctx.createBiquadFilter()
      bp.type = "bandpass"
      bp.frequency.value = 720
      bp.Q.value = 1.6
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.32 * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22)
      bp.connect(gain)
      gain.connect(ctx.destination)
      for (const f of freqs) {
        const osc = ctx.createOscillator()
        osc.type = "square"
        osc.frequency.value = f
        osc.connect(bp)
        osc.start(t)
        osc.stop(t + 0.24)
      }
      return
    }

    if (piece === "ride") {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const bp = ctx.createBiquadFilter()
      bp.type = "bandpass"
      bp.frequency.value = 5400
      bp.Q.value = 2.2
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.24 * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.26)
      noise.connect(bp)
      bp.connect(gain)
      gain.connect(ctx.destination)
      noise.start(t)
      noise.stop(t + 0.28)
      return
    }

    if (piece === "crash") {
      const noise = ctx.createBufferSource()
      noise.buffer = this.noiseBuffer
      const hp = ctx.createBiquadFilter()
      hp.type = "highpass"
      hp.frequency.value = 3400
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0.32 * velocity, t)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.85)
      noise.connect(hp)
      hp.connect(gain)
      gain.connect(ctx.destination)
      noise.start(t)
      noise.stop(t + 0.9)
    }
  }

  private playClick(t: number, accent: boolean) {
    if (!this.ctx) return
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    osc.type = "sine"
    osc.frequency.value = accent ? 1320 : 880
    gain.gain.setValueAtTime(accent ? 0.16 : 0.09, t)
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03)
    osc.connect(gain)
    gain.connect(this.ctx.destination)
    osc.start(t)
    osc.stop(t + 0.035)
  }
}

export const drumAudioEngine = new DrumAudioEngine()
