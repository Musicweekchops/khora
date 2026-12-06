import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const action = String(body.action || "lookup")
    const code = String(body.code || "").trim().toUpperCase()

    if (!code) {
      throw new Error("Debes ingresar un código de Gift Card.")
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const { data: gc, error: gcErr } = await supabaseAdmin
      .from("GiftCard")
      .select("*, TeacherProfile ( id, slug, user_id, User ( name ) )")
      .eq("code", code)
      .maybeSingle()

    if (gcErr || !gc) {
      throw new Error("Código de Gift Card no encontrado. Revisa que esté bien escrito.")
    }

    const tp: any = Array.isArray(gc.TeacherProfile) ? gc.TeacherProfile[0] : gc.TeacherProfile
    const tUser: any = Array.isArray(tp?.User) ? tp?.User[0] : tp?.User
    const teacherName = tUser?.name || "Arnaldo Allende"

    if (action === "lookup") {
      return new Response(
        JSON.stringify({
          success: true,
          giftCard: {
            code: gc.code,
            plan_type: gc.plan_type,
            plan_title: gc.plan_title,
            modalidad: gc.modalidad,
            amount: gc.amount,
            buyer_name: gc.buyer_name,
            recipient_name: gc.recipient_name,
            dedication: gc.dedication,
            payment_status: gc.payment_status,
            redeemed_at: gc.redeemed_at,
            expires_at: gc.expires_at,
            teacher_id: gc.teacher_id,
            teacher_slug: tp?.slug || "arnaldo-allende-fdaa",
            teacher_name: teacherName,
          },
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    if (action === "redeem") {
      if (gc.payment_status !== "PAID") {
        throw new Error("Esta Gift Card aún no tiene el pago confirmado.")
      }
      if (gc.redeemed_at) {
        throw new Error("Esta Gift Card ya fue canjeada anteriormente.")
      }
      if (new Date(gc.expires_at).getTime() < Date.now()) {
        throw new Error("Esta Gift Card superó su vigencia de 90 días.")
      }

      const {
        name,
        email,
        phone,
        password,
        modalidad = gc.modalidad || "presencial",
      } = body

      if (!name || !email || !password || String(password).trim().length < 6) {
        throw new Error("Completa tu nombre, correo y una contraseña de al menos 6 caracteres.")
      }

      const initialStatus = gc.plan_type === "TRIAL" ? "TRIAL" : "ACTIVE"
      const createRes = await fetch(`${supabaseUrl}/functions/v1/create-student`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({
          email: String(email).trim().toLowerCase(),
          password: String(password).trim(),
          name: String(name).trim(),
          phone: phone ? String(phone).trim() : null,
          teacher_id: gc.teacher_id,
          modalidad,
          initial_status: initialStatus,
          skipPush: true,
        }),
      })

      const createData = await createRes.json()
      if (!createRes.ok || createData?.error || !createData?.userId) {
        throw new Error(createData?.error || "No se pudo crear tu cuenta de alumno.")
      }

      const { data: spRow } = await supabaseAdmin
        .from("StudentProfile")
        .select("id")
        .eq("user_id", createData.userId)
        .maybeSingle()

      if (spRow?.id) {
        await supabaseAdmin
          .from("StudentProfile")
          .update({
            lead_source: "GIFTCARD",
            status: initialStatus,
            modalidad,
            lifetime_value: gc.amount,
          })
          .eq("id", spRow.id)

        // Registrar el abono cubierto por la Gift Card
        const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Santiago" })
        await supabaseAdmin.from("Payment").insert({
          student_id: spRow.id,
          teacher_id: gc.teacher_id,
          amount: gc.amount,
          method: "MERCADOPAGO",
          date: todayStr,
          billing_month: todayStr.slice(0, 7),
          notes: `Canje Gift Card ${gc.code} (regalo de ${gc.buyer_name})`,
          payment_type: gc.plan_type === "TRIAL" ? "SINGLE" : "MONTHLY",
          mp_payment_id: gc.mp_payment_id || `gc_${gc.code}`,
        })
      }

      await supabaseAdmin
        .from("GiftCard")
        .update({
          redeemed_at: new Date().toISOString(),
          redeemed_by_user_id: createData.userId,
          redeemed_student_id: spRow?.id || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", gc.id)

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
              studentName: String(name).trim(),
              date: new Date().toISOString().slice(0, 10),
              time: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }),
              title: `🎉 ¡Gift Card Canjeada! · ${String(name).trim()}`,
              message: `Canjeó "${gc.plan_title}" (${gc.code}, regalo de ${gc.buyer_name}).`,
              url: "/dashboard/alumnos",
            },
          }),
        }).catch(() => {})
      }

      return new Response(
        JSON.stringify({
          success: true,
          teacherSlug: tp?.slug || "arnaldo-allende-fdaa",
          studentProfileId: spRow?.id || null,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    throw new Error("Acción inválida.")
  } catch (err: any) {
    console.error("[redeem-gift-card] Error:", err)
    return new Response(JSON.stringify({ error: err?.message || "Error interno" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
