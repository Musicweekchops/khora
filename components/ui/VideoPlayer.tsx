"use client"

import React, { useEffect, useRef } from "react"

interface VideoPlayerProps {
  url: string
  title?: string
  startSeconds?: number
  onProgress?: (seconds: number, duration: number) => void
  onEnded?: () => void
}

export default function VideoPlayer({
  url,
  title,
  startSeconds = 0,
  onProgress,
  onEnded,
}: VideoPlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const seekedRef = useRef(false)
  const endedFiredRef = useRef(false)
  const onProgressRef = useRef(onProgress)
  const onEndedRef = useRef(onEnded)
  onProgressRef.current = onProgress
  onEndedRef.current = onEnded

  // Helper to extract video ID and provider
  const getEmbedInfo = (rawUrl: string) => {
    if (!rawUrl) return null

    // YouTube
    const ytMatch = rawUrl.match(/(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|youtu\.be)\/(?:watch\?v=)?(.+)/)
    if (ytMatch) {
      const id = ytMatch[1].split("&")[0]
      return { provider: "youtube" as const, id, hash: "" }
    }

    // Vimeo (soporta vimeo.com/ID, vimeo.com/ID/HASH y player.vimeo.com/video/ID?h=HASH)
    const playerVimeoMatch = rawUrl.match(/player\.vimeo\.com\/video\/(\d+)(?:\?[^#]*h=([a-zA-Z0-9]+))?/i)
    if (playerVimeoMatch) {
      return { provider: "vimeo" as const, id: playerVimeoMatch[1], hash: playerVimeoMatch[2] || "" }
    }
    const vimeoMatch = rawUrl.match(/(?:https?:\/\/)?(?:www\.)?vimeo\.com\/(\d+)(?:\/([a-zA-Z0-9]+))?/i)
    if (vimeoMatch) {
      return { provider: "vimeo" as const, id: vimeoMatch[1], hash: vimeoMatch[2] || "" }
    }

    return null
  }

  const embedInfo = getEmbedInfo(url)

  useEffect(() => {
    seekedRef.current = false
    endedFiredRef.current = false
  }, [url])

  useEffect(() => {
    if (!embedInfo || embedInfo.provider !== "vimeo") return

    const postToVimeo = (method: string, value?: any) => {
      const win = iframeRef.current?.contentWindow
      if (!win) return
      const payload = value !== undefined ? { method, value } : { method }
      win.postMessage(JSON.stringify(payload), "*")
    }

    const handleMessage = (event: MessageEvent) => {
      if (!event.origin || !/vimeo\.com$/i.test(new URL(event.origin).hostname)) return
      let data: any = event.data
      if (typeof data === "string") {
        try {
          data = JSON.parse(data)
        } catch {
          return
        }
      }
      if (!data) return

      if (data.event === "ready") {
        postToVimeo("addEventListener", "playProgress")
        postToVimeo("addEventListener", "timeupdate")
        postToVimeo("addEventListener", "finish")
        if (startSeconds > 5 && !seekedRef.current) {
          seekedRef.current = true
          postToVimeo("setCurrentTime", startSeconds)
        }
      } else if (data.event === "playProgress" || data.event === "timeupdate") {
        const sec = Math.floor(Number(data.data?.seconds || 0))
        const dur = Math.floor(Number(data.data?.duration || 0))
        if (sec > 0 && dur > 0) {
          onProgressRef.current?.(sec, dur)
          if (sec / dur >= 0.92 && !endedFiredRef.current) {
            endedFiredRef.current = true
            onEndedRef.current?.()
          }
        }
      } else if (data.event === "finish") {
        if (!endedFiredRef.current) {
          endedFiredRef.current = true
          onEndedRef.current?.()
        }
      }
    }

    window.addEventListener("message", handleMessage)
    return () => window.removeEventListener("message", handleMessage)
  }, [embedInfo?.provider, embedInfo?.id, startSeconds])

  if (!embedInfo) {
    return (
      <div className="bg-neutral-100 rounded-3xl p-8 text-center border-2 border-dashed border-neutral-200">
        <p className="text-neutral-500 font-medium">No se reconoce el formato de video para este enlace.</p>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="text-violet-600 font-bold hover:underline mt-2 inline-block"
        >
          Abrir en otra pestaña
        </a>
      </div>
    )
  }

  if (embedInfo.provider === "youtube") {
    const startParam = startSeconds > 5 ? `?start=${Math.floor(startSeconds)}` : ""
    return (
      <div className="relative w-full aspect-video rounded-[32px] overflow-hidden bg-black shadow-xl">
        <iframe
          src={`https://www.youtube.com/embed/${embedInfo.id}${startParam}`}
          title={title || "YouTube video player"}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 w-full h-full border-0"
        />
      </div>
    )
  }

  if (embedInfo.provider === "vimeo") {
    const params = new URLSearchParams({
      title: "0",
      byline: "0",
      portrait: "0",
      api: "1",
    })
    if (embedInfo.hash) params.set("h", embedInfo.hash)
    const timeFragment = startSeconds > 5 ? `#t=${Math.floor(startSeconds)}s` : ""
    return (
      <div className="relative w-full aspect-video rounded-[32px] overflow-hidden bg-black shadow-xl">
        <iframe
          ref={iframeRef}
          src={`https://player.vimeo.com/video/${embedInfo.id}?${params.toString()}${timeFragment}`}
          title={title || "Vimeo video player"}
          allow="autoplay; fullscreen; picture-in-picture"
          allowFullScreen
          className="absolute inset-0 w-full h-full border-0"
        />
      </div>
    )
  }

  return null
}
