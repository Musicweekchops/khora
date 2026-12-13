import { NextRequest, NextResponse } from "next/server"
import crypto from "crypto"
import { createClient } from "@supabase/supabase-js"

function sha256Norm(val?: string | null) {
  const clean = String(val || "").trim().toLowerCase()
  if (!clean) return undefined
  return crypto.createHash("sha256").update(clean).digest("hex")
}

function sha256Phone(phone?: string | null) {
  const digits = String(phone || "").replace(/\D/g, "")
  if (digits.length < 8) return undefined
  return crypto.createHash("sha256").update(digits).digest("hex")
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      teacherId,
      eventName = "Lead",
      source = "crm_manual",
      valueClp = 0,
      email = "",
      phone = "",
      name = "",
      eventId = "",
      testEventCode = "",
      pixelIdOverride = "",
      tokenOverride = "",
    } = body || {}

    if (!teacherId) {
      return NextResponse.json({ ok: false, error: "Falta teacherId" }, { status: 400 })
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || ""
    const supabaseKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
    const supabase = createClient(supabaseUrl, supabaseKey)

    const { data: cfg } = await supabase
      .from("TeacherBillingConfig")
      .select("meta_pixel_id, meta_capi_token, meta_test_event_code")
      .eq("teacher_id", teacherId)
      .maybeSingle()

    const pixelId = String(pixelIdOverride || cfg?.meta_pixel_id || "").trim()
    const accessToken = String(tokenOverride || cfg?.meta_capi_token || "").trim()
    const testCode = String(testEventCode || cfg?.meta_test_event_code || "").trim()

    if (!pixelId || !accessToken) {
      return NextResponse.json(
        { ok: false, error: "Falta configurar Meta Pixel ID y Token CAPI en Ajustes." },
        { status: 400 }
      )
    }

    const parts = String(name || "").trim().split(/\s+/).filter(Boolean)
    const fn = parts[0] || ""
    const ln = parts.slice(1).join(" ") || ""

    const userData: Record<string, any> = {
      country: [sha256Norm("cl")],
    }
    const emHash = sha256Norm(email)
    const phHash = sha256Phone(phone)
    const fnHash = sha256Norm(fn)
    const lnHash = sha256Norm(ln)
    if (emHash) userData.em = [emHash]
    if (phHash) userData.ph = [phHash]
    if (fnHash) userData.fn = [fnHash]
    if (lnHash) userData.ln = [lnHash]

    const finalEventId = eventId || `khora_${eventName.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
    const payload: Record<string, any> = {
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
            content_name: source === "test" ? "Prueba conexión Khora CAPI" : `Khora · ${eventName}`,
          },
        },
      ],
    }
    if (testCode) {
      payload.test_event_code = testCode
    }

    const metaRes = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(pixelId)}/events?access_token=${encodeURIComponent(accessToken)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      }
    )
    const metaJson = await metaRes.json().catch(() => ({}))
    const ok = metaRes.ok && !metaJson?.error

    await supabase
      .from("MetaCapiEventLog")
      .insert({
        teacher_id: teacherId,
        event_name: eventName,
        event_id: finalEventId,
        source,
        value_clp: Number(valueClp) || 0,
        lead_phone: phone ? String(phone).replace(/\D/g, "") : null,
        lead_email: email ? String(email).trim().toLowerCase() : null,
        http_status: metaRes.status,
        ok,
        error_message: ok ? null : String(metaJson?.error?.message || `HTTP ${metaRes.status}`).slice(0, 300),
      })
      .then(() => {}, () => {})

    if (!ok) {
      return NextResponse.json(
        { ok: false, status: metaRes.status, error: metaJson?.error?.message || "Error enviando evento a Meta" },
        { status: 400 }
      )
    }

    return NextResponse.json({
      ok: true,
      eventId: finalEventId,
      eventsReceived: metaJson?.events_received ?? 1,
    })
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || "Error interno" }, { status: 500 })
  }
}
