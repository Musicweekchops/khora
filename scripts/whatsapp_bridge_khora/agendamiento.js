// Conexión con Supabase Khora: consulta de alumnos por teléfono, disponibilidad real de agenda y limpieza/extracción de etiquetas

import fs from "fs"
import path from "path"
import crypto from "crypto"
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
    // Limpieza defensiva por si el modelo copia el marcador temporal interno (ej. "para este [este Viernes] 18")
    .replace(/\b(este|pr[oó]ximo)\s+\[\1\s+([^\]]+)\]/gi, "$1 $2")
    .replace(/\[(este\s+[^\]]+|pr[oó]ximo\s+[^\]]+|ma[nñ]ana)\]/gi, "$1")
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
      isTrialConfirmed: match.status === "TRIAL" && (pagoEsteMes || (upcoming && upcoming.length > 0)),
      modalidad: match.modalidad,
      monthly_fee: match.monthly_fee,
      mp_subscription_status: match.mp_subscription_status,
      proximasClasesTexto,
      tareasPendientesTexto,
      tareasCompletadasTexto,
      anotacionesTexto,
      estadoPagoMes,
      pagoEsteMes,
      recuperacionesPendientes,
    }
  } catch (err) {
    console.warn("[Agenda] Error buscando alumno por teléfono:", err?.message || err)
    return null
  }
}

// Consulta EN VIVO en Supabase si un teléfono ya tiene reserva confirmada / pago aprobado
// (sin esperar el refresco de 5 min del caché de alumnos).
export async function verificarPagoOReservaEnVivo(supabase, teacherId, phoneRaw) {
  if (!supabase || !teacherId || !phoneRaw) return null
  const digits = normalizarTelefono(phoneRaw)
  if (digits.length < 8) return null
  try {
    const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const { data: bookings, error } = await supabase
      .from("Booking")
      .select("id, name, email, phone, date, start_time, total_price, status, is_monthly_plan, created_at")
      .eq("teacher_id", teacherId)
      .eq("status", "CONFIRMED")
      .gte("date", todayStr)
      .order("created_at", { ascending: false })
      .limit(30)

    if (error || !bookings || bookings.length === 0) return null
    const match = bookings.find((b) => telefonosCoinciden(b.phone, digits))
    if (!match) return null

    const dow = new Date(`${match.date}T12:00:00Z`).getUTCDay()
    return {
      confirmado: true,
      bookingId: match.id,
      name: match.name || "",
      email: match.email || "",
      date: match.date,
      diaSemana: DIAS_ES[dow] || "",
      startTime: String(match.start_time || "").slice(0, 5),
      totalPrice: Number(match.total_price || 0),
      isMonthlyPlan: Boolean(match.is_monthly_plan),
    }
  } catch (err) {
    console.warn("[Agenda] Error verificando pago/reserva en vivo:", err?.message || err)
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

function getContinuousFreeWindows(rangeStartMin, rangeEndMin, occupiedMin = []) {
  const clipped = []
  for (const occ of occupiedMin) {
    const s = Math.max(rangeStartMin, occ.start)
    const e = Math.min(rangeEndMin, occ.end)
    if (s < e) clipped.push({ start: s, end: e })
  }
  clipped.sort((a, b) => a.start - b.start)
  const merged = []
  for (const item of clipped) {
    if (merged.length === 0) merged.push({ ...item })
    else {
      const last = merged[merged.length - 1]
      if (item.start <= last.end) last.end = Math.max(last.end, item.end)
      else merged.push({ ...item })
    }
  }
  const freeWindows = []
  let cursor = rangeStartMin
  for (const occ of merged) {
    if (cursor < occ.start) freeWindows.push({ start: cursor, end: occ.start })
    cursor = Math.max(cursor, occ.end)
  }
  if (cursor < rangeEndMin) freeWindows.push({ start: cursor, end: rangeEndMin })
  return freeWindows
}

function isSlotLeavingOrphanGap(slotStartMin, slotEndMin, windowStartMin, windowEndMin, minDurationMinutes) {
  const windowLength = windowEndMin - windowStartMin
  const slotDuration = slotEndMin - slotStartMin
  if (windowLength < slotDuration) return true
  const maxClassesInitial = Math.floor(windowLength / minDurationMinutes)
  const gapBefore = slotStartMin - windowStartMin
  const gapAfter = windowEndMin - slotEndMin
  const maxClassesAfter =
    1 + Math.floor(gapBefore / minDurationMinutes) + Math.floor(gapAfter / minDurationMinutes)
  if (maxClassesAfter < maxClassesInitial) return true
  if (windowLength >= minDurationMinutes * 2) {
    if (gapBefore > 0 && gapBefore < minDurationMinutes) return true
    if (gapAfter > 0 && gapAfter < minDurationMinutes) return true
  } else if (gapBefore > 0 && gapAfter > 0) {
    return true
  }
  return false
}

// Matemática idéntica a lib/availability.ts (getAvailableSlots) para que el agente jamás ofrezca un horario que /agendar rechace
export function calcularBloquesLibresDia(
  availBlocks = [],
  busyIntervals = [],
  durationMin = 60,
  minDurationMin = null
) {
  const minDur = minDurationMin && minDurationMin > 0 ? minDurationMin : Math.min(durationMin, 60)
  const occupiedMin = (busyIntervals || []).map((b) => {
    const start = toMinutes(b.start_time)
    const end = b.end_time ? toMinutes(b.end_time) : start + 60
    return { start, end }
  })

  const libres = []
  const step = Math.min(30, durationMin)

  for (const av of availBlocks) {
    const rangeStart = toMinutes(av.start_time)
    const rangeEnd = toMinutes(av.end_time)
    const freeWindows = getContinuousFreeWindows(rangeStart, rangeEnd, occupiedMin)

    for (const win of freeWindows) {
      if (win.end - win.start < durationMin) continue
      const candidates = new Set()
      let cursor = win.start
      while (cursor + durationMin <= win.end) {
        candidates.add(cursor)
        cursor += step
      }
      const endAnchor = win.end - durationMin
      if (endAnchor >= win.start) candidates.add(endAnchor)

      for (const startMin of Array.from(candidates).sort((a, b) => a - b)) {
        const endMin = startMin + durationMin
        if (isSlotLeavingOrphanGap(startMin, endMin, win.start, win.end, minDur)) continue
        libres.push(fromMinutes(startMin))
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

export async function obtenerBloquesLibresProximosDias(supabase, teacherId, dias = 14) {
  if (!supabase || !teacherId) return []
  try {
    const now = new Date()
    const todayStr = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const futureDate = new Date(now.getTime() + dias * 86400000)
    const endStr = futureDate.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })

    const [{ data: avail }, { data: classes }, { data: bookings }, { data: classTypes }] = await Promise.all([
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
        .neq("status", "CANCELLED_BY_STUDENT")
        .neq("status", "RESCHEDULED"),
      supabase
        .from("Booking")
        .select("date, start_time, end_time, status, created_at")
        .eq("teacher_id", teacherId)
        .gte("date", todayStr)
        .lte("date", endStr)
        .in("status", ["CONFIRMED", "PENDING"]),
      supabase
        .from("ClassType")
        .select("duration")
        .eq("teacher_id", teacherId),
    ])

    if (!avail || avail.length === 0) return []

    const validDurations = (classTypes || [])
      .map((c) => Number(c.duration))
      .filter((d) => !isNaN(d) && d > 0)
    const minDuration = validDurations.length > 0 ? Math.min(...validDurations) : 60

    const FERIADOS_CL_FIJOS = new Set(["01-01", "05-01", "09-18", "09-19", "12-25"])

    const resultado = []
    for (let i = 1; i <= dias; i++) {
      const d = new Date(now.getTime() + i * 86400000)
      const dateStr = d.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
      if (FERIADOS_CL_FIJOS.has(dateStr.slice(5))) continue
      const dow = new Date(`${dateStr}T12:00:00Z`).getUTCDay()
      const dayAvail = avail.filter((a) => Number(a.day_of_week) === dow)
      if (dayAvail.length === 0) continue

      const pendingCutoffMs = now.getTime() - 30 * 60_000
      const busy = [
        ...(classes || []).filter((c) => c.date === dateStr),
        ...(bookings || []).filter((b) => {
          if (b.date !== dateStr) return false
          if (b.status === "PENDING") {
            const createdMs = b.created_at ? new Date(b.created_at).getTime() : 0
            return createdMs > pendingCutoffMs
          }
          return true
        }),
      ]
      const libres = calcularBloquesLibresDia(dayAvail, busy, 60, minDuration)
      if (libres.length > 0) {
        resultado.push({
          dateStr,
          dow,
          diaNombre: DIAS_ES[dow],
          diasDesdeHoy: i,
          libres,
        })
      }
    }
    return resultado
  } catch (err) {
    console.warn("[Agenda] Error obteniendo bloques libres:", err?.message || err)
    return []
  }
}

export async function consultarDisponibilidadProxima(supabase, teacherId, dias = 14) {
  if (!supabase || !teacherId) return ""
  try {
    const diasLibres = await obtenerBloquesLibresProximosDias(supabase, teacherId, dias)
    if (diasLibres.length === 0) {
      return `No hay espacios libres en los próximos ${dias} días.`
    }
    return diasLibres
      .map((item) => {
        const ref =
          item.diasDesdeHoy === 1
            ? "mañana"
            : item.diasDesdeHoy < 7
              ? `este ${item.diaNombre}`
              : `próximo ${item.diaNombre} (en ${item.diasDesdeHoy} días)`
        return `- ${item.diaNombre} ${item.dateStr} (${ref}): ${item.libres.join(", ")}`
      })
      .join("\n")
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

// Calificación objetiva por HECHOS reales de la conversación (no por frases sueltas):
// - FRIO: 1 solo mensaje / saludo sin avanzar
// - TIBIO: >=2 turnos reales conversando, pero aún sin señal concreta de agendar
// - CALIENTE: propuso día/hora, pidió/recibió link de agenda, aceptó plan/prueba tras precios o entró a lista de espera
export function calcularTemperaturaObjetivaLead(mensajes = []) {
  const reales = (Array.isArray(mensajes) ? mensajes : []).filter(
    (m) =>
      m.type !== "notification_template" &&
      m.type !== "automated_greeting_message" &&
      String(m.body || "").trim() !== ""
  )
  const cliente = reales.filter((m) => !m.fromMe)
  if (cliente.length <= 1) return "FRIO"

  const textoCliente = cliente.map((m) => String(m.body || "")).join(" ")
  const norm = textoCliente.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")

  const pidioORecibioLink =
    reales.some((m) => /khora\.cl\/(agendar|regalar)/i.test(m.body || "")) ||
    /\b(mandame\s+el\s+link|enviame\s+el\s+link|si\s+mandalo|link\s+para\s+agendar|como\s+agendo|como\s+pago|donde\s+pago)\b/i.test(norm)

  const propusoDiaOHora =
    /\b(lunes|martes|miercoles|jueves|viernes|sabado|sabados)\b/i.test(norm) &&
    (/\b(\d{1,2}(:\d{2})?\s*(am|pm|hrs)?|manana|tarde|noche|puedes\s+los|podria\s+los|me\s+sirve\s+el|todos\s+los)\b/i.test(norm) ||
      /\bsabados?\b/i.test(norm))

  const priceIdx = reales.findIndex((m) => m.fromMe && /90\.?000|83\.?700|membres[ií]a/i.test(m.body || ""))
  const respondioTrasPrecios =
    priceIdx >= 0 &&
    reales.slice(priceIdx + 1).some((m) => {
      if (m.fromMe) return false
      const b = String(m.body || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      const esRechazo = /\b(no\s+gracias|no\s+me\s+sirve|muy\s+caro|sin\s+plata|seguire\s+cotizando|le\s+avisare|lo\s+evaluare)\b/i.test(b)
      return !esRechazo && b.trim().length >= 3
    })

  const aceptoQuincenalOPrueba =
    /\b(si\s+me\s+sirve|quiero\s+(la\s+)?(clase\s+de\s+prueba|evaluacion|plan|membresia|quincenal)|partir\s+con\s+la\s+prueba|me\s+tinca|tome\s+hora|ya\s+agende|ya\s+pague)\b/i.test(norm)

  let score = cliente.length >= 4 ? 25 : 15
  if (pidioORecibioLink) score += 45
  if (propusoDiaOHora) score += 35
  if (aceptoQuincenalOPrueba) score += 40
  if (respondioTrasPrecios) score += 25

  if (score >= 60) return "CALIENTE"
  return "TIBIO"
}

export async function guardarLeadCrmWhatsApp(
  supabase,
  {
    teacherId,
    phone,
    waConvId,
    name,
    studentName,
    temperature,
    profileType,
    modalidad,
    summary,
    waLabel,
    behaviorProfile,
    metaAdId,
    metaCtwaClid,
    metaAdTitle,
  }
) {
  if (!supabase || !teacherId || !phone) return { ok: false, reason: "missing_params" }
  const cleanPhone = normalizarTelefono(phone)
  if (cleanPhone.length < 8) return { ok: false, reason: "invalid_phone" }

  const validTemp = ["CALIENTE", "TIBIO", "FRIO"].includes(String(temperature || "").toUpperCase())
    ? String(temperature).toUpperCase()
    : "TIBIO"

  try {
    // CANDADO DURO CERO-ALUMNOS: jamás guardar alumnos activos, prueba, pausados o inactivos como lead nuevo
    const alumnoExistente = await buscarAlumnoPorTelefono(supabase, teacherId, cleanPhone, {
      incluirDetallesVivos: false,
    })
    if (alumnoExistente?.isActiveStudent || alumnoExistente?.isReturningStudent) {
      return { ok: false, skipped: "existing_student" }
    }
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
    if (behaviorProfile) payload.behavior_profile = String(behaviorProfile).trim().toUpperCase()
    if (metaAdId) payload.meta_ad_id = String(metaAdId).trim().slice(0, 120)
    if (metaCtwaClid) payload.meta_ctwa_clid = String(metaCtwaClid).trim().slice(0, 250)
    if (metaAdTitle) payload.meta_ad_title = String(metaAdTitle).trim().slice(0, 180)

    let { error } = await supabase
      .from("WhatsAppLead")
      .upsert(payload, { onConflict: "teacher_id,phone" })

    // Respaldo si aún no se aplica la migración 068 o 063
    if (error && /behavior_profile|meta_ad_id|meta_ctwa_clid|meta_ad_title/i.test(error.message || "")) {
      delete payload.behavior_profile
      delete payload.meta_ad_id
      delete payload.meta_ctwa_clid
      delete payload.meta_ad_title
      const retry068 = await supabase.from("WhatsAppLead").upsert(payload, { onConflict: "teacher_id,phone" })
      error = retry068.error
    }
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

// Registra la intención de horario de un PROSPECTO NUEVO en ScheduleWaitingList (sin duplicados).
// Nunca se usa para alumnos activos ni ex-alumnos.
export async function registrarIntencionHorarioWaitlist(
  supabase,
  { teacherId, name = "", phone, dayOfWeek, startTime = "09:00", endTime = "21:00" }
) {
  if (!supabase || !teacherId || !phone) return { ok: false, motivo: "Faltan datos" }
  const cleanPhone = normalizarTelefono(phone)
  if (cleanPhone.length < 8) return { ok: false, motivo: "Teléfono inválido" }
  const dow = Number(dayOfWeek)
  if (!Number.isInteger(dow) || dow < 0 || dow > 6) return { ok: false, motivo: "day_of_week inválido" }

  const normHora = (h, fallback) => {
    const m = String(h || "").trim().match(/^(\d{1,2}):(\d{2})/)
    if (!m) return `${fallback}:00`
    return `${String(Number(m[1])).padStart(2, "0")}:${m[2]}:00`
  }
  const st = normHora(startTime, "09:00")
  const et = normHora(endTime, "21:00")

  try {
    // Nunca registrar alumnos activos o ex-alumnos en la waitlist de prospectos
    const alumno = await buscarAlumnoPorTelefono(supabase, teacherId, cleanPhone, {
      incluirDetallesVivos: false,
    })
    if (alumno?.isActiveStudent || alumno?.isReturningStudent) {
      return { ok: false, motivo: "Es alumno existente en Khora" }
    }

    // Evitar duplicados para el mismo teléfono + día de la semana
    const { data: existentes } = await supabase
      .from("ScheduleWaitingList")
      .select("id, prospect_phone, day_of_week")
      .eq("teacher_id", teacherId)
      .eq("day_of_week", dow)
      .limit(50)

    const dup = (existentes || []).find((r) => telefonosCoinciden(r.prospect_phone, cleanPhone))
    if (dup) {
      await supabase
        .from("ScheduleWaitingList")
        .update({
          prospect_name: String(name || "Interesado WhatsApp").trim() || "Interesado WhatsApp",
          start_time: st,
          end_time: et,
        })
        .eq("id", dup.id)
      return { ok: true, updated: true, id: dup.id, dayOfWeek: dow }
    }

    const { data: inserted, error } = await supabase
      .from("ScheduleWaitingList")
      .insert({
        teacher_id: teacherId,
        prospect_name: String(name || "Interesado WhatsApp").trim() || "Interesado WhatsApp",
        prospect_email: `wa_${cleanPhone}@lead.khora.cl`,
        prospect_phone: `+${cleanPhone}`,
        day_of_week: dow,
        start_time: st,
        end_time: et,
      })
      .select("id")
      .single()

    if (error) {
      console.warn("[Waitlist] Error guardando intención:", error.message)
      return { ok: false, error: error.message }
    }
    return { ok: true, id: inserted?.id, dayOfWeek: dow }
  } catch (err) {
    console.warn("[Waitlist] Excepción:", err?.message || err)
    return { ok: false, error: err?.message }
  }
}

// Envío servidor-a-servidor a Meta Conversions API (CAPI) con SHA-256 + registro en MetaCapiEventLog
export async function enviarEventoMetaCapi(
  supabase,
  { teacherId, eventName = "Lead", source = "whatsapp_agent", valueClp = 0, phone = "", email = "", name = "", eventId = "" }
) {
  if (!supabase || !teacherId) return { ok: false, skipped: "no_supabase" }
  try {
    const { data: cfg } = await supabase
      .from("TeacherBillingConfig")
      .select("meta_pixel_id, meta_capi_token, meta_test_event_code")
      .eq("teacher_id", teacherId)
      .maybeSingle()

    const pixelId = String(cfg?.meta_pixel_id || "").trim()
    const token = String(cfg?.meta_capi_token || "").trim()
    const testCode = String(cfg?.meta_test_event_code || "").trim()
    if (!pixelId || !token) return { ok: false, skipped: "not_configured" }

    const sha = (v) => {
      const s = String(v || "").trim().toLowerCase()
      return s ? crypto.createHash("sha256").update(s).digest("hex") : null
    }
    const cleanPhone = normalizarTelefono(phone)
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean)
    const userData = { country: [sha("cl")] }
    if (cleanPhone.length >= 8) userData.ph = [sha(cleanPhone)]
    if (email) userData.em = [sha(email)]
    if (parts[0]) userData.fn = [sha(parts[0])]
    if (parts.length > 1) userData.ln = [sha(parts.slice(1).join(" "))]

    const finalEventId = eventId || `khora_${eventName.toLowerCase()}_${cleanPhone || Date.now()}_${Date.now()}`
    const payload = {
      data: [
        {
          event_name: eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: finalEventId,
          action_source: source === "whatsapp_agent" ? "chat" : "website",
          user_data: userData,
          custom_data: {
            currency: "CLP",
            value: Number(valueClp) || 0,
            content_name: `Khora · ${eventName}`,
          },
        },
      ],
    }
    if (/^TEST\d+$/i.test(testCode)) payload.test_event_code = testCode.toUpperCase()

    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(token)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    )
    const json = await res.json().catch(() => ({}))
    const ok = res.ok && !json?.error

    await supabase
      .from("MetaCapiEventLog")
      .insert({
        teacher_id: teacherId,
        event_name: eventName,
        event_id: finalEventId,
        source,
        value_clp: Number(valueClp) || 0,
        lead_phone: cleanPhone || null,
        lead_email: email ? String(email).trim().toLowerCase() : null,
        http_status: res.status,
        ok,
        error_message: ok ? null : String(json?.error?.message || `HTTP ${res.status}`).slice(0, 300),
      })
      .then(() => {}, () => {})

    if (ok) console.log(`📡 [Meta CAPI] Enviado ${eventName} ($${valueClp} CLP) -> Pixel ${pixelId}`)
    else console.warn(`⚠️ [Meta CAPI] Falló ${eventName}:`, json?.error?.message || res.status)
    return { ok, eventId: finalEventId }
  } catch (err) {
    console.warn("[Meta CAPI] Excepción:", err?.message || err)
    return { ok: false, error: err?.message }
  }
}
