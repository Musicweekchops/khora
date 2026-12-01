// Envío de alertas Push al profesor/admin reutilizando la Edge Function notify-teacher-push de Khora

export async function enviarAlertaAdminPush({
  supabaseUrl,
  supabaseKey,
  teacherId,
  titulo,
  mensaje,
  url = "/dashboard/whatsapp",
}) {
  if (!supabaseUrl || !supabaseKey || !teacherId) {
    console.warn("[Push] Faltan credenciales o teacherId para enviar Push.")
    return { ok: false, reason: "missing_config" }
  }

  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/notify-teacher-push`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
      },
      body: JSON.stringify({
        teacher_id: teacherId,
        title: titulo || "💬 Aviso WhatsApp Khora",
        body: mensaje || "Un contacto requiere tu atención en WhatsApp.",
        url,
      }),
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
