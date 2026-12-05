"use client"

import React, { useEffect, useState, useCallback } from "react"
import { toast } from "sonner"
import {
  MessageCircle,
  Power,
  ShieldCheck,
  Plus,
  Trash2,
  RefreshCw,
  Sparkles,
  Send,
  PauseCircle,
  PlayCircle,
  Link2,
  QrCode,
  Wifi,
  WifiOff,
  Sliders,
} from "lucide-react"

interface BotConfig {
  enabled: boolean
  modo: "whitelist" | "todos"
  whitelist: string[]
  teacherId: string
  trialBookingUrl: string
  mpSubscriptionLink: string
  communityUrl?: string
  contactEmail: string
  enElEstudio?: boolean
  followupEnabled?: boolean
  delayMinSeg: number
  delayMaxSeg: number
  chatsPausados: string[]
  reglasPersonalizadas: string[]
  correcciones: string[]
}

interface WaMessage {
  id: string
  fromMe: boolean
  isBot: boolean
  body: string
  type: string
  timestamp: number
}

interface WaConversation {
  id: string
  name: string
  phone: string
  lastMessageAt: number
  mensajes: WaMessage[]
}

const DEFAULT_BRIDGE_URL = "http://localhost:3097"

export default function WhatsAppCopilotPage() {
  const [bridgeUrl, setBridgeUrl] = useState(DEFAULT_BRIDGE_URL)
  const [online, setOnline] = useState(false)
  const [waStatus, setWaStatus] = useState<string>("offline")
  const [qrCode, setQrCode] = useState<string | null>(null)
  const [phoneInfo, setPhoneInfo] = useState<{ pushname: string; wid: string } | null>(null)
  const [config, setConfig] = useState<BotConfig | null>(null)
  const [conversaciones, setConversaciones] = useState<WaConversation[]>([])
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null)

  // Inputs de configuración
  const [newWhitelistPhone, setNewWhitelistPhone] = useState("")
  const [newRule, setNewRule] = useState("")
  const [mpLinkInput, setMpLinkInput] = useState("")
  const [trialLinkInput, setTrialLinkInput] = useState("")
  const [savingConfig, setSavingConfig] = useState(false)

  // Simulador / Vista Previa IA
  const [previewPrompt, setPreviewPrompt] = useState("")
  const [previewReply, setPreviewReply] = useState("")
  const [loadingPreview, setLoadingPreview] = useState(false)
  const [sendingManual, setSendingManual] = useState(false)

  const fetchBridgeState = useCallback(async () => {
    try {
      const [stRes, syncRes] = await Promise.all([
        fetch(`${bridgeUrl}/api/status`, { cache: "no-store" }),
        fetch(`${bridgeUrl}/api/sync`, { cache: "no-store" }),
      ])
      if (!stRes.ok) throw new Error("Bridge offline")

      const stData = await stRes.json()
      setOnline(true)
      setWaStatus(stData.status || "initializing")
      setQrCode(stData.qr || null)
      setPhoneInfo(stData.phoneInfo || null)
      if (stData.config) {
        setConfig(stData.config)
        setMpLinkInput((prev) => (prev === "" ? stData.config.mpSubscriptionLink || "" : prev))
        setTrialLinkInput((prev) => (prev === "" ? stData.config.trialBookingUrl || "" : prev))
      }

      if (syncRes.ok) {
        const syncData = await syncRes.json()
        const list = syncData.conversaciones || []
        setConversaciones(list)
        if (list.length > 0 && !selectedConvId) {
          setSelectedConvId(list[0].id)
        }
      }
    } catch {
      setOnline(false)
      setWaStatus("offline")
      setQrCode(null)
    }
  }, [bridgeUrl, selectedConvId])

  useEffect(() => {
    fetchBridgeState()
    const timer = setInterval(fetchBridgeState, 4000)
    return () => clearInterval(timer)
  }, [fetchBridgeState])

  async function patchConfig(patch: Partial<BotConfig>, successMsg?: string) {
    setSavingConfig(true)
    try {
      const res = await fetch(`${bridgeUrl}/api/config`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Error guardando configuración")
      setConfig(data.config)
      if (successMsg) toast.success(successMsg)
    } catch (err: any) {
      toast.error(err?.message || "No se pudo conectar con el Bridge")
    } finally {
      setSavingConfig(false)
    }
  }

  async function handleAddWhitelist() {
    if (!config) return
    const clean = newWhitelistPhone.replace(/\D/g, "")
    if (clean.length < 8) {
      toast.error("Ingresa un número válido (ej: 56912345678)")
      return
    }
    if (config.whitelist.includes(clean)) {
      toast.info("Ese número ya está en la Lista Blanca")
      return
    }
    await patchConfig({ whitelist: [...config.whitelist, clean] }, "Número agregado a la Lista Blanca")
    setNewWhitelistPhone("")
  }

  async function handleRemoveWhitelist(phone: string) {
    if (!config) return
    await patchConfig(
      { whitelist: config.whitelist.filter((p) => p !== phone) },
      "Número eliminado de la Lista Blanca"
    )
  }

  async function handleAddRule() {
    if (!config || !newRule.trim()) return
    await patchConfig(
      { reglasPersonalizadas: [...(config.reglasPersonalizadas || []), newRule.trim()] },
      "Regla agregada al conocimiento del agente"
    )
    setNewRule("")
  }

  async function handleRemoveRule(idx: number) {
    if (!config) return
    const next = (config.reglasPersonalizadas || []).filter((_, i) => i !== idx)
    await patchConfig({ reglasPersonalizadas: next }, "Regla eliminada")
  }

  async function handleToggleChatPause(convId: string) {
    try {
      const res = await fetch(`${bridgeUrl}/api/chat-toggle`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ convId }),
      })
      const data = await res.json()
      if (res.ok && data.ok && config) {
        setConfig({ ...config, chatsPausados: data.chatsPausados || [] })
        toast.success("Estado de pausa del chat actualizado")
      }
    } catch {
      toast.error("No se pudo actualizar el chat")
    }
  }

  async function handleSuggestPreview(convId?: string) {
    setLoadingPreview(true)
    setPreviewReply("")
    try {
      const res = await fetch(`${bridgeUrl}/api/sugerir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          convId: convId || selectedConvId || "simulador@c.us",
          textoPrueba: previewPrompt.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Error generando sugerencia")
      setPreviewReply(data.sugerencia || "")
    } catch (err: any) {
      toast.error(err?.message || "No se pudo generar la vista previa")
    } finally {
      setLoadingPreview(false)
    }
  }

  async function handleSendApprovedReply() {
    if (!selectedConvId || !previewReply.trim()) return
    setSendingManual(true)
    try {
      const res = await fetch(`${bridgeUrl}/api/enviar`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ convId: selectedConvId, texto: previewReply.trim() }),
      })
      const data = await res.json()
      if (!res.ok || !data.ok) throw new Error(data.error || "Error enviando mensaje")
      toast.success("Mensaje enviado por WhatsApp Business")
      setPreviewReply("")
      fetchBridgeState()
    } catch (err: any) {
      toast.error(err?.message || "No se pudo enviar el mensaje")
    } finally {
      setSendingManual(false)
    }
  }

  const activeConv = conversaciones.find((c) => c.id === selectedConvId) || null
  const isChatPaused = Boolean(
    activeConv && config?.chatsPausados?.includes(activeConv.id)
  )

  return (
    <div className="space-y-6 pb-16">
      {/* Header + Estado + Kill Switch */}
      <div className="bg-white rounded-3xl border border-neutral-100 p-6 md:p-8 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-emerald-50 text-emerald-700 border border-emerald-200">
              <MessageCircle className="w-3.5 h-3.5" /> WhatsApp Business Copilot
            </span>
            {online && waStatus === "ready" ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                <Wifi className="w-3.5 h-3.5" /> Conectado ({phoneInfo?.pushname || "WhatsApp Business"})
              </span>
            ) : online && waStatus === "qr" ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                <QrCode className="w-3.5 h-3.5" /> Esperando escaneo de QR
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-neutral-100 text-neutral-500">
                <WifiOff className="w-3.5 h-3.5" /> Bridge local apagado ({bridgeUrl})
              </span>
            )}
          </div>
          <h1 className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight">
            Agente WhatsApp de Khora
          </h1>
          <p className="text-xs md:text-sm text-neutral-500 font-medium">
            Controla respuestas automáticas, Lista Blanca de pruebas, links de pago y bandeja en vivo (puerto 3097).
          </p>
        </div>

        <div className="flex flex-col items-start lg:items-end gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            {config && (
              <>
                {/* Selector inequívoco de 2 estados: Fuera vs En el estudio */}
                <div
                  className="inline-flex items-center p-1 rounded-2xl bg-neutral-100 border border-neutral-200/80"
                  role="group"
                  aria-label="Ubicación actual en el estudio"
                >
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() =>
                      config.enElEstudio &&
                      patchConfig(
                        { enElEstudio: false },
                        "🚗 Marcado: Fuera del estudio (responderá 'Voy en camino!')"
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                      !config.enElEstudio
                        ? "bg-amber-500 text-white shadow-sm"
                        : "text-neutral-500 hover:text-neutral-800"
                    }`}
                  >
                    <span>🚗 Fuera</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingConfig}
                    onClick={() =>
                      !config.enElEstudio &&
                      patchConfig(
                        { enElEstudio: true },
                        "📍 Marcado: Ya estás en el estudio"
                      )
                    }
                    className={`px-3 py-1.5 rounded-xl text-xs font-black transition-all flex items-center gap-1.5 ${
                      config.enElEstudio
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-neutral-500 hover:text-neutral-800"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        config.enElEstudio ? "bg-emerald-200 animate-pulse" : "bg-neutral-300"
                      }`}
                    />
                    <span>📍 En el estudio</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    patchConfig(
                      { followupEnabled: config.followupEnabled === false },
                      config.followupEnabled === false
                        ? "Seguimiento automático 24h ACTIVADO (L–V 13–15 / 18–20 · Sáb 13h)"
                        : "Seguimiento automático 24h APAGADO"
                    )
                  }
                  disabled={savingConfig}
                  title="Retoma automáticamente leads sin respuesta (24h–72h) en horario amigable con 2–3 min de diferencia"
                  className={`px-4 py-2.5 rounded-2xl text-xs font-black border transition-all flex items-center gap-2 ${
                    config.followupEnabled !== false
                      ? "bg-sky-50 text-sky-800 border-sky-200 hover:bg-sky-100"
                      : "bg-neutral-50 text-neutral-500 border-neutral-200 hover:bg-neutral-100"
                  }`}
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{config.followupEnabled !== false ? "Seguimiento 24h: ON" : "Seguimiento 24h: OFF"}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    patchConfig(
                      { modo: config.modo === "whitelist" ? "todos" : "whitelist" },
                      config.modo === "whitelist"
                        ? "Modo cambiado a TODOS los chats"
                        : "Modo cambiado a LISTA BLANCA (solo pruebas)"
                    )
                  }
                  disabled={savingConfig}
                  className={`px-4 py-2.5 rounded-2xl text-xs font-black border transition-all flex items-center gap-2 ${
                    config.modo === "whitelist"
                      ? "bg-violet-50 text-violet-700 border-violet-200 hover:bg-violet-100"
                      : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>{config.modo === "whitelist" ? "Modo: Lista Blanca" : "Modo: Todos los Chats"}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    patchConfig(
                      { enabled: !config.enabled },
                      !config.enabled
                        ? "Auto-respuesta ENCENDIDA"
                        : "Kill Switch activado: auto-respuesta APAGADA"
                    )
                  }
                  disabled={savingConfig}
                  className={`px-5 py-2.5 rounded-2xl text-xs font-black transition-all flex items-center gap-2 shadow-sm ${
                    config.enabled
                      ? "bg-emerald-600 hover:bg-emerald-700 text-white"
                      : "bg-red-600 hover:bg-red-700 text-white"
                  }`}
                >
                  <Power className="w-4 h-4" />
                  <span>{config.enabled ? "Auto-respuesta: ON" : "Kill Switch: OFF"}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={fetchBridgeState}
              className="p-2.5 rounded-2xl bg-neutral-100 hover:bg-neutral-200 text-neutral-600"
              title="Refrescar estado"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>

          {config && (
            <p className="text-[11px] font-semibold text-neutral-500">
              {config.enElEstudio ? (
                <>
                  Estado actual: <strong className="text-emerald-700">En el estudio</strong> · Si un alumno escribe &ldquo;Llegué&rdquo;: Push (o &ldquo;Estoy en una clase, voy altiro!&rdquo; si estás en clase).
                </>
              ) : (
                <>
                  Estado actual: <strong className="text-amber-700">Fuera del estudio</strong> · Si un alumno escribe &ldquo;Llegué&rdquo;: Push + responde &ldquo;Voy en camino!&rdquo;.
                </>
              )}
            </p>
          )}
        </div>
      </div>

      {/* Instrucciones de encendido si el bridge está offline */}
      {!online && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-3xl p-6 space-y-3">
          <h3 className="text-sm font-black text-amber-950">
            El puente local de WhatsApp no está corriendo todavía
          </h3>
          <p className="text-xs text-amber-900/80 leading-relaxed">
            Para vincular tu WhatsApp Business (sin afectar PodFlow), abre tu terminal y ejecuta:
          </p>
          <pre className="bg-neutral-900 text-emerald-300 text-xs font-mono p-4 rounded-2xl overflow-x-auto">
            cd /Users/arnaldoallende/Documents/GitHub/khora/scripts/whatsapp_bridge_khora && npm start
          </pre>
          <div className="flex items-center gap-2 pt-1">
            <span className="text-[11px] font-bold text-amber-900">URL del Bridge:</span>
            <input
              type="text"
              value={bridgeUrl}
              onChange={(e) => setBridgeUrl(e.target.value)}
              className="px-3 py-1.5 rounded-xl border border-amber-300 bg-white text-xs font-mono text-neutral-800 w-64"
            />
          </div>
        </div>
      )}

      {/* Tarjeta de escaneo de QR cuando está esperando vinculación */}
      {online && waStatus === "qr" && qrCode && (
        <div className="bg-white rounded-3xl border border-violet-200 p-6 md:p-8 shadow-sm flex flex-col md:flex-row items-center gap-8">
          <div className="p-4 bg-white rounded-2xl border border-neutral-200 shadow-sm shrink-0">
            <img
              src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(qrCode)}`}
              alt="QR WhatsApp Business Khora"
              className="w-[220px] h-[220px]"
            />
          </div>
          <div className="space-y-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-violet-600">
              Vinculación única (sesión persistente)
            </span>
            <h3 className="text-xl font-black text-neutral-900">
              Escanea con tu WhatsApp Business
            </h3>
            <ol className="text-xs text-neutral-600 space-y-1.5 list-decimal list-inside font-medium">
              <li>Abre <strong>WhatsApp Business</strong> en tu teléfono.</li>
              <li>Ve a <strong>Dispositivos vinculados → Vincular dispositivo</strong>.</li>
              <li>Escanea este código QR. La sesión quedará guardada para futuros reinicios.</li>
            </ol>
          </div>
        </div>
      )}

      {/* Panel de Configuración (Lista Blanca + Links + Reglas) */}
      {online && config && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Lista Blanca */}
          <div className="bg-white rounded-3xl border border-neutral-100 p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-black text-neutral-900 text-sm flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-violet-600" />
                Lista Blanca de Pruebas ({config.whitelist.length})
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                En modo Lista Blanca, el bot solo responde automáticamente a estos números.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newWhitelistPhone}
                onChange={(e) => setNewWhitelistPhone(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddWhitelist()}
                placeholder="Ej: 56912345678"
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono text-neutral-800 outline-none focus:border-violet-500"
              />
              <button
                type="button"
                onClick={handleAddWhitelist}
                disabled={savingConfig}
                className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" /> Sumar
              </button>
            </div>

            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {config.whitelist.length === 0 ? (
                <p className="text-xs text-neutral-400 italic py-2">
                  Aún no hay números en la Lista Blanca.
                </p>
              ) : (
                config.whitelist.map((phone) => (
                  <div
                    key={phone}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-neutral-50 border border-neutral-100 text-xs"
                  >
                    <span className="font-mono font-bold text-neutral-800">+{phone}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveWhitelist(phone)}
                      className="text-neutral-400 hover:text-red-600 p-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Links de Pago y Agendamiento */}
          <div className="bg-white rounded-3xl border border-neutral-100 p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-black text-neutral-900 text-sm flex items-center gap-2">
                <Link2 className="w-4 h-4 text-emerald-600" />
                Links Oficiales (Prueba y Suscripción MP)
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                El agente entrega estos enlaces cuando un interesado quiere agendar o suscribirse.
              </p>
            </div>

            <div className="space-y-3">
              <div>
                <label className="text-[10px] font-black uppercase text-neutral-500 block mb-1">
                  Link Clase de Prueba ($25.000)
                </label>
                <input
                  type="url"
                  value={trialLinkInput}
                  onChange={(e) => setTrialLinkInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono text-neutral-800 outline-none focus:border-emerald-500"
                />
              </div>

              <div>
                <label className="text-[10px] font-black uppercase text-neutral-500 block mb-1">
                  Link Suscripción Automática MP ($83.700)
                </label>
                <input
                  type="url"
                  value={mpLinkInput}
                  onChange={(e) => setMpLinkInput(e.target.value)}
                  placeholder="https://www.mercadopago.cl/subscriptions/checkout?..."
                  className="w-full px-3 py-2 rounded-xl border border-neutral-200 text-xs font-mono text-neutral-800 outline-none focus:border-emerald-500"
                />
              </div>

              <button
                type="button"
                onClick={() =>
                  patchConfig(
                    {
                      trialBookingUrl: trialLinkInput.trim(),
                      mpSubscriptionLink: mpLinkInput.trim(),
                    },
                    "Links guardados en el agente"
                  )
                }
                disabled={savingConfig}
                className="w-full py-2.5 rounded-xl bg-neutral-900 hover:bg-emerald-600 text-white text-xs font-black transition-colors"
              >
                Guardar Links
              </button>
            </div>
          </div>

          {/* Reglas personalizadas */}
          <div className="bg-white rounded-3xl border border-neutral-100 p-6 shadow-sm space-y-4">
            <div>
              <h3 className="font-black text-neutral-900 text-sm flex items-center gap-2">
                <Sliders className="w-4 h-4 text-sky-600" />
                Reglas Adicionales ({config.reglasPersonalizadas?.length || 0})
              </h3>
              <p className="text-[11px] text-neutral-500 mt-0.5">
                Ajustes rápidos de tono, comunidad o avisos temporales sin tocar código.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newRule}
                onChange={(e) => setNewRule(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleAddRule()}
                placeholder="Ej: En enero solo hacemos clases online"
                className="flex-1 px-3 py-2 rounded-xl border border-neutral-200 text-xs text-neutral-800 outline-none focus:border-sky-500"
              />
              <button
                type="button"
                onClick={handleAddRule}
                disabled={savingConfig}
                className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black"
              >
                +
              </button>
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto">
              {(config.reglasPersonalizadas || []).map((rule, idx) => (
                <div
                  key={idx}
                  className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl bg-neutral-50 border border-neutral-100 text-xs"
                >
                  <span className="text-neutral-700 font-medium leading-snug">{rule}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveRule(idx)}
                    className="text-neutral-400 hover:text-red-600 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Bandeja en vivo + Vista Previa / Sugerencia IA */}
      {online && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Lista de conversaciones */}
          <div className="bg-white rounded-3xl border border-neutral-100 p-5 shadow-sm space-y-3">
            <h3 className="font-black text-neutral-900 text-sm">
              Conversaciones Recientes ({conversaciones.length})
            </h3>
            <div className="space-y-1.5 max-h-[420px] overflow-y-auto">
              {conversaciones.length === 0 ? (
                <p className="text-xs text-neutral-400 py-8 text-center">
                  Cuando entren mensajes en WhatsApp Business aparecerán aquí en vivo.
                </p>
              ) : (
                conversaciones.map((c) => {
                  const selected = c.id === selectedConvId
                  const paused = config?.chatsPausados?.includes(c.id)
                  const lastMsg = c.mensajes[c.mensajes.length - 1]
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedConvId(c.id)}
                      className={`w-full text-left p-3 rounded-2xl border transition-all ${
                        selected
                          ? "bg-violet-50 border-violet-200"
                          : "bg-neutral-50/60 border-neutral-100 hover:bg-neutral-100/70"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-neutral-900 truncate">
                          {c.name || c.phone}
                        </span>
                        {paused && (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                            PAUSADO
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-500 truncate mt-0.5">
                        {lastMsg?.body || "—"}
                      </p>
                    </button>
                  )
                })
              )}
            </div>
          </div>

          {/* Chat activo + Simulador / Sugerencia IA */}
          <div className="lg:col-span-2 bg-white rounded-3xl border border-neutral-100 p-6 shadow-sm flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-3 border-b border-neutral-100 pb-3">
              <div>
                <h3 className="font-black text-neutral-900 text-sm">
                  {activeConv ? `${activeConv.name} (+${activeConv.phone})` : "Simulador / Vista Previa IA"}
                </h3>
                <p className="text-[11px] text-neutral-500">
                  Prueba respuestas sin enviarlas al cliente o aprueba una sugerencia en 1 clic.
                </p>
              </div>
              {activeConv && (
                <div className="flex items-center gap-2 flex-wrap">
                  {config &&
                    activeConv.phone &&
                    !config.whitelist.some((w) => w.slice(-8) === activeConv.phone.slice(-8)) && (
                      <button
                        type="button"
                        onClick={() =>
                          patchConfig(
                            { whitelist: [...config.whitelist, activeConv.phone] },
                            `${activeConv.name || activeConv.phone} autorizado en Lista Blanca`
                          )
                        }
                        className="px-3 py-1.5 rounded-xl text-xs font-black bg-violet-50 text-violet-700 border border-violet-200 hover:bg-violet-100 flex items-center gap-1"
                      >
                        <Plus className="w-3.5 h-3.5" /> Autorizar en Pruebas
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={() => handleToggleChatPause(activeConv.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 ${
                      isChatPaused
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-amber-50 text-amber-800 border border-amber-200"
                    }`}
                  >
                    {isChatPaused ? (
                      <>
                        <PlayCircle className="w-3.5 h-3.5" /> Reanudar bot en este chat
                      </>
                    ) : (
                      <>
                        <PauseCircle className="w-3.5 h-3.5" /> Silenciar este chat
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {/* Historial del chat seleccionado */}
            {activeConv && (
              <div className="space-y-2 max-h-60 overflow-y-auto bg-neutral-50 rounded-2xl p-4 border border-neutral-100">
                {activeConv.mensajes.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.fromMe ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[80%] px-3.5 py-2 rounded-2xl text-xs leading-relaxed ${
                        m.fromMe
                          ? m.isBot
                            ? "bg-violet-600 text-white"
                            : "bg-neutral-900 text-white"
                          : "bg-white border border-neutral-200 text-neutral-800"
                      }`}
                    >
                      <p className="whitespace-pre-line">{m.body}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Caja de Vista Previa IA */}
            <div className="space-y-3 pt-2 border-t border-neutral-100">
              <div className="flex gap-2">
                <input
                  type="text"
                  value={previewPrompt}
                  onChange={(e) => setPreviewPrompt(e.target.value)}
                  placeholder="Escribe una pregunta de prueba (o déjalo vacío para responder al último mensaje del chat)..."
                  className="flex-1 px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs text-neutral-800 outline-none focus:border-violet-500"
                />
                <button
                  type="button"
                  onClick={() => handleSuggestPreview(activeConv?.id)}
                  disabled={loadingPreview}
                  className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{loadingPreview ? "Pensando..." : "Sugerir IA"}</span>
                </button>
              </div>

              {previewReply && (
                <div className="bg-violet-50/70 border border-violet-200 rounded-2xl p-4 space-y-3">
                  <textarea
                    rows={3}
                    value={previewReply}
                    onChange={(e) => setPreviewReply(e.target.value)}
                    className="w-full bg-white rounded-xl border border-violet-200 p-3 text-xs text-neutral-800 outline-none"
                  />
                  {activeConv && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleSendApprovedReply}
                        disabled={sendingManual}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black flex items-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{sendingManual ? "Enviando..." : "Enviar al cliente"}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
