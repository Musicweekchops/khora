// Conexión con Supabase Khora: consulta de alumnos por teléfono, disponibilidad real de agenda y limpieza/extracción de etiquetas

import fs from "fs"
import path from "path"
import { fileURLToPath } from "url"
import { createClient } from "@supabase/supabase-js"

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const STUDENTS_CACHE_PATH = path.join(__dirname, "students_cache.json")
const DIAS_ES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]

let studentsCache = []
let studentsCacheLoadedAt = 0

// Cargar respaldo en disco al iniciar (protege contra micro-cortes de red)
try {
  if (fs.existsSync(STUDENTS_CACHE_PATH)) {
    const parsed = JSON.parse(fs.readFileSync(STUDENTS_CACHE_PATH, "utf-8"))
    if (Array.isArray(parsed?.students)) {
      studentsCache = parsed.students
      studentsCacheLoadedAt = parsed.updatedAt || 0
    }
  }
} catch {
  // Ignorar si no existe o está vacío
}

export async function refrescarCacheAlumnos(supabase, teacherId) {
  if (!supabase || !teacherId) return { total: studentsCache.length, active: 0, returning: 0 }
  try {
    const { data: students, error } = await supabase
      .from("StudentProfile")
      .select(
        "id, status, modalidad, monthly_fee, mp_subscription_status, billing_contact_phone, emergency_phone, User ( name, email, phone )"
      )
      .eq("teacher_id", teacherId)

    if (error || !students) {
      console.warn("[Cache Alumnos] No se pudo refrescar desde Supabase, usando caché previo:", error?.message)
      return resumenCacheAlumnos()
    }

    studentsCache = students.map((s) => {
      const u = Array.isArray(s.User) ? s.User[0] : s.User
      return {
        id: s.id,
        status: s.status || "PROSPECT",
        modalidad: s.modalidad || "presencial",
        monthly_fee: Number(s.monthly_fee || 90000),
        mp_subscription_status: s.mp_subscription_status || null,
        name: u?.name || "Alumno",
        email: u?.email || "",
        phones: [u?.phone, s.billing_contact_phone, s.emergency_phone]
          .map((p) => normalizarTelefono(p))
          .filter((p) => p.length >= 8),
      }
    })
    studentsCacheLoadedAt = Date.now()

    try {
      fs.writeFileSync(
        STUDENTS_CACHE_PATH,
        JSON.stringify({ updatedAt: studentsCacheLoadedAt, students: studentsCache }, null, 2),
        "utf-8"
      )
    } catch {
      // No bloquear si falla escritura en disco
    }

    return resumenCacheAlumnos()
  } catch (err) {
    console.warn("[Cache Alumnos] Error inesperado:", err?.message || err)
    return resumenCacheAlumnos()
  }
}

export function resumenCacheAlumnos() {
  const active = studentsCache.filter((s) => s.status === "ACTIVE" || s.status === "TRIAL").length
  const returning = studentsCache.filter((s) => s.status === "PAUSED" || s.status === "INACTIVE").length
  return { total: studentsCache.length, active, returning }
}

export function crearClienteSupabase(url, key) {
  if (!url || !key) return null
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function limpiarEtiquetas(texto = "") {
  return String(texto || "")
    .replace(/\[\[[A-Z_]+(?::[\s\S]*?)?\]\]/gi, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

export function extraerEtiquetasAccion(texto = "") {
  const acciones = []
  const regex = /\[\[([A-Z_]+)(?::([\s\S]*?))?\]\]/gi
  let match
  while ((match = regex.exec(String(texto || ""))) !== null) {
    const tipo = match[1].toUpperCase()
    const rawPayload = match[2] ? match[2].trim() : null
    let payload = null
    if (rawPayload) {
      try {
        payload = JSON.parse(rawPayload)
      } catch {
        payload = { raw: rawPayload }
      }
    }
    acciones.push({ tipo, payload })
  }
  return acciones
}

export function normalizarTelefono(phone = "") {
  return String(phone || "").replace(/\D/g, "")
}

export function telefonosCoinciden(a = "", b = "") {
  const na = normalizarTelefono(a)
  const nb = normalizarTelefono(b)
  if (!na || !nb) return false
  if (na === nb) return true
  const tailA = na.slice(-8)
  const tailB = nb.slice(-8)
  return tailA.length === 8 && tailA === tailB
}

export async function buscarAlumnoPorTelefono(supabase, teacherId, phoneRaw, { incluirDetallesVivos = true } = {}) {
  if (!phoneRaw) return null
  const digits = normalizarTelefono(phoneRaw)
  if (digits.length < 8) return null
  const tail = digits.slice(-8)

  try {
    // Si el caché está vacío o tiene más de 5 minutos, refrescarlo una vez
    if (supabase && teacherId && (studentsCache.length === 0 || Date.now() - studentsCacheLoadedAt > 5 * 60_000)) {
      await refrescarCacheAlumnos(supabase, teacherId)
    }

    // Priorizar match ACTIVE/TRIAL > PAUSED/INACTIVE > PROSPECT si hubiera duplicados
    const matches = studentsCache.filter((s) => s.phones.some((p) => telefonosCoinciden(p, tail)))
    if (matches.length === 0) return null

    const priority = { ACTIVE: 0, TRIAL: 1, PAUSED: 2, INACTIVE: 3, PROSPECT: 4 }
    matches.sort((a, b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9))
    const match = matches[0]

    const isActiveStudent = match.status === "ACTIVE" || match.status === "TRIAL"
    const isReturningStudent = match.status === "PAUSED" || match.status === "INACTIVE"

    if (!incluirDetallesVivos || !supabase || !isActiveStudent) {
      return {
        id: match.id,
        name: match.name,
        email: match.email,
        status: match.status,
        isActiveStudent,
        isReturningStudent,
        modalidad: match.modalidad,
        monthly_fee: match.monthly_fee,
        mp_subscription_status: match.mp_subscription_status,
        proximasClasesTexto: "ninguna agendada",
        tareasPendientesTexto: "ninguna tarea pendiente",
        estadoPagoMes: "—",
        recuperacionesPendientes: 0,
      }
    }

    const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const currentMonthKey = todayStr.slice(0, 7)

    const [{ data: upcoming }, { data: pendingTasks }, { data: monthPayments }, { data: pendingRecoveries }, { data: doneTasks }] =
      await Promise.all([
        supabase
          .from("Class")
          .select("id, date, start_time, end_time, modalidad, status")
          .eq("student_id", match.id)
          .eq("status", "SCHEDULED")
          .gte("date", todayStr)
          .order("date", { ascending: true })
          .limit(4),
        supabase
          .from("Task")
          .select("title, description, completed")
          .eq("student_id", match.id)
          .eq("completed", false)
          .order("created_at", { ascending: false })
          .limit(8),
        supabase
          .from("Payment")
          .select("amount, date, billing_month, method")
          .eq("student_id", match.id)
          .or(`billing_month.eq.${currentMonthKey},date.gte.${currentMonthKey}-01`),
        supabase
          .from("Class")
          .select("date, original_class_date")
          .eq("student_id", match.id)
          .eq("is_recovery_pending", true),
        supabase
          .from("Task")
          .select("title")
          .eq("student_id", match.id)
          .eq("completed", true)
          .order("created_at", { ascending: false })
          .limit(5),
      ])

    const proximasClasesTexto =
      upcoming && upcoming.length > 0
        ? upcoming
            .map((c) => {
              const dow = new Date(`${c.date}T12:00:00Z`).getUTCDay()
              return `${DIAS_ES[dow]} ${c.date} ${String(c.start_time || "").slice(0, 5)} (${match.modalidad || c.modalidad || "presencial"}) [class_id:${c.id}]`
            })
            .join(" | ")
        : "ninguna agendada"

    const tareasPendientesTexto =
      pendingTasks && pendingTasks.length > 0
        ? pendingTasks
            .map((t) => `${t.title}${t.description ? ` (${String(t.description).replace(/\s+/g, " ").slice(0, 160)})` : ""}`)
            .join(" | ")
        : "ninguna tarea pendiente"

    const tareasCompletadasTexto =
      doneTasks && doneTasks.length > 0
        ? doneTasks.map((t) => t.title).join(" | ")
        : "ninguna registrada"

    // Anotaciones recientes de clases (canciones, ejercicios, acuerdos)
    let anotacionesTexto = "sin anotaciones recientes"
    try {
      const { data: recentClasses } = await supabase
        .from("Class")
        .select("id, date")
        .eq("student_id", match.id)
        .order("date", { ascending: false })
        .limit(6)
      const classIds = (recentClasses || []).map((c) => c.id)
      if (classIds.length > 0) {
        const { data: notes } = await supabase
          .from("ClassNote")
          .select("class_id, content, created_at")
          .in("class_id", classIds)
          .order("created_at", { ascending: false })
          .limit(6)
        if (notes && notes.length > 0) {
          const fechaPorClase = Object.fromEntries((recentClasses || []).map((c) => [c.id, c.date]))
          anotacionesTexto = notes
            .map((n) => `[${fechaPorClase[n.class_id] || ""}] ${String(n.content || "").replace(/\s+/g, " ").slice(0, 220)}`)
            .join(" | ")
        }
      }
    } catch {
      // anotaciones opcionales
    }

    const pagoEsteMes = Boolean(monthPayments && monthPayments.length > 0)
    const estadoPagoMes = pagoEsteMes
      ? "Al día este mes"
      : match.mp_subscription_status === "authorized"
        ? "Con débito automático Mercado Pago activo (no necesita transferir)"
        : "Pendiente este mes"

    const recuperacionesPendientes = pendingRecoveries ? pendingRecoveries.length : 0

    return {
      id: match.id,
      name: match.name,
      email: match.email,
      status: match.status,
      isActiveStudent,
      isReturningStudent,
      modalidad: match.modalidad,
      monthly_fee: match.monthly_fee,
      mp_subscription_status: match.mp_subscription_status,
      proximasClasesTexto,
      tareasPendientesTexto,
      tareasCompletadasTexto,
      anotacionesTexto,
      estadoPagoMes,
      recuperacionesPendientes,
    }
  } catch (err) {
    console.warn("[Agenda] Error buscando alumno por teléfono:", err?.message || err)
    return null
  }
}

function toMinutes(hhmm = "00:00") {
  const [h, m] = String(hhmm).split(":").map(Number)
  return (h || 0) * 60 + (m || 0)
}

function fromMinutes(mins) {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

export function calcularBloquesLibresDia(availBlocks = [], busyIntervals = [], durationMin = 60) {
  const libres = []
  for (const av of availBlocks) {
    const start = toMinutes(av.start_time)
    const end = toMinutes(av.end_time)
    for (let cursor = start; cursor + durationMin <= end; cursor += 60) {
      const slotStart = cursor
      const slotEnd = cursor + durationMin
      const choca = busyIntervals.some((b) => {
        const bStart = toMinutes(b.start_time)
        const bEnd = b.end_time ? toMinutes(b.end_time) : bStart + 60
        return slotStart < bEnd && slotEnd > bStart
      })
      if (!choca) {
        libres.push(fromMinutes(slotStart))
      }
    }
  }
  return Array.from(new Set(libres)).sort()
}

export async function estaEnClaseAhora(supabase, teacherId, excludeStudentId = null) {
  if (!supabase || !teacherId) return false
  try {
    const now = new Date()
    const todayStr = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "America/Santiago",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).formatToParts(now)
    const hh = Number(parts.find((p) => p.type === "hour")?.value || 0)
    const mm = Number(parts.find((p) => p.type === "minute")?.value || 0)
    const nowMins = hh * 60 + mm

    const { data: todayClasses } = await supabase
      .from("Class")
      .select("id, student_id, start_time, end_time, status")
      .eq("teacher_id", teacherId)
      .eq("date", todayStr)
      .eq("status", "SCHEDULED")

    if (!todayClasses || todayClasses.length === 0) return false

    return todayClasses.some((c) => {
      if (excludeStudentId && c.student_id === excludeStudentId) return false
      const start = toMinutes(c.start_time)
      const end = c.end_time ? toMinutes(c.end_time) : start + 60
      return nowMins >= start && nowMins < end
    })
  } catch (err) {
    console.warn("[Agenda] Error verificando si hay clase en curso:", err?.message || err)
    return false
  }
}

export async function consultarDisponibilidadProxima(supabase, teacherId, dias = 7) {
  if (!supabase || !teacherId) return ""

  try {
    const now = new Date()
    const todayStr = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const futureDate = new Date(now.getTime() + dias * 86400000)
    const endStr = futureDate.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })

    const [{ data: avail }, { data: classes }, { data: bookings }] = await Promise.all([
      supabase
        .from("Availability")
        .select("day_of_week, start_time, end_time")
        .eq("teacher_id", teacherId),
      supabase
        .from("Class")
        .select("date, start_time, end_time, status")
        .eq("teacher_id", teacherId)
        .gte("date", todayStr)
        .lte("date", endStr)
        .neq("status", "CANCELLED")
        .neq("status", "CANCELLED_BY_STUDENT"),
      supabase
        .from("Booking")
        .select("date, start_time, end_time, status")
        .eq("teacher_id", teacherId)
        .gte("date", todayStr)
        .lte("date", endStr)
        .in("status", ["CONFIRMED", "PENDING"]),
    ])

    if (!avail || avail.length === 0) {
      return "No hay bloques de disponibilidad configurados en Khora."
    }

    const lines = []
    for (let i = 1; i <= dias; i++) {
      const d = new Date(now.getTime() + i * 86400000)
      const dateStr = d.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
      const dow = new Date(`${dateStr}T12:00:00Z`).getUTCDay()
      const dayAvail = avail.filter((a) => Number(a.day_of_week) === dow)
      if (dayAvail.length === 0) continue

      const busy = [
        ...(classes || []).filter((c) => c.date === dateStr),
        ...(bookings || []).filter((b) => b.date === dateStr),
      ]
      const libres = calcularBloquesLibresDia(dayAvail, busy, 60)
      if (libres.length > 0) {
        lines.push(`- ${DIAS_ES[dow]} ${dateStr}: ${libres.join(", ")}`)
      }
    }

    return lines.length > 0
      ? lines.join("\n")
      : `No hay espacios libres en los próximos ${dias} días.`
  } catch (err) {
    console.warn("[Agenda] Error consultando disponibilidad:", err?.message || err)
    return ""
  }
}

export async function reagendarClaseAlumno(
  supabase,
  { teacherId, studentId, classId = null, fechaOrigen = null, fechaDestino, horaDestino }
) {
  if (!supabase || !teacherId || !studentId) {
    return { ok: false, motivo: "Faltan datos del alumno o conexión a Khora." }
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(fechaDestino || ""))) {
    return { ok: false, motivo: "La fecha de destino no tiene formato válido (YYYY-MM-DD)." }
  }
  const cleanHour = String(horaDestino || "").trim().slice(0, 5)
  if (!/^\d{2}:\d{2}$/.test(cleanHour)) {
    return { ok: false, motivo: "La hora de destino no tiene formato válido (HH:MM)." }
  }

  try {
    const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    if (fechaDestino < todayStr) {
      return { ok: false, motivo: "No se puede reagendar para una fecha pasada." }
    }

    // 1. Encontrar la clase de origen del alumno
    let targetClass = null
    if (classId) {
      const { data } = await supabase
        .from("Class")
        .select("id, date, start_time, end_time, duration, status")
        .eq("id", classId)
        .eq("student_id", studentId)
        .eq("status", "SCHEDULED")
        .maybeSingle()
      targetClass = data
    }
    if (!targetClass && fechaOrigen && /^\d{4}-\d{2}-\d{2}$/.test(fechaOrigen)) {
      const { data } = await supabase
        .from("Class")
        .select("id, date, start_time, end_time, duration, status")
        .eq("student_id", studentId)
        .eq("date", fechaOrigen)
        .eq("status", "SCHEDULED")
        .maybeSingle()
      targetClass = data
    }
    if (!targetClass) {
      const { data } = await supabase
        .from("Class")
        .select("id, date, start_time, end_time, duration, status")
        .eq("student_id", studentId)
        .eq("status", "SCHEDULED")
        .gte("date", todayStr)
        .order("date", { ascending: true })
        .limit(1)
        .maybeSingle()
      targetClass = data
    }

    if (!targetClass) {
      return { ok: false, motivo: "No encontré una clase programada próxima para mover." }
    }

    const durationMin = Number(targetClass.duration || 60)
    const slotStartMin = toMinutes(cleanHour)
    const slotEndMin = slotStartMin + durationMin
    const newStartTime = `${cleanHour}:00`
    const newEndTime = `${fromMinutes(slotEndMin)}:00`

    // 2. Validar disponibilidad del profesor ese día de la semana y colisiones reales
    const dow = new Date(`${fechaDestino}T12:00:00Z`).getUTCDay()
    const [{ data: avail }, { data: classesSameDay }, { data: bookingsSameDay }] = await Promise.all([
      supabase
        .from("Availability")
        .select("start_time, end_time")
        .eq("teacher_id", teacherId)
        .eq("day_of_week", dow),
      supabase
        .from("Class")
        .select("id, start_time, end_time, status")
        .eq("teacher_id", teacherId)
        .eq("date", fechaDestino)
        .neq("status", "CANCELLED")
        .neq("status", "CANCELLED_BY_STUDENT"),
      supabase
        .from("Booking")
        .select("id, start_time, end_time, status")
        .eq("teacher_id", teacherId)
        .eq("date", fechaDestino)
        .in("status", ["CONFIRMED", "PENDING"]),
    ])

    const dentroDeHorario = (avail || []).some(
      (a) => slotStartMin >= toMinutes(a.start_time) && slotEndMin <= toMinutes(a.end_time)
    )
    if (!dentroDeHorario) {
      return { ok: false, motivo: `Ese bloque (${cleanHour}) está fuera del horario de atención del ${DIAS_ES[dow]}.` }
    }

    const ocupados = [
      ...(classesSameDay || []).filter((c) => c.id !== targetClass.id),
      ...(bookingsSameDay || []),
    ]
    const choca = ocupados.some((b) => {
      const bStart = toMinutes(b.start_time)
      const bEnd = b.end_time ? toMinutes(b.end_time) : bStart + 60
      return slotStartMin < bEnd && slotEndMin > bStart
    })
    if (choca) {
      return { ok: false, motivo: `El horario ${cleanHour} del ${DIAS_ES[dow]} ${fechaDestino} ya está ocupado.` }
    }

    // 3. Calcular si avisa con menos de 24 horas de anticipación (hora Chile)
    let menosDe24h = false
    let horasAnticipacion = 999
    try {
      const nowSantiagoStr = new Date().toLocaleString("en-CA", {
        timeZone: "America/Santiago",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
      // Format: "YYYY-MM-DD, HH:MM"
      const [dPart, tPart] = nowSantiagoStr.split(",").map((s) => s.trim())
      const nowMs = new Date(`${dPart}T${tPart}:00Z`).getTime()
      const origTime = String(targetClass.start_time || "12:00").slice(0, 5)
      const classMs = new Date(`${targetClass.date}T${origTime}:00Z`).getTime()
      horasAnticipacion = (classMs - nowMs) / (1000 * 60 * 60)
      menosDe24h = horasAnticipacion < 24
    } catch {
      menosDe24h = false
    }

    // 4. Ejecutar el reagendamiento en Supabase (si es <24h, queda pre-agendado pendiente de aprobación del profesor)
    const updatePayload = {
      date: fechaDestino,
      start_time: newStartTime,
      end_time: newEndTime,
      original_class_date: targetClass.date,
    }
    if (menosDe24h) {
      updatePayload.is_special = true
      updatePayload.special_note = `⏳ Pendiente de aprobación (reagendado por WhatsApp con <24h de aviso; clase original ${targetClass.date} ${String(targetClass.start_time || "").slice(0, 5)})`
    }

    const { error: updErr } = await supabase
      .from("Class")
      .update(updatePayload)
      .eq("id", targetClass.id)

    if (updErr) {
      return { ok: false, motivo: `Error guardando el cambio en Khora: ${updErr.message}` }
    }

    return {
      ok: true,
      pendingApproval: menosDe24h,
      horasAnticipacion: Math.round(horasAnticipacion * 10) / 10,
      classId: targetClass.id,
      originalDate: targetClass.date,
      originalStartTime: targetClass.start_time,
      newDate: fechaDestino,
      newStartTime,
    }
  } catch (err) {
    return { ok: false, motivo: err?.message || "Error inesperado reagendando clase." }
  }
}

export async function guardarLeadCrmWhatsApp(
  supabase,
  { teacherId, phone, waConvId, name, studentName, temperature, profileType, modalidad, summary, waLabel }
) {
  if (!supabase || !teacherId || !phone) return { ok: false, reason: "missing_params" }
  const cleanPhone = normalizarTelefono(phone)
  if (cleanPhone.length < 8) return { ok: false, reason: "invalid_phone" }

  const validTemp = ["CALIENTE", "TIBIO", "FRIO"].includes(String(temperature || "").toUpperCase())
    ? String(temperature).toUpperCase()
    : "TIBIO"

  try {
    const nowIso = new Date().toISOString()
    const payload = {
      teacher_id: teacherId,
      phone: cleanPhone,
      wa_conv_id: waConvId || null,
      temperature: validTemp,
      last_message_at: nowIso,
      updated_at: nowIso,
    }
    if (name && String(name).trim().length >= 2) payload.name = String(name).trim()
    if (studentName && String(studentName).trim().length >= 2) payload.student_name = String(studentName).trim()
    if (profileType) payload.profile_type = String(profileType).trim().toUpperCase()
    if (modalidad) payload.modalidad = String(modalidad).trim().toLowerCase()
    if (summary) payload.summary = String(summary).trim().slice(0, 280)
    if (waLabel) payload.wa_label = String(waLabel).trim()

    let { error } = await supabase
      .from("WhatsAppLead")
      .upsert(payload, { onConflict: "teacher_id,phone" })

    // Respaldo si aún no se aplica la migración 063 (columna student_name)
    if (error && payload.student_name && /student_name/i.test(error.message || "")) {
      delete payload.student_name
      const retry = await supabase.from("WhatsAppLead").upsert(payload, { onConflict: "teacher_id,phone" })
      error = retry.error
    }

    if (error) {
      console.warn("[CRM Lead] Error guardando WhatsAppLead:", error.message)
      return { ok: false, error: error.message }
    }
    return { ok: true, phone: cleanPhone, temperature: validTemp }
  } catch (err) {
    console.warn("[CRM Lead] Excepción:", err?.message || err)
    return { ok: false, error: err?.message }
  }
}
