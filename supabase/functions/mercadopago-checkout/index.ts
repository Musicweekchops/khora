import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"
import { MercadoPagoConfig, Preference } from 'npm:mercadopago'

serve(async (req) => {
  // CORS Headers
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    }})
  }

  try {
    const { teacher_id, student_id, item_type, item_id, prospect_name, prospect_email, prospect_phone, selected_date, selected_slot, modalidad } = await req.json()

    if (!teacher_id || !item_type) {
      throw new Error("Missing required fields: teacher_id and item_type are mandatory.")
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey)

    // 1. Obtener perfil del profesor
    const { data: teacherProfile, error: profileErr } = await supabaseAdmin
      .from("TeacherProfile")
      .select("id, slug, instrumento, User ( name, email )")
      .eq("id", teacher_id)
      .maybeSingle()

    if (profileErr || !teacherProfile) {
      throw new Error("Teacher profile not found.")
    }

    const teacherName = (teacherProfile.User as any)?.name || "Khora"
    const instrumento = teacherProfile.instrumento || "Música"

    // 2. Obtener credenciales de pago
    const { data: billingConfig, error: configErr } = await supabaseAdmin
      .from("TeacherBillingConfig")
      .select("*")
      .eq("teacher_id", teacher_id)
      .maybeSingle()

    if (configErr || !billingConfig || !billingConfig.gateway_enabled) {
      throw new Error("La pasarela de pagos no está configurada o se encuentra desactivada.")
    }

    // Determinar credenciales y URLs según el modo (Sandbox o Producción)
    const isSandbox = billingConfig.sandbox_mode
    const accessToken = isSandbox ? billingConfig.mp_sandbox_token : billingConfig.mp_access_token
    const publicKey = isSandbox ? billingConfig.mp_sandbox_key : billingConfig.mp_public_key

    if (!accessToken) {
      throw new Error("Faltan las credenciales secretas de Mercado Pago en la base de datos.")
    }

    // 3. Determinar el ítem, precio y descripción de la compra
    let itemName = "Servicio de Clases - Musicweekchops"
    let itemPrice = 0
    let payerName = prospect_name || "Alumno"
    let payerEmail = prospect_email || "hola@musicweekchops.com"
    let payerPhone = prospect_phone || ""

    if (item_type === "TRIAL") {
      // Clase de Prueba
      itemName = `Clase de prueba de ${instrumento.toLowerCase()} - ${teacherName}`
      itemPrice = billingConfig.trial_class_price || 25000
    } else if (item_type === "MONTHLY") {
      // Mensualidad de Alumno Activo
      if (!student_id) throw new Error("student_id is required for MONTHLY payments.")
      
      const { data: student, error: studentErr } = await supabaseAdmin
        .from("StudentProfile")
        .select("monthly_fee, User ( name, email, phone )")
        .eq("id", student_id)
        .maybeSingle()

      if (studentErr || !student) throw new Error("Student profile not found.")
      
      const sUser = student.User as any
      payerName = sUser?.name || payerName
      payerEmail = sUser?.email || payerEmail
      payerPhone = sUser?.phone || payerPhone
      itemPrice = Number(student.monthly_fee) || 90000 // Default 90.000 si está en 0
      itemName = `Mensualidad Clases de ${instrumento} - ${payerName}`
    } else if (item_type === "COURSE" || item_type === "PRODUCT") {
      // Compra de Material Digital / Cursos Extras
      if (!item_id) throw new Error("item_id is required for COURSE/PRODUCT purchases.")
      
      // Buscar el producto en la tabla Product
      const { data: productItem, error: prodErr } = await supabaseAdmin
        .from("Product")
        .select("title, price")
        .eq("id", item_id)
        .maybeSingle()

      if (prodErr || !productItem) throw new Error("Digital product not found.")
      
      if (student_id) {
        const { data: student } = await supabaseAdmin
          .from("StudentProfile")
          .select("User ( name, email, phone )")
          .eq("id", student_id)
          .maybeSingle()
        if (student?.User) {
          const sUser = student.User as any
          payerName = sUser?.name || payerName
          payerEmail = sUser?.email || payerEmail
          payerPhone = sUser?.phone || payerPhone
        }
      }

      itemName = `Producto Digital: ${productItem.title}`
      itemPrice = Number(productItem.price)
    } else if (item_type === "GIFTCARD") {
      if (!item_id) throw new Error("item_id (gift_card_id) is required for GIFTCARD purchases.")

      const { data: giftCard, error: gcErr } = await supabaseAdmin
        .from("GiftCard")
        .select("id, code, plan_title, amount, buyer_name, buyer_email, buyer_phone, recipient_name")
        .eq("id", item_id)
        .eq("teacher_id", teacher_id)
        .maybeSingle()

      if (gcErr || !giftCard) throw new Error("Gift Card no encontrada.")

      itemName = `Gift Card Arnaldo Allende: ${giftCard.plan_title} (para ${giftCard.recipient_name})`
      itemPrice = Number(giftCard.amount)
      payerName = giftCard.buyer_name || payerName
      payerEmail = giftCard.buyer_email || payerEmail
      payerPhone = giftCard.buyer_phone || payerPhone
    } else {
      throw new Error("Invalid item_type provided.")
    }

    // 4. Crear la preferencia en Mercado Pago
    // URL de retorno de éxito
    // Obtener el origen real de la petición desde el referer para evitar redireccionamientos al dominio de Supabase
    const referer = req.headers.get("referer")
    let origin = "https://khora.cl"
    if (referer) {
      try {
        const refUrl = new URL(referer)
        origin = refUrl.origin
      } catch (_) {
        // Fallback
      }
    }

    const teacherSlug = (teacherProfile as any)?.slug || ""
    const giftBackBase = `${origin}/regalar${teacherSlug ? `?p=${encodeURIComponent(teacherSlug)}` : ""}`
    const giftSep = teacherSlug ? "&" : "?"

    const mpPayload = {
      items: [
        {
          id: item_id || item_type,
          title: itemName,
          quantity: 1,
          currency_id: "CLP",
          unit_price: itemPrice
        }
      ],
      payer: {
        name: payerName,
        email: payerEmail,
        phone: {
          number: payerPhone.replace(/\D/g, "")
        }
      },
      back_urls: {
        success:
          item_type === "TRIAL"
            ? `${origin}/unirse/success`
            : item_type === "GIFTCARD"
              ? `${giftBackBase}${giftSep}status=success&gc=${encodeURIComponent(String(item_id || ""))}`
              : `${origin}/dashboard/clases?payment=success`,
        failure:
          item_type === "GIFTCARD"
            ? `${giftBackBase}${giftSep}status=failure`
            : `${origin}/dashboard/clases?payment=failure`,
        pending:
          item_type === "GIFTCARD"
            ? `${giftBackBase}${giftSep}status=pending&gc=${encodeURIComponent(String(item_id || ""))}`
            : `${origin}/dashboard/clases?payment=pending`
      },
      auto_return: "approved",
      metadata: {
        teacher_id: String(teacher_id),
        student_id: student_id ? String(student_id) : "",
        item_type: String(item_type),
        item_id: item_id ? String(item_id) : "",
        prospect_name: payerName ? String(payerName) : "",
        prospect_email: payerEmail ? String(payerEmail) : "",
        prospect_phone: payerPhone ? String(payerPhone) : "",
        selected_date: selected_date ? String(selected_date) : "",
        selected_slot: selected_slot ? String(selected_slot) : "",
        modalidad: modalidad ? String(modalidad) : ""
      },
      // URL del Webhook seguro público
      notification_url: `${supabaseUrl}/functions/v1/mercadopago-webhook`
    }

    // Inicializar el SDK oficial de Mercado Pago
    const client = new MercadoPagoConfig({ accessToken: accessToken })
    const preference = new Preference(client)

    // Crear la preferencia utilizando el SDK oficial
    const mpData = await preference.create({ body: mpPayload })

    if (!mpData || !mpData.id) {
      throw new Error("Error al comunicarse con Mercado Pago usando el SDK oficial.")
    }

    if (item_type === "GIFTCARD" && item_id) {
      await supabaseAdmin
        .from("GiftCard")
        .update({ mp_preference_id: mpData.id, updated_at: new Date().toISOString() })
        .eq("id", item_id)
    }

    // Prevenir incompatibilidades: Si el token es de producción (APP_USR-), usamos init_point
    const isProductionToken = accessToken.startsWith("APP_USR-")
    const checkoutUrl = (isSandbox && !isProductionToken) ? mpData.sandbox_init_point : mpData.init_point

    return new Response(JSON.stringify({ 
      success: true, 
      checkoutUrl: checkoutUrl, 
      preferenceId: mpData.id,
      publicKey: publicKey 
    }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      status: 200
    })

  } catch (err: any) {
    console.error("Checkout Edge Function Error:", err)
    return new Response(JSON.stringify({ error: err.message }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      status: 400
    })
  }
})
