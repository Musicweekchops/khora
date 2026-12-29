// Módulo de Seguimiento Inteligente por Inactividad (24h–72h)
// Evalúa siempre el estado REAL en vivo (sin crons duros por chat).
import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import {
  buscarAlumnoPorTelefono,
  obtenerBloquesLibresProximosDias,
  telefonosCoinciden,
} from "./agendamiento.js"

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const LOCAL_FOLLOWUP_LOG = path.join(__dirname, "followup_sent.json")
const LOCAL_WAITLIST_LOG = path.join(__dirname, "waitlist_notified.json")

const SOLO_REACCION_REGEX = /^[\s👍👌🙏🙌👏❤️🔥😊🙂✅]+$/u

const RECHAZO_O_FECHA_FUTURA_REGEX =
  /\b(no\s+me\s+sirve|no\s+gracias|no\s+me\s+interesa|muy\s+caro|no\s+puedo\s+pagar|no\s+necesito|ya\s+encontre|encontre\s+otro|estoy\s+ocupad[oa]|modo\s+ni[nñ]os?|ahi\s+(armamos|vemos)|te\s+(aviso|escribo|hablo)\s+(el\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo|la\s+otra\s+semana|la\s+proxima\s+semana|en\s+la\s+semana)|(veamos|lo\s+vemos|hablamos)\s+(el\s+)?(lunes|martes|miercoles|jueves|viernes|sabado|domingo|la\s+otra\s+semana|la\s+proxima\s+semana)|mas\s+tardar\s+el\s+(lunes|martes|miercoles|jueves|viernes|sabado))\b/i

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
  const ultimosPropios = [...(mensajes || [])]
    .filter((m) => m.fromMe && String(m.body || "").trim() !== "")
    .slice(-2)
  // Si ya le entregamos el link de la comunidad/newsletter gratuita como cierre, no perseguirlo 24h después
  if (ultimosPropios.some((m) => /khora\.cl\/comunidad/i.test(String(m.body || "")))) {
    return true
  }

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

    // Candado 6: máximo 1 seguimiento por lead, y jamás seguir a quien ya está en Newsletter
    if (lead.followup_sent_at || enviadosLocal[cleanPhone]) continue
    if (
      String(lead.wa_label || "").toLowerCase() === "newsletter" ||
      /suscrito al newsletter/i.test(String(lead.summary || ""))
    ) {
      continue
    }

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
    // Candado 3: último mensaje debe ser nuestro, o bien una reacción suelta del cliente (ej. "👍") tras un mensaje nuestro
    const esReaccionSuelta = !ultimo.fromMe && SOLO_REACCION_REGEX.test(String(ultimo.body || "").trim())
    const penultimo = msgsReales[msgsReales.length - 2]
    if (!ultimo.fromMe && !(esReaccionSuelta && penultimo?.fromMe)) continue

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

export function esSeguimientoFrenoEnPrecio(historial = []) {
  const msgs = Array.isArray(historial) ? historial : []
  const yaOfrecioQuincenal = msgs.some(
    (m) => m.fromMe && /quincenal|50\.?000|2\s+clases\s+al\s+mes|dos\s+clases\s+al\s+mes/i.test(m.body || "")
  )
  if (yaOfrecioQuincenal) return false

  // Revisar los últimos mensajes propios consecutivos al final de la conversación (donde el cliente quedó mudo)
  const ultimosPropios = []
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (!msgs[i].fromMe) break
    ultimosPropios.push(msgs[i])
  }
  return ultimosPropios.some((m) => /90\.?000|83\.?700|membres[ií]a\s+mensual/i.test(m.body || ""))
}

export async function generarMensajeSeguimientoGemini({ geminiApiKey, lead, historial }) {
  if (!geminiApiKey) return ""
  const resumenChat = (historial || [])
    .map((m) => `${m.fromMe ? "Arnaldo" : "Cliente"}: ${String(m.body || "").slice(0, 200)}`)
    .join("\n")
  const frenoEnPrecio = esSeguimientoFrenoEnPrecio(historial)

  const primerNombreLead = String(lead.name || "")
    .replace(/·?\s*Lead\s*Khora/gi, "")
    .trim()
    .split(/\s+/)[0] || ""

  const instruccionRescate = frenoEnPrecio
    ? `- CARTA DE RESCATE ACTIVADA (el cliente quedó en silencio justo después de ver los precios): ofrécele tranquilo en 1 línea (máx. 220 caracteres) el formato quincenal (2 clases al mes por $50.000) con material/tareas entre medio, sin llamarlo "barato" ni pegar links. Referencia: "Hola ${primerNombreLead}, cómo vas? Quedaste viendo los valores ayer — si el semanal se te hace mucho por tiempo o presupuesto, también tengo opción quincenal (2 clases al mes por $50.000) con material entre medio. Si te sirve o prefieres partir con la clase de prueba, me cuentas nomás."`
    : `- NO repitas precios ni direcciones, y NO menciones ningún plan quincenal (este lead aún no vio precios).
- Usa SOLO el primer nombre ("${primerNombreLead || "sin nombre"}"), NUNCA nombre y apellido completos.
- SENTIDO COMÚN ESTRICTO: JAMÁS preguntes "si pudo pensar" o "si pudo revisar" algo obvio sobre su propia vida (PROHIBIDO: "pudiste pensar si habías tocado antes?", "pudiste ver si es para ti?").
- Si el cliente dejó de responder en la etapa inicial (solo saludó, preguntó ubicación o dijo "para mí"), NO le repitas la pregunta técnica anterior; retoma simple y humano ofreciendo avanzar. Ejemplos naturales:
  * "Hola ${primerNombreLead}, cómo estás? Quedó pendiente lo de las clases de batería — si sigues con ganas de partir, te cuento cómo funcionan los horarios y valores."
  * "Hola ${primerNombreLead}, todo bien? Te escribo cortito por si todavía te interesa tomar clases de batería en Ñuñoa, me avisas nomás."
- Solo usa "pudiste ver tus horarios / coordinar..." si en el historial el cliente REALMENTE dijo que iba a revisar sus horarios o turnos.`

  const prompt = `
Eres Arnaldo Allende (profe de batería en Chile). Pasaron más de 24 horas desde tu último mensaje con este prospecto y no ha respondido.
Escribe UN solo mensaje muy corto (${frenoEnPrecio ? "1 a 2 líneas, máximo 240 caracteres" : "1 línea, máximo 180 caracteres"}), tranquilo, natural y sin presión para retomar la conversación conectando con algo concreto de lo que hablaron.

REGLAS ESTRICTAS:
- Tono chileno tranquilo y real (NUNCA exageradamente feliz, CERO signos "¡!" de apertura, CERO "Buenísimo!", "Qué bacán!", "Súper!").
- NO pegues ningún link.
${instruccionRescate}
- Si en el historial el cliente claramente rechazó, dijo que avisará en una fecha futura que aún no llega, o ya cerró la conversación, devuelve ÚNICAMENTE la palabra exacta: [[SKIP]]

DATOS DEL LEAD:
- Primer nombre: ${primerNombreLead || "(no dijo su nombre)"} (usa SOLO el primer nombre, nunca el apellido)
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

// =============================================================================
// Vigilante de Cupos Liberados sobre ScheduleWaitingList (SOLO prospectos nuevos)
// =============================================================================
export function cargarRegistroWaitlistLocal() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_WAITLIST_LOG, "utf-8"))
  } catch {
    return {}
  }
}

export function marcarAvisoWaitlistEnviado(phone) {
  const clean = String(phone || "").replace(/\D/g, "")
  if (!clean) return
  const data = cargarRegistroWaitlistLocal()
  data[clean] = new Date().toISOString()
  try {
    fs.writeFileSync(LOCAL_WAITLIST_LOG, JSON.stringify(data, null, 2), "utf-8")
  } catch {
    // opcional
  }
}

function hhmmToMin(h = "00:00") {
  const [hh, mm] = String(h).slice(0, 5).split(":").map(Number)
  return (hh || 0) * 60 + (mm || 0)
}

export async function obtenerCuposLiberadosWaitlist({
  supabase,
  teacherId,
  syncData,
  chatsPausados = [],
  maxPorVentana = 3,
  minHorasInactividad = 72,
}) {
  if (!supabase || !teacherId) return []
  const pausedSet = new Set(chatsPausados || [])
  const notificados = cargarRegistroWaitlistLocal()
  const now = Date.now()
  const COOLDOWN_MS = 7 * 24 * 60 * 60_000 // Máximo 1 aviso cada 7 días por prospecto
  const MIN_INACT_MS = minHorasInactividad * 60 * 60_000

  const [{ data: waitlist }, diasLibres, { data: recentBookings }, { data: convertedLeads }] = await Promise.all([
    supabase
      .from("ScheduleWaitingList")
      .select("id, prospect_name, prospect_phone, day_of_week, start_time, end_time, created_at")
      .eq("teacher_id", teacherId)
      .order("created_at", { ascending: false })
      .limit(50),
    obtenerBloquesLibresProximosDias(supabase, teacherId, 10),
    supabase
      .from("Booking")
      .select("phone, status")
      .eq("teacher_id", teacherId)
      .in("status", ["CONFIRMED", "PENDING"]),
    supabase
      .from("WhatsAppLead")
      .select("phone, status")
      .eq("teacher_id", teacherId)
      .in("status", ["CONVERTED", "DISCARDED"]),
  ])

  if (!waitlist || waitlist.length === 0 || !diasLibres || diasLibres.length === 0) return []

  const elegibles = []
  const telefonosProcesados = new Set()

  for (const row of waitlist) {
    if (elegibles.length >= maxPorVentana) break
    const cleanPhone = String(row.prospect_phone || "").replace(/\D/g, "")
    if (cleanPhone.length < 8 || telefonosProcesados.has(cleanPhone.slice(-8))) continue

    // Cooldown 7 días
    const prevIso = notificados[cleanPhone]
    if (prevIso && now - new Date(prevIso).getTime() < COOLDOWN_MS) continue

    // Excluir si ya convirtió/descartó o agendó
    if ((convertedLeads || []).some((l) => telefonosCoinciden(l.phone, cleanPhone))) continue
    if ((recentBookings || []).some((b) => telefonosCoinciden(b.phone, cleanPhone))) continue

    // REGLA ESTRICTA: SOLO prospectos nuevos (jamás alumnos activos ni ex-alumnos)
    const alumno = await buscarAlumnoPorTelefono(supabase, teacherId, cleanPhone, {
      incluirDetallesVivos: false,
    })
    if (alumno?.isActiveStudent || alumno?.isReturningStudent) continue

    // Buscar chat real en WhatsApp (debe existir y no estar pausado)
    const conv = Object.values(syncData?.conversaciones || {}).find((c) => telefonosCoinciden(c.phone, cleanPhone))
    if (!conv || pausedSet.has(conv.id)) continue

    const msgsReales = (conv.mensajes || []).filter(
      (m) =>
        m.type !== "notification_template" &&
        m.type !== "automated_greeting_message" &&
        String(m.body || "").trim() !== ""
    )
    const ultimo = msgsReales[msgsReales.length - 1]
    const lastTs = ultimo?.timestamp || conv.lastMessageAt || 0
    if (lastTs && now - lastTs < MIN_INACT_MS) continue
    if (esCierreORechazoExplicito(msgsReales)) continue

    // Cruzar day_of_week + rango start_time..end_time contra bloques libres reales
    const reqStart = hhmmToMin(row.start_time || "09:00")
    const reqEnd = hhmmToMin(row.end_time || "21:00")
    const diaMatch = diasLibres.find((d) => {
      if (d.dow !== Number(row.day_of_week)) return false
      return d.libres.some((slot) => {
        const m = hhmmToMin(slot)
        return m >= reqStart && m <= reqEnd
      })
    })
    if (!diaMatch) continue

    const slotsMatch = diaMatch.libres.filter((slot) => {
      const m = hhmmToMin(slot)
      return m >= reqStart && m <= reqEnd
    })
    if (slotsMatch.length === 0) continue

    telefonosProcesados.add(cleanPhone.slice(-8))
    elegibles.push({
      waitlistId: row.id,
      convId: conv.id,
      phone: cleanPhone,
      name: String(row.prospect_name || conv.name || "").replace(/·?\s*Lead\s*Khora/gi, "").trim(),
      diaNombre: diaMatch.diaNombre,
      dateStr: diaMatch.dateStr,
      diasDesdeHoy: diaMatch.diasDesdeHoy,
      slotLibre: slotsMatch[0],
      todosLosSlots: slotsMatch.slice(0, 3),
    })
  }

  return elegibles
}

export async function generarMensajeCupoLiberadoGemini({ geminiApiKey, item }) {
  const primerNombre = String(item?.name || "").split(" ")[0]
  const saludo = primerNombre ? `Hola ${primerNombre}` : "Hola"
  const refDia = item.diasDesdeHoy < 7 ? `este ${item.diaNombre}` : `el próximo ${item.diaNombre}`
  const fallback = `${saludo}, cómo estás? Te escribo cortito porque se liberó un cupo ${refDia} a las ${item.slotLibre} — me acordé que te acomodaba ese horario. Si te sirve me avisas nomás.`

  if (!geminiApiKey) return fallback

  const prompt = `
Eres Arnaldo Allende (profe de batería en Chile).
Escribe UN solo mensaje muy corto, tibio y tranquilo (1 a 2 líneas, máximo 190 caracteres) para un prospecto nuevo que antes mostró interés en tomar clases el día ${item.diaNombre}.
Acaba de aparecer disponibilidad real ${refDia} (${item.dateStr}) a las ${item.slotLibre}.

REGLAS ESTRICTAS:
- Saludo natural + mencionar que se liberó un cupo en el horario que le quedaba cómodo + cierre sin presión ("si te sirve me avisas nomás").
- Tono chileno tranquilo (CERO signos "¡!" de apertura, CERO "Buenísimo!", CERO links, CERO precios).
- Nombre del prospecto: ${primerNombre || "(sin nombre)"}
`.trim()

  for (const model of ["gemini-2.5-flash", "gemini-2.0-flash"]) {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12_000)
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: prompt }] }],
            generationConfig: { temperature: 0.4, maxOutputTokens: 256 },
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
  return fallback
}
