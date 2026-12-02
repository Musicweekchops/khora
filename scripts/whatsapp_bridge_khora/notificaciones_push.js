// Envío de alertas Push al profesor/admin reutilizando la Edge Function notify-teacher-push de Khora

const DEFAULT_TEACHER_USER_ID = "fdaacc04-af13-4c10-b14e-0f828931d9e7"

export async function enviarAlertaAdminPush({
  supabaseUrl,
  supabaseKey,
  teacherUserId = DEFAULT_TEACHER_USER_ID,
  studentName = "Contacto WhatsApp",
  titulo,
  mensaje,
  url = "/dashboard/whatsapp",
  rescheduleInfo = null,
}) {
  if (!supabaseUrl || !supabaseKey) {
    console.warn("[Push] Faltan credenciales de Supabase para enviar Push.")
    return { ok: false, reason: "missing_config" }
  }

  const now = new Date()
  const todayStr = now.toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
  const timeStr = now.toLocaleTimeString("es-CL", {
    timeZone: "America/Santiago",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })

  const bodyPayload = rescheduleInfo
    ? {
        classId: rescheduleInfo.classId,
        type: "RESCHEDULED",
        originalDate: rescheduleInfo.originalDate,
        originalStartTime: rescheduleInfo.originalStartTime,
        newDate: rescheduleInfo.newDate,
        newStartTime: rescheduleInfo.newStartTime,
      }
    : {
        type: "CUSTOM",
        customParams: {
          teacherUserId: teacherUserId || DEFAULT_TEACHER_USER_ID,
          studentName,
          date: todayStr,
          time: timeStr,
          title: titulo || "💬 Aviso WhatsApp Khora",
          body: mensaje || "Un contacto requiere tu atención en WhatsApp.",
          url,
        },
      }

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/notify-teacher-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify(bodyPayload),
    })

    if (!res.ok) {
      const txt = await res.text().catch(() => "")
      console.warn("[Push] notify-teacher-push respondió:", res.status, txt)
      return { ok: false, status: res.status }
    }

    return { ok: true }
  } catch (err) {
    console.error("[Push] Error enviando alerta:", err?.message || err)
    return { ok: false, error: err?.message }
  }
}
