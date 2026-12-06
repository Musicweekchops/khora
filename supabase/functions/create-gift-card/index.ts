import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

const PLAN_CATALOG: Record<string, { title: string; amount: number }> = {
  TRIAL: { title: "Clase de Prueba 1:1", amount: 25000 },
  MONTHLY: { title: "1 Mes · Membresía", amount: 90000 },
  PACK_3M: { title: "Pack 3 Meses", amount: 250000 },
}

function generateGiftCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
  let suffix = ""
  for (let i = 0; i < 5; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)]
  }
  return `KHORA-${suffix}`
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const {
      teacher_id,
      plan_type,
      modalidad = "presencial",
      buyer_name,
      buyer_email,
      buyer_phone = "",
      recipient_name,
      recipient_email,
      dedication = "",
      deliver_at_iso,
    } = body

    if (!teacher_id || !plan_type || !buyer_name || !buyer_email || !recipient_name || !recipient_email) {
      throw new Error("Faltan campos obligatorios para crear la Gift Card.")
    }

    const plan = PLAN_CATALOG[String(plan_type).toUpperCase()]
    if (!plan) {
      throw new Error("Tipo de regalo inválido.")
    }

    const deliverDate = deliver_at_iso ? new Date(deliver_at_iso) : new Date()
    if (isNaN(deliverDate.getTime())) {
      throw new Error("Fecha u hora de entrega inválida.")
    }

    const expiresDate = new Date(deliverDate.getTime() + 90 * 24 * 60 * 60 * 1000)

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Generar código único
    let code = generateGiftCode()
    for (let i = 0; i < 5; i++) {
      const { data: existing } = await supabaseAdmin
        .from("GiftCard")
        .select("id")
        .eq("code", code)
        .maybeSingle()
      if (!existing) break
      code = generateGiftCode()
    }

    const { data: giftCard, error: insErr } = await supabaseAdmin
      .from("GiftCard")
      .insert({
        teacher_id,
        code,
        plan_type: String(plan_type).toUpperCase(),
        plan_title: plan.title,
        modalidad: modalidad === "online" ? "online" : "presencial",
        amount: plan.amount,
        buyer_name: String(buyer_name).trim(),
        buyer_email: String(buyer_email).trim().toLowerCase(),
        buyer_phone: buyer_phone ? String(buyer_phone).trim() : null,
        recipient_name: String(recipient_name).trim(),
        recipient_email: String(recipient_email).trim().toLowerCase(),
        dedication: dedication ? String(dedication).trim().slice(0, 500) : null,
        deliver_at: deliverDate.toISOString(),
        expires_at: expiresDate.toISOString(),
        payment_status: "PENDING",
      })
      .select("id, code")
      .single()

    if (insErr || !giftCard) {
      throw new Error(insErr?.message || "No se pudo crear la Gift Card.")
    }

    // Crear preferencia en Mercado Pago vía mercadopago-checkout
    const referer = req.headers.get("referer") || "https://khora.cl"
    const checkoutRes = await fetch(`${supabaseUrl}/functions/v1/mercadopago-checkout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseKey,
        Authorization: `Bearer ${supabaseKey}`,
        referer,
      },
      body: JSON.stringify({
        teacher_id,
        item_type: "GIFTCARD",
        item_id: giftCard.id,
      }),
    })

    const checkoutData = await checkoutRes.json()
    if (!checkoutRes.ok || !checkoutData?.checkoutUrl) {
      throw new Error(checkoutData?.error || "No se pudo iniciar el pago con Mercado Pago.")
    }

    return new Response(
      JSON.stringify({
        success: true,
        giftCardId: giftCard.id,
        code: giftCard.code,
        checkoutUrl: checkoutData.checkoutUrl,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (err: any) {
    console.error("[create-gift-card] Error:", err)
    return new Response(JSON.stringify({ error: err?.message || "Error interno" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
