// Módulo de Seguimiento Inteligente por Inactividad (24h–72h)
// Evalúa siempre el estado REAL en vivo (sin crons duros por chat).
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { buscarAlumnoPorTelefono, telefonosCoinciden } from "./agendamiento.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LOCAL_FOLLOWUP_LOG = path.join(__dirname, "followup_sent.json")

const RECHAZO_O_FECHA_FUTURA_REGEX =
  /\b(no\s+me\s+sirve|no\s+gracias|no\s+me\s+interesa|muy\s+caro|no\s+puedo\s+pagar|no\s+necesito|ya\s+encontre|encontre\s+otro|te\s+aviso\s+el\s+(lunes|martes|miercoles|jueves|viernes|sabado|domingo)|mas\s+tardar\s+el\s+(lunes|martes|miercoles|jueves|viernes|sabado))\b/i

export function estaEnVentanaSeguimiento(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Santiago",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date)

  const weekdayMap = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 }
  const dow = weekdayMap[parts.find((p) => p.type === "weekday")?.value] ?? -1
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? -1)
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  const totalMin = hour * 60 + minute

  // Domingo: silencio total
  if (dow === 0 || dow === -1) return false

  // Sábado: solo ventana 13:00 a 13:45
  if (dow === 6) {
    return totalMin >= 13 * 60 && totalMin <= 13 * 60 + 45
  }

  // Lunes a Viernes: almuerzo (13:00–14:55) o salida trabajo (18:15–20:00)
  const esAlmuerzo = totalMin >= 13 * 60 && totalMin <= 14 * 60 + 55
  const esSalidaTrabajo = totalMin >= 18 * 60 + 15 && totalMin <= 20 * 60
  return esAlmuerzo || esSalidaTrabajo
}

export function esCierreORechazoExplicito(mensajes = []) {
  const ultimosCliente = [...(mensajes || [])]
    .filter((m) => !m.fromMe && String(m.body || "").trim() !== "")
    .slice(-3)
  return ultimosCliente.some((m) => {
    const norm = String(m.body || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
    return RECHAZO_O_FECHA_FUTURA_REGEX.test(norm)
  })
}

export function cargarRegistroSeguimientosLocal() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_FOLLOWUP_LOG, "utf-8"))
  } catch {
    return {}
  }
}

export function registrarSeguimientoLocal(phone) {
  const clean = String(phone || "").replace(/\D/g, "")
  if (!clean) return
  const data = cargarRegistroSeguimientosLocal()
  data[clean] = new Date().toISOString()
  try {
    fs.writeFileSync(LOCAL_FOLLOWUP_LOG, JSON.stringify(data, null, 2), "utf-8")
  } catch {
    // opcional
  }
}

export async function marcarSeguimientoEnviado(supabase, teacherId, phone) {
  registrarSeguimientoLocal(phone)
  if (!supabase || !teacherId || !phone) return
  const nowIso = new Date().toISOString()
  const { error } = await supabase
    .from("WhatsAppLead")
    .update({ followup_sent_at: nowIso, updated_at: nowIso })
    .eq("teacher_id", teacherId)
    .eq("phone", String(phone).replace(/\D/g, ""))
  if (error && !/followup_sent_at/i.test(error.message || "")) {
    console.warn("[Seguimiento] Error actualizando followup_sent_at:", error.message)
  }
}

export async function obtenerLeadsElegiblesSeguimiento({
  supabase,
  teacherId,
  syncData,
  chatsPausados = [],
  maxPorVentana = 5,
}) {
  if (!supabase || !teacherId) return []

  const pausedSet = new Set(chatsPausados || [])
  const enviadosLocal = cargarRegistroSeguimientosLocal()

  let leads = []
  const res1 = await supabase
    .from("WhatsAppLead")
    .select("*")
    .eq("teacher_id", teacherId)
    .in("status", ["NEW", "CONTACTED"])
    .order("last_message_at", { ascending: false })
    .limit(40)

  if (res1.error || !res1.data) return []
  leads = res1.data

  // Traer reservas recientes (últimos 7 días) para jamás escribirle a alguien que ya agendó
  const hace7Dias = new Date(Date.now() - 7 * 86400000).toLocaleDateString("en-CA", {
    timeZone: "America/Santiago",
  })
  const { data: recentBookings } = await supabase
    .from("Booking")
    .select("phone, status")
    .eq("teacher_id", teacherId)
    .gte("date", hace7Dias)
    .in("status", ["CONFIRMED", "PENDING"])

  const now = Date.now()
  const MIN_INACT_MS = 24 * 60 * 60_000
  const MAX_INACT_MS = 72 * 60 * 60_000
  const elegibles = []

  for (const lead of leads) {
    if (elegibles.length >= maxPorVentana) break
    const cleanPhone = String(lead.phone || "").replace(/\D/g, "")
    if (cleanPhone.length < 8) continue

    // Candado 6: máximo 1 seguimiento por lead
    if (lead.followup_sent_at || enviadosLocal[cleanPhone]) continue

    // Buscar conversación real en syncData
    const conv =
      (lead.wa_conv_id && syncData?.conversaciones?.[lead.wa_conv_id]) ||
      Object.values(syncData?.conversaciones || {}).find((c) => telefonosCoinciden(c.phone, cleanPhone))
    if (!conv || pausedSet.has(conv.id)) continue

    const msgsReales = (conv.mensajes || []).filter(
      (m) =>
        m.type !== "notification_template" &&
        m.type !== "automated_greeting_message" &&
        String(m.body || "").trim() !== ""
    )
    if (msgsReales.length < 2) continue

    const ultimo = msgsReales[msgsReales.length - 1]
    // Candado 3: último mensaje debe ser nuestro (el cliente no ha respondido)
    if (!ultimo.fromMe) continue

    // Candado 2: inactividad real entre 24h y 72h
    const inactivoMs = now - (ultimo.timestamp || conv.lastMessageAt || 0)
    if (inactivoMs < MIN_INACT_MS || inactivoMs > MAX_INACT_MS) continue

    // Candado 5: no cerró en rechazo ni pidió fecha futura explícita
    if (esCierreORechazoExplicito(msgsReales)) continue

    // Candado 4: verificar que no sea alumno activo/ex-alumno ni haya agendado en Booking
    const yaAgendo = (recentBookings || []).some((b) => telefonosCoinciden(b.phone, cleanPhone))
    if (yaAgendo) {
      await supabase
        .from("WhatsAppLead")
        .update({ status: "CONVERTED", updated_at: new Date().toISOString() })
        .eq("id", lead.id)
      continue
    }
    const alumno = await buscarAlumnoPorTelefono(supabase, teacherId, cleanPhone, {
      incluirDetallesVivos: false,
    })
    if (alumno?.isActiveStudent || alumno?.isReturningStudent) continue

    elegibles.push({
      lead,
      convId: conv.id,
      phone: cleanPhone,
      historial: msgsReales.slice(-8),
      ultimoTimestamp: ultimo.timestamp || conv.lastMessageAt,
    })
  }

  return elegibles
}

export async function generarMensajeSeguimientoGemini({ geminiApiKey, lead, historial }) {
  if (!geminiApiKey) return ""
  const resumenChat = (historial || [])
    .map((m) => `${m.fromMe ? "Arnaldo" : "Cliente"}: ${String(m.body || "").slice(0, 200)}`)
    .join("\n")

  const prompt = `
Eres Arnaldo Allende (profe de batería en Chile). Pasaron más de 24 horas desde tu último mensaje con este prospecto y no ha respondido.
Escribe UN solo mensaje muy corto (1 línea, máximo 180 caracteres), tranquilo, natural y sin presión para retomar la conversación conectando con algo concreto de lo que hablaron.

REGLAS ESTRICTAS:
- Tono chileno tranquilo y real (NUNCA exageradamente feliz, CERO signos "¡!" de apertura, CERO "Buenísimo!", "Qué bacán!", "Súper!").
- NO pegues ningún link.
- NO repitas precios ni direcciones.
- Si en el último mensaje se le mostraron los precios y no respondió, puedes preguntarle tranquilo si le quedó alguna duda de las opciones o ofrecer mandarle un par de videos tuyos tocando ("¿Quieres que te mande un par de videos míos tocando para que veas el estilo?").
- Si en el historial el cliente claramente rechazó, dijo que avisará en una fecha futura que aún no llega, o ya cerró la conversación, devuelve ÚNICAMENTE la palabra exacta: [[SKIP]]

DATOS DEL LEAD:
- Nombre: ${lead.name || "(no dijo su nombre)"}
- Perfil: ${lead.profile_type || "no definido"}${lead.student_name ? ` (alumno: ${lead.student_name})` : ""}
- Resumen: ${lead.summary || ""}

ÚLTIMOS MENSAJES:
${resumenChat}
`.trim()

  const modelos = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
  for (const model of modelos) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 15_000)
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 512 },
          }),
        }
      )
      clearTimeout(timer)
      if (!res.ok) continue
      const data = await res.json()
      const txt = (data?.candidates?.[0]?.content?.parts || [])
        .map((p) => p.text || "")
        .join("")
        .trim()
      if (txt) return txt
    } catch {
      clearTimeout(timer)
    }
  }
  return ""
}
