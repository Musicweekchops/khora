import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

function escapeHtml(raw: string): string {
  return String(raw || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    let targetGiftCardId: string | null = null
    try {
      const body = await req.json()
      if (body?.gift_card_id) targetGiftCardId = String(body.gift_card_id)
    } catch {
      // body vacío en llamadas cron
    }

    let query = supabaseAdmin
      .from("GiftCard")
      .select("*, TeacherProfile ( slug, user_id, User ( name ) )")
      .eq("payment_status", "PAID")
      .is("delivered_at", null)
      .lte("deliver_at", new Date().toISOString())
      .limit(25)

    if (targetGiftCardId) {
      query = query.eq("id", targetGiftCardId)
    }

    const { data: dueCards, error } = await query
    if (error) throw error

    if (!dueCards || dueCards.length === 0) {
      return new Response(JSON.stringify({ delivered: 0 }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    let deliveredCount = 0

    for (const gc of dueCards) {
      const tp: any = Array.isArray(gc.TeacherProfile) ? gc.TeacherProfile[0] : gc.TeacherProfile
      const tUser: any = Array.isArray(tp?.User) ? tp?.User[0] : tp?.User
      const teacherName = tUser?.name || "Arnaldo Allende"
      const redeemUrl = `https://khora.cl/regalar/canjear?code=${encodeURIComponent(gc.code)}`
      const subtitle =
        gc.plan_type === "TRIAL"
          ? "1 sesión personalizada (60 min) · Presencial en Ñuñoa u Online"
          : gc.plan_type === "MONTHLY"
            ? "1 mes de membresía (1 clase semanal + tareas y videos)"
            : "Pack Trimestral (3 meses completos + tareas y videos)"

      const html = `
        <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #e5e7eb;border-radius:24px;color:#0f172a;">
          <div style="text-align:center;margin-bottom:20px;">
            <span style="display:inline-block;padding:6px 14px;border-radius:999px;background:#ede9fe;color:#6d28d9;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:0.06em;">¡Tienes un regalo musical!</span>
            <h2 style="margin:12px 0 6px 0;font-size:24px;color:#0f172a;">Hola ${escapeHtml(gc.recipient_name)},</h2>
            <p style="margin:0;font-size:14px;color:#475569;line-height:1.5;">
              <strong>${escapeHtml(gc.buyer_name)}</strong> te regaló <strong>${escapeHtml(gc.plan_title)}</strong> de clases de batería con <strong>${escapeHtml(teacherName)}</strong>.
            </p>
          </div>

          <div style="background:linear-gradient(135deg,#09090b 0%,#18181b 55%,#1e1b4b 100%);border-radius:22px;padding:24px;color:#ffffff;margin-bottom:24px;">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;letter-spacing:0.08em;color:#c4b5fd;margin-bottom:14px;">
              <span>🥁 KHORA GIFT CARD</span>
              <span style="font-family:monospace;color:#ffffff;">${escapeHtml(gc.code)}</span>
            </div>
            ${
              gc.dedication
                ? `<p style="margin:0 0 16px 0;font-size:14px;color:#ede9fe;font-style:italic;line-height:1.6;">“${escapeHtml(gc.dedication)}”</p>`
                : ""
            }
            <div style="border-top:1px dashed rgba(255,255,255,0.2);padding-top:12px;font-size:12px;color:#cbd5e1;">
              <div><strong style="color:#ffffff;">${escapeHtml(gc.plan_title)}</strong> · ${escapeHtml(subtitle)}</div>
              <div style="margin-top:4px;color:#34d399;font-weight:700;">100% Pagado · Vigencia 90 días</div>
            </div>
          </div>

          <div style="text-align:center;">
            <a href="${redeemUrl}" style="display:inline-block;background:#7c3aed;color:#ffffff !important;text-decoration:none;font-weight:800;font-size:14px;padding:14px 28px;border-radius:14px;">
              Canjear mi regalo y elegir horario →
            </a>
            <p style="margin:14px 0 0 0;font-size:11px;color:#94a3b8;">
              Código de canje: <strong style="color:#475569;">${escapeHtml(gc.code)}</strong> · No necesitas pagar nada.
            </p>
          </div>
        </div>
      `

      const emailRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({
          to: gc.recipient_email,
          subject: `🎁 ${gc.recipient_name}, ${gc.buyer_name} te regaló clases de batería`,
          customHtml: html,
        }),
      })

      if (emailRes.ok) {
        await supabaseAdmin
          .from("GiftCard")
          .update({ delivered_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq("id", gc.id)
        deliveredCount++

        if (tp?.user_id) {
          await fetch(`${supabaseUrl}/functions/v1/notify-teacher-push`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            body: JSON.stringify({
              type: "CUSTOM",
              customParams: {
                teacherUserId: tp.user_id,
                studentName: gc.recipient_name,
                date: new Date().toISOString().slice(0, 10),
                time: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }),
                title: `🎁 Gift Card entregada a ${gc.recipient_name}`,
                message: `Se envió el regalo de ${gc.buyer_name} (${gc.plan_title}) por correo.`,
                url: "/dashboard/alumnos",
              },
            }),
          }).catch(() => {})
        }
      }
    }

    return new Response(JSON.stringify({ delivered: deliveredCount }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (err: any) {
    console.error("[deliver-gift-cards] Error:", err)
    return new Response(JSON.stringify({ error: err?.message || "Error interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
