import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const CARD_BG_URL = "https://khora.cl/giftcard-bg.jpg"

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

      const modalidadLabel = gc.modalidad === "online" ? "Online" : "Presencial, Ñuñoa"
      const html = `
        <div style="background:#f4f2ee;padding:32px 12px;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e1d6;border-radius:18px;">
            <tr><td style="padding:36px 28px 32px 28px;text-align:center;">
              <div style="font-size:11px;letter-spacing:0.28em;text-transform:uppercase;color:#78716c;font-weight:700;">Tienes un regalo</div>
              <h1 style="margin:10px 0 24px 0;font-size:26px;line-height:1.2;color:#1c1917;font-weight:800;letter-spacing:-0.02em;">
                ${escapeHtml(gc.buyer_name)} te regaló clases de batería
              </h1>

              <!-- Tarjeta -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" background="${CARD_BG_URL}" bgcolor="#140a30"
                style="border-radius:20px;background-color:#140a30;background-image:url('${CARD_BG_URL}');background-size:cover;background-position:center 62%;">
                <tr><td style="border-radius:20px;background-image:linear-gradient(100deg,rgba(14,8,32,0.92) 0%,rgba(20,10,48,0.7) 50%,rgba(30,14,70,0.2) 100%);padding:26px 26px 22px 26px;text-align:left;color:#ffffff;">
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="font-size:11px;font-weight:700;letter-spacing:0.3em;color:#ffffff;white-space:nowrap;">ARNALDO ALLENDE</td>
                      <td align="right"><span style="display:inline-block;font-size:9px;font-weight:700;letter-spacing:0.28em;text-transform:uppercase;color:#ddd6fe;border:1px solid rgba(167,139,250,0.5);background:rgba(124,58,237,0.25);padding:5px 10px;border-radius:999px;">Gift Card</span></td>
                    </tr>
                  </table>
                  <div style="height:44px;line-height:44px;">&nbsp;</div>
                  <div style="width:36px;height:3px;border-radius:3px;background:#a78bfa;background-image:linear-gradient(90deg,#a78bfa,#d9bc8c);margin-bottom:10px;"></div>
                  <div style="font-size:16px;font-weight:800;letter-spacing:0.14em;text-transform:uppercase;color:#ffffff;">Un regalo para</div>
                  <div style="font-size:44px;line-height:0.95;font-weight:900;letter-spacing:-0.035em;color:#ffffff;margin-top:4px;">${escapeHtml(gc.recipient_name)}</div>
                  <div style="margin-top:12px;font-size:13px;color:rgba(255,255,255,0.85);"><strong style="color:#ffffff;">${escapeHtml(gc.plan_title)}</strong> &nbsp;·&nbsp; ${modalidadLabel}</div>
                  <div style="height:36px;line-height:36px;">&nbsp;</div>
                  <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                    <tr>
                      <td style="font-size:13px;color:rgba(255,255,255,0.75);">De <em style="font-family:Georgia,serif;font-size:17px;color:#ffffff;">${escapeHtml(gc.buyer_name)}</em></td>
                      <td align="right" style="font-family:'JetBrains Mono',Menlo,Consolas,monospace;font-size:12px;letter-spacing:0.22em;color:#d9bc8c;white-space:nowrap;">${escapeHtml(gc.code)}</td>
                    </tr>
                  </table>
                </td></tr>
              </table>

              ${
                gc.dedication
                  ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:18px;background:#fffdf9;border:1px solid #e7e1d6;border-radius:16px;">
                      <tr><td style="padding:22px 24px;text-align:left;">
                        <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-size:19px;line-height:1.4;color:#292524;">“${escapeHtml(gc.dedication)}”</p>
                        <p style="margin:12px 0 0 0;font-size:12px;color:#78716c;">— ${escapeHtml(gc.buyer_name)}</p>
                      </td></tr>
                    </table>`
                  : ""
              }

              <p style="margin:22px 0 0 0;font-size:14px;color:#57534e;line-height:1.5;">${escapeHtml(subtitle)}<br/>con <strong style="color:#1c1917;">${escapeHtml(teacherName)}</strong>. Ya está pagado, no necesitas pagar nada.</p>

              <a href="${redeemUrl}" style="display:inline-block;margin-top:24px;background:#6d28d9;background-image:linear-gradient(135deg,#7c3aed,#5b21b6);color:#ffffff !important;text-decoration:none;font-weight:700;font-size:15px;padding:15px 32px;border-radius:12px;">
                Canjear mi regalo
              </a>
              <p style="margin:18px 0 0 0;font-size:12px;color:#a8a29e;">Código: ${escapeHtml(gc.code)} · Válido por 90 días · Ñuñoa, cerca del metro L6</p>
            </td></tr>
          </table>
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
