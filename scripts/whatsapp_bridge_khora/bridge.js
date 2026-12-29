import fs from "fs"
import path from "path"
import http from "http"
import { fileURLToPath } from "url"
import dotenv from "dotenv"
import qrcode from "qrcode-terminal"
import pkg from "whatsapp-web.js"
import { generarGiftCardPdfBase64 } from "./giftcard_pdf.js"
import {
  construirSystemPrompt,
  detectarComportamientoLead,
  detectarConversacionPostergada,
  esClienteOcupadoAhora,
  esConsultaDeClasesAlumno,
  esConsultaReagendamientoAlumno,
  esAgradecimientoODespedida,
  esFrenoInmediatoOcupado,
  esMensajeDeLlegada,
  esPeticionDireccionExacta,
  esSaludoPuro,
  esSenalAccionOConfirmacion,
  esTemaSensibleOPersonal,
} from "./conocimiento.js"
import {
  buscarAlumnoPorTelefono,
  calcularTemperaturaObjetivaLead,
  consultarDisponibilidadProxima,
  crearClienteSupabase,
  enviarEventoMetaCapi,
  estaEnClaseAhora,
  extraerEtiquetasAccion,
  guardarLeadCrmWhatsApp,
  limpiarEtiquetas,
  normalizarTelefono,
  reagendarClaseAlumno,
  refrescarCacheAlumnos,
  registrarIntencionHorarioWaitlist,
  telefonosCoinciden,
  verificarPagoOReservaEnVivo,
} from "./agendamiento.js"
import { enviarAlertaAdminPush } from "./notificaciones_push.js"
import {
  estaEnVentanaSeguimiento,
  generarMensajeCupoLiberadoGemini,
  generarMensajeSeguimientoGemini,
  marcarAvisoWaitlistEnviado,
  marcarSeguimientoEnviado,
  obtenerCuposLiberadosWaitlist,
  obtenerLeadsElegiblesSeguimiento,
} from "./seguimiento.js"

const { Client, LocalAuth, MessageMedia } = pkg
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const GIFTCARD_MOCKUP_PATH = path.join(__dirname, "assets", "giftcard_mockup.png")

// Cargar variables desde .env local del bridge o .env.local de la raíz de Khora
dotenv.config({ path: path.join(__dirname, ".env") })
dotenv.config({ path: path.resolve(__dirname, "../../.env.local") })

const PORT = Number(process.env.KHORA_WA_PORT || 3097)
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY || ""
const SUPABASE_URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || ""
const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""

const CONFIG_PATH = path.join(__dirname, "bot_config.json")
const SYNC_PATH = path.join(__dirname, "sync_data.json")
const AUTH_PATH = path.join(__dirname, ".wwebjs_auth_khora")
const NEWSLETTER_WELCOMED_PATH = path.join(__dirname, "newsletter_welcomed.json")
const SCHEDULED_MESSAGES_PATH = path.join(__dirname, "scheduled_messages.json")

function cargarMensajesProgramados() {
  try {
    if (fs.existsSync(SCHEDULED_MESSAGES_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(SCHEDULED_MESSAGES_PATH, "utf-8"))
      return Array.isArray(parsed) ? parsed : []
    }
  } catch {
    // ignore
  }
  return []
}

function guardarMensajesProgramados(lista) {
  try {
    fs.writeFileSync(SCHEDULED_MESSAGES_PATH, JSON.stringify(lista, null, 2), "utf-8")
  } catch (err) {
    console.warn("[Mensajes Programados] Error guardando:", err?.message || err)
  }
}

function santiagoFechaHoraAMs(fechaStr, horaStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaStr || ""))) return null
  const cleanH = String(horaStr || "09:00").trim().slice(0, 5)
  if (!/^\d{2}:\d{2}$/.test(cleanH)) return null
  try {
    const probe = new Date(`${fechaStr}T${cleanH}:00Z`)
    const tzPart =
      new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Santiago",
        timeZoneName: "shortOffset",
      })
        .formatToParts(probe)
        .find((p) => p.type === "timeZoneName")?.value || "GMT-3"
    const m = tzPart.match(/GMT([+-]\d{1,2})(?::?(\d{2}))?/i)
    if (m) {
      const sign = m[1].startsWith("-") ? "-" : "+"
      const hh = String(Math.abs(Number(m[1]))).padStart(2, "0")
      const mm = m[2] || "00"
      return new Date(`${fechaStr}T${cleanH}:00${sign}${hh}:${mm}`).getTime()
    }
  } catch {
    // fallback -03:00
  }
  return new Date(`${fechaStr}T${cleanH}:00-03:00`).getTime()
}

function cargarNewsletterWelcomed() {
  try {
    return JSON.parse(fs.readFileSync(NEWSLETTER_WELCOMED_PATH, "utf-8"))
  } catch {
    return {}
  }
}

function marcarNewsletterWelcomed(phone) {
  const clean = normalizarTelefono(phone)
  if (!clean) return
  const data = cargarNewsletterWelcomed()
  data[clean] = new Date().toISOString()
  try {
    fs.writeFileSync(NEWSLETTER_WELCOMED_PATH, JSON.stringify(data, null, 2), "utf-8")
  } catch {
    // opcional
  }
}

const supabase = crearClienteSupabase(SUPABASE_URL, SUPABASE_KEY)

// =============================================================================
// Persistencia de configuración y caché de conversaciones
// =============================================================================
function cargarConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_PATH, "utf-8")
    return JSON.parse(raw)
  } catch {
    return {
      enabled: false,
      modo: "whitelist",
      whitelist: [],
      teacherId: "c11c7098-758d-45e2-84cf-f6552af6c5db",
      trialBookingUrl: "https://khora.cl/agendar?p=arnaldo-allende-fdaa&src=khora_agent",
      giftUrl: "https://khora.cl/regalar?p=arnaldo-allende-fdaa&src=khora_agent",
      mpSubscriptionLink: "",
      contactEmail: "arnaldoallendeb@gmail.com",
      syncToAddressbook: true,
      followupEnabled: true,
      humanTakeoverAutomatico: false,
      delayMinSeg: 4,
      delayMaxSeg: 8,
      chatsPausados: [],
      reglasPersonalizadas: [],
      correcciones: [],
    }
  }
}

let botConfig = cargarConfig()

function guardarConfig(nuevaConfig) {
  botConfig = { ...botConfig, ...nuevaConfig }
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(botConfig, null, 2), "utf-8")
  return botConfig
}

function cargarSyncData() {
  try {
    const raw = fs.readFileSync(SYNC_PATH, "utf-8")
    return JSON.parse(raw)
  } catch {
    return { conversaciones: {} }
  }
}

let syncData = cargarSyncData()

function guardarSyncData() {
  try {
    fs.writeFileSync(SYNC_PATH, JSON.stringify(syncData, null, 2), "utf-8")
  } catch (err) {
    console.warn("[Sync] Error guardando sync_data.json:", err?.message)
  }
}

// Limpia nombres de perfil sucios y evita duplicar etiquetas ("Christian Lead · Lead Khora" -> "Christian")
function limpiarNombreContacto(raw) {
  const sinEtiquetas = String(raw || "")
    .replace(/·?\s*Lead\s*Khora/gi, " ")
    .replace(/\((?:Apod\.?[^)]*)\)/gi, " ")
    .replace(/\b(Lead|Apod)\b/gi, " ")
  const soloLetras = sinEtiquetas
    .replace(/[^\p{L}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  if (soloLetras.length < 2) return ""
  return soloLetras
    .split(" ")
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ")
}

function registrarMensajeEnHistorial(convId, { fromMe, senderName, phone, body, type, timestamp, isBot, quotedBody }) {
  if (!syncData.conversaciones[convId]) {
    syncData.conversaciones[convId] = {
      id: convId,
      name: senderName || phone || convId,
      phone: phone || normalizarTelefono(convId),
      lastMessageAt: timestamp || Date.now(),
      mensajes: [],
    }
  }
  const conv = syncData.conversaciones[convId]
  if (senderName && !fromMe) {
    const prevLimpio = limpiarNombreContacto(conv.name)
    const nuevoLimpio = limpiarNombreContacto(senderName)
    if (nuevoLimpio || !prevLimpio) conv.name = senderName
  }
  if (phone) conv.phone = phone
  conv.lastMessageAt = timestamp || Date.now()
  conv.mensajes.push({
    id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    fromMe: Boolean(fromMe),
    isBot: Boolean(isBot),
    body: String(body || ""),
    quotedBody: quotedBody ? String(quotedBody).slice(0, 300) : undefined,
    type: type || "chat",
    timestamp: timestamp || Date.now(),
  })
  if (conv.mensajes.length > 40) {
    conv.mensajes = conv.mensajes.slice(-40)
  }
  guardarSyncData()
}

// =============================================================================
// Estado aislado por conversación (multi-atención simultánea)
// =============================================================================
let connectionStatus = "initializing" // initializing | qr | ready | disconnected
let currentQr = null
let connectedPhoneInfo = null

const debounceTimers = new Map()
const respondiendoChats = new Set()
const chatsPendientesReintentar = new Set()
const mediaRecientePorChat = new Map() // convId -> { mimeType, base64, isAudio, expiresAt }
const botSentIds = new Map() // msgId -> expiresAt
const botPendingTexts = new Map() // normalizedText -> expiresAt (global 60s para cubrir @lid vs @c.us)
const botPendingMediaChats = new Map() // convId -> expiresAt (cubre race condition en envíos de imágenes del bot)
const lidToPhoneCache = new Map() // convId (@lid) -> real phone digits (e.g. 56956597872)
const silencioTemporalPorChat = new Map() // convId -> { until: number, motivo: string }
const ultimoMensajeHumanoPorChat = new Map() // convId -> timestamp ms

function silenciarChatTemporalmente(convId, duracionMs, motivo) {
  const until = Date.now() + duracionMs
  const existente = silencioTemporalPorChat.get(convId)
  if (!existente || until > existente.until) {
    silencioTemporalPorChat.set(convId, { until, motivo })
  }
}

function estaSilenciadoTemporalmente(convId) {
  const entry = silencioTemporalPorChat.get(convId)
  if (!entry) return null
  if (Date.now() >= entry.until) {
    silencioTemporalPorChat.delete(convId)
    return null
  }
  return entry
}

async function aplicarEtiquetaWhatsApp(convId, temperatura = "TIBIO") {
  try {
    if (typeof waClient.getLabels !== "function") return null
    const labels = await waClient.getLabels()
    if (!labels || labels.length === 0) return null

    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")

    const temp = String(temperatura || "TIBIO").toUpperCase()
    const searchPatterns =
      temp === "CALIENTE"
        ? [/cliente potencial/, /caliente/, /hot/, /interesad/, /prospecto/, /lead/]
        : temp === "TIBIO"
          ? [/seguimiento/, /cliente potencial/, /tibio/, /prospecto/, /lead/]
          : [/seguimiento/, /cliente potencial/, /frio/, /prospecto/, /lead/]

    let matched = null
    for (const rx of searchPatterns) {
      matched = labels.find((l) => rx.test(norm(l.name)))
      if (matched) break
    }
    if (!matched) return null

    await waClient.addOrRemoveLabels([matched.id], [convId])
    console.log(`🏷️  [WA Label] Chat ${convId} etiquetado como "${matched.name}"`)
    return matched.name
  } catch (err) {
    console.warn("[WA Label] No se pudo aplicar etiqueta:", err?.message || err)
    return null
  }
}

async function aplicarEtiquetaExactaWhatsApp(convId, patrones = []) {
  try {
    if (!convId || typeof waClient.getLabels !== "function") return null
    const labels = await waClient.getLabels()
    if (!labels || labels.length === 0) return null
    const norm = (s) =>
      String(s || "")
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim()
    let matched = null
    for (const rx of patrones) {
      matched = labels.find((l) => rx.test(norm(l.name)))
      if (matched) break
    }
    if (!matched) return null
    await waClient.addOrRemoveLabels([matched.id], [convId])
    console.log(`🏷️  [WA Label] Chat ${convId} actualizado a "${matched.name}"`)
    return matched.name
  } catch (err) {
    console.warn("[WA Label] No se pudo actualizar etiqueta:", err?.message || err)
    return null
  }
}

async function guardarContactoWhatsApp(phoneDigits, nombreCompleto, { profileType = "", studentName = "" } = {}) {
  try {
    const cleanPhone = normalizarTelefono(phoneDigits)
    const cleanName = String(nombreCompleto || "").trim()
    if (cleanPhone.length < 8 || cleanName.length < 2 || /^\d+$/.test(cleanName)) return false

    const parts = cleanName
      .replace(/\blead\s+khora\b/gi, "")
      .replace(/\(apod\.?[^)]*\)/gi, "")
      .replace(/[·\-–—]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter(Boolean)
    if (parts.length === 0) return false
    const firstName = parts[0]
    const resto = parts.slice(1).join(" ")
    const isApoderado = String(profileType || "").toUpperCase() === "APODERADO"
    const studentFirst = limpiarNombreContacto(studentName).split(" ")[0] || ""
    let lastName = ""
    if (isApoderado) {
      const tagApod = studentFirst ? `(Apod. ${studentFirst})` : "(Apod.)"
      lastName = resto ? `${resto} ${tagApod} · Lead Khora` : `${tagApod} · Lead Khora`
    } else {
      lastName = resto ? `${resto} · Lead Khora` : "Lead Khora"
    }
    const syncToPhone = botConfig.syncToAddressbook !== false

    // 1. Intentar API oficial de whatsapp-web.js
    if (typeof waClient.saveOrEditAddressbookContact === "function") {
      try {
        await waClient.saveOrEditAddressbookContact(cleanPhone, firstName, lastName, syncToPhone)
        console.log(`📇 [WA Contacto] Guardado "${firstName} ${lastName}" (+${cleanPhone}) [syncTeléfono=${syncToPhone}]`)
        return true
      } catch (err1) {
        console.warn(`[WA Contacto] saveOrEditAddressbookContact falló (${err1?.message || err1}), probando fallback nuevo contacto...`)
      }
    }

    // 2. Fallback directo en Puppeteer con prevPhoneNumber: null (requerido por WA Web para contactos nuevos)
    if (waClient.pupPage) {
      await waClient.pupPage.evaluate(
        async (phoneNumber, fName, lName, sync) => {
          const mod = window.require("WAWebSaveContactAction")
          if (!mod || typeof mod.saveContactAction !== "function") {
            throw new Error("WAWebSaveContactAction no disponible en esta versión de WA Web")
          }
          return await mod.saveContactAction({
            firstName: fName,
            lastName: lName,
            phoneNumber,
            prevPhoneNumber: null,
            syncToAddressbook: sync,
            username: undefined,
          })
        },
        cleanPhone,
        firstName,
        lastName,
        syncToPhone
      )
      console.log(`📇 [WA Contacto] Guardado (fallback) "${firstName} ${lastName}" (+${cleanPhone}) [syncTeléfono=${syncToPhone}]`)
      return true
    }

    return false
  } catch (err) {
    console.warn("[WA Contacto] No se pudo guardar contacto:", err?.message || err)
    return false
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function resolverTelefonoReal(convId, contact = null) {
  if (!convId) return ""
  if (convId.endsWith("@c.us")) {
    return normalizarTelefono(convId)
  }
  if (lidToPhoneCache.has(convId)) {
    return lidToPhoneCache.get(convId)
  }

  // Intentar resolver @lid -> número real mediante whatsapp-web.js getContactLidAndPhone
  try {
    if (typeof waClient.getContactLidAndPhone === "function") {
      const res = await waClient.getContactLidAndPhone([convId])
      const pn = res?.[0]?.pn
      if (pn) {
        const realDigits = normalizarTelefono(pn)
        if (realDigits.length >= 8) {
          lidToPhoneCache.set(convId, realDigits)
          return realDigits
        }
      }
    }
  } catch {
    // Fallback a contact.number
  }

  const fromContact = normalizarTelefono(contact?.number || "")
  const rawLid = normalizarTelefono(convId)
  if (fromContact && fromContact !== rawLid && fromContact.length >= 8 && fromContact.length <= 13) {
    lidToPhoneCache.set(convId, fromContact)
    return fromContact
  }

  return rawLid
}

function limpiarCachesExpirados() {
  const now = Date.now()
  for (const [id, exp] of botSentIds.entries()) {
    if (exp <= now) botSentIds.delete(id)
  }
  for (const [cid, m] of mediaRecientePorChat.entries()) {
    if (m.expiresAt <= now) mediaRecientePorChat.delete(cid)
  }
}
setInterval(limpiarCachesExpirados, 60_000)

function esNumeroPermitido(phoneRaw) {
  if (botConfig.modo === "todos") return true
  const lista = Array.isArray(botConfig.whitelist) ? botConfig.whitelist : []
  return lista.some((allowed) => telefonosCoinciden(allowed, phoneRaw))
}

function normalizarMime(mime = "") {
  const base = String(mime || "").split(";")[0].trim().toLowerCase()
  if (base === "audio/opus" || base === "audio/ogg") return "audio/ogg"
  if (base === "audio/m4a" || base === "audio/x-m4a") return "audio/mp4"
  if (base === "audio/mpeg") return "audio/mp3"
  return base || "application/octet-stream"
}

let mediaDownloadQueue = Promise.resolve()

async function descargarMediaConReintentos(msg) {
  // Serializar descargas de media en Puppeteer para evitar colisiones cuando escriben 2+ chats a la vez
  const run = async () => {
    for (let intento = 1; intento <= 3; intento++) {
      try {
        const media = await Promise.race([
          msg.downloadMedia(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timeout_media")), 20_000)),
        ])
        if (media && media.data) {
          const sizeBytes = Buffer.byteLength(media.data, "base64")
          if (sizeBytes > 8 * 1024 * 1024) {
            console.warn("[Media] Archivo supera 8 MB, se omite descarga multimodal.")
            return null
          }
          const mimeType = normalizarMime(media.mimetype)
          const isAudio = mimeType.startsWith("audio/") || msg.type === "ptt" || msg.type === "audio"
          console.log(`🎙️ [Media] Descargado OK (${Math.round(sizeBytes / 1024)} KB · ${mimeType}${isAudio ? " · AUDIO" : ""})`)
          return { mimeType, base64: media.data, isAudio, downloadedAt: Date.now() }
        }
        console.warn(`[Media] Intento ${intento}/3 devolvió vacío (type=${msg.type})`)
      } catch (err) {
        console.warn(`[Media] Intento ${intento}/3 falló:`, err?.message || err)
      }
      if (intento < 3) await sleep(1500)
    }
    console.warn(`❌ [Media] No se pudo descargar media tras 3 intentos (type=${msg.type})`)
    return null
  }
  const job = mediaDownloadQueue.then(run, run)
  mediaDownloadQueue = job.catch(() => {})
  return job
}

async function transcribirAudioGemini(mediaInfo) {
  if (!GEMINI_API_KEY || !mediaInfo?.base64) return ""
  const modelos = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
  for (const model of modelos) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 35_000)
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: "Transcribe literalmente palabra por palabra este audio en español (Chile). Respeta términos musicales o de batería (hi-hat, ride, crash, caja, bombo, toms, doble pedal, platillos, etc.). Devuelve ÚNICAMENTE la transcripción exacta, sin comentarios, sin comillas y sin resumir.",
                },
                {
                  inlineData: {
                    mimeType: mediaInfo.mimeType,
                    data: mediaInfo.base64,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.0, maxOutputTokens: 600 },
        }),
      })
      clearTimeout(timer)
      if (!res.ok) continue
      const data = await res.json()
      const txt = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim()
      if (txt) return txt
    } catch (err) {
      clearTimeout(timer)
      console.warn(`[Audio STT] Error con ${model}:`, err?.message || err)
    }
  }
  return ""
}

async function describirImagenGemini(mediaInfo) {
  if (!GEMINI_API_KEY || !mediaInfo?.base64) return ""
  const modelos = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
  for (const model of modelos) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 30_000)
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: "Describe brevemente en 1 línea objetiva en español qué muestra esta imagen para contexto de auditoría de un profesor de batería (ej. comprobante de transferencia con monto/banco si se ve, foto de batería/platillo/partitura, captura de horarios o chat). Sin adornos ni comillas, máximo 220 caracteres.",
                },
                {
                  inlineData: {
                    mimeType: mediaInfo.mimeType,
                    data: mediaInfo.base64,
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.0, maxOutputTokens: 200 },
        }),
      })
      clearTimeout(timer)
      if (!res.ok) continue
      const data = await res.json()
      const txt = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .replace(/\s+/g, " ")
        .trim()
      if (txt) return txt.slice(0, 260)
    } catch (err) {
      clearTimeout(timer)
      console.warn(`[Imagen Vision] Error con ${model}:`, err?.message || err)
    }
  }
  return ""
}

// =============================================================================
// Llamada a Gemini (con ruteo inteligente para audio y timeout adaptativo)
// =============================================================================
async function generarRespuestaGemini({ convId, ultimoTexto, mediaInfo = null }) {
  if (!GEMINI_API_KEY) {
    throw new Error("Falta GEMINI_API_KEY en el entorno.")
  }

  const conv = syncData.conversaciones[convId]
  const phone = conv?.phone || normalizarTelefono(convId)

  const [contextoAlumno, disponibilidadTexto] = await Promise.all([
    buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phone),
    consultarDisponibilidadProxima(supabase, botConfig.teacherId, 14),
  ])

  // Verificación EN VIVO en Supabase de pago/reserva confirmada (sin esperar los 5 min del caché)
  const historialPrevio = conv?.mensajes || []
  const tieneLinkOAccionReciente =
    esSenalAccionOConfirmacion(ultimoTexto) ||
    historialPrevio.slice(-10).some(
      (m) =>
        /khora\.cl\/agendar/i.test(m.body || "") ||
        (!m.fromMe && esSenalAccionOConfirmacion(m.body || ""))
    )
  let reservaConfirmada = null
  if (
    (!contextoAlumno || contextoAlumno.status === "PROSPECT" || contextoAlumno.status === "TRIAL") &&
    (tieneLinkOAccionReciente || contextoAlumno?.status === "TRIAL")
  ) {
    reservaConfirmada = await verificarPagoOReservaEnVivo(supabase, botConfig.teacherId, phone)
  }

  if (reservaConfirmada?.confirmado || contextoAlumno?.isTrialConfirmed) {
    console.log(
      `🎉 [Modo CLIENTE CONFIRMADO] ${reservaConfirmada?.name || contextoAlumno?.name || conv?.name || phone} (+${phone}) — pago/reserva verificada`
    )
  } else if (contextoAlumno?.isActiveStudent) {
    console.log(
      `🎓 [Modo ALUMNO KHORA] ${contextoAlumno.name} (${contextoAlumno.status}) · Pago: ${contextoAlumno.estadoPagoMes}`
    )
  } else if (contextoAlumno?.isReturningStudent) {
    console.log(`👋 [Modo EX-ALUMNO] ${contextoAlumno.name} (${contextoAlumno.status}) — saludo cálido "tanto tiempo"`)
  } else {
    console.log(`🎯 [Modo PROSPECTO] ${conv?.name || phone} (+${phone})`)
  }

  const nombrePerfilLimpio =
    conv?.name && !/^\+?\d[\d\s-]+$/.test(conv.name) ? limpiarNombreContacto(conv.name) : ""
  const turnosCliente = (conv?.mensajes || []).filter(
    (m) => !m.fromMe && m.type !== "notification_template" && (m.body || "").trim() !== ""
  ).length

  const systemPrompt = construirSystemPrompt({
    config: botConfig,
    textoUsuario: ultimoTexto,
    contextoAlumno,
    disponibilidadTexto,
    nombrePerfilLimpio,
    turnosCliente,
    historial: historialPrevio,
    reservaConfirmada,
  })

  const cutoffMs = Date.now() - 48 * 60 * 60 * 1000
  const mensajesUtiles = (conv?.mensajes || []).filter(
    (m) =>
      m.type !== "automated_greeting_message" &&
      m.type !== "notification_template" &&
      String(m.body || "").trim() !== ""
  )
  const recientes = mensajesUtiles.filter((m) => (m.timestamp || 0) >= cutoffMs)
  const historial = (recientes.length > 0 ? recientes : mensajesUtiles.slice(-4)).slice(-10)
  const contents = historial.map((m) => ({
    role: m.fromMe ? "model" : "user",
    parts: [
      {
        text:
          (m.quotedBody ? `(Respondiendo a este mensaje: "${m.quotedBody}")\n` : "") +
          (m.body || (m.type === "ptt" ? "[Nota de voz]" : "[Mensaje multimedia]")),
      },
    ],
  }))

  // Adjuntar media reciente (audio o imagen) al último turno del usuario
  const cachedMedia = mediaInfo || mediaRecientePorChat.get(convId)
  const hasAudio = Boolean(cachedMedia?.isAudio)

  if (cachedMedia && cachedMedia.base64) {
    const inlinePart = {
      inlineData: {
        mimeType: cachedMedia.mimeType,
        data: cachedMedia.base64,
      },
    }
    if (contents.length > 0 && contents[contents.length - 1].role === "user") {
      contents[contents.length - 1].parts.push(inlinePart)
    } else {
      contents.push({
        role: "user",
        parts: [{ text: ultimoTexto || "Escucha o revisa este archivo adjunto." }, inlinePart],
      })
    }
  }

  // Blindaje anti-HTTP 400: Gemini exige que contents termine siempre en un turno "user"
  while (contents.length > 0 && contents[contents.length - 1].role === "model") {
    contents.pop()
  }
  if (contents.length === 0) {
    contents.push({
      role: "user",
      parts: [{ text: ultimoTexto || "Hola" }],
    })
  }

  // Ruteo obligatorio del Blueprint: NUNCA enviar audio a flash-lite; usar 2.5-flash (y 2.0-flash) con 45s timeout
  const modelos = hasAudio
    ? ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
    : ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash", "gemini-flash-latest"]
  const timeoutMs = hasAudio ? 45_000 : 15_000

  let lastError = null
  for (let ronda = 1; ronda <= 3; ronda++) {
    for (const model of modelos) {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), timeoutMs)
      try {
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${GEMINI_API_KEY}`
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents,
            generationConfig: {
              temperature: 0.45,
              maxOutputTokens: 2048,
            },
          }),
        })
        clearTimeout(timer)

        if (!res.ok) {
          const errTxt = await res.text().catch(() => "")
          lastError = new Error(`Gemini ${model} HTTP ${res.status}: ${errTxt.slice(0, 200)}`)
          if (res.status === 503 || res.status === 429) {
            console.warn(`⚠️ [Gemini] ${model} ocupado (${res.status}), probando siguiente modelo...`)
          }
          continue
        }

        const data = await res.json()
        const rawText =
          data?.candidates?.[0]?.content?.parts
            ?.map((p) => p.text || "")
            .join("")
            .trim() || ""

        if (rawText) {
          console.log(`🤖 [Gemini] Respuesta generada con ${model} (${rawText.length} chars)`)
          return { rawText, model, contextoAlumno }
        }
      } catch (err) {
        clearTimeout(timer)
        lastError = err
      }
    }
    if (ronda < 3) {
      const pausaMs = ronda === 1 ? 2500 : 6000
      console.warn(`⏳ [Gemini] Picos de demanda en Google, reintentando en ${pausaMs / 1000}s (ronda ${ronda + 1}/3)...`)
      await sleep(pausaMs)
    }
  }

  throw lastError || new Error("No se obtuvo respuesta de Gemini.")
}

function dividirEnBurbujas(textoLimpio) {
  const partes = textoLimpio
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
  if (partes.length <= 2) return partes
  return [partes[0], partes.slice(1).join("\n\n")]
}

async function procesarCalificacionLead(convId, payload) {
  if (!payload) return
  const conv = syncData.conversaciones[convId]
  const phoneLead = conv?.phone || (await resolverTelefonoReal(convId))

  // CANDADO DURO CERO-ALUMNOS: nunca calificar ni etiquetar como lead nuevo a alumnos activos o ex-alumnos de Khora
  const alumnoExistente = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phoneLead, {
    incluirDetallesVivos: false,
  })
  if (alumnoExistente?.isActiveStudent || alumnoExistente?.isReturningStudent) {
    return
  }

  const leadNombre =
    limpiarNombreContacto(payload.nombre) ||
    (conv?.name && !/^\+?\d[\d\s-]+$/.test(conv.name) ? limpiarNombreContacto(conv.name) : "")
  const studentNombre = limpiarNombreContacto(payload.nombre_alumno)
  const profileType = payload.perfil ? String(payload.perfil).toUpperCase() : null
  if (conv && profileType) {
    conv.profileType = profileType
    guardarSyncData()
  }
  // Temperatura objetiva basada en hechos reales del historial (evita falsos CALIENTES por 1 frase)
  const temp = calcularTemperaturaObjetivaLead(conv?.mensajes || [])
  const appliedLabel = await aplicarEtiquetaWhatsApp(convId, temp)
  if (conv && appliedLabel) conv.waLabeled = true
  if (leadNombre) {
    const savedContact = await guardarContactoWhatsApp(phoneLead, leadNombre, {
      profileType: profileType || "",
      studentName: studentNombre,
    })
    if (conv && savedContact) conv.contactSaved = true
  }
  if (conv) guardarSyncData()
  const behaviorInfo = detectarComportamientoLead("", conv?.mensajes || [])
  const saved = await guardarLeadCrmWhatsApp(supabase, {
    teacherId: botConfig.teacherId,
    phone: phoneLead,
    waConvId: convId,
    name: leadNombre || null,
    studentName: studentNombre || null,
    temperature: temp,
    profileType,
    modalidad: payload.modalidad || null,
    summary: payload.resumen || null,
    waLabel: appliedLabel,
    behaviorProfile: behaviorInfo.perfil,
    metaAdId: conv?.metaAdId || null,
    metaCtwaClid: conv?.metaCtwaClid || null,
    metaAdTitle: conv?.metaAdTitle || null,
  })
  if (saved.ok) {
    console.log(
      `🎯 [CRM Khora] Lead guardado: ${leadNombre || "+" + phoneLead}${studentNombre ? ` (Alumno: ${studentNombre})` : ""} (${saved.temperature} · ${behaviorInfo.perfil}) · ${payload.resumen || ""}`
    )
    // Política Meta CAPI: NO enviar eventos sin pago real. Solo pagos confirmados ($25k/$50k/$90k) disparan Purchase.
  }
}

async function enviarRespuestaConSeguridad(convId, textoCrudo, contextoAlumno = null, turnoIniciadoEn = 0) {
  // 0. Si Gemini decidió no responder este turno (ej. "muchas gracias", despedida o tema fuera de clases),
  // omitir envío SOLO en este turno SIN bloquear el chat 24h (los temas sensibles graves ya los bloquea esTemaSensibleOPersonal).
  if (/\[\[SILENCIO_HUMANO\]\]/i.test(String(textoCrudo || ""))) {
    console.log(`🤫 [Silencio IA] Gemini decidió no responder este turno en ${convId} -> sin envío (chat sigue abierto para nuevos mensajes).`)
    const esAlumnoActivo = Boolean(contextoAlumno?.isActiveStudent)
    if (esAlumnoActivo) {
      await enviarAlertaAdminPush({
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        studentName: contextoAlumno.name,
        titulo: `💬 ${contextoAlumno.name} escribió por WhatsApp`,
        mensaje: "Mensaje fuera de clases/agenda: responde tú personalmente.",
        url: "/dashboard/whatsapp",
      }).catch(() => {})
    }
    return ""
  }

  // 0.5. Si Arnaldo intervino manualmente desde su teléfono mientras Gemini generaba, ABORTAR envío de texto
  // pero igual ejecutar CALIFICAR_LEAD en silencio para no perder el nombre/contacto recién dicho por el lead.
  const lastHuman = ultimoMensajeHumanoPorChat.get(convId) || 0
  if (turnoIniciadoEn > 0 && lastHuman >= turnoIniciadoEn) {
    const accionesSilenciosas = extraerEtiquetasAccion(textoCrudo)
    for (const acc of accionesSilenciosas) {
      if (acc.tipo === "CALIFICAR_LEAD" && acc.payload) {
        await procesarCalificacionLead(convId, acc.payload).catch(() => {})
      }
    }
    console.log(`🛑 [Abortado] Arnaldo ya respondió manualmente en ${convId} mientras se redactaba -> respuesta IA descartada.`)
    return ""
  }

  // 1. Extraer y ejecutar acciones estructuradas (con validación dura en Supabase)
  const acciones = extraerEtiquetasAccion(textoCrudo)
  let textoOverride = null
  let calificoLead = false

  for (const acc of acciones) {
    if (acc.tipo === "REAGENDAR_CLASE" && contextoAlumno?.id && acc.payload) {
      const { class_id, fecha_origen, fecha_destino, hora_destino } = acc.payload
      console.log(
        `📅 [Reagendando en Khora] ${contextoAlumno.name}: ${fecha_origen || "próxima"} -> ${fecha_destino} ${hora_destino}`
      )
      const resReag = await reagendarClaseAlumno(supabase, {
        teacherId: botConfig.teacherId,
        studentId: contextoAlumno.id,
        classId: class_id || null,
        fechaOrigen: fecha_origen || null,
        fechaDestino: fecha_destino,
        horaDestino: hora_destino,
      })

      if (resReag.ok) {
        if (resReag.pendingApproval) {
          console.log(
            `⏳ [Khora Agenda] Clase ${resReag.classId} pre-agendada (${resReag.newDate} ${resReag.newStartTime.slice(0, 5)}) PENDIENTE DE APROBACIÓN (<24h: ${resReag.horasAnticipacion}h).`
          )
          const horaCorta = resReag.newStartTime.slice(0, 5)
          textoOverride = `¡Dale! Te dejé pre-agendado el cambio para el ${resReag.newDate} a las ${horaCorta}, pero como es con menos de 24 hrs de aviso queda pendiente de que te lo confirme yo. Te aviso enseguida!`
          await enviarAlertaAdminPush({
            supabaseUrl: SUPABASE_URL,
            supabaseKey: SUPABASE_KEY,
            studentName: contextoAlumno.name,
            titulo: `⏳ Aprobación requerida (<24h) · ${contextoAlumno.name}`,
            mensaje: `Pre-agendó cambio del ${resReag.originalDate} al ${resReag.newDate} ${horaCorta} (avisó con ${Math.max(0, resReag.horasAnticipacion)}h). Entra para aprobar o ajustar.`,
            url: `/dashboard/clases/detalles?id=${resReag.classId}`,
          })
        } else {
          console.log(
            `✅ [Khora Agenda] Clase ${resReag.classId} movida a ${resReag.newDate} ${resReag.newStartTime.slice(0, 5)}!`
          )
          await enviarAlertaAdminPush({
            supabaseUrl: SUPABASE_URL,
            supabaseKey: SUPABASE_KEY,
            studentName: contextoAlumno.name,
            rescheduleInfo: {
              classId: resReag.classId,
              originalDate: resReag.originalDate,
              originalStartTime: resReag.originalStartTime,
              newDate: resReag.newDate,
              newStartTime: resReag.newStartTime,
            },
          })
        }
      } else {
        console.warn(`⚠️ [Khora Agenda] No se pudo reagendar: ${resReag.motivo}`)
        const disp = await consultarDisponibilidadProxima(supabase, botConfig.teacherId, 14)
        const primerasOpciones = disp.split("\n").slice(0, 3).join("\n")
        textoOverride = `Pucha, revisé mi agenda y ${resReag.motivo.toLowerCase()}\n\nEstos son los espacios libres más cercanos:\n${primerasOpciones}\n¿Cuál te acomoda mejor?`
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: contextoAlumno.name,
          titulo: `⚠️ Reagendamiento no disponible · ${contextoAlumno.name}`,
          mensaje: `Pidió ${fecha_destino} ${hora_destino} (${resReag.motivo})`,
          url: "/dashboard/agenda",
        })
      }
    } else if (acc.tipo === "CALIFICAR_LEAD" && acc.payload) {
      calificoLead = true
      await procesarCalificacionLead(convId, acc.payload)
    } else if (acc.tipo === "REGISTRAR_INTENCION_HORARIO" && acc.payload && !contextoAlumno?.isActiveStudent && !contextoAlumno?.isReturningStudent) {
      const convInt = syncData.conversaciones[convId]
      const phoneInt = convInt?.phone || (await resolverTelefonoReal(convId))
      const nameInt = convInt?.name ? limpiarNombreContacto(convInt.name) : ""
      const resInt = await registrarIntencionHorarioWaitlist(supabase, {
        teacherId: botConfig.teacherId,
        name: nameInt || `+${phoneInt}`,
        phone: phoneInt,
        dayOfWeek: acc.payload.dia_semana ?? acc.payload.day_of_week,
        startTime: acc.payload.hora_inicio || acc.payload.start_time || "09:00",
        endTime: acc.payload.hora_fin || acc.payload.end_time || "21:00",
      })
      if (resInt.ok) {
        console.log(`📌 [Intención Horario] Guardado en ScheduleWaitingList: ${nameInt || phoneInt} · día=${resInt.dayOfWeek}`)
      }
    } else if (acc.tipo === "PROGRAMAR_MENSAJE" && acc.payload) {
      const fecha = String(acc.payload.fecha || "").trim()
      const hora = String(acc.payload.hora || "").trim().slice(0, 5)
      const mensajeProg = String(acc.payload.mensaje || "").trim()
      const sendAtMs = santiagoFechaHoraAMs(fecha, hora)
      if (sendAtMs && mensajeProg) {
        const lista = cargarMensajesProgramados().filter(
          (item) => !(item.convId === convId && item.status === "pending")
        )
        const nombreProg = contextoAlumno?.name || syncData.conversaciones[convId]?.name || convId
        lista.push({
          id: `sched-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          convId,
          name: nombreProg,
          fecha,
          hora,
          sendAtMs,
          mensaje: mensajeProg,
          createdAt: Date.now(),
          status: "pending",
        })
        guardarMensajesProgramados(lista)
        console.log(`⏰ [Mensaje Programado] Para ${nombreProg} el ${fecha} a las ${hora}: "${mensajeProg.slice(0, 70)}"`)
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: nombreProg,
          titulo: `⏰ Mensaje programado · ${nombreProg}`,
          mensaje: `Se enviará el ${fecha} a las ${hora}: "${mensajeProg.slice(0, 90)}"`,
          url: "/dashboard/whatsapp",
        }).catch(() => {})
      }
    } else if (acc.tipo === "NOTIFICAR_ADMIN") {
      const motivo = acc.payload?.motivo || acc.payload?.raw || "Consulta requiere atención humana"
      const nombre = contextoAlumno?.name || syncData.conversaciones[convId]?.name || convId
      console.log(`🔔 [Push Admin] Alerta para ${nombre}: ${motivo}`)
      await enviarAlertaAdminPush({
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        studentName: nombre,
        titulo: `💬 WhatsApp Khora · ${nombre}`,
        mensaje: motivo,
        url: "/dashboard/whatsapp",
      })
    }
  }

  // Respaldo automático de CRM + etiqueta + contacto: si es prospecto con >=1 mensaje sustantivo y Gemini olvidó emitir CALIFICAR_LEAD,
  // registrarlo igual en WhatsAppLead, etiquetarlo en WA Business y guardar su contacto si tiene nombre real.
  if (!calificoLead && !contextoAlumno?.isActiveStudent && !contextoAlumno?.isReturningStudent) {
    const convRespaldo = syncData.conversaciones[convId]
    const msgsCli = (convRespaldo?.mensajes || []).filter((m) => !m.fromMe && String(m.body || "").trim() !== "")
    if (msgsCli.length >= 1) {
      const phoneRespaldo = convRespaldo?.phone || (await resolverTelefonoReal(convId))
      const nombreRespaldo =
        convRespaldo?.name && !/^\+?\d[\d\s-]+$/.test(convRespaldo.name)
          ? limpiarNombreContacto(convRespaldo.name)
          : ""
      const resumenAuto = msgsCli
        .slice(-3)
        .map((m) => String(m.body || "").trim())
        .join(" · ")
        .slice(0, 220)

      let fallbackLabel = null
      if (convRespaldo && !convRespaldo.waLabeled) {
        fallbackLabel = await aplicarEtiquetaWhatsApp(convId, "TIBIO")
        if (fallbackLabel) convRespaldo.waLabeled = true
      }
      if (nombreRespaldo && convRespaldo && !convRespaldo.contactSaved) {
        const okContact = await guardarContactoWhatsApp(phoneRespaldo, nombreRespaldo)
        if (okContact) convRespaldo.contactSaved = true
      }
      if (convRespaldo) guardarSyncData()

      await guardarLeadCrmWhatsApp(supabase, {
        teacherId: botConfig.teacherId,
        phone: phoneRespaldo,
        waConvId: convId,
        name: nombreRespaldo || null,
        temperature: "TIBIO",
        waLabel: fallbackLabel || undefined,
        summary: resumenAuto || null,
      }).catch(() => {})
    }
  }

  // 2. Limpieza doble obligatoria de etiquetas antes de enviar
  const debeEnviarMockupGiftcard = /\[\[ENVIAR_MOCKUP_GIFTCARD\]\]/i.test(String(textoCrudo || ""))
  let textoLimpio = textoOverride || limpiarEtiquetas(textoCrudo)
  if (!textoLimpio) return ""

  // 2.1. Candado duro: si en el MISMO turno pregunta "¿te mando el link?" y además pega el link, quitar el link
  // (el link solo se envía cuando el cliente responde que sí en el turno siguiente).
  const preguntaPermisoLink = /te\s+(mando|env[ií]o|paso|dejo)\s+el\s+link[^?]*\?/i.test(textoLimpio)
  if (preguntaPermisoLink && /https?:\/\/\S*khora\.cl\/(agendar|regalar)\S*/i.test(textoLimpio)) {
    textoLimpio = textoLimpio
      .replace(/^.*https?:\/\/\S*khora\.cl\/(agendar|regalar)\S*.*$/gim, "")
      .replace(/\n{3,}/g, "\n\n")
      .trim()
    console.log(`🔒 [Link] Se quitó el link porque se pidió permiso en el mismo turno (${convId}).`)
  }

  // 2.1.5. Enriquecer cualquier link khora.cl/agendar enviado con src=khora_agent y role=apoderado si corresponde
  if (/https?:\/\/\S*khora\.cl\/agendar\S*/i.test(textoLimpio)) {
    const convInfo = syncData.conversaciones[convId]
    const isApod =
      convInfo?.profileType === "APODERADO" ||
      /\b(mi\s+(hij[oa]|niñ[oa]|sobrin[oa])|soy\s+apoderad[oa]|para\s+mi\s+(hij[oa]|niñ[oa]))\b/i.test(
        (convInfo?.mensajes || []).map((m) => m.body || "").join(" ")
      )
    textoLimpio = textoLimpio.replace(/https?:\/\/[^\s]*khora\.cl\/agendar[^\s]*/gi, (rawUrl) => {
      try {
        const u = new URL(rawUrl)
        if (!u.searchParams.has("p") && !u.searchParams.has("teacher")) {
          u.searchParams.set("p", "arnaldo-allende-fdaa")
        }
        if (!u.searchParams.has("src")) u.searchParams.set("src", "khora_agent")
        if (isApod && !u.searchParams.has("role")) u.searchParams.set("role", "apoderado")
        return u.toString()
      } catch {
        return rawUrl
      }
    })
  }

  // 2.1.6. Enriquecer links de Gift Card (khora.cl/regalar) con profesor y atribución
  if (/https?:\/\/\S*khora\.cl\/regalar\S*/i.test(textoLimpio)) {
    textoLimpio = textoLimpio.replace(/https?:\/\/[^\s]*khora\.cl\/regalar[^\s]*/gi, (rawUrl) => {
      try {
        const u = new URL(rawUrl)
        if (u.pathname.startsWith("/regalar/canjear")) return rawUrl
        if (!u.searchParams.has("p")) u.searchParams.set("p", "arnaldo-allende-fdaa")
        if (!u.searchParams.has("src")) u.searchParams.set("src", "khora_agent")
        return u.toString()
      } catch {
        return rawUrl
      }
    })
  }

  // 2.1.7. Enriquecer links de Comunidad/Newsletter (khora.cl/comunidad) con ?src=wa&w=<telefono>
  // para detectar automáticamente cuando un lead de WhatsApp se suscribe y devolverle un saludo cálido.
  if (/https?:\/\/\S*khora\.cl\/comunidad\S*/i.test(textoLimpio)) {
    const phoneCom = normalizarTelefono(syncData.conversaciones[convId]?.phone || convId)
    textoLimpio = textoLimpio.replace(/https?:\/\/[^\s]*khora\.cl\/comunidad[^\s]*/gi, (rawUrl) => {
      try {
        const u = new URL(rawUrl)
        if (!u.searchParams.has("src")) u.searchParams.set("src", "wa")
        if (phoneCom.length >= 8 && !u.searchParams.has("w")) u.searchParams.set("w", phoneCom)
        return u.toString()
      } catch {
        return rawUrl
      }
    })
  }

  // 2.2.5. Transparencia obligatoria con estudiantes en BD (ACTIVE, PAUSED, INACTIVE):
  // Garantizar que se presente como el agente automático de Arnaldo si no lo ha hecho en las últimas 12h.
  // Excluye TRIAL recién confirmados (modo onboarding en vivo) para no cortar la naturalidad post-pago.
  if (
    contextoAlumno &&
    !contextoAlumno.isTrialConfirmed &&
    contextoAlumno.status !== "TRIAL" &&
    (contextoAlumno.isActiveStudent || contextoAlumno.isReturningStudent)
  ) {
    const yaSePresento =
      /agente\s+autom[aá]tico|asistente\s+autom[aá]tico/i.test(textoLimpio) ||
      (syncData.conversaciones[convId]?.mensajes || [])
        .slice(-8)
        .some(
          (m) =>
            m.fromMe &&
            Date.now() - (m.timestamp || 0) < 12 * 60 * 60_000 &&
            /agente\s+autom[aá]tico|asistente\s+autom[aá]tico/i.test(String(m.body || ""))
        )
    if (!yaSePresento) {
      const primerNombre = String(contextoAlumno.name || "").split(" ")[0]
      const saludoAgente = primerNombre
        ? `Hola ${primerNombre}, soy el agente automático de Arnaldo 👋`
        : "Hola, soy el agente automático de Arnaldo 👋"
      textoLimpio = `${saludoAgente}\n\n${textoLimpio}`
    }
  }

  // 2.2. Candado duro: el agente nunca envía datos bancarios (solo Arnaldo)
  if (/(cuenta\s+corriente|cuenta\s+vista|cuenta\s+rut|banco\s+\w+|\b\d{1,2}\.\d{3}\.\d{3}-[\dkK]\b)/i.test(textoLimpio)) {
    console.log(`🔒 [Banco] Respuesta con posibles datos bancarios bloqueada en ${convId}.`)
    textoLimpio = "Dale, te los envío enseguida 🙌"
    await enviarAlertaAdminPush({
      supabaseUrl: SUPABASE_URL,
      supabaseKey: SUPABASE_KEY,
      studentName: syncData.conversaciones[convId]?.name || convId,
      titulo: `💳 Pide datos de transferencia · ${syncData.conversaciones[convId]?.name || convId}`,
      mensaje: "Envíale tú los datos bancarios.",
      url: "/dashboard/whatsapp",
    }).catch(() => {})
  }

  const chat = await waClient.getChatById(convId)
  try {
    await chat.sendSeen()
  } catch {
    // Ignorar si sendSeen no está disponible
  }
  const burbujas = dividirEnBurbujas(textoLimpio)

  const minMs = Math.max(1500, Number(botConfig.delayMinSeg || 4) * 1000)
  const maxMs = Math.max(minMs, Number(botConfig.delayMaxSeg || 8) * 1000)
  let delayPrevio = minMs + Math.random() * (maxMs - minMs)

  // Ritmo humano adaptativo para prospectos: evita sensación de "metralleta" en el mismo segundo
  // cuando el cliente respondió tras varios minutos o pidió bajar el ritmo.
  if (!contextoAlumno?.isActiveStudent) {
    const msgsConv = syncData.conversaciones[convId]?.mensajes || []
    const lastUser = [...msgsConv].reverse().find((m) => !m.fromMe)
    const prevBot = [...msgsConv].reverse().find((m) => m.fromMe)
    const gapClienteMs =
      lastUser?.timestamp && prevBot?.timestamp && lastUser.timestamp > prevBot.timestamp
        ? lastUser.timestamp - prevBot.timestamp
        : 0
    const estadoPost = detectarConversacionPostergada(lastUser?.body || "", msgsConv)
    if (estadoPost.postergado || gapClienteMs >= 3 * 60_000) {
      delayPrevio += 10_000 + Math.random() * 8_000
    }
  }
  await sleep(delayPrevio)

  let mockupEnviado = false
  const enviarMockupGiftcardAhora = async () => {
    if (mockupEnviado || !debeEnviarMockupGiftcard || !fs.existsSync(GIFTCARD_MOCKUP_PATH)) return
    mockupEnviado = true
    try {
      await sleep(1200)
      const media = MessageMedia.fromFilePath(GIFTCARD_MOCKUP_PATH)
      const caption = "Así le llega la Gift Card personalizada a su correo, con su nombre y tu dedicatoria 🎁"
      botPendingTexts.set(caption, Date.now() + 60_000)
      botPendingMediaChats.set(convId, Date.now() + 30_000)
      const sentImg = await chat.sendMessage(media, { caption })
      if (sentImg?.id?._serialized) {
        botSentIds.set(sentImg.id._serialized, Date.now() + 5 * 60_000)
      }
      console.log(`🖼️  [GiftCard Mockup] Imagen enviada a ${syncData.conversaciones[convId]?.name || convId}`)
      registrarMensajeEnHistorial(convId, {
        fromMe: true,
        isBot: true,
        body: `[Imagen: Mockup Gift Card] ${caption}`,
        type: "image",
        timestamp: Date.now(),
      })
    } catch (imgErr) {
      console.warn("[GiftCard Mockup] Error enviando imagen:", imgErr?.message || imgErr)
    }
  }

  for (let idx = 0; idx < burbujas.length; idx++) {
    const burbuja = burbujas[idx]
    // Segunda limpieza defensiva justo antes de chat.sendMessage
    const parteFinal = burbuja.replace(/\[\[[A-Z_]+(?::[\s\S]*?)?\]\]/gi, "").trim()
    if (!parteFinal) continue

    // Pausa natural entre burbujas (1.5 a 2.5s) para que no salgan instantáneas
    if (idx > 0) {
      await sleep(1500 + Math.random() * 1000)
    }

    // Si Arnaldo intervino manualmente desde su teléfono o llegó un mensaje nuevo del cliente, abortar burbuja vieja
    if (turnoIniciadoEn > 0) {
      const intervinoHumano =
        (ultimoMensajeHumanoPorChat.get(convId) || 0) > turnoIniciadoEn ||
        (syncData.conversaciones[convId]?.mensajes || []).some(
          (m) => m.fromMe && !m.isBot && (m.timestamp || 0) > turnoIniciadoEn
        )
      if (intervinoHumano) {
        console.log(`👤 [Abortado] Arnaldo respondió en ${syncData.conversaciones[convId]?.name || convId} antes de enviar -> cancelando bot.`)
        break
      }
      const llegoMientrasEscribia = (syncData.conversaciones[convId]?.mensajes || []).some(
        (m) => !m.fromMe && (m.timestamp || 0) > turnoIniciadoEn
      )
      if (llegoMientrasEscribia) {
        console.log(`♻️  [Abortado] Llegó mensaje nuevo de ${syncData.conversaciones[convId]?.name || convId} antes de enviar -> descartando burbuja vieja.`)
        chatsPendientesReintentar.add(convId)
        break
      }
    }

    try {
      await chat.sendStateTyping()
      // Velocidad humana realista (~45ms/carácter: 2.5s para textos cortos, hasta 9s para textos largos)
      const typingMs = Math.min(9000, Math.max(2500, parteFinal.length * 45))
      await sleep(typingMs)
    } catch {
      // Ignorar si sendStateTyping no está disponible en algún chat
    }

    // Re-chequear tras el delay de "escribiendo..." (tanto intervención humana como nuevo mensaje del cliente)
    if (turnoIniciadoEn > 0) {
      const intervinoTrasTyping =
        (ultimoMensajeHumanoPorChat.get(convId) || 0) > turnoIniciadoEn ||
        (syncData.conversaciones[convId]?.mensajes || []).some(
          (m) => m.fromMe && !m.isBot && (m.timestamp || 0) > turnoIniciadoEn
        )
      if (intervinoTrasTyping) {
        console.log(`👤 [Abortado] Arnaldo respondió durante typing en ${syncData.conversaciones[convId]?.name || convId} -> cancelando bot.`)
        break
      }
      const llegoTrasTyping = (syncData.conversaciones[convId]?.mensajes || []).some(
        (m) => !m.fromMe && (m.timestamp || 0) > turnoIniciadoEn
      )
      if (llegoTrasTyping) {
        console.log(`♻️  [Abortado] Llegó mensaje nuevo durante typing en ${syncData.conversaciones[convId]?.name || convId} -> descartando burbuja vieja.`)
        chatsPendientesReintentar.add(convId)
        break
      }
    }

    botPendingTexts.set(parteFinal, Date.now() + 60_000)

    const sentMsg = await chat.sendMessage(parteFinal)
    console.log(`📤 [Enviado] -> ${syncData.conversaciones[convId]?.name || convId}: "${parteFinal.slice(0, 90)}${parteFinal.length > 90 ? "..." : ""}"`)
    if (sentMsg?.id?._serialized) {
      botSentIds.set(sentMsg.id._serialized, Date.now() + 5 * 60_000)
    }

    registrarMensajeEnHistorial(convId, {
      fromMe: true,
      isBot: true,
      body: parteFinal,
      type: "chat",
      timestamp: Date.now(),
    })

    // Si hay 2+ burbujas (ej. explicación + pregunta de cierre), mandar la foto del mockup
    // ANTES de la última burbuja para que la pregunta quede siempre al final del chat.
    if (debeEnviarMockupGiftcard && burbujas.length >= 2 && idx === burbujas.length - 2) {
      await enviarMockupGiftcardAhora()
    }
  }

  // Si hubo solo 1 burbuja, enviar el mockup justo después
  await enviarMockupGiftcardAhora()

  return textoLimpio
}

const reintentos503PorChat = new Map()
const vigilantesDireccionPorChat = new Map()

// Vigila Supabase cada 10s (hasta 3 min) tras responder "Te la envío altiro"
// para entregar la dirección exacta apenas Mercado Pago confirme la reserva.
function vigilarConfirmacionParaDireccion(convId, phone, labelContacto) {
  if (vigilantesDireccionPorChat.has(convId)) return
  let intentos = 0
  const MAX_INTENTOS = 18 // 3 minutos (18 x 10s)
  const direccionEstudio = botConfig.studioAddress || "Ricardo Lyon 3505, Ñuñoa"

  const timer = setInterval(async () => {
    intentos++
    try {
      if (connectionStatus !== "ready" || !botConfig.enabled) {
        clearInterval(timer)
        vigilantesDireccionPorChat.delete(convId)
        return
      }
      // Si Arnaldo ya mandó la dirección manualmente mientras esperábamos, cancelar vigilancia
      const yaMandoDireccion = (syncData.conversaciones[convId]?.mensajes || [])
        .slice(-6)
        .some((m) => m.fromMe && /ricardo\s+lyon|3505/i.test(m.body || ""))
      if (yaMandoDireccion) {
        console.log(`✅ [Dirección post-pago] Arnaldo ya envió la dirección manualmente a ${labelContacto} -> cerrando vigilancia.`)
        clearInterval(timer)
        vigilantesDireccionPorChat.delete(convId)
        return
      }

      const reserva = await verificarPagoOReservaEnVivo(supabase, botConfig.teacherId, phone)
      if (reserva?.confirmado) {
        clearInterval(timer)
        vigilantesDireccionPorChat.delete(convId)
        const msgDir = `Listo, confirmado. La dirección es ${direccionEstudio} (a dos cuadras de Metro Ñuñoa L6). Nos vemos 🙌`
        console.log(`📍 [Dirección post-pago] Pago confirmado en Supabase para ${labelContacto} -> enviando dirección automáticamente.`)
        await enviarRespuestaConSeguridad(convId, msgDir, null, 0)
        refrescarCacheAlumnos(supabase, botConfig.teacherId).catch(() => {})
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: reserva.name || labelContacto,
          titulo: `📍 Dirección enviada · ${reserva.name || labelContacto}`,
          mensaje: `Pago confirmado en Supabase (${reserva.diaSemana} ${reserva.date} ${reserva.startTime}). Se envió la dirección automáticamente.`,
          url: "/dashboard/whatsapp",
        }).catch(() => {})
        return
      }

      if (intentos >= MAX_INTENTOS) {
        clearInterval(timer)
        vigilantesDireccionPorChat.delete(convId)
        console.log(`⏰ [Dirección post-pago] 3 min sin confirmación en Supabase para ${labelContacto} -> avisando por Push sin entregar dirección.`)
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: labelContacto,
          titulo: `⏳ Pidió dirección sin pago confirmado · ${labelContacto}`,
          mensaje: "Pidió la dirección tras agendar, pero tras 3 min aún no aparece el pago confirmado en Supabase. Revisa el chat.",
          url: "/dashboard/whatsapp",
        }).catch(() => {})
      }
    } catch (err) {
      console.warn("[Dirección post-pago] Error en vigilancia:", err?.message || err)
    }
  }, 10_000)

  vigilantesDireccionPorChat.set(convId, timer)
}

async function procesarTurnoChat(convId) {
  if (respondiendoChats.has(convId)) {
    chatsPendientesReintentar.add(convId)
    return
  }

  respondiendoChats.add(convId)
  const turnoIniciadoEn = Date.now()
  try {
    // Verificar si el chat fue silenciado mientras esperaba el SmartGap
    const silencio = estaSilenciadoTemporalmente(convId)
    if (silencio) {
      console.log(`🤫 [Silencio activo: ${silencio.motivo}] Abortando respuesta para ${convId}.`)
      return
    }

    const conv = syncData.conversaciones[convId]
    // Si el último mensaje real del chat ya es nuestro (ignorando saludo automático de WA Business), no volver a llamar a Gemini
    const lastRealMsg = [...(conv?.mensajes || [])]
      .reverse()
      .find(
        (m) =>
          m.type !== "automated_greeting_message" &&
          m.type !== "notification_template" &&
          String(m.body || "").trim() !== ""
      )
    if (lastRealMsg?.fromMe) {
      chatsPendientesReintentar.delete(convId)
      return
    }

    // Marcar visto y mostrar "escribiendo..." mientras Gemini piensa (igual que PodFlow)
    try {
      const chat = await waClient.getChatById(convId)
      await chat.sendSeen()
      await chat.sendStateTyping()
    } catch {
      // Ignorar si el chat no soporta seen/typing
    }

    // Unir todas las burbujas consecutivas del cliente al final del chat (ej. "Veamos el lunes. Estoy ocupado" + "Porfa")
    const msgsConvActual = (conv?.mensajes || []).filter(
      (m) =>
        m.type !== "automated_greeting_message" &&
        m.type !== "notification_template" &&
        String(m.body || "").trim() !== ""
    )
    const burbujasFinalesCliente = []
    for (let i = msgsConvActual.length - 1; i >= 0; i--) {
      if (msgsConvActual[i].fromMe) break
      burbujasFinalesCliente.unshift(String(msgsConvActual[i].body || "").trim())
    }
    const ultimoTexto = burbujasFinalesCliente.join(" ").trim()

    // Freno de despedida limpia: si nuestro último mensaje ya cerró/despidió (ej. "Te espero el lunes", "Saludos!")
    // y el cliente solo responde un cierre corto ("Saludos", "Gracias", "Ok", "Dale"), guardar silencio sin molestar.
    const ultimoPropio = [...msgsConvActual].reverse().find((m) => m.fromMe)
    const yaDespedimos =
      ultimoPropio &&
      /\b(te\s+espero|hablamos\s+(el|despues|luego)|lo\s+vemos\s+(el|despues)|buen\s+fin\s+de\s+semana|saludos|un\s+abrazo|que\s+estes\s+bien|nos\s+vemos)\b/i.test(
        String(ultimoPropio.body || "")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
      )
    if (yaDespedimos && ultimoTexto && esAgradecimientoODespedida(ultimoTexto)) {
      console.log(`🤝 [Cierre limpio] ${conv?.name || convId} respondió "${ultimoTexto}" tras nuestra despedida -> silencio sin insistir.`)
      chatsPendientesReintentar.delete(convId)
      return
    }

    const clienteOcupadoAhora = Boolean(ultimoTexto && esClienteOcupadoAhora(ultimoTexto))

    // Caso especial post-pago en proceso: cliente pide dirección exacta tras recibir link / agendar,
    // pero el webhook de Mercado Pago aún no confirma en Supabase -> responde "Te la envío altiro"
    // y vigila Supabase cada 10s (hasta 3 min) para entregarla automáticamente al confirmarse.
    if (esPeticionDireccionExacta(ultimoTexto)) {
      const phoneDir = conv?.phone || normalizarTelefono(convId)
      const historialDir = conv?.mensajes || []
      const veniaDeAgendarOPago = historialDir.slice(-10).some(
        (m) =>
          /khora\.cl\/agendar/i.test(m.body || "") ||
          (!m.fromMe && esSenalAccionOConfirmacion(m.body || ""))
      )
      if (veniaDeAgendarOPago && phoneDir) {
        const yaConfirmado = await verificarPagoOReservaEnVivo(supabase, botConfig.teacherId, phoneDir)
        if (!yaConfirmado?.confirmado) {
          console.log(`⏳ [Dirección post-pago] ${conv?.name || phoneDir} pidió dirección mientras se confirma en Supabase -> "Te la envío altiro" + vigilancia activa.`)
          chatsPendientesReintentar.delete(convId)
          await enviarRespuestaConSeguridad(convId, "Te la envío altiro", null, turnoIniciadoEn)
          vigilarConfirmacionParaDireccion(convId, phoneDir, conv?.name || `+${phoneDir}`)
          return
        }
      }
    }

    let resultado = null
    let inicioGeneracion = turnoIniciadoEn
    for (let intento = 1; intento <= 3; intento++) {
      inicioGeneracion = Date.now()
      const msgsFrescos = (syncData.conversaciones[convId]?.mensajes || []).filter(
        (m) =>
          m.type !== "automated_greeting_message" &&
          m.type !== "notification_template" &&
          String(m.body || "").trim() !== ""
      )
      const burbujasFrescas = []
      for (let i = msgsFrescos.length - 1; i >= 0; i--) {
        if (msgsFrescos[i].fromMe) break
        burbujasFrescas.unshift(String(msgsFrescos[i].body || "").trim())
      }
      resultado = await generarRespuestaGemini({
        convId,
        ultimoTexto: burbujasFrescas.join(" ").trim() || ultimoTexto,
      })
      // Si el cliente escribió más mientras Gemini pensaba, descartar y regenerar con todo el contexto
      const llegoNuevo = (syncData.conversaciones[convId]?.mensajes || []).some(
        (m) => !m.fromMe && (m.timestamp || 0) > inicioGeneracion
      )
      if (!llegoNuevo) break
      console.log(`♻️  [Turno] Llegó un mensaje nuevo mientras se generaba la respuesta -> regenerando (${intento}/3)`)
      if (intento === 3) break
    }
    // Un solo turno procesado: evitar reintento duplicado ya cubierto
    chatsPendientesReintentar.delete(convId)
    reintentos503PorChat.delete(convId)

    const enviadoTexto = await enviarRespuestaConSeguridad(convId, resultado.rawText, resultado.contextoAlumno, inicioGeneracion)

    // Si el prospecto dijo explícitamente que está ocupado ahora ("estoy ocupado", "modo niños", "en reunión", "ahora no puedo"),
    // tras enviar 1 sola respuesta corta de cierre, activar silencio temporal (4h) para no molestarlo más.
    if (
      clienteOcupadoAhora &&
      enviadoTexto &&
      !resultado?.contextoAlumno?.isActiveStudent &&
      !resultado?.contextoAlumno?.isReturningStudent
    ) {
      silenciarChatTemporalmente(convId, 4 * 60 * 60_000, "freno_cliente_ocupado")
      console.log(`🛑 [Freno automático] ${conv?.name || convId} avisó que está ocupado -> bot silenciado 4h tras cierre breve.`)
    }
  } catch (err) {
    const errMsg = String(err?.message || err)
    console.error(`[Bridge] Error respondiendo a ${convId}:`, errMsg)
    const esErrorTemporal = /503|429|UNAVAILABLE|high demand|overloaded|abort/i.test(errMsg)
    const intentosPrevios = reintentos503PorChat.get(convId) || 0
    if (esErrorTemporal && intentosPrevios < 2) {
      reintentos503PorChat.set(convId, intentosPrevios + 1)
      const esperaSeg = intentosPrevios === 0 ? 25 : 60
      console.warn(`🔁 [Reintento automático] Gemini saturado para ${convId} -> reintentando en ${esperaSeg}s (${intentosPrevios + 1}/2)...`)
      setTimeout(() => procesarTurnoChat(convId), esperaSeg * 1000)
    } else if (esErrorTemporal) {
      reintentos503PorChat.delete(convId)
      const nombreChat = syncData.conversaciones[convId]?.name || convId
      await enviarAlertaAdminPush({
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        studentName: nombreChat,
        titulo: `⚠️ Lead esperando respuesta · ${nombreChat}`,
        mensaje: "Google Gemini estuvo saturado (503) y no se pudo responder tras reintentos. Revisa este chat.",
        url: "/dashboard/whatsapp",
      }).catch(() => {})
    }
  } finally {
    respondiendoChats.delete(convId)
    // NOTA CRÍTICA DEL BLUEPRINT: NO borrar mediaRecientePorChat aquí (TTL 6 min)
    if (chatsPendientesReintentar.has(convId)) {
      chatsPendientesReintentar.delete(convId)
      setTimeout(() => procesarTurnoChat(convId), 1500)
    }
  }
}

// =============================================================================
// Cliente WhatsApp Web (Puppeteer usando Chrome del sistema)
// =============================================================================
function detectarChromeSistema() {
  const candidates = [
    process.env.CHROME_EXECUTABLE_PATH,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    // Windows
    process.env.PROGRAMFILES ? path.join(process.env.PROGRAMFILES, "Google", "Chrome", "Application", "chrome.exe") : "",
    process.env["PROGRAMFILES(X86)"] ? path.join(process.env["PROGRAMFILES(X86)"], "Google", "Chrome", "Application", "chrome.exe") : "",
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "Google", "Chrome", "Application", "chrome.exe") : "",
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    process.env["PROGRAMFILES(X86)"] ? path.join(process.env["PROGRAMFILES(X86)"], "Microsoft", "Edge", "Application", "msedge.exe") : "",
    process.env.PROGRAMFILES ? path.join(process.env.PROGRAMFILES, "Microsoft", "Edge", "Application", "msedge.exe") : "",
    // macOS
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    // Linux
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean)
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  return undefined
}

const chromePath = detectarChromeSistema()

const waClient = new Client({
  authStrategy: new LocalAuth({
    clientId: "khora-business",
    dataPath: AUTH_PATH,
  }),
  puppeteer: {
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage"],
  },
})

waClient.on("loading_screen", (percent, message) => {
  console.log(`⏳ Cargando WhatsApp Web: ${percent}% (${message})`)
})

waClient.on("authenticated", () => {
  console.log("🔐 Sesión autenticada correctamente. Cargando conversaciones...\n")
})

waClient.on("qr", (qr) => {
  connectionStatus = "qr"
  currentQr = qr
  console.log("\n📱 Escanea este código QR desde WhatsApp Business → Dispositivos vinculados:\n")
  qrcode.generate(qr, { small: true })
})

async function sincronizarChatsIniciales(limiteChats = 100) {
  try {
    console.log(`📥 Sincronizando tus últimas ${limiteChats} conversaciones reales de WhatsApp...`)
    const chats = await waClient.getChats()
    const individuales = chats
      .filter((c) => c.id?._serialized && !c.isGroup && c.id._serialized !== "status@broadcast")
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0))
      .slice(0, limiteChats)

    let count = 0
    for (const chat of individuales) {
      const convId = chat.id._serialized
      const phone = await resolverTelefonoReal(convId)
      const msgs = await chat.fetchMessages({ limit: 15 }).catch(() => [])
      const prevMsgs = syncData.conversaciones[convId]?.mensajes || []
      const prevById = new Map(prevMsgs.map((pm) => [pm.id, pm]))
      const mapped = msgs.map((m) => {
        const msgId = m.id?._serialized || `${m.timestamp}_${Math.random().toString(36).slice(2, 6)}`
        const tsMs = m.timestamp ? m.timestamp * 1000 : Date.now()
        const prev =
          prevById.get(msgId) ||
          prevMsgs.find(
            (pm) =>
              Boolean(pm.fromMe) === Boolean(m.fromMe) &&
              Math.abs((pm.timestamp || 0) - tsMs) <= 10_000 &&
              (pm.type === (m.type || "chat") || /^\[(Audio transcrito|Imagen):/i.test(pm.body || ""))
          )
        const rawBody =
          String(m.body || "").trim() ||
          (m.type === "ptt" || m.type === "audio"
            ? "[Nota de voz]"
            : m.hasMedia
              ? `[${m.type || "Archivo"}]`
              : "")
        const preserveEnrichedBody = prev?.body && /^\[(Audio transcrito|Imagen):/i.test(prev.body)
        return {
          id: msgId,
          fromMe: Boolean(m.fromMe),
          isBot: Boolean(prev?.isBot),
          body: preserveEnrichedBody ? prev.body : rawBody,
          type: m.type || "chat",
          timestamp: tsMs,
        }
      })

      syncData.conversaciones[convId] = {
        id: convId,
        name: chat.name || phone || convId,
        phone,
        lastMessageAt: chat.timestamp ? chat.timestamp * 1000 : mapped[mapped.length - 1]?.timestamp || Date.now(),
        mensajes: mapped,
      }
      count++
    }
    guardarSyncData()
    console.log(`✅ ¡Sincronizadas ${count} conversaciones reales de tu WhatsApp! Ya puedes verlas en Khora (/dashboard/whatsapp)`)
    return count
  } catch (err) {
    console.warn("[Khora WA Bridge] Error en sincronización inicial:", err?.message || err)
    return 0
  }
}

// Catch-up seguro al arrancar/reconectar:
// Responde solo a PROSPECTOS no pausados que escribieron mientras el bridge estuvo apagado o el Mac en reposo (últimas 4 horas).
// Nunca toca alumnos activos/ex-alumnos ni chats personales.
async function procesarMensajesPendientesAlArrancar(ventanaMinutos = 240) {
  if (connectionStatus !== "ready" || !botConfig.enabled) return
  try {
    const now = Date.now()
    const maxEdadMs = ventanaMinutos * 60_000
    const pausedSet = new Set(botConfig.chatsPausados || [])

    // Traer leads abiertos de Khora para distinguir prospectos reales de contactos personales
    const leadPhones = new Set()
    const leadConvIds = new Set()
    if (supabase && botConfig.teacherId) {
      const { data: openLeads } = await supabase
        .from("WhatsAppLead")
        .select("phone, wa_conv_id")
        .eq("teacher_id", botConfig.teacherId)
        .in("status", ["NEW", "CONTACTED"])
        .limit(60)
      for (const l of openLeads || []) {
        const clean = String(l.phone || "").replace(/\D/g, "")
        if (clean.length >= 8) leadPhones.add(clean.slice(-8))
        if (l.wa_conv_id) leadConvIds.add(l.wa_conv_id)
      }
    }

    const candidatos = []
    for (const conv of Object.values(syncData.conversaciones || {})) {
      const convId = conv?.id
      if (!convId || convId.endsWith("@g.us") || convId === "0@c.us" || convId === "status@broadcast") continue
      if (pausedSet.has(convId) || estaSilenciadoTemporalmente(convId)) continue

      const phone = String(conv.phone || "").replace(/\D/g, "")
      if (phone && !esNumeroPermitido(phone)) continue

      const msgsReales = (conv.mensajes || []).filter(
        (m) =>
          m.type !== "notification_template" &&
          m.type !== "automated_greeting_message" &&
          String(m.body || "").trim() !== ""
      )
      if (msgsReales.length === 0) continue

      const ultimo = msgsReales[msgsReales.length - 1]
      if (ultimo.fromMe) continue

      const edadMs = now - (ultimo.timestamp || conv.lastMessageAt || 0)
      if (edadMs < 10_000 || edadMs > maxEdadMs) continue

      // Unir todas las burbujas consecutivas del cliente al final del chat (ej. pregunta + "Gracias" aparte)
      const burbujasFinalesCliente = []
      for (let i = msgsReales.length - 1; i >= 0; i--) {
        if (msgsReales[i].fromMe) break
        burbujasFinalesCliente.unshift(String(msgsReales[i].body || "").trim())
      }
      const textoBloqueCliente = burbujasFinalesCliente.filter(Boolean).join(" ")
      if (!textoBloqueCliente || esTemaSensibleOPersonal(textoBloqueCliente)) continue
      // Solo omitir por agradecimiento/despedida si TODO el bloque pendiente es una despedida corta (y ya hubo respuesta nuestra antes)
      const huboRespuestaNuestra = msgsReales.some((m) => m.fromMe)
      if (huboRespuestaNuestra && burbujasFinalesCliente.length === 1 && esAgradecimientoODespedida(textoBloqueCliente)) continue

      // Nunca hacer catch-up sobre alumnos activos o ex-alumnos en BD
      if (phone) {
        const alumno = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phone, {
          incluirDetallesVivos: false,
        })
        if (alumno?.isActiveStudent || alumno?.isReturningStudent) continue
      }

      // Verificar que sea un prospecto real (Lead Khora, historial con bot, o consulta explícita de clases)
      const esLeadConocido =
        leadConvIds.has(convId) ||
        (phone.length >= 8 && leadPhones.has(phone.slice(-8))) ||
        /lead\s*khora/i.test(conv.name || "") ||
        msgsReales.some((m) => m.isBot)
      const pareceConsultaClases =
        /\b(clases?|bater[ií]a|precio|valor|valores|mensualidad|horario|prueba|informaci[oó]n|ubicaci[oó]n|d[oó]nde|presencial|online)\b/i.test(
          textoBloqueCliente
        )
      const esSaludoInicialNuevo = !huboRespuestaNuestra && esSaludoPuro(textoBloqueCliente)
      if (!esLeadConocido && !pareceConsultaClases && !esSaludoInicialNuevo) continue

      candidatos.push({
        convId,
        label: conv.name || `+${phone}` || convId,
        minAgo: Math.max(1, Math.round(edadMs / 60_000)),
      })
      if (candidatos.length >= 10) break
    }

    if (candidatos.length === 0) return
    console.log(`🔁 [Catch-up arranque] Detectado(s) ${candidatos.length} prospecto(s) sin responder de las últimas ${(ventanaMinutos / 60).toFixed(0)}h (${ventanaMinutos} min).`)
    for (let i = 0; i < candidatos.length; i++) {
      const c = candidatos[i]
      if (i > 0) await new Promise((r) => setTimeout(r, 4_000))
      if (connectionStatus !== "ready" || !botConfig.enabled) break
      console.log(`🔁 [Catch-up arranque] Retomando ${c.label} (escribió hace ${c.minAgo} min)...`)
      await procesarTurnoChat(c.convId)
    }
  } catch (err) {
    console.warn("[Catch-up arranque] Error:", err?.message || err)
  }
}

waClient.on("ready", () => {
  connectionStatus = "ready"
  currentQr = null
  connectedPhoneInfo = {
    pushname: waClient.info?.pushname || "Khora Business",
    wid: waClient.info?.wid?.user || "",
  }
  console.log("✅ ¡WhatsApp Conectado Exitosamente!")
  console.log(`📱 Número activo: +${connectedPhoneInfo.wid} (${connectedPhoneInfo.pushname})`)
  console.log("👀 Escuchando mensajes entrantes y salientes en vivo...")
  sincronizarChatsIniciales(100).then(() => {
    setTimeout(() => procesarMensajesPendientesAlArrancar(240), 3_000)
  })
})

waClient.on("disconnected", (reason) => {
  connectionStatus = "disconnected"
  currentQr = null
  console.warn("⚠️ [Khora WA Bridge] Desconectado:", reason)
})

waClient.on("message_create", async (msg) => {
  try {
    // 1. FILTRO DE MENSAJES ANTIGUOS PRIMERO (regla obligatoria del Blueprint)
    const edadSeg = msg.timestamp ? Date.now() / 1000 - msg.timestamp : 0
    if (edadSeg > 90) return

    const convId = msg.fromMe ? msg.to : msg.from
    if (!convId || convId.endsWith("@g.us") || convId === "status@broadcast" || convId === "0@c.us") return

    const serializedId = msg.id?._serialized
    const bodyText = String(msg.body || "").trim()
    const TIPOS_SISTEMA_WA = new Set([
      "protocol",
      "e2e_notification",
      "notification_template",
      "automated_greeting_message",
      "interactive",
      "gp2",
      "ciphertext",
      "call_log",
      "revoked",
      "unknown",
    ])
    if (TIPOS_SISTEMA_WA.has(msg.type) || bodyText === "[notification_template]") return

    // 2. Anti-loop de mensajes propios enviados por el bot (cubre diferencias @lid vs @c.us)
    if (msg.fromMe) {
      if (!bodyText && !msg.hasMedia) return
      if (serializedId && botSentIds.has(serializedId)) return
      const pendingExp = bodyText ? botPendingTexts.get(bodyText) : 0
      if (pendingExp && pendingExp > Date.now()) return
      const pendingMediaExp = msg.hasMedia ? botPendingMediaChats.get(convId) : 0
      if (pendingMediaExp && pendingMediaExp > Date.now()) return

      // Ignorar saludo automático integrado de WhatsApp Business ("Hola!") para no silenciar leads nuevos
      if (/^hola!?$/i.test(bodyText)) {
        console.log(`👋 [Auto-saludo WA Business] Ignorando "${bodyText}" para no activar silencio en ${convId}`)
        return
      }

      // Mensaje escrito por el humano desde el celular:
      // 1) Guardar en historial para contexto
      // 2) Cancelar cualquier timer pendiente en ESTE chat y abortar respuesta en curso
      // 3) Silencio diferenciado: 2h para alumnos/ex-alumnos de Khora, 5 min para prospectos nuevos
      ultimoMensajeHumanoPorChat.set(convId, Date.now())
      if (debounceTimers.has(convId)) {
        clearTimeout(debounceTimers.get(convId))
        debounceTimers.delete(convId)
      }
      chatsPendientesReintentar.delete(convId)

      const phoneHumanTarget = await resolverTelefonoReal(convId)
      const conocidoEnKhora = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phoneHumanTarget, {
        incluirDetallesVivos: false,
      })
      const esAlumnoOEx = Boolean(conocidoEnKhora?.isActiveStudent || conocidoEnKhora?.isReturningStudent)
      const duracionSilencioMs = esAlumnoOEx ? 2 * 60 * 60_000 : 20 * 60_000
      const etiquetaSilencio = esAlumnoOEx ? "2h (alumno/ex-alumno Khora)" : "20m (prospecto nuevo)"

      silenciarChatTemporalmente(convId, duracionSilencioMs, "intervencion_humana_en_vivo")
      console.log(`👤 [Humano] Mensaje desde teléfono -> ${syncData.conversaciones[convId]?.name || convId}: "${(bodyText || `[${msg.type}]`).slice(0, 70)}" (silenciado ${etiquetaSilencio})`)
      registrarMensajeEnHistorial(convId, {
        fromMe: true,
        isBot: false,
        body: bodyText || `[${msg.type}]`,
        type: msg.type,
        timestamp: Date.now(),
      })
      return
    }

    // 3. Mensaje entrante de cliente (priorizar nombre guardado en agenda/contacto si es válido, sobre pushname vacío/emoji)
    const contact = await msg.getContact().catch(() => null)
    const nombreContactoGuardado = contact?.name && limpiarNombreContacto(contact.name) ? contact.name : ""
    const senderName = nombreContactoGuardado || contact?.pushname || contact?.name || ""

    // 3.0. Capturar atribución de anuncio Click-to-WhatsApp de Meta (ad_id / ctwa_clid) si el lead llegó desde un anuncio
    const ctwa = msg?._data?.ctwaContext || msg?._data?.referral || null
    if (ctwa && (ctwa.sourceId || ctwa.ctwaClid || ctwa.sourceUrl)) {
      if (!syncData.conversaciones[convId]) {
        syncData.conversaciones[convId] = { id: convId, phone: "", name: senderName, mensajes: [] }
      }
      const cMeta = syncData.conversaciones[convId]
      if (ctwa.sourceId && !cMeta.metaAdId) cMeta.metaAdId = String(ctwa.sourceId)
      if (ctwa.ctwaClid && !cMeta.metaCtwaClid) cMeta.metaCtwaClid = String(ctwa.ctwaClid)
      if (ctwa.title && !cMeta.metaAdTitle) cMeta.metaAdTitle = String(ctwa.title).slice(0, 180)
      guardarSyncData()
      console.log(`📣 [Meta Ad] Lead llegó desde anuncio: ad_id=${cMeta.metaAdId || "-"} · "${cMeta.metaAdTitle || "sin título"}"`)
    }
    const phone = await resolverTelefonoReal(convId, contact)

    const esAudioEntrante = msg.type === "ptt" || msg.type === "audio"
    let mediaInfo = null
    let transcripcionAudio = ""
    let descripcionImagen = ""
    if (msg.hasMedia || esAudioEntrante) {
      mediaInfo = await descargarMediaConReintentos(msg)
      if (mediaInfo) {
        if (mediaInfo.isAudio) {
          // PASO 1: Transcribir literalmente palabra por palabra ANTES de analizar/responder
          transcripcionAudio = await transcribirAudioGemini(mediaInfo)
          if (transcripcionAudio) {
            console.log(`📝 [Audio transcrito] ${senderName || phone}: "${transcripcionAudio}"`)
          } else {
            console.warn(`⚠️ [Audio STT] Transcripción vacía, se adjuntará audio crudo como respaldo.`)
            mediaRecientePorChat.set(convId, {
              ...mediaInfo,
              expiresAt: Date.now() + 6 * 60_000,
            })
          }
        } else {
          // Imágenes / documentos: mantener en caché para análisis multimodal y describir si es imagen
          mediaRecientePorChat.set(convId, {
            ...mediaInfo,
            expiresAt: Date.now() + 6 * 60_000,
          })
          if (String(mediaInfo.mimeType || "").startsWith("image/")) {
            descripcionImagen = await describirImagenGemini(mediaInfo)
            if (descripcionImagen) {
              console.log(`🖼️ [Imagen descrita] ${senderName || phone}: "${descripcionImagen}"`)
            }
          }
        }
      } else if (esAudioEntrante) {
        // Si falló la descarga del audio, NO enviar "[Nota de voz]" vacío a Gemini (alucinaría):
        // avisar a Arnaldo por Push para que lo escuche.
        console.warn(`⚠️ [Audio] No se pudo descargar la nota de voz de ${senderName || phone} -> avisando por Push y omitiendo respuesta a ciegas.`)
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: senderName || `+${phone}`,
          titulo: `🎙️ Audio sin procesar · ${senderName || `+${phone}`}`,
          mensaje: "WhatsApp no entregó el archivo de audio al bridge. Escúchalo directo en tu teléfono.",
          url: "/dashboard/whatsapp",
        }).catch(() => {})
        return
      }
    }

    let quotedBody = ""
    if (msg.hasQuotedMsg) {
      const q = await msg.getQuotedMessage().catch(() => null)
      quotedBody = String(q?.body || "").trim()
    }

    const textoEfectivo = bodyText || transcripcionAudio
    registrarMensajeEnHistorial(convId, {
      fromMe: false,
      isBot: false,
      senderName,
      phone,
      quotedBody,
      body: transcripcionAudio
        ? `[Audio transcrito]: ${transcripcionAudio}`
        : descripcionImagen
          ? bodyText
            ? `[Imagen: ${descripcionImagen}] ${bodyText}`
            : `[Imagen: ${descripcionImagen}]`
          : bodyText || (mediaInfo?.isAudio ? "[Nota de voz]" : msg.hasMedia ? "[Imagen/Archivo]" : ""),
      type: msg.type,
      timestamp: Date.now(),
    })

    const labelContacto = senderName || `+${phone}`
    console.log(`📩 [Entrante] ${labelContacto} (+${phone}): "${(textoEfectivo || `[${msg.type}]`).slice(0, 120)}"`)

    // 3.1. BLINDAJE CRÍTICO: Temas sensibles / duelo / salud / crisis personal -> SILENCIO ABSOLUTO 24h + Push
    if (esTemaSensibleOPersonal(textoEfectivo)) {
      if (debounceTimers.has(convId)) {
        clearTimeout(debounceTimers.get(convId))
        debounceTimers.delete(convId)
      }
      chatsPendientesReintentar.delete(convId)
      silenciarChatTemporalmente(convId, 24 * 60 * 60_000, "tema_sensible_personal")
      console.log(`❤️ [Tema Sensible] ${labelContacto} compartió algo personal/delicado -> Bot silenciado 24h en este chat.`)
      await enviarAlertaAdminPush({
        supabaseUrl: SUPABASE_URL,
        supabaseKey: SUPABASE_KEY,
        studentName: labelContacto,
        titulo: `❤️ Mensaje personal delicado · ${labelContacto}`,
        mensaje: `Bot silenciado 24h en este chat para que respondas tú personalmente.`,
        url: "/dashboard/whatsapp",
      })
      return
    }

    // 3.2. Si el chat está silenciado temporalmente (por intervención humana en vivo 2h o tema sensible 24h)
    const silencioActivo = estaSilenciadoTemporalmente(convId)
    if (silencioActivo) {
      console.log(`🤫 [Silencio temporal: ${silencioActivo.motivo}] Ignorando auto-respuesta para ${labelContacto}`)
      return
    }

    // 3.5. Detección inteligente de llegada ("Llegué", "Llegamos", "Estamos afuera", "Estoy abajo")
    // SOLO aplica a ALUMNOS ACTIVOS de Khora (nunca a prospectos nuevos que hablan de otra cosa)
    if (textoEfectivo && esMensajeDeLlegada(textoEfectivo)) {
      const alumnoLlegando = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phone, {
        incluirDetallesVivos: false,
      })
      if (alumnoLlegando?.isActiveStudent) {
        const nombreLlegada = alumnoLlegando.name || labelContacto
        console.log(`🚪 [Llegada] ${nombreLlegada} avisó que llegó. En estudio: ${botConfig.enElEstudio ? "SÍ" : "NO"}`)

        // Siempre avisar por Push al profesor/admin
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: nombreLlegada,
          titulo: `🥁 ${nombreLlegada} llegó al estudio`,
          mensaje: `Escribió: "${bodyText}"`,
          url: "/dashboard/whatsapp",
        })

        const puedeResponder =
          botConfig.enabled &&
          !(Array.isArray(botConfig.chatsPausados) && botConfig.chatsPausados.includes(convId)) &&
          esNumeroPermitido(phone)

        if (puedeResponder) {
          if (!botConfig.enElEstudio) {
            console.log(`🚗 [Llegada] Botón 'En el estudio' apagado -> respondiendo "Voy en camino!"`)
            await enviarRespuestaConSeguridad(convId, "Voy en camino!", alumnoLlegando)
          } else {
            const enClase = await estaEnClaseAhora(supabase, botConfig.teacherId, alumnoLlegando?.id || null)
            if (enClase) {
              console.log(`🥁 [Llegada] Clase en curso detectada en agenda -> respondiendo "Estoy en una clase, voy altiro!"`)
              await enviarRespuestaConSeguridad(convId, "Estoy en una clase, voy altiro!", alumnoLlegando)
            } else {
              console.log(`✅ [Llegada] En el estudio y sin clase en curso -> respondiendo "Voy!"`)
              await enviarRespuestaConSeguridad(convId, "Voy!", alumnoLlegando)
            }
          }
        }
        return
      }
    }

    // 4. Evaluar Kill Switch, pausa manual por chat y Lista Blanca
    if (!botConfig.enabled) {
      console.log(`⏸️  [Kill Switch OFF] No se responde a ${labelContacto}`)
      return
    }
    if (Array.isArray(botConfig.chatsPausados) && botConfig.chatsPausados.includes(convId)) {
      console.log(`🔇 [Chat Pausado] No se responde a ${labelContacto}`)
      return
    }
    if (!esNumeroPermitido(phone)) {
      console.log(`🛡️  [Whitelist] +${phone} (${labelContacto}) no está en Lista Blanca`)
      return
    }

    // 4.5. ALUMNOS ACTIVOS de Khora: filtro DURO — el agente SOLO responde si el mensaje (texto o audio transcrito)
    // trata explícitamente de sus clases (agenda, confirmar, cancelar, reagendar, tareas, canciones, anotaciones, pagos, plataforma).
    // Cualquier charla personal/casual ("jaja sipo", "volcanita", chistes) se ignora sin llamar a Gemini.
    const alumnoCheck = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phone, {
      incluirDetallesVivos: false,
    })
    if (alumnoCheck?.isActiveStudent) {
      // Si Arnaldo escribió manualmente en este chat hace menos de 2h (incluso tras reiniciar el bridge), respetar conversación humana
      const ultimoHumanoPersistido = [...(syncData.conversaciones[convId]?.mensajes || [])]
        .reverse()
        .find((m) => m.fromMe && !m.isBot)
      if (ultimoHumanoPersistido && Date.now() - (ultimoHumanoPersistido.timestamp || 0) < 2 * 60 * 60_000) {
        console.log(`🤫 [Alumno Khora] Arnaldo habló manualmente con ${alumnoCheck.name} hace <2h -> silencio para no interrumpir.`)
        return
      }
      if (!msg.hasMedia && esAgradecimientoODespedida(textoEfectivo)) {
        console.log(`🙏 [Alumno Khora] ${alumnoCheck.name} solo agradeció/se despidió -> sin respuesta.`)
        return
      }
      const esImagenSinTexto = msg.hasMedia && !esAudioEntrante && !textoEfectivo
      if (!esImagenSinTexto && !esConsultaDeClasesAlumno(textoEfectivo)) {
        console.log(`🤫 [Alumno Khora] ${alumnoCheck.name} escribió algo fuera de clases ("${textoEfectivo.slice(0, 60)}") -> silencio, responde Arnaldo.`)
        return
      }
      console.log(`🎓 [Alumno Khora] ${alumnoCheck.name} consultó sobre sus clases -> atendiendo.`)
    }

    // 5. Smart Gap (Debounce Adaptativo): 20s si es saludo puro, 7.5s si es consulta sustantiva o multimedia
    // (agrupa ráfagas de 2-3 mensajes seguidos como "Veamos el lunes. Estoy ocupado" + "Porfa")
    const esSaludo = !msg.hasMedia && esSaludoPuro(bodyText)
    const esperaMs = esSaludo ? 20_000 : 7_500
    console.log(`⏳ [SmartGap] Esperando ${(esperaMs / 1000).toFixed(1)}s (${esSaludo ? "saludo puro" : "consulta/media"}) para ${labelContacto}...`)

    if (debounceTimers.has(convId)) {
      clearTimeout(debounceTimers.get(convId))
    }

    const timer = setTimeout(() => {
      debounceTimers.delete(convId)
      procesarTurnoChat(convId)
    }, esperaMs)
    debounceTimers.set(convId, timer)
  } catch (err) {
    console.error("[message_create] Error:", err?.message || err)
  }
})

// Reacciones con emoji positivo (👍, ❤️, 👌, ✅, 🙌, 🔥) sobre nuestra última pregunta
// Permite que un prospecto confirme "sí" reaccionando a "¿te mando el link de la comunidad?" o "¿te cuento los valores?"
const reaccionesProcesadas = new Set()
const EMOJI_CONFIRMACION_REGEX = /^(👍|❤️|❤|👌|✅|🙌|🔥|💯|🥁|😊|🙂|🙏|💪|👏)/u

waClient.on("message_reaction", async (reaction) => {
  try {
    if (!botConfig.enabled) return
    const emoji = String(reaction?.reaction || "").trim()
    if (!emoji || !EMOJI_CONFIRMACION_REGEX.test(emoji)) return
    if (reaction?.id?.fromMe) return

    const edadSeg = reaction?.timestamp ? Date.now() / 1000 - reaction.timestamp : 0
    if (edadSeg > 90) return

    const remoteId = reaction?.id?.remote || reaction?.senderId || ""
    if (!remoteId || remoteId.endsWith("@g.us") || remoteId === "status@broadcast") return

    const targetMsgId = reaction?.msgId?._serialized || ""
    // Ubicar conversación por remoteId o por el ID del mensaje reaccionado
    let convId = syncData.conversaciones[remoteId] ? remoteId : null
    if (!convId && targetMsgId) {
      for (const [cid, c] of Object.entries(syncData.conversaciones || {})) {
        if ((c?.mensajes || []).some((m) => m.id === targetMsgId)) {
          convId = cid
          break
        }
      }
    }
    if (!convId) return
    if (Array.isArray(botConfig.chatsPausados) && botConfig.chatsPausados.includes(convId)) return

    const conv = syncData.conversaciones[convId]
    const phone = normalizarTelefono(conv?.phone || convId)
    if (!esNumeroPermitido(phone)) return

    // Nunca responder a reacciones de alumnos activos (ej. 👍 a "nos vemos mañana")
    const alumnoCheck = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, phone, {
      incluirDetallesVivos: false,
    })
    if (alumnoCheck?.isActiveStudent) return

    const msgsReales = (conv?.mensajes || []).filter(
      (m) =>
        m.type !== "notification_template" &&
        m.type !== "automated_greeting_message" &&
        String(m.body || "").trim() !== ""
    )
    const ultimo = msgsReales[msgsReales.length - 1]
    if (!ultimo || !ultimo.fromMe) return

    // Solo disparar si nuestro último mensaje tenía una pregunta o propuesta abierta
    const textoUltimo = String(ultimo.body || "")
    const esPreguntaOPropuesta = /\?|\b(te\s+tinca|te\s+mando|te\s+cuento|te\s+sumo|quieres\s+que)\b/i.test(textoUltimo)
    if (!esPreguntaOPropuesta) return

    const dedupeKey = `${convId}:${targetMsgId || ultimo.id || ultimo.timestamp}`
    if (reaccionesProcesadas.has(dedupeKey)) return
    reaccionesProcesadas.add(dedupeKey)
    if (reaccionesProcesadas.size > 300) {
      const first = reaccionesProcesadas.values().next().value
      reaccionesProcesadas.delete(first)
    }

    const labelContacto = conv?.name || `+${phone}` || convId
    console.log(`👍 [Reacción Positiva] ${labelContacto} reaccionó ${emoji} a nuestra pregunta -> interpretando como confirmación.`)

    conv.mensajes.push({
      id: `react_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fromMe: false,
      isBot: false,
      body: `Sí (reaccionó con ${emoji} a tu mensaje anterior)`,
      timestamp: Date.now(),
      type: "reaction",
    })
    if (conv.mensajes.length > 40) conv.mensajes = conv.mensajes.slice(-40)
    conv.lastMessageAt = Date.now()
    guardarSyncData()

    if (debounceTimers.has(convId)) {
      clearTimeout(debounceTimers.get(convId))
    }
    const timer = setTimeout(() => {
      debounceTimers.delete(convId)
      procesarTurnoChat(convId)
    }, 3_500)
    debounceTimers.set(convId, timer)
  } catch (err) {
    console.warn("[message_reaction] Error:", err?.message || err)
  }
})

// =============================================================================
// Servidor HTTP Local de Control para el Panel UI de Khora (Puerto 3099)
// =============================================================================
function leerBodyJson(req) {
  return new Promise((resolve) => {
    let raw = ""
    req.on("data", (chunk) => {
      raw += chunk
    })
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {})
      } catch {
        resolve({})
      }
    })
  })
}

const server = http.createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*")
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
  res.setHeader("Access-Control-Allow-Headers", "Content-Type")

  if (req.method === "OPTIONS") {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url || "/", `http://localhost:${PORT}`)
  const sendJson = (status, data) => {
    res.writeHead(status, { "Content-Type": "application/json" })
    res.end(JSON.stringify(data))
  }

  try {
    if (req.method === "GET" && url.pathname === "/api/status") {
      return sendJson(200, {
        status: connectionStatus,
        qr: currentQr,
        phoneInfo: connectedPhoneInfo,
        port: PORT,
        config: botConfig,
      })
    }

    if (req.method === "GET" && url.pathname === "/api/labels") {
      if (connectionStatus !== "ready" || typeof waClient.getLabels !== "function") {
        return sendJson(200, { ok: true, labels: [] })
      }
      const labels = await waClient.getLabels().catch(() => [])
      return sendJson(200, {
        ok: true,
        labels: labels.map((l) => ({ id: l.id, name: l.name, hexColor: l.hexColor })),
      })
    }

    if (req.method === "GET" && url.pathname === "/api/sync") {
      const conversaciones = Object.values(syncData.conversaciones).sort(
        (a, b) => (b.lastMessageAt || 0) - (a.lastMessageAt || 0)
      )
      return sendJson(200, {
        conversaciones,
        chatsPausados: botConfig.chatsPausados || [],
      })
    }

    if (req.method === "POST" && url.pathname === "/api/config") {
      const patch = await leerBodyJson(req)
      const allowedKeys = [
        "enabled",
        "modo",
        "whitelist",
        "trialBookingUrl",
        "giftUrl",
        "mpSubscriptionLink",
        "communityUrl",
        "contactEmail",
        "enElEstudio",
        "syncToAddressbook",
        "followupEnabled",
        "delayMinSeg",
        "delayMaxSeg",
        "reglasPersonalizadas",
        "gustosArnaldo",
        "videosArnaldo",
        "correcciones",
      ]
      const cleanPatch = {}
      for (const k of allowedKeys) {
        if (patch[k] !== undefined) cleanPatch[k] = patch[k]
      }
      const updated = guardarConfig(cleanPatch)
      return sendJson(200, { ok: true, config: updated })
    }

    if (req.method === "POST" && url.pathname === "/api/chat-toggle") {
      const { convId } = await leerBodyJson(req)
      if (!convId) return sendJson(400, { error: "Falta convId" })
      const actuales = new Set(botConfig.chatsPausados || [])
      if (actuales.has(convId)) actuales.delete(convId)
      else actuales.add(convId)
      const updated = guardarConfig({ chatsPausados: Array.from(actuales) })
      return sendJson(200, { ok: true, chatsPausados: updated.chatsPausados })
    }

    if (req.method === "POST" && url.pathname === "/api/resync") {
      if (connectionStatus !== "ready") {
        return sendJson(400, { error: "WhatsApp aún no está conectado." })
      }
      const { limit = 100 } = await leerBodyJson(req)
      const total = await sincronizarChatsIniciales(Number(limit) || 100)
      return sendJson(200, { ok: true, total })
    }

    if (req.method === "POST" && url.pathname === "/api/sugerir") {
      const { convId, textoPrueba } = await leerBodyJson(req)
      const targetConvId = convId || "simulador@c.us"
      const { rawText, model } = await generarRespuestaGemini({
        convId: targetConvId,
        ultimoTexto: textoPrueba || "",
      })
      return sendJson(200, {
        ok: true,
        sugerencia: limpiarEtiquetas(rawText),
        acciones: extraerEtiquetasAccion(rawText),
        model,
      })
    }

    if (req.method === "POST" && url.pathname === "/api/transcribir-ultimo-audio") {
      const { convId, index = 0 } = await leerBodyJson(req)
      if (!convId) return sendJson(400, { error: "Falta convId" })
      if (connectionStatus !== "ready") return sendJson(400, { error: "WhatsApp no conectado" })
      const chat = await waClient.getChatById(convId)
      const msgs = await chat.fetchMessages({ limit: 25 })
      const audioMsgs = [...msgs].reverse().filter((m) => !m.fromMe && (m.type === "ptt" || m.type === "audio"))
      const audioMsg = audioMsgs[Number(index) || 0]
      if (!audioMsg) return sendJson(404, { error: "No encontré audio entrante reciente en este chat" })
      const info = await descargarMediaConReintentos(audioMsg)
      if (!info) return sendJson(500, { error: "No se pudo descargar el audio desde WhatsApp" })
      const transcripcion = await transcribirAudioGemini(info)
      return sendJson(200, {
        ok: true,
        timestamp: audioMsg.timestamp ? audioMsg.timestamp * 1000 : null,
        transcripcion,
      })
    }

    if (req.method === "POST" && url.pathname === "/api/guardar-contacto") {
      const { phone, name, profileType = "", studentName = "" } = await leerBodyJson(req)
      if (!phone || !name) return sendJson(400, { error: "Falta phone o name" })
      if (connectionStatus !== "ready") return sendJson(400, { error: "WhatsApp no conectado" })
      const ok = await guardarContactoWhatsApp(phone, name, { profileType, studentName })
      return sendJson(200, { ok })
    }

    if (req.method === "POST" && url.pathname === "/api/enviar") {
      const { convId, texto } = await leerBodyJson(req)
      if (!convId || !texto) return sendJson(400, { error: "Falta convId o texto" })
      if (connectionStatus !== "ready") {
        return sendJson(400, { error: "WhatsApp Business no está conectado aún." })
      }
      // Si se envía desde Khora Copilot, limpiar cualquier silencio temporal previo en este chat
      silencioTemporalPorChat.delete(convId)
      const enviado = await enviarRespuestaConSeguridad(convId, texto)
      return sendJson(200, { ok: true, enviado })
    }

    sendJson(404, { error: "Ruta no encontrada" })
  } catch (err) {
    console.error("[HTTP API Error]:", err)
    sendJson(500, { error: err?.message || "Error interno" })
  }
})

server.listen(PORT, async () => {
  const resumen = await refrescarCacheAlumnos(supabase, botConfig.teacherId)
  // Sincronización automática de conversiones (cada 5 min junto al caché de alumnos):
  // Si un lead en WhatsAppLead se registró en Khora o agendó en Booking, lo marca CONVERTED,
  // cambia su etiqueta en WhatsApp Business a "Clase de prueba" o "Alumno activo" y avisa por Push.
  async function sincronizarConversionesLeads() {
    if (!supabase || connectionStatus !== "ready") return
    try {
      const { data: openLeads } = await supabase
        .from("WhatsAppLead")
        .select("id, phone, wa_conv_id, name, student_name, status, wa_label, summary")
        .eq("teacher_id", botConfig.teacherId)
        .in("status", ["NEW", "CONTACTED"])
        .limit(50)

      if (!openLeads || openLeads.length === 0) return

      const newsletterWelcomed = cargarNewsletterWelcomed()
      const pausedSet = new Set(botConfig.chatsPausados || [])

      const hace14Dias = new Date(Date.now() - 14 * 86400000).toLocaleDateString("en-CA", {
        timeZone: "America/Santiago",
      })
      const { data: recentBookings } = await supabase
        .from("Booking")
        .select("phone, status, date, start_time")
        .eq("teacher_id", botConfig.teacherId)
        .gte("date", hace14Dias)
        .in("status", ["CONFIRMED", "PENDING"])

      for (const lead of openLeads) {
        const cleanPhone = normalizarTelefono(lead.phone)
        if (cleanPhone.length < 8) continue

        const alumno = await buscarAlumnoPorTelefono(supabase, botConfig.teacherId, cleanPhone, {
          incluirDetallesVivos: false,
        })
        const booking = (recentBookings || []).find((b) => telefonosCoinciden(b.phone, cleanPhone))

        // Detectar si un lead de WhatsApp acaba de sumarse al Newsletter -> devolver saludo cálido 1 sola vez
        const seSumoNewsletter =
          lead.wa_label === "Newsletter" || /suscrito al newsletter/i.test(String(lead.summary || ""))
        if (seSumoNewsletter && !newsletterWelcomed[cleanPhone] && !alumno?.isActiveStudent && !booking) {
          const convIdNl =
            lead.wa_conv_id ||
            Object.values(syncData.conversaciones || {}).find((c) => telefonosCoinciden(c.phone, cleanPhone))?.id ||
            null
          if (convIdNl && botConfig.enabled && !pausedSet.has(convIdNl) && !estaSilenciadoTemporalmente(convIdNl)) {
            const primerNombreNl = String(lead.name || "").replace(/·?\s*Lead\s*Khora/gi, "").trim().split(" ")[0]
            const saludoNl = primerNombreNl ? `Hola ${primerNombreNl}, vi` : "Hola, vi"
            const msgNl = `${saludoNl} que te sumaste a la comunidad 🙌 Échale un ojo a tu correo (a veces cae en promociones) que ahí te va a llegar el material. Cualquier duda o cuando quieras ver clases, me escribes por acá nomás.`
            await enviarRespuestaConSeguridad(convIdNl, msgNl)
            marcarNewsletterWelcomed(cleanPhone)
            newsletterWelcomed[cleanPhone] = new Date().toISOString()
            await marcarSeguimientoEnviado(supabase, botConfig.teacherId, cleanPhone)
            console.log(`📬 [Newsletter WA] Bienvenida enviada a ${lead.name || `+${cleanPhone}`}`)
            await enviarAlertaAdminPush({
              supabaseUrl: SUPABASE_URL,
              supabaseKey: SUPABASE_KEY,
              studentName: lead.name || `+${cleanPhone}`,
              titulo: `📬 Lead WA se sumó al Newsletter · ${lead.name || `+${cleanPhone}`}`,
              mensaje: "Se envió mensaje automático de bienvenida por WhatsApp.",
              url: "/dashboard/whatsapp",
            }).catch(() => {})
          }
        }

        if (!alumno?.isActiveStudent && !booking) continue

        const esAlumnoActivo = alumno?.status === "ACTIVE"
        const patrones = esAlumnoActivo ? [/^alumno activo$/] : [/^clase de prueba$/]
        const convIdTarget =
          lead.wa_conv_id ||
          Object.values(syncData.conversaciones || {}).find((c) => telefonosCoinciden(c.phone, cleanPhone))?.id ||
          null

        const nuevaEtiqueta = convIdTarget ? await aplicarEtiquetaExactaWhatsApp(convIdTarget, patrones) : null
        const etiquetaTexto = nuevaEtiqueta || (esAlumnoActivo ? "Alumno activo" : "Clase de prueba")

        await supabase
          .from("WhatsAppLead")
          .update({
            status: "CONVERTED",
            wa_label: etiquetaTexto,
            updated_at: new Date().toISOString(),
          })
          .eq("id", lead.id)

        const displayNombre = lead.name || alumno?.name || `+${cleanPhone}`
        console.log(`🎉 [Conversión Khora Agente] ${displayNombre} -> CONVERTED ("${etiquetaTexto}")`)
        // Los eventos Purchase a Meta CAPI se envían exclusivamente desde pagos reales (Mercado Pago y registro de pago en Khora) para cero duplicados y monto exacto.
        await enviarAlertaAdminPush({
          supabaseUrl: SUPABASE_URL,
          supabaseKey: SUPABASE_KEY,
          studentName: displayNombre,
          titulo: `🎉 ¡Venta cerrada por Khora Agente! · ${displayNombre}`,
          mensaje: `Pasó a "${etiquetaTexto}"${booking ? ` (${booking.date} ${String(booking.start_time || "").slice(0, 5)})` : ""} y se actualizó su etiqueta en WhatsApp.`,
          url: "/dashboard/crm",
        }).catch(() => {})
      }
    } catch (err) {
      console.warn("[Conversiones] Error sincronizando conversiones:", err?.message || err)
    }
  }

  // Refresco automático cada 5 minutos del caché local de alumnos/ex-alumnos + detector de conversiones
  setInterval(() => {
    refrescarCacheAlumnos(supabase, botConfig.teacherId).then((r) => {
      console.log(`🔄 [Cache Khora] Actualizado: ${r.active} activos · ${r.returning} pausados/ex-alumnos`)
      sincronizarConversionesLeads()
    })
  }, 5 * 60_000)
  setTimeout(sincronizarConversionesLeads, 30_000)

  // Vigilante inteligente de seguimiento 24h (evalúa estado real en vivo cada 15 min, sin crons duros por chat)
  // Ventanas: L–V 13:00–14:55 y 18:15–20:00 · Sábado 13:00–13:45 · Domingo silencio total
  let rondaSeguimientoActiva = false
  async function ejecutarRondaSeguimiento() {
    if (rondaSeguimientoActiva) return
    if (connectionStatus !== "ready") return
    if (!botConfig.enabled || botConfig.followupEnabled === false) return
    if (!estaEnVentanaSeguimiento(new Date())) return

    rondaSeguimientoActiva = true
    try {
      const elegibles = await obtenerLeadsElegiblesSeguimiento({
        supabase,
        teacherId: botConfig.teacherId,
        syncData,
        chatsPausados: botConfig.chatsPausados || [],
        maxPorVentana: 5,
      })
      if (elegibles.length > 0) {
        console.log(`🔄 [Seguimiento 24h] ${elegibles.length} lead(s) elegible(s) en ventana actual.`)
        for (let i = 0; i < elegibles.length; i++) {
          // Re-verificar que sigamos dentro de la ventana y activos
          if (!botConfig.enabled || botConfig.followupEnabled === false || !estaEnVentanaSeguimiento(new Date())) break

          const item = elegibles[i]
          // Re-verificar en vivo que nadie haya escrito en este chat mientras esperábamos
          const convActual = syncData.conversaciones[item.convId]
          const msgsActuales = (convActual?.mensajes || []).filter(
            (m) =>
              m.type !== "automated_greeting_message" &&
              m.type !== "notification_template" &&
              String(m.body || "").trim() !== ""
          )
          const ultimoActual = msgsActuales[msgsActuales.length - 1]
          if (!ultimoActual || (ultimoActual.timestamp || 0) > item.ultimoTimestamp) {
            console.log(`⏭️  [Seguimiento 24h] ${item.lead.name || item.phone} tuvo actividad reciente -> omitido.`)
            continue
          }
          if (estaSilenciadoTemporalmente(item.convId)) continue

          const textoSeg = await generarMensajeSeguimientoGemini({
            geminiApiKey: GEMINI_API_KEY,
            lead: item.lead,
            historial: item.historial,
          })
          if (!textoSeg || /\[\[SKIP\]\]/i.test(textoSeg)) {
            console.log(`⏭️  [Seguimiento 24h] IA decidió omitir a ${item.lead.name || item.phone} (cierre/fecha futura).`)
            await marcarSeguimientoEnviado(supabase, botConfig.teacherId, item.phone)
            continue
          }

          await enviarRespuestaConSeguridad(item.convId, textoSeg)
          await marcarSeguimientoEnviado(supabase, botConfig.teacherId, item.phone)
          const etiquetaLead = item.lead.name || `+${item.phone}`
          console.log(`✅ [Seguimiento 24h] Enviado a ${etiquetaLead}: "${textoSeg}"`)
          await enviarAlertaAdminPush({
            supabaseUrl: SUPABASE_URL,
            supabaseKey: SUPABASE_KEY,
            studentName: etiquetaLead,
            titulo: `🔄 Seguimiento 24h · ${etiquetaLead}`,
            mensaje: textoSeg.slice(0, 140),
            url: "/dashboard/whatsapp",
          }).catch(() => {})

          // Espaciado orgánico de 2 a 3.5 minutos entre envíos (nunca al mismo instante)
          if (i < elegibles.length - 1) {
            const esperaMs = Math.round(120_000 + Math.random() * 90_000)
            console.log(`⏳ [Seguimiento 24h] Esperando ${(esperaMs / 60000).toFixed(1)} min antes del próximo envío...`)
            await sleep(esperaMs)
          }
        }
      }

      // Vigilante de cupos liberados sobre ScheduleWaitingList (SOLO prospectos nuevos, tras >=72h inactivos, cooldown 7d)
      if (botConfig.enabled && botConfig.followupEnabled !== false && estaEnVentanaSeguimiento(new Date())) {
        const cuposMatch = await obtenerCuposLiberadosWaitlist({
          supabase,
          teacherId: botConfig.teacherId,
          syncData,
          chatsPausados: botConfig.chatsPausados || [],
          maxPorVentana: 3,
          minHorasInactividad: 72,
        })
        if (cuposMatch.length > 0) {
          console.log(`📌 [Waitlist Cupos] ${cuposMatch.length} prospecto(s) con cupo libre en horario de interés.`)
          for (let i = 0; i < cuposMatch.length; i++) {
            if (!botConfig.enabled || botConfig.followupEnabled === false || !estaEnVentanaSeguimiento(new Date())) break
            const item = cuposMatch[i]
            if (estaSilenciadoTemporalmente(item.convId)) continue
            const textoCupo = await generarMensajeCupoLiberadoGemini({
              geminiApiKey: GEMINI_API_KEY,
              item,
            })
            if (!textoCupo) continue
            await enviarRespuestaConSeguridad(item.convId, textoCupo)
            marcarAvisoWaitlistEnviado(item.phone)
            const etiqueta = item.name || `+${item.phone}`
            console.log(`✅ [Waitlist Cupos] Aviso tibio enviado a ${etiqueta} (${item.diaNombre} ${item.slotLibre}): "${textoCupo}"`)
            await enviarAlertaAdminPush({
              supabaseUrl: SUPABASE_URL,
              supabaseKey: SUPABASE_KEY,
              studentName: etiqueta,
              titulo: `📌 Aviso cupo liberado · ${etiqueta}`,
              mensaje: `${item.diaNombre} ${item.dateStr} ${item.slotLibre}: ${textoCupo.slice(0, 110)}`,
              url: "/dashboard/whatsapp",
            }).catch(() => {})
            if (i < cuposMatch.length - 1) {
              await sleep(Math.round(120_000 + Math.random() * 60_000))
            }
          }
        }
      }
    } catch (err) {
      console.warn("[Seguimiento 24h] Error en ronda:", err?.message || err)
    } finally {
      rondaSeguimientoActiva = false
    }
  }
  setInterval(ejecutarRondaSeguimiento, 15 * 60_000)
  setTimeout(ejecutarRondaSeguimiento, 90_000)

  // Respaldo automático de Gift Cards pagadas: genera PDF imprimible y lo envía por WhatsApp al comprador
  let revisandoGiftCardsPdf = false
  async function revisarGiftCardsPagadasParaPdfWhatsApp() {
    if (revisandoGiftCardsPdf || connectionStatus !== "ready" || !supabase || !botConfig.teacherId) return
    if (!waClient?.pupBrowser) return
    revisandoGiftCardsPdf = true
    try {
      const hace7DiasIso = new Date(Date.now() - 7 * 24 * 60 * 60_000).toISOString()
      const { data: cards, error } = await supabase
        .from("GiftCard")
        .select("id, code, plan_type, plan_title, modalidad, buyer_name, buyer_phone, recipient_name, dedication, created_at")
        .eq("teacher_id", botConfig.teacherId)
        .eq("payment_status", "PAID")
        .is("wa_sent_at", null)
        .gte("created_at", hace7DiasIso)
        .order("created_at", { ascending: true })
        .limit(5)

      if (error || !cards || cards.length === 0) return

      for (const gc of cards) {
        const phoneDigits = normalizarTelefono(gc.buyer_phone || "")
        if (!phoneDigits || phoneDigits.length < 8) {
          // Sin teléfono válido: marcar para no reintentar en bucle
          await supabase.from("GiftCard").update({ wa_sent_at: new Date().toISOString() }).eq("id", gc.id)
          continue
        }

        try {
          const numberId = await waClient.getNumberId(phoneDigits).catch(() => null)
          const targetChatId = numberId?._serialized || `${phoneDigits}@c.us`

          const pdfBase64 = await generarGiftCardPdfBase64(waClient.pupBrowser, {
            ...gc,
            teacher_name: "Arnaldo Allende",
          })
          const safeRecipient = String(gc.recipient_name || "Regalo")
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9]+/g, "_")
            .slice(0, 24)
          const filename = `GiftCard_${safeRecipient}_${gc.code}.pdf`
          const caption = `🎁 ¡Gracias por tu compra! Aquí tienes la Gift Card de ${gc.recipient_name} en PDF, lista para imprimir o reenviar por WhatsApp.\n\nCódigo de canje: ${gc.code}\n(También queda respaldada por correo).`

          botPendingTexts.set(caption, Date.now() + 60_000)
          botPendingMediaChats.set(targetChatId, Date.now() + 30_000)

          const pdfMedia = new MessageMedia("application/pdf", pdfBase64, filename)
          const sentPdf = await waClient.sendMessage(targetChatId, pdfMedia, { caption })
          if (sentPdf?.id?._serialized) {
            botSentIds.set(sentPdf.id._serialized, Date.now() + 5 * 60_000)
          }

          await supabase
            .from("GiftCard")
            .update({ wa_sent_at: new Date().toISOString(), updated_at: new Date().toISOString() })
            .eq("id", gc.id)

          console.log(`📄 [GiftCard PDF WA] Enviado ${filename} a +${phoneDigits}`)
        } catch (sendErr) {
          console.warn(`[GiftCard PDF WA] Error enviando PDF de ${gc.code}:`, sendErr?.message || sendErr)
        }
      }
    } catch (err) {
      // Si aún no se corre la migración 074 (columna wa_sent_at), ignorar silenciosamente
      if (!/wa_sent_at/i.test(String(err?.message || ""))) {
        console.warn("[GiftCard PDF WA] Error en poller:", err?.message || err)
      }
    } finally {
      revisandoGiftCardsPdf = false
    }
  }
  setInterval(revisarGiftCardsPagadasParaPdfWhatsApp, 60_000)
  setTimeout(revisarGiftCardsPagadasParaPdfWhatsApp, 25_000)

  // Poller cada 30 segundos para enviar mensajes programados a la fecha/hora exacta acordada
  let procesandoProgramados = false
  async function procesarMensajesProgramados() {
    if (procesandoProgramados || connectionStatus !== "ready" || !botConfig.enabled) return
    procesandoProgramados = true
    try {
      const lista = cargarMensajesProgramados()
      const now = Date.now()
      let cambio = false

      for (const item of lista) {
        if (item.status !== "pending") continue
        if (item.sendAtMs > now) continue

        // Si el cliente o Arnaldo ya escribieron después de agendar el recordatorio, cancelar para no duplicar
        const conv = syncData.conversaciones[item.convId]
        const huboActividadPosterior = (conv?.mensajes || []).some(
          (m) => (m.timestamp || 0) > (item.createdAt || 0) + 15_000 && (!m.fromMe || m.isBot === false)
        )
        if (huboActividadPosterior) {
          item.status = "cancelled_by_activity"
          item.processedAt = now
          cambio = true
          console.log(`⏰ [Mensaje Programado] Cancelado para ${item.name} porque ya hubo actividad posterior.`)
          continue
        }

        if (estaSilenciadoTemporalmente(item.convId)) continue

        try {
          await enviarRespuestaConSeguridad(item.convId, item.mensaje)
          item.status = "sent"
          item.sentAt = Date.now()
          cambio = true
          console.log(`✅ [Mensaje Programado] Enviado a ${item.name} (${item.fecha} ${item.hora}): "${item.mensaje.slice(0, 80)}"`)
          await enviarAlertaAdminPush({
            supabaseUrl: SUPABASE_URL,
            supabaseKey: SUPABASE_KEY,
            studentName: item.name,
            titulo: `⏰ Mensaje programado enviado · ${item.name}`,
            mensaje: item.mensaje.slice(0, 110),
            url: "/dashboard/whatsapp",
          }).catch(() => {})
        } catch (sendErr) {
          console.warn(`[Mensaje Programado] Error enviando a ${item.name}:`, sendErr?.message || sendErr)
        }
      }

      if (cambio) {
        // Mantener solo los últimos 100 registros
        guardarMensajesProgramados(lista.slice(-100))
      }
    } finally {
      procesandoProgramados = false
    }
  }
  setInterval(procesarMensajesProgramados, 30_000)
  setTimeout(procesarMensajesProgramados, 15_000)

  console.log("======================================================")
  console.log("🥁  KHORA WHATSAPP COPILOT BRIDGE (CHROME LOCAL)")
  console.log("======================================================")
  console.log(`🤖 Auto-Bot inicial: ${botConfig.enabled ? "ACTIVO" : "APAGADO"} (${botConfig.modo})`)
  console.log(`📍 Estado estudio: ${botConfig.enElEstudio ? "EN EL ESTUDIO" : "FUERA DEL ESTUDIO"}`)
  console.log(`🔄 Seguimiento 24h: ${botConfig.followupEnabled !== false ? "ACTIVO (L-V 13-15 / 18-20 · Sáb 13h)" : "APAGADO"}`)
  console.log("📚 Conocimiento por áreas listo en: conocimiento.js")
  console.log(`🧠 Gemini IA: ${GEMINI_API_KEY ? "Configurado ✅" : "Falta GEMINI_API_KEY ❌"}`)
  console.log(
    `🗄️  Khora BD (caché 5m): ${
      resumen.total > 0
        ? `${resumen.active} activos · ${resumen.returning} ex-alumnos/pausados reconocidos ✅`
        : "⚠️ 0 alumnos visibles (revisar SUPABASE_SERVICE_ROLE_KEY)"
    }`
  )
  console.log(`🌐 Servidor local activo en: http://localhost:${PORT}`)
  console.log("======================================================\n")
})

waClient.initialize()
