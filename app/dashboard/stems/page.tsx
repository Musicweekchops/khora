"use client"

import React, { useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useAuth } from "@/lib/context/AuthContext"
import { toast } from "sonner"

interface StemTrack {
  id: string
  label: string
  url: string
  color: string
  volume: number
  muted: boolean
  solo: boolean
  downloadName: string
}

const STEM_COLORS: Record<string, string> = {
  drums: "bg-violet-600",
  no_drums: "bg-emerald-600",
  bass: "bg-amber-500",
  vocals: "bg-sky-500",
  other: "bg-rose-500",
}

const SPEEDS = [0.5, 0.75, 0.9, 1, 1.1]

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00"
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, "0")}`
}

function base64ToObjectUrl(base64: string, mime = "audio/mpeg"): string {
  const binary = atob(base64)
  const len = binary.length
  const bytes = new Uint8Array(len)
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i)
  const blob = new Blob([bytes], { type: mime })
  return URL.createObjectURL(blob)
}

export default function StemSeparatorPage() {
  const { profile } = useAuth()
  const isArnaldo = profile?.email === "arnaldoallende@hotmail.com"
  const hasAccess = Boolean(isArnaldo || profile?.is_admin)

  const [songTitle, setSongTitle] = useState<string>("")
  const [mode, setMode] = useState<"2stems" | "4stems">("2stems")
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [processing, setProcessing] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")
  const [notConfiguredHint, setNotConfiguredHint] = useState(false)

  const [stems, setStems] = useState<StemTrack[]>([])
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [playbackRate, setPlaybackRate] = useState(1)
  const [loopA, setLoopA] = useState<number | null>(null)
  const [loopB, setLoopB] = useState<number | null>(null)

  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({})
  const objectUrlsRef = useRef<string[]>([])
  const rafRef = useRef<number | null>(null)

  // Clean up object URLs on unmount
  useEffect(() => {
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [])

  const anySolo = useMemo(() => stems.some((s) => s.solo), [stems])

  // Sync mute / solo / volume / speed to HTMLAudioElements
  useEffect(() => {
    stems.forEach((stem) => {
      const el = audioRefs.current[stem.id]
      if (!el) return
      const audible = anySolo ? stem.solo : !stem.muted
      el.volume = audible ? Math.max(0, Math.min(1, stem.volume)) : 0
      el.playbackRate = playbackRate
    })
  }, [stems, anySolo, playbackRate])

  // Keep master clock & A-B loop synced
  useEffect(() => {
    if (!isPlaying || stems.length === 0) return

    const tick = () => {
      const master = audioRefs.current[stems[0].id]
      if (master) {
        const t = master.currentTime
        if (loopA !== null && loopB !== null && loopB > loopA && t >= loopB) {
          seekAll(loopA)
        } else {
          setCurrentTime(t)
        }
        // Subtle drift correction (> 45ms)
        stems.slice(1).forEach((s) => {
          const el = audioRefs.current[s.id]
          if (el && Math.abs(el.currentTime - master.currentTime) > 0.045) {
            el.currentTime = master.currentTime
          }
        })
        if (master.ended) {
          setIsPlaying(false)
          setCurrentTime(0)
          seekAll(0)
          return
        }
      }
      rafRef.current = requestAnimationFrame(tick)
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
    }
  }, [isPlaying, stems, loopA, loopB])

  function resetTracks(newTracks: StemTrack[], title: string) {
    setIsPlaying(false)
    if (rafRef.current) cancelAnimationFrame(rafRef.current)
    objectUrlsRef.current.forEach((u) => URL.revokeObjectURL(u))
    objectUrlsRef.current = newTracks.map((t) => t.url)
    audioRefs.current = {}
    setStems(newTracks)
    setSongTitle(title)
    setCurrentTime(0)
    setDuration(0)
    setLoopA(null)
    setLoopB(null)
  }

  function seekAll(timeSec: number) {
    const clamped = Math.max(0, Math.min(duration || 99999, timeSec))
    stems.forEach((s) => {
      const el = audioRefs.current[s.id]
      if (el) el.currentTime = clamped
    })
    setCurrentTime(clamped)
  }

  async function togglePlay() {
    if (stems.length === 0) return
    if (isPlaying) {
      stems.forEach((s) => audioRefs.current[s.id]?.pause())
      setIsPlaying(false)
      return
    }
    const master = audioRefs.current[stems[0].id]
    const targetTime = master ? master.currentTime : 0
    await Promise.all(
      stems.map(async (s) => {
        const el = audioRefs.current[s.id]
        if (!el) return
        el.currentTime = targetTime
        el.playbackRate = playbackRate
        try {
          await el.play()
        } catch {
          // ignore autoplay rejections
        }
      })
    )
    setIsPlaying(true)
  }

  async function handleSeparateWithModal(e: React.FormEvent) {
    e.preventDefault()
    if (!selectedFile) return
    setProcessing(true)
    setErrorMsg("")
    setNotConfiguredHint(false)

    try {
      const fd = new FormData()
      fd.append("file", selectedFile)
      fd.append("mode", mode)

      const res = await fetch("/api/stems/separate", {
        method: "POST",
        body: fd,
      })
      const data = await res.json()

      if (!res.ok) {
        if (data?.code === "MODAL_NOT_CONFIGURED") {
          setNotConfiguredHint(true)
        }
        throw new Error(data?.error || "No se pudo separar la canción.")
      }

      const baseName = selectedFile.name.replace(/\.[^.]+$/, "")
      const loaded: StemTrack[] = (data.stems || []).map((st: any) => ({
        id: st.id,
        label: st.label || st.id,
        url: base64ToObjectUrl(st.base64, st.mime || "audio/mpeg"),
        color: STEM_COLORS[st.id] || "bg-neutral-600",
        volume: 1,
        muted: false,
        solo: false,
        downloadName: `${baseName}_${st.id}.mp3`,
      }))

      if (loaded.length === 0) throw new Error("No llegaron pistas desde el servidor.")
      resetTracks(loaded, baseName)
      toast.success("Pistas separadas listas para tocar")
    } catch (err: any) {
      setErrorMsg(err?.message || "Error al procesar el audio.")
    } finally {
      setProcessing(false)
    }
  }

  function handleLoadLocalStems(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    const tracks: StemTrack[] = files.map((file, idx) => {
      const lower = file.name.toLowerCase()
      let id = `stem_${idx}`
      let label = file.name.replace(/\.[^.]+$/, "")
      if (lower.includes("no_drum") || lower.includes("nodrum") || lower.includes("sin_bat")) {
        id = "no_drums"
        label = "Sin batería"
      } else if (lower.includes("drum") || lower.includes("bater")) {
        id = "drums"
        label = "Batería"
      } else if (lower.includes("bass") || lower.includes("bajo")) {
        id = "bass"
        label = "Bajo"
      } else if (lower.includes("vocal") || lower.includes("voz")) {
        id = "vocals"
        label = "Voz"
      } else if (lower.includes("other") || lower.includes("otro")) {
        id = "other"
        label = "Otros"
      }
      return {
        id,
        label,
        url: URL.createObjectURL(file),
        color: STEM_COLORS[id] || "bg-violet-600",
        volume: 1,
        muted: false,
        solo: false,
        downloadName: file.name,
      }
    })

    resetTracks(tracks, files.length === 1 ? files[0].name : `${files.length} pistas locales`)
    setErrorMsg("")
    setNotConfiguredHint(false)
    toast.success("Pistas locales cargadas")
    e.target.value = ""
  }

  function updateStem(id: string, patch: Partial<StemTrack>) {
    setStems((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  }

  if (!hasAccess) {
    return (
      <div className="max-w-xl mx-auto py-16 px-4 text-center space-y-3">
        <h1 className="text-xl font-bold text-neutral-900">Sección en laboratorio</h1>
        <p className="text-sm text-neutral-600">
          El separador de pistas (HTDemucs) está en pruebas internas y por ahora solo lo ve el administrador.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-neutral-900 text-white text-sm font-semibold"
        >
          Volver al inicio
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-violet-100 text-violet-700 text-[11px] font-bold uppercase tracking-wider">
            Lab · Solo Admin
          </span>
          <h1 className="text-2xl font-black tracking-tight text-neutral-900 mt-1.5">
            Separador de Pistas (HTDemucs)
          </h1>
          <p className="text-sm text-neutral-600 mt-0.5">
            Separa una canción en <strong>Batería</strong> y <strong>Sin batería</strong> (o 4 pistas) y practica con loop y velocidad como en Moises.
          </p>
        </div>
      </div>

      {/* Upload / Split Card */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
        <form
          onSubmit={handleSeparateWithModal}
          className="md:col-span-8 rounded-2xl border border-neutral-200 bg-white p-5 space-y-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-neutral-900">1. Separar con IA (Modal GPU)</h2>
            <div className="inline-flex rounded-lg bg-neutral-100 p-0.5 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMode("2stems")}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  mode === "2stems" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"
                }`}
              >
                2 pistas (Batería)
              </button>
              <button
                type="button"
                onClick={() => setMode("4stems")}
                className={`px-2.5 py-1 rounded-md cursor-pointer ${
                  mode === "4stems" ? "bg-white text-neutral-900 shadow-sm" : "text-neutral-600"
                }`}
              >
                4 pistas
              </button>
            </div>
          </div>

          <label className="block border-2 border-dashed border-neutral-200 hover:border-violet-400 rounded-xl p-5 text-center cursor-pointer transition-colors bg-neutral-50/70">
            <input
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null
                setSelectedFile(f)
                setErrorMsg("")
              }}
            />
            <p className="text-sm font-semibold text-neutral-800">
              {selectedFile ? selectedFile.name : "Haz clic para elegir tu canción (MP3, M4A, WAV)"}
            </p>
            <p className="text-xs text-neutral-500 mt-1">Máximo 15 MB · 6 minutos</p>
          </label>

          {errorMsg && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              <p className="font-semibold">{errorMsg}</p>
              {notConfiguredHint && (
                <p className="text-amber-800">
                  Tip: mientras despliegas Modal, usa el botón de la derecha para cargar pistas que ya separaste en tu Mac con UVR5 o <code>demucs</code>.
                </p>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={!selectedFile || processing}
            className="w-full py-3 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm font-bold transition-colors cursor-pointer"
          >
            {processing ? "Separando pistas (~20–40 s)..." : "Separar canción"}
          </button>
        </form>

        {/* Local stems bypass */}
        <div className="md:col-span-4 rounded-2xl border border-neutral-200 bg-white p-5 flex flex-col justify-between gap-4 shadow-sm">
          <div className="space-y-1.5">
            <h2 className="text-sm font-bold text-neutral-900">2. Cargar pistas locales</h2>
            <p className="text-xs text-neutral-600 leading-relaxed">
              ¿Ya separaste tu tema con <strong>UVR5</strong> o <strong>Demucs</strong> en tu Mac? Sube los archivos aquí (no salen de tu navegador).
            </p>
          </div>
          <label className="w-full py-3 px-4 rounded-xl border border-neutral-300 hover:bg-neutral-50 text-center text-xs font-bold text-neutral-800 cursor-pointer transition-colors">
            <input
              type="file"
              accept="audio/*"
              multiple
              className="hidden"
              onChange={handleLoadLocalStems}
            />
            Elegir archivos (drums / no_drums)
          </label>
        </div>
      </div>

      {/* Multi-track Player */}
      {stems.length > 0 && (
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 space-y-5 shadow-sm">
          {/* Hidden synced audio elements */}
          <div className="hidden">
            {stems.map((s) => (
              <audio
                key={s.id}
                ref={(el) => {
                  audioRefs.current[s.id] = el
                }}
                src={s.url}
                preload="auto"
                onLoadedMetadata={(e) => {
                  const d = e.currentTarget.duration
                  if (Number.isFinite(d) && d > 0) setDuration((prev) => Math.max(prev, d))
                }}
              />
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-4">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">Reproduciendo</p>
              <h3 className="text-base font-black text-neutral-900 truncate">{songTitle}</h3>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-neutral-500 font-semibold">Velocidad:</span>
              {SPEEDS.map((spd) => (
                <button
                  key={spd}
                  type="button"
                  onClick={() => setPlaybackRate(spd)}
                  className={`px-2 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                    playbackRate === spd
                      ? "bg-neutral-900 text-white"
                      : "bg-neutral-100 text-neutral-700 hover:bg-neutral-200"
                  }`}
                >
                  {spd}×
                </button>
              ))}
            </div>
          </div>

          {/* Transport + Seek + A-B Loop */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={togglePlay}
                className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-bold cursor-pointer"
              >
                {isPlaying ? "Pausar" : "Reproducir"}
              </button>
              <button
                type="button"
                onClick={() => seekAll(0)}
                className="px-3.5 py-2.5 rounded-xl border border-neutral-200 hover:bg-neutral-50 text-xs font-bold text-neutral-700 cursor-pointer"
              >
                Inicio
              </button>
              <div className="text-xs font-mono tabular-nums text-neutral-600 ml-auto">
                {formatTime(currentTime)} / {formatTime(duration)}
              </div>
            </div>

            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={currentTime}
              onChange={(e) => seekAll(Number(e.target.value))}
              className="w-full accent-violet-600 cursor-pointer"
            />

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => setLoopA(currentTime)}
                className="px-2.5 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 font-semibold text-neutral-700 cursor-pointer"
              >
                Loop A {loopA !== null ? `(${formatTime(loopA)})` : ""}
              </button>
              <button
                type="button"
                onClick={() => setLoopB(currentTime)}
                className="px-2.5 py-1 rounded-lg border border-neutral-200 hover:bg-neutral-50 font-semibold text-neutral-700 cursor-pointer"
              >
                Loop B {loopB !== null ? `(${formatTime(loopB)})` : ""}
              </button>
              {(loopA !== null || loopB !== null) && (
                <button
                  type="button"
                  onClick={() => {
                    setLoopA(null)
                    setLoopB(null)
                  }}
                  className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-800 font-semibold cursor-pointer"
                >
                  Limpiar loop
                </button>
              )}
            </div>
          </div>

          {/* Stem rows */}
          <div className="space-y-2.5 pt-2 border-t border-neutral-100">
            {stems.map((stem) => {
              const audible = anySolo ? stem.solo : !stem.muted
              return (
                <div
                  key={stem.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center gap-3 p-3 rounded-xl border transition-opacity ${
                    audible ? "border-neutral-200 bg-neutral-50/70" : "border-neutral-100 bg-neutral-50/30 opacity-60"
                  }`}
                >
                  <div className="flex items-center gap-2.5 w-36 flex-shrink-0">
                    <span className={`w-3 h-3 rounded-full ${stem.color}`} />
                    <span className="text-sm font-bold text-neutral-900 truncate">{stem.label}</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-shrink-0">
                    <button
                      type="button"
                      onClick={() => updateStem(stem.id, { muted: !stem.muted })}
                      className={`w-8 h-8 rounded-lg text-xs font-black cursor-pointer border ${
                        stem.muted
                          ? "bg-red-600 text-white border-red-600"
                          : "bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                      }`}
                      title="Silenciar"
                    >
                      M
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStem(stem.id, { solo: !stem.solo })}
                      className={`w-8 h-8 rounded-lg text-xs font-black cursor-pointer border ${
                        stem.solo
                          ? "bg-amber-500 text-white border-amber-500"
                          : "bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                      }`}
                      title="Solo esta pista"
                    >
                      S
                    </button>
                  </div>

                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={stem.volume}
                    onChange={(e) => updateStem(stem.id, { volume: Number(e.target.value) })}
                    className="flex-1 min-w-[100px] accent-violet-600 cursor-pointer"
                  />

                  <a
                    href={stem.url}
                    download={stem.downloadName}
                    className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-100 text-[11px] font-bold text-neutral-700 flex-shrink-0"
                  >
                    MP3
                  </a>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
