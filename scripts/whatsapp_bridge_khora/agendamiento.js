// Conexión con Supabase Khora: consulta de alumnos por teléfono, disponibilidad real de agenda y limpieza/extracción de etiquetas

import { createClient } from "@supabase/supabase-js"

const DIAS_ES = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"]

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

export async function buscarAlumnoPorTelefono(supabase, teacherId, phoneRaw) {
  if (!supabase || !teacherId || !phoneRaw) return null
  const digits = normalizarTelefono(phoneRaw)
  if (digits.length < 8) return null
  const tail = digits.slice(-8)

  try {
    const { data: students } = await supabase
      .from("StudentProfile")
      .select(
        "id, status, modalidad, monthly_fee, mp_subscription_status, billing_contact_phone, emergency_phone, User ( name, email, phone )"
      )
      .eq("teacher_id", teacherId)

    if (!students || students.length === 0) return null

    const match = students.find((s) => {
      const u = Array.isArray(s.User) ? s.User[0] : s.User
      return (
        telefonosCoinciden(u?.phone, tail) ||
        telefonosCoinciden(s.billing_contact_phone, tail) ||
        telefonosCoinciden(s.emergency_phone, tail)
      )
    })

    if (!match) return null

    const u = Array.isArray(match.User) ? match.User[0] : match.User
    const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
    const currentMonthKey = todayStr.slice(0, 7)

    const [{ data: upcoming }, { data: pendingTasks }, { data: monthPayments }, { data: pendingRecoveries }] =
      await Promise.all([
        supabase
          .from("Class")
          .select("date, start_time, end_time, modalidad, status")
          .eq("student_id", match.id)
          .eq("status", "SCHEDULED")
          .gte("date", todayStr)
          .order("date", { ascending: true })
          .limit(3),
        supabase
          .from("Task")
          .select("title, completed")
          .eq("student_id", match.id)
          .eq("completed", false)
          .order("created_at", { ascending: false })
          .limit(5),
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
      ])

    const proximasClasesTexto =
      upcoming && upcoming.length > 0
        ? upcoming
            .map((c) => `${c.date} ${String(c.start_time || "").slice(0, 5)} (${c.modalidad || "presencial"})`)
            .join(", ")
        : "ninguna agendada"

    const tareasPendientesTexto =
      pendingTasks && pendingTasks.length > 0
        ? pendingTasks.map((t) => t.title).join(" | ")
        : "ninguna tarea pendiente"

    const pagoEsteMes = Boolean(monthPayments && monthPayments.length > 0)
    const estadoPagoMes = pagoEsteMes
      ? "Al día este mes"
      : match.mp_subscription_status === "authorized"
        ? "Con débito automático Mercado Pago activo (no necesita transferir)"
        : "Pendiente este mes"

    const recuperacionesPendientes = pendingRecoveries ? pendingRecoveries.length : 0

    return {
      id: match.id,
      name: u?.name || "Alumno",
      email: u?.email || "",
      status: match.status || "ACTIVE",
      isActiveStudent: match.status === "ACTIVE" || match.status === "TRIAL",
      modalidad: match.modalidad || "presencial",
      monthly_fee: Number(match.monthly_fee || 90000),
      mp_subscription_status: match.mp_subscription_status || null,
      proximasClasesTexto,
      tareasPendientesTexto,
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
        .from("TeacherAvailability")
        .select("day_of_week, start_time, end_time, is_active")
        .eq("teacher_id", teacherId)
        .eq("is_active", true),
      supabase
        .from("Class")
        .select("date, start_time, end_time, status")
        .eq("teacher_id", teacherId)
        .gte("date", todayStr)
        .lte("date", endStr)
        .in("status", ["SCHEDULED", "COMPLETED"]),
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
        lines.push(`- ${DIAS_ES[dow]} ${dateStr}: ${libres.slice(0, 6).join(", ")}`)
      }
    }

    return lines.length > 0
      ? lines.join("\n")
      : "No hay espacios libres en los próximos 7 días."
  } catch (err) {
    console.warn("[Agenda] Error consultando disponibilidad:", err?.message || err)
    return ""
  }
}
