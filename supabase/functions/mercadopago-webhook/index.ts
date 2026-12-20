import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

function getSantiagoDateInfo(date: Date = new Date()): { ymd: string; billingMonth: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date)
  const y = parts.find((p) => p.type === "year")?.value ?? String(date.getFullYear())
  const m = parts.find((p) => p.type === "month")?.value ?? String(date.getMonth() + 1).padStart(2, "0")
  const d = parts.find((p) => p.type === "day")?.value ?? String(date.getDate()).padStart(2, "0")
  return { ymd: `${y}-${m}-${d}`, billingMonth: `${y}-${m}` }
}

async function sendTeacherPush(
  supabaseAdmin: any,
  teacherUserId: string,
  title: string,
  body: string,
  url = "/dashboard/financiero"
) {
  if (!teacherUserId) return
  try {
    const { data: subs } = await supabaseAdmin
      .from("PushSubscription")
      .select("*")
      .eq("user_id", teacherUserId)

    if (!subs || subs.length === 0) return

    const webpush = await import("https://esm.sh/web-push@3.6.7")
    const vapidPublicKey =
      Deno.env.get("VAPID_PUBLIC_KEY") ||
      Deno.env.get("VITE_VAPID_PUBLIC_KEY") ||
      "BC3N_V7TcV1Wo-u4IdieY9eJYuHfO-zC3ghLAho4Lj2BsLtQf2lgrQURxmq_I0vNigamO5lRB1C_AG-2jLm1Cm4"
    const vapidPrivateKey =
      Deno.env.get("VAPID_PRIVATE_KEY") || "HTsnrmAK-XWgfOHMO2u2I_t9rbL-4qmaisaF00mcEdI"

    webpush.setVapidDetails("mailto:hola@khora.cl", vapidPublicKey, vapidPrivateKey)

    const payload = JSON.stringify({ title, body, url })

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        )
      } catch (pushErr: any) {
        if (pushErr.statusCode === 410 || pushErr.statusCode === 404) {
          await supabaseAdmin.from("PushSubscription").delete().eq("id", sub.id)
        }
      }
    }
  } catch (err) {
    console.error("[Webhook] Error enviando alerta Web Push:", err)
  }
}

async function resolveStudentForSubscription(
  supabaseAdmin: any,
  teacherId: string,
  preapprovalId: string | null,
  payerEmail: string | null
): Promise<{ id: string; name: string; email: string } | null> {
  // 1. Buscar primero por mp_preapproval_id (funciona 100% incluso si el pagador usó otro correo)
  if (preapprovalId) {
    const { data: byPre } = await supabaseAdmin
      .from("StudentProfile")
      .select("id, User(name, email)")
      .eq("teacher_id", teacherId)
      .eq("mp_preapproval_id", preapprovalId)
      .maybeSingle()

    if (byPre) {
      const u: any = Array.isArray(byPre.User) ? byPre.User[0] : byPre.User
      return {
        id: byPre.id,
        name: u?.name || "Alumno",
        email: u?.email || payerEmail || "",
      }
    }
  }

  // 2. Buscar por correo del alumno o correo del apoderado (billing_contact_email)
  if (payerEmail) {
    const cleanEmail = payerEmail.trim().toLowerCase()

    const { data: byBillingEmail } = await supabaseAdmin
      .from("StudentProfile")
      .select("id, User(name, email)")
      .eq("teacher_id", teacherId)
      .ilike("billing_contact_email", cleanEmail)
      .maybeSingle()

    if (byBillingEmail) {
      const u: any = Array.isArray(byBillingEmail.User) ? byBillingEmail.User[0] : byBillingEmail.User
      return {
        id: byBillingEmail.id,
        name: u?.name || "Alumno",
        email: u?.email || cleanEmail,
      }
    }

    const { data: foundUser } = await supabaseAdmin
      .from("User")
      .select("id, name, email")
      .ilike("email", cleanEmail)
      .maybeSingle()

    if (foundUser?.id) {
      const { data: byUser } = await supabaseAdmin
        .from("StudentProfile")
        .select("id")
        .eq("teacher_id", teacherId)
        .eq("user_id", foundUser.id)
        .maybeSingle()

      if (byUser) {
        return {
          id: byUser.id,
          name: foundUser.name || "Alumno",
          email: foundUser.email || cleanEmail,
        }
      }
    }
  }

  return null
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  const supabaseAdmin = createClient(supabaseUrl, supabaseKey)

  try {
    // 1. Extraer tipo de evento e ID desde Webhook (POST) o IPN (GET)
    let eventKind: "payment" | "preapproval" | "authorized_payment" | "" = ""
    let resourceId = ""
    let rawBody: any = {}

    if (req.method === "POST") {
      try {
        rawBody = await req.json()
      } catch (_) {
        rawBody = {}
      }

      const bodyType = String(rawBody.type || rawBody.topic || "").toLowerCase()
      const bodyAction = String(rawBody.action || "").toLowerCase()
      const dataId = rawBody.data?.id ? String(rawBody.data.id) : rawBody.id ? String(rawBody.id) : ""

      if (bodyType === "subscription_preapproval" || bodyType === "preapproval" || bodyAction.includes("preapproval")) {
        eventKind = "preapproval"
        resourceId = dataId
      } else if (bodyType === "subscription_authorized_payment" || bodyAction.includes("authorized_payment")) {
        eventKind = "authorized_payment"
        resourceId = dataId
      } else if (bodyType === "payment" || bodyAction === "payment.created" || bodyAction === "payment.updated") {
        eventKind = "payment"
        resourceId = dataId
      }
    } else {
      const url = new URL(req.url)
      const topic = (url.searchParams.get("topic") || url.searchParams.get("type") || "").toLowerCase()
      const qId = url.searchParams.get("id") || url.searchParams.get("data.id") || ""
      if (topic === "preapproval" || topic === "subscription_preapproval") {
        eventKind = "preapproval"
        resourceId = qId
      } else if (topic === "subscription_authorized_payment") {
        eventKind = "authorized_payment"
        resourceId = qId
      } else if (topic === "payment") {
        eventKind = "payment"
        resourceId = qId
      }
    }

    if (!eventKind || !resourceId) {
      return new Response(
        JSON.stringify({ message: "No relevant Mercado Pago event or ID found." }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    console.log(`[Webhook] Evento=${eventKind} ID=${resourceId}`)

    // 2. Obtener configuraciones de facturación activas
    const { data: configs, error: configErr } = await supabaseAdmin
      .from("TeacherBillingConfig")
      .select("*, TeacherProfile(id, user_id, User(email, name))")
      .eq("gateway_enabled", true)

    if (configErr || !configs || configs.length === 0) {
      throw new Error("No active payment configurations found in Khora.")
    }

    // Helper para extraer info del profesor de un config
    const getTeacherInfo = (cfg: any) => {
      const rawTp = cfg.TeacherProfile
      const tp = Array.isArray(rawTp) ? rawTp[0] : rawTp
      const rawU = tp?.User
      const u = Array.isArray(rawU) ? rawU[0] : rawU
      return {
        teacherId: tp?.id || cfg.teacher_id,
        teacherUserId: tp?.user_id || "",
        teacherName: u?.name || "Profesor",
        teacherEmail: u?.email || "",
      }
    }

    // =========================================================================
    // RAMA A: SUSCRIPCIÓN AUTOMÁTICA (subscription_preapproval)
    // Detecta: Alta (authorized), Pausa (paused) y DESAFILIACIÓN (cancelled)
    // =========================================================================
    if (eventKind === "preapproval") {
      let preapprovalData: any = null
      let matchedConfig: any = null

      for (const cfg of configs) {
        const token = cfg.sandbox_mode ? cfg.mp_sandbox_token : cfg.mp_access_token
        if (!token) continue
        try {
          const res = await fetch(`https://api.mercadopago.com/preapproval/${resourceId}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (res.ok) {
            preapprovalData = await res.json()
            matchedConfig = cfg
            break
          }
        } catch (err) {
          console.warn(`[Webhook] Error consultando preapproval ${resourceId}:`, err)
        }
      }

      if (!preapprovalData || !matchedConfig) {
        return new Response(
          JSON.stringify({ message: `Preapproval ${resourceId} not matched with active credentials.` }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        )
      }

      const { teacherId, teacherUserId, teacherEmail } = getTeacherInfo(matchedConfig)
      const subStatus = String(preapprovalData.status || "pending").toLowerCase() // authorized | paused | cancelled | pending
      const payerEmail = preapprovalData.payer_email ? String(preapprovalData.payer_email).trim().toLowerCase() : null
      const subAmount = Number(preapprovalData.auto_recurring?.transaction_amount || 0)
      const subReason = String(preapprovalData.reason || "Suscripción Mensual")

      // Intentar vincular automáticamente con StudentProfile
      const matchedStudent = await resolveStudentForSubscription(
        supabaseAdmin,
        teacherId,
        resourceId,
        payerEmail
      )

      // Guardar evento en auditoría / cola de vinculación
      await supabaseAdmin.from("MpSubscriptionEvent").insert({
        teacher_id: teacherId,
        student_id: matchedStudent?.id || null,
        mp_preapproval_id: resourceId,
        payer_email: payerEmail,
        status: subStatus,
        amount: subAmount,
        reason: subReason,
        raw_payload: preapprovalData,
        resolved: Boolean(matchedStudent?.id),
      })

      const nowIso = new Date().toISOString()

      if (matchedStudent) {
        const updatePayload: Record<string, any> = {
          mp_preapproval_id: resourceId,
          mp_subscription_status: subStatus,
          mp_subscription_amount: subAmount > 0 ? subAmount : null,
          mp_subscription_payer_email: payerEmail,
          mp_subscription_updated_at: nowIso,
        }
        if (subStatus === "cancelled") {
          updatePayload.mp_subscription_cancelled_at = nowIso
          updatePayload.collection_active = true
        } else if (subStatus === "authorized") {
          updatePayload.mp_subscription_cancelled_at = null
          updatePayload.status = "ACTIVE"
          updatePayload.collection_active = false
          if (subAmount > 0) {
            updatePayload.monthly_fee = subAmount
          }
        }

        await supabaseAdmin
          .from("StudentProfile")
          .update(updatePayload)
          .eq("id", matchedStudent.id)
      }

      const displayName = matchedStudent ? matchedStudent.name : (payerEmail || "Suscriptor sin vincular")

      // Alertas al profesor según el estado de la suscripción
      if (subStatus === "cancelled") {
        await sendTeacherPush(
          supabaseAdmin,
          teacherUserId,
          "⚠️ Suscripción Cancelada en MP",
          `${displayName} se desafilió del pago automático en Mercado Pago. Quedó etiquetado como Desafiliado MP.`,
          "/dashboard/financiero"
        )

        if (teacherEmail) {
          try {
            const fechaHoy = new Date().toLocaleDateString("es-CL", {
              timeZone: "America/Santiago",
              day: "numeric",
              month: "long",
              year: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })
            await fetch(`${supabaseUrl}/functions/v1/send-email`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({
                to: teacherEmail,
                subject: `⚠️ ${displayName} canceló su pago automático en Mercado Pago`,
                customHtml: `
                  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; background: #ffffff; border: 1px solid #fecaca; border-radius: 20px; color: #171717;">
                    <div style="display:inline-block; padding: 6px 12px; border-radius: 999px; background: #fef2f2; color: #b91c1c; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-bottom: 14px;">⚠️ Desafiliación de Pago Automático</div>
                    <h2 style="margin: 0 0 10px 0; font-size: 20px; color: #0f172a;">${displayName} canceló su suscripción</h2>
                    <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 16px 0;">
                      Mercado Pago informó la cancelación del cobro automático mensual (<strong>${subReason}</strong> · $${subAmount.toLocaleString("es-CL")} CLP) el ${fechaHoy}.
                    </p>
                    <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; font-size: 13px; color: #334155; margin-bottom: 20px;">
                      <strong>¿Qué hizo Khora automáticamente?</strong><br/>
                      • Etiquetó al alumno como <strong>⚠️ Desafiliado MP</strong> en su ficha y en tu panel Financiero.<br/>
                      • Mantuvo su estado del mes actual intacto si ya lo tenía pagado.<br/>
                      • El próximo mes volverá a tu lista de cobro manual habitual.
                    </div>
                    <a href="https://khora.cl/dashboard/financiero" style="display:inline-block; background:#7c3aed; color:#ffffff !important; text-decoration:none; font-weight:700; font-size:13px; padding:12px 22px; border-radius:12px;">
                      Ver en Panel Financiero
                    </a>
                  </div>
                `,
              }),
            })
          } catch (mailErr) {
            console.error("[Webhook] Error enviando correo de cancelación al profesor:", mailErr)
          }
        }
      } else if (subStatus === "authorized") {
        await sendTeacherPush(
          supabaseAdmin,
          teacherUserId,
          "⚡ ¡Nueva Suscripción Automática!",
          matchedStudent
            ? `${matchedStudent.name} activó el pago automático mensual ($${subAmount.toLocaleString("es-CL")} CLP).`
            : `Nueva suscripción de ${payerEmail || "correo desconocido"} ($${subAmount.toLocaleString("es-CL")} CLP). Entra a Finanzas para vincularla al alumno.`,
          "/dashboard/financiero"
        )
      } else if (subStatus === "paused") {
        await sendTeacherPush(
          supabaseAdmin,
          teacherUserId,
          "⏸️ Suscripción Pausada en MP",
          `${displayName} pausó su pago automático mensual en Mercado Pago.`,
          "/dashboard/financiero"
        )
      }

      return new Response(
        JSON.stringify({ success: true, event: "preapproval", status: subStatus, matched_student_id: matchedStudent?.id || null }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    // =========================================================================
    // RAMA B: PAGO AUTORIZADO DE SUSCRIPCIÓN (subscription_authorized_payment)
    // =========================================================================
    let paymentId = eventKind === "payment" ? resourceId : ""
    let preapprovalIdFromAuthPay: string | null = null

    if (eventKind === "authorized_payment") {
      for (const cfg of configs) {
        const token = cfg.sandbox_mode ? cfg.mp_sandbox_token : cfg.mp_access_token
        if (!token) continue
        try {
          const res = await fetch(`https://api.mercadopago.com/authorized_payments/${resourceId}`, {
            headers: { Authorization: `Bearer ${token}` },
          })
          if (res.ok) {
            const authPayData = await res.json()
            preapprovalIdFromAuthPay = authPayData.preapproval_id || null
            if (authPayData.payment?.id) {
              paymentId = String(authPayData.payment.id)
            }
            break
          }
        } catch (err) {
          console.warn(`[Webhook] Error consultando authorized_payment ${resourceId}:`, err)
        }
      }
      if (!paymentId) {
        return new Response(
          JSON.stringify({ success: true, message: "Authorized payment without payment.id yet." }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
        )
      }
    }

    // =========================================================================
    // RAMA C: PROCESAMIENTO DE PAGO (Único o Recurrente de Suscripción)
    // =========================================================================
    let paymentDetails: any = null
    let matchedConfig: any = null

    for (const config of configs) {
      const token = config.sandbox_mode ? config.mp_sandbox_token : config.mp_access_token
      if (!token) continue

      try {
        const mpRes = await fetch(`https://api.mercadopago.com/v1/payments/${paymentId}`, {
          headers: { Authorization: `Bearer ${token}` },
        })
        if (mpRes.ok) {
          paymentDetails = await mpRes.json()
          matchedConfig = config
          break
        }
      } catch (err) {
        console.warn(`[Webhook] Token no válido para el pago ${paymentId}:`, err)
      }
    }

    if (!paymentDetails || !matchedConfig) {
      throw new Error(`Could not fetch details for payment ${paymentId} with any active credentials.`)
    }

    const { status, transaction_amount, metadata = {} } = paymentDetails
    const amountVal = Number(transaction_amount || 0)
    const { teacherId: cfgTeacherId, teacherName, teacherEmail, teacherUserId } = getTeacherInfo(matchedConfig)

    const preapprovalId =
      preapprovalIdFromAuthPay ||
      paymentDetails.metadata?.preapproval_id ||
      paymentDetails.point_of_interaction?.transaction_data?.subscription_id ||
      null

    const isSubscriptionPayment =
      Boolean(preapprovalId) ||
      String(paymentDetails.operation_type || "").toLowerCase() === "recurring_payment" ||
      String(paymentDetails.point_of_interaction?.type || "").toUpperCase() === "SUBSCRIPTIONS"

    const mpPayerEmail =
      paymentDetails.payer?.email
        ? String(paymentDetails.payer.email).trim().toLowerCase()
        : null

    console.log(`[Webhook] Pago ${paymentId} status=${status} isSub=${isSubscriptionPayment} preapproval=${preapprovalId}`)

    // Si es un cobro recurrente RECHAZADO -> marcar alerta y avisar al profesor
    if (isSubscriptionPayment && (status === "rejected" || status === "cancelled")) {
      const matchedStudent = await resolveStudentForSubscription(
        supabaseAdmin,
        cfgTeacherId,
        preapprovalId,
        mpPayerEmail
      )

      if (matchedStudent) {
        await supabaseAdmin
          .from("StudentProfile")
          .update({
            mp_subscription_status: "payment_failed",
            mp_subscription_updated_at: new Date().toISOString(),
          })
          .eq("id", matchedStudent.id)
      }

      await sendTeacherPush(
        supabaseAdmin,
        teacherUserId,
        "⚠️ Cobro Automático Rechazado",
        `No se pudo cobrar la suscripción de ${matchedStudent?.name || mpPayerEmail || "un alumno"} ($${amountVal.toLocaleString("es-CL")} CLP).`,
        "/dashboard/financiero"
      )

      return new Response(
        JSON.stringify({ success: true, status, handled: "subscription_payment_failed" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    // 3. Si el pago es Aprobado, automatizar en base de datos
    if (status === "approved") {
      const parseVal = (v: any) => {
        if (v === undefined || v === null) return null
        const s = String(v).trim()
        if (s === "" || s.toLowerCase() === "null" || s.toLowerCase() === "undefined") return null
        return s
      }

      const teacherId = parseVal(metadata.teacher_id) || cfgTeacherId
      let studentId = parseVal(metadata.student_id)
      const itemType = parseVal(metadata.item_type) || (isSubscriptionPayment ? "SUBSCRIPTION" : "MONTHLY")
      const itemId = parseVal(metadata.item_id)
      let payerName = parseVal(metadata.prospect_name) || "Alumno"
      let payerEmail = parseVal(metadata.prospect_email) || mpPayerEmail
      const payerPhone = parseVal(metadata.prospect_phone) || ""
      const selectedDate = parseVal(metadata.selected_date)
      const selectedSlot = parseVal(metadata.selected_slot)
      const modalidad = parseVal(metadata.modalidad) || "presencial"

      // 4. Idempotencia
      const { data: existingPayment } = await supabaseAdmin
        .from("Payment")
        .select("id")
        .eq("mp_payment_id", paymentId)
        .maybeSingle()

      if (existingPayment) {
        console.log(`[Webhook] El pago ${paymentId} ya estaba registrado.`)
        return new Response(JSON.stringify({ success: true, message: "Payment already processed." }), { status: 200 })
      }

      // Si es pago de suscripción sin student_id en metadata, resolver por mp_preapproval_id o correo
      if (!studentId && isSubscriptionPayment) {
        const resolved = await resolveStudentForSubscription(
          supabaseAdmin,
          teacherId,
          preapprovalId,
          payerEmail
        )
        if (resolved) {
          studentId = resolved.id
          payerName = resolved.name
          payerEmail = resolved.email || payerEmail
        }
      }

      let targetStudentId = studentId

      if (itemType === "GIFTCARD" && itemId) {
        const { data: gcRow } = await supabaseAdmin
          .from("GiftCard")
          .update({
            payment_status: "PAID",
            mp_payment_id: paymentId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", itemId)
          .select("*")
          .maybeSingle()

        if (gcRow) {
          // Confirmación al comprador (sin arruinar la sorpresa al destinatario)
          const deliverFriendly = new Date(gcRow.deliver_at).toLocaleString("es-CL", {
            timeZone: "America/Santiago",
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
          if (gcRow.buyer_email) {
            await fetch(`${supabaseUrl}/functions/v1/send-email`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({
                to: gcRow.buyer_email,
                type: "PAYMENT_CONFIRMATION",
                params: {
                  studentName: gcRow.buyer_name || payerName,
                  itemName: `Gift Card Arnaldo Allende (${gcRow.plan_title}) para ${gcRow.recipient_name} · Entrega: ${deliverFriendly} hrs`,
                  amount: amountVal,
                  paymentId,
                },
              }),
            }).catch(() => {})
          }

          // Si la fecha/hora de entrega ya llegó (entrega inmediata), despachar ahora mismo
          if (new Date(gcRow.deliver_at).getTime() <= Date.now() + 60_000) {
            await fetch(`${supabaseUrl}/functions/v1/deliver-gift-cards`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({ gift_card_id: gcRow.id }),
            }).catch(() => {})
          }

          await sendTeacherPush(
            supabaseAdmin,
            teacherUserId,
            "🎁 ¡Gift Card Vendida!",
            `${gcRow.buyer_name} compró "${gcRow.plan_title}" ($${amountVal.toLocaleString("es-CL")} CLP) para ${gcRow.recipient_name}.`,
            "/dashboard/financiero"
          )
        }

        return new Response(JSON.stringify({ success: true, giftCardId: itemId }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        })
      }

      if (itemType === "TRIAL") {
        let publicUser = null
        if (payerEmail) {
          const { data: foundUser } = await supabaseAdmin
            .from("User")
            .select("id")
            .eq("email", payerEmail.trim().toLowerCase())
            .maybeSingle()
          publicUser = foundUser
        }

        let targetStudent = null
        if (publicUser) {
          const { data: student } = await supabaseAdmin
            .from("StudentProfile")
            .select("id")
            .eq("user_id", publicUser.id)
            .maybeSingle()
          targetStudent = student
        }

        if (!targetStudent && payerEmail) {
          try {
            const studentRes = await fetch(`${supabaseUrl}/functions/v1/create-student`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({
                email: payerEmail.trim().toLowerCase(),
                password: "student123",
                name: (payerName || "Alumno").trim(),
                phone: payerPhone,
                teacher_id: teacherId,
                modalidad: modalidad,
                skipPush: true,
              }),
            })
            if (studentRes.ok) {
              const studentData = await studentRes.json()
              if (studentData?.userId) {
                const { data: student } = await supabaseAdmin
                  .from("StudentProfile")
                  .select("id")
                  .eq("user_id", studentData.userId)
                  .maybeSingle()
                targetStudent = student
              }
            }
          } catch (createErr) {
            console.error("[Webhook] Error creando estudiante:", createErr)
          }
        }

        if (targetStudent) {
          targetStudentId = targetStudent.id
          await supabaseAdmin
            .from("StudentProfile")
            .update({ status: "TRIAL", monthly_fee: 90000 })
            .eq("id", targetStudent.id)
        }

        if (selectedDate && selectedSlot) {
          const [h, m] = selectedSlot.split(":").map(Number)
          const endD = new Date()
          endD.setHours(h, m + 60, 0, 0)
          const endTimeStr = `${String(endD.getHours()).padStart(2, "0")}:${String(endD.getMinutes()).padStart(2, "0")}:00`

          const { data: newBooking } = await supabaseAdmin
            .from("Booking")
            .insert({
              teacher_id: teacherId,
              name: payerName.trim(),
              email: payerEmail?.trim().toLowerCase(),
              phone: payerPhone,
              date: selectedDate,
              start_time: selectedSlot,
              end_time: endTimeStr,
              total_price: amountVal || 25000,
              status: "CONFIRMED",
            })
            .select("id")
            .maybeSingle()

          if (targetStudentId && newBooking) {
            await supabaseAdmin.from("Class").insert({
              teacher_id: teacherId,
              student_id: targetStudentId,
              booking_id: newBooking.id,
              date: selectedDate,
              start_time: selectedSlot,
              end_time: endTimeStr,
              duration: 60,
              modalidad: modalidad,
              status: "SCHEDULED",
              is_recurring: false,
            })

            if (payerEmail) {
              await fetch(`${supabaseUrl}/functions/v1/send-email`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  apikey: supabaseKey,
                  Authorization: `Bearer ${supabaseKey}`,
                },
                body: JSON.stringify({
                  to: payerEmail.trim().toLowerCase(),
                  type: "CLASS_CONFIRMATION",
                  params: {
                    studentName: payerName.trim(),
                    modalidad: modalidad === "online" ? "Virtual (📹 Zoom/Meet)" : "Presencial (🏠 Estudio)",
                    date: new Date(selectedDate + "T12:00").toLocaleDateString("es-CL", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    }),
                    time: selectedSlot.slice(0, 5),
                    link: "https://khora.cl/login",
                  },
                }),
              }).catch(() => {})
            }

            if (teacherEmail) {
              await fetch(`${supabaseUrl}/functions/v1/send-email`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  apikey: supabaseKey,
                  Authorization: `Bearer ${supabaseKey}`,
                },
                body: JSON.stringify({
                  to: teacherEmail,
                  type: "TEACHER_NEW_STUDENT",
                  params: {
                    teacherName,
                    studentName: payerName.trim(),
                    email: payerEmail?.trim().toLowerCase() || "",
                    phone: payerPhone,
                  },
                }),
              }).catch(() => {})
            }
          }
        }
      } else if ((itemType === "MONTHLY" || itemType === "SUBSCRIPTION") && targetStudentId) {
        const profileUpdate: Record<string, any> = { status: "ACTIVE" }
        if (isSubscriptionPayment) {
          profileUpdate.mp_subscription_status = "authorized"
          profileUpdate.mp_subscription_updated_at = new Date().toISOString()
          profileUpdate.mp_subscription_cancelled_at = null
          if (preapprovalId) profileUpdate.mp_preapproval_id = preapprovalId
          if (amountVal > 0) profileUpdate.mp_subscription_amount = amountVal
          if (mpPayerEmail) profileUpdate.mp_subscription_payer_email = mpPayerEmail
        }
        await supabaseAdmin
          .from("StudentProfile")
          .update(profileUpdate)
          .eq("id", targetStudentId)
      } else if ((itemType === "COURSE" || itemType === "PRODUCT") && itemId) {
        let courseStudentId = targetStudentId || studentId || null

        if (!courseStudentId && payerEmail) {
          const cleanEmail = payerEmail.trim().toLowerCase()
          const { data: foundUser } = await supabaseAdmin
            .from("User")
            .select("id")
            .eq("email", cleanEmail)
            .maybeSingle()

          if (foundUser) {
            const { data: existingSt } = await supabaseAdmin
              .from("StudentProfile")
              .select("id")
              .eq("user_id", foundUser.id)
              .maybeSingle()
            if (existingSt) courseStudentId = existingSt.id
          }

          if (!courseStudentId) {
            try {
              const studentRes = await fetch(`${supabaseUrl}/functions/v1/create-student`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  apikey: supabaseKey,
                  Authorization: `Bearer ${supabaseKey}`,
                },
                body: JSON.stringify({
                  email: cleanEmail,
                  password: "student123",
                  name: (payerName || "Alumno").trim(),
                  phone: payerPhone || "",
                  teacher_id: teacherId,
                  modalidad: "Online",
                  skipPush: true,
                }),
              })
              if (studentRes.ok) {
                const studentData = await studentRes.json()
                if (studentData?.userId) {
                  const { data: createdSt } = await supabaseAdmin
                    .from("StudentProfile")
                    .select("id")
                    .eq("user_id", studentData.userId)
                    .maybeSingle()
                  if (createdSt) courseStudentId = createdSt.id
                }
              }
            } catch (createErr) {
              console.error("[Webhook] Error creando alumno para curso:", createErr)
            }
          }
        }

        if (courseStudentId) {
          targetStudentId = courseStudentId
          await supabaseAdmin.from("Purchase").upsert(
            {
              student_id: courseStudentId,
              product_id: itemId,
              teacher_id: teacherId,
              amount_paid: amountVal,
              payment_method: "MERCADOPAGO",
              mp_payment_id: paymentId,
              status: "COMPLETED",
              access_scope: "FULL",
            },
            { onConflict: "student_id,product_id" }
          )

          const { data: product } = await supabaseAdmin
            .from("Product")
            .select("title, type, duration_months")
            .eq("id", itemId)
            .maybeSingle()

          if (product && product.type === "PLAN") {
            const months = Number(product.duration_months || 1)
            const expirationDate = new Date()
            expirationDate.setMonth(expirationDate.getMonth() + months)

            await supabaseAdmin
              .from("StudentProfile")
              .update({
                status: "ACTIVE",
                subscription_expires_at: expirationDate.toISOString(),
              })
              .eq("id", courseStudentId)
          }

          if (payerEmail) {
            try {
              await fetch(`${supabaseUrl}/functions/v1/send-email`, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  apikey: supabaseKey,
                  Authorization: `Bearer ${supabaseKey}`,
                },
                body: JSON.stringify({
                  to: payerEmail.trim().toLowerCase(),
                  subject: `Acceso activado: ${product?.title || "Tu Programa en Khora"}`,
                  html: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;">
                    <h2 style="margin:0 0 12px;">¡Bienvenido/a a ${product?.title || "tu programa"}!</h2>
                    <p style="color:#444;line-height:1.5;">Tu compra fue confirmada y tu acceso al Roadmap LMS ya está activo.</p>
                    <p style="color:#444;line-height:1.5;">Ingresa con tu correo <strong>${payerEmail.trim().toLowerCase()}</strong> (si es tu primera vez en Khora, tu clave inicial es <strong>student123</strong>).</p>
                    <a href="https://khora.cl/login" style="display:inline-block;margin-top:16px;padding:12px 20px;background:#111;color:#fff;text-decoration:none;border-radius:10px;font-weight:bold;">Entrar a Mi Programa</a>
                  </div>`,
                }),
              })
            } catch (mailErr) {
              console.error("[Webhook] Error enviando correo de acceso:", mailErr)
            }
          }
        }
      }

      // 6. Registrar pago en tabla Payment con billing_month (America/Santiago)
      const { ymd: todayChileYmd, billingMonth } = getSantiagoDateInfo()

      if (targetStudentId) {
        await supabaseAdmin.from("Payment").insert({
          student_id: targetStudentId,
          teacher_id: teacherId,
          amount: amountVal,
          method: "MERCADOPAGO",
          date: todayChileYmd,
          billing_month: billingMonth,
          notes: isSubscriptionPayment
            ? `Suscripción automática Mercado Pago (${paymentDetails.description || billingMonth})`
            : `Pago automático aprobado vía Mercado Pago. (${paymentDetails.description || itemType})`,
          payment_type: itemType === "MONTHLY" || itemType === "SUBSCRIPTION" ? "MONTHLY" : "SINGLE",
          mp_payment_id: paymentId,
        })

        // Recibo al apoderado (si es cuenta dependiente o tiene billing_contact_email) o al alumno
        let receiptRecipientEmail = payerEmail ? payerEmail.trim().toLowerCase() : ""
        const { data: billingRow } = await supabaseAdmin
          .from("StudentProfile")
          .select("billing_contact_email, billing_contact_phone, is_dependent, User ( name, email, phone )")
          .eq("id", targetStudentId)
          .maybeSingle()

        if (billingRow?.billing_contact_email && billingRow.billing_contact_email.includes("@")) {
          receiptRecipientEmail = billingRow.billing_contact_email.trim().toLowerCase()
        }

        // Enviar Purchase con monto real a Meta CAPI (solo pagos aprobados: $25k prueba, $50k quincenal, $90k mensual, etc.)
        if (amountVal > 0 && teacherId) {
          const userRec: any = Array.isArray((billingRow as any)?.User)
            ? (billingRow as any).User[0]
            : (billingRow as any)?.User
          await fetch(`${supabaseUrl}/functions/v1/send-email`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            body: JSON.stringify({
              action: "meta-capi",
              teacherId,
              eventName: "Purchase",
              source: "mercadopago",
              valueClp: amountVal,
              email: receiptRecipientEmail || userRec?.email || "",
              phone: billingRow?.billing_contact_phone || userRec?.phone || "",
              name: payerName || userRec?.name || "",
              eventId: `mp_pay_${paymentId}`,
            }),
          }).catch(() => {})
        }

        if (receiptRecipientEmail && !receiptRecipientEmail.endsWith("@alumno.khora.cl")) {
          await fetch(`${supabaseUrl}/functions/v1/send-email`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              apikey: supabaseKey,
              Authorization: `Bearer ${supabaseKey}`,
            },
            body: JSON.stringify({
              to: receiptRecipientEmail,
              type: "PAYMENT_CONFIRMATION",
              params: {
                studentName: payerName || "Estudiante",
                itemName:
                  paymentDetails.description ||
                  (itemType === "TRIAL"
                    ? "Clase de prueba"
                    : isSubscriptionPayment
                      ? "Suscripción mensual de clases"
                      : "Mensualidad de clases"),
                amount: amountVal,
                paymentId: paymentId,
              },
            }),
          }).catch(() => {})
        }

        // Recalcular LTV
        const { data: allPayments } = await supabaseAdmin
          .from("Payment")
          .select("amount")
          .eq("student_id", targetStudentId)

        const totalLtv = (allPayments || []).reduce((sum: number, p: any) => sum + Number(p.amount || 0), 0)
        const postPayUpdate: Record<string, any> = { lifetime_value: totalLtv }
        if (isSubscriptionPayment) {
          postPayUpdate.mp_subscription_status = "authorized"
          postPayUpdate.collection_active = false
          postPayUpdate.mp_subscription_updated_at = new Date().toISOString()
          if (preapprovalId) postPayUpdate.mp_preapproval_id = preapprovalId
          if (amountVal > 0) {
            postPayUpdate.mp_subscription_amount = amountVal
            postPayUpdate.monthly_fee = amountVal
          }
        }
        await supabaseAdmin
          .from("StudentProfile")
          .update(postPayUpdate)
          .eq("id", targetStudentId)
      } else if (isSubscriptionPayment) {
        // Pago de suscripción de un correo no reconocido -> guardar en cola para vinculación en 1 clic
        await supabaseAdmin.from("MpSubscriptionEvent").insert({
          teacher_id: teacherId,
          student_id: null,
          mp_preapproval_id: preapprovalId || `pay_${paymentId}`,
          payer_email: mpPayerEmail,
          status: "payment_approved",
          amount: amountVal,
          reason: paymentDetails.description || `Cobro suscripción ${billingMonth}`,
          raw_payload: { payment_id: paymentId, billing_month: billingMonth, date: todayChileYmd },
          resolved: false,
        })
      }

      // 7. Notificación Web Push instantánea al profesor
      let pushTitle = "💰 ¡Pago Recibido Exitosamente!"
      let pushMsg = `${payerName} acaba de realizar un pago de $${amountVal.toLocaleString("es-CL")} CLP.`

      if (itemType === "GIFTCARD" && itemId) {
        const { data: gcRow } = await supabaseAdmin
          .from("GiftCard")
          .update({
            payment_status: "PAID",
            mp_payment_id: paymentId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", itemId)
          .select("*")
          .maybeSingle()

        if (gcRow) {
          // Confirmación al comprador (sin arruinar la sorpresa al destinatario)
          const deliverFriendly = new Date(gcRow.deliver_at).toLocaleString("es-CL", {
            timeZone: "America/Santiago",
            day: "numeric",
            month: "long",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
          if (gcRow.buyer_email) {
            await fetch(`${supabaseUrl}/functions/v1/send-email`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({
                to: gcRow.buyer_email,
                type: "PAYMENT_CONFIRMATION",
                params: {
                  studentName: gcRow.buyer_name || payerName,
                  itemName: `Gift Card Arnaldo Allende (${gcRow.plan_title}) para ${gcRow.recipient_name} · Entrega: ${deliverFriendly} hrs`,
                  amount: amountVal,
                  paymentId,
                },
              }),
            }).catch(() => {})
          }

          // Si la fecha/hora de entrega ya llegó (entrega inmediata), despachar ahora mismo
          if (new Date(gcRow.deliver_at).getTime() <= Date.now() + 60_000) {
            await fetch(`${supabaseUrl}/functions/v1/deliver-gift-cards`, {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                apikey: supabaseKey,
                Authorization: `Bearer ${supabaseKey}`,
              },
              body: JSON.stringify({ gift_card_id: gcRow.id }),
            }).catch(() => {})
          }

          await sendTeacherPush(
            supabaseAdmin,
            teacherUserId,
            "🎁 ¡Gift Card Vendida!",
            `${gcRow.buyer_name} compró "${gcRow.plan_title}" ($${amountVal.toLocaleString("es-CL")} CLP) para ${gcRow.recipient_name}.`,
            "/dashboard/financiero"
          )
        }

        return new Response(JSON.stringify({ success: true, giftCardId: itemId }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
          status: 200,
        })
      }

      if (itemType === "TRIAL") {
        let formattedDateStr = selectedDate || ""
        try {
          if (selectedDate) {
            formattedDateStr = new Date(selectedDate + "T12:00").toLocaleDateString("es-CL", {
              day: "numeric",
              month: "numeric",
              year: "numeric",
            })
          }
        } catch (_) {}
        pushTitle = "👤 ¡Clase de Prueba Agendada! 🎉"
        pushMsg = `${payerName} pagó y agendó una clase de prueba para el ${formattedDateStr} a las ${selectedSlot ? selectedSlot.slice(0, 5) : ""} hs.`
      } else if (itemType === "COURSE" || itemType === "PRODUCT") {
        pushTitle = "📚 ¡Nueva Venta de Curso! 💰"
        pushMsg = `${payerName} compró un producto/curso por $${amountVal.toLocaleString("es-CL")} CLP.`
      } else if (isSubscriptionPayment) {
        pushTitle = "⚡ ¡Cobro de Suscripción Recibido!"
        pushMsg = targetStudentId
          ? `Cobro automático de ${payerName} aprobado ($${amountVal.toLocaleString("es-CL")} CLP · ${billingMonth}).`
          : `Cobro automático de ${mpPayerEmail || "correo externo"} ($${amountVal.toLocaleString("es-CL")} CLP). Entra a Finanzas para vincularlo.`
      } else if (itemType === "MONTHLY") {
        pushTitle = "💵 ¡Mensualidad Recibida! 💳"
        pushMsg = `Alumno ${payerName} registró pago mensual de $${amountVal.toLocaleString("es-CL")} CLP.`
      }

      await sendTeacherPush(supabaseAdmin, teacherUserId, pushTitle, pushMsg, "/dashboard/financiero")
    }

    return new Response(JSON.stringify({ success: true }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 200,
    })
  } catch (err: any) {
    console.error("[Webhook Error]:", err)
    return new Response(JSON.stringify({ error: err.message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    })
  }
})
