import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

serve(async (req) => {
  // Manejo de CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'POST',
      'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    }})
  }

  try {
    const { email, password, name, phone, teacher_id, academy_id, modalidad, skipPush, skipWelcomeEmail } = await req.json()

    if (!email || !password || !name || !teacher_id) {
      throw new Error("Missing required fields")
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      }
    })

    // 1. Crear el usuario con la API de Administrador o asociarlo si ya existe
    let finalUserId: string | null = null

    const { data: preExistingUser } = await supabaseAdmin
      .from("User")
      .select("id")
      .ilike("email", email.trim().toLowerCase())
      .maybeSingle()

    const { data: userData, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      ...(preExistingUser?.id ? { id: preExistingUser.id } : {}),
      email: email.trim().toLowerCase(),
      password: password,
      email_confirm: true, // Auto-confirmar el correo
      user_metadata: {
        name: name.trim(),
        role: "STUDENT",
        teacher_id: teacher_id,
        academy_id: academy_id || null,
        modalidad: modalidad || "online",
      }
    })

    if (createErr) {
      const isAlreadyRegistered = 
        createErr.message?.toLowerCase().includes("already been registered") ||
        (createErr as any).code === "email_exists"

      if (isAlreadyRegistered) {
        console.log(`[create-student] Usuario ${email} ya existe en Auth. Vinculando perfil de alumno...`)
        
        // Buscar el usuario existente en public.User
        const { data: existingUser } = await supabaseAdmin
          .from("User")
          .select("id, role, name")
          .eq("email", email.trim().toLowerCase())
          .maybeSingle()

        if (existingUser) {
          finalUserId = existingUser.id
        } else {
          // Si no está en User, buscarlo en auth.admin
          const { data: authList } = await supabaseAdmin.auth.admin.listUsers()
          const matched = authList?.users?.find((u: any) => u.email?.toLowerCase() === email.trim().toLowerCase())
          if (matched) {
            finalUserId = matched.id
            await supabaseAdmin
              .from("User")
              .upsert({
                id: finalUserId,
                email: email.trim().toLowerCase(),
                name: name.trim(),
                role: "STUDENT",
              })
          } else {
            throw new Error("Este correo electrónico ya está registrado con otra cuenta.")
          }
        }

        // Actualizar contraseña si se proporcionó una válida
        if (password && password.length >= 6) {
          try {
            await supabaseAdmin.auth.admin.updateUserById(finalUserId, { password })
          } catch (pErr) {
            console.warn("No se pudo actualizar la contraseña del usuario existente:", pErr)
          }
        }
      } else if (createErr.message?.toLowerCase().includes("at least 6 characters")) {
        throw new Error("La contraseña debe tener al menos 6 caracteres.")
      } else {
        throw createErr
      }
    } else {
      if (!userData?.user) throw new Error("No se devolvió el usuario creado")
      finalUserId = userData.user.id
    }

    if (!finalUserId) throw new Error("No se pudo obtener el identificador del usuario")

    // 2. Garantizar que StudentProfile exista con la modalidad, profesor y academia asignados
    const { data: existingSpRow } = await supabaseAdmin
      .from("StudentProfile")
      .select("lead_source")
      .eq("user_id", finalUserId)
      .maybeSingle()

    const wasInNewsletter =
      existingSpRow?.lead_source === "NEWSLETTER_ONLY" ||
      existingSpRow?.lead_source === "NEWSLETTER"

    const { error: spErr } = await supabaseAdmin
      .from("StudentProfile")
      .upsert({
        user_id: finalUserId,
        teacher_id: teacher_id,
        academy_id: academy_id || null,
        modalidad: modalidad || "online",
        ...(wasInNewsletter ? { lead_source: "NEWSLETTER" } : {}),
      }, { onConflict: "user_id" })

    if (spErr) console.warn("Aviso actualizando StudentProfile:", spErr)

    // Opcionalmente actualizamos el teléfono en la tabla public.User si se entregó.
    if (phone && phone.trim() !== "") {
      const { error: phoneErr } = await supabaseAdmin
        .from("User")
        .update({ phone: phone.trim() })
        .eq("id", finalUserId)
      
      if (phoneErr) console.warn("Error actualizando teléfono:", phoneErr)
    }

    // 3. Obtener los detalles del profesor (nombre, email, user_id) para notificaciones
    let teacherName = ""
    let teacherEmail = ""
    let teacherUserId = ""

    try {
      const { data: teacherData } = await supabaseAdmin
        .from("TeacherProfile")
        .select(`
          user_id,
          User ( name, email )
        `)
        .eq("id", teacher_id)
        .maybeSingle()
      
      if (teacherData) {
        teacherUserId = teacherData.user_id || ""
        const u = teacherData.User
        const tUser = Array.isArray(u) ? u[0] : u
        if (tUser) {
          teacherName = tUser.name || ""
          teacherEmail = tUser.email || ""
        }
      }
    } catch (err) {
      console.error("Error fetching teacher details:", err)
    }

    // 4. Enviar correo de bienvenida al estudiante (omitir si es cuenta virtual @alumno.khora.cl o skipWelcomeEmail)
    const isVirtualChildEmail = email.trim().toLowerCase().endsWith("@alumno.khora.cl")
    if (!skipWelcomeEmail && !isVirtualChildEmail) {
      try {
        const emailRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": supabaseKey,
            "Authorization": `Bearer ${supabaseKey}`,
          },
          body: JSON.stringify({
            to: email.trim().toLowerCase(),
            type: "WELCOME",
            params: {
              studentName: name.trim(),
              teacherName: teacherName,
              email: email.trim().toLowerCase(),
              tempPassword: password,
            }
          })
        })
        if (!emailRes.ok) {
          console.error("Error response from welcome email to student:", await emailRes.text())
        }
      } catch (err) {
        console.error("Error calling send-email function for student welcome:", err)
      }
    }

    // 5. Enviar correo de notificación al Profesor (Desactivado a petición del usuario: prefiere solo Push)
    /*
    if (teacherEmail) {
      try {
        const teacherEmailRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${supabaseKey}`,
          },
          body: JSON.stringify({
            to: teacherEmail,
            type: "TEACHER_NEW_STUDENT",
            params: {
              studentName: name.trim(),
              teacherName: teacherName,
              email: email.trim().toLowerCase(),
              phone: phone ? phone.trim() : null
            }
          })
        })
        if (!teacherEmailRes.ok) {
          console.error("Error response from notification email to teacher:", await teacherEmailRes.text())
        }
      } catch (err) {
        console.error("Error calling send-email function for teacher notification:", err)
      }
    }
    */

    // 5.5 Enviar notificación push al Profesor (si no se solicita omitirla)
    if (!skipPush && teacherUserId) {
      try {
        const { data: subs, error: subsErr } = await supabaseAdmin
          .from("PushSubscription")
          .select("*")
          .eq("user_id", teacherUserId)

        if (subsErr) throw subsErr

        if (subs && subs.length > 0) {
          const webpush = await import("https://esm.sh/web-push@3.6.7")
          const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY") || Deno.env.get("VITE_VAPID_PUBLIC_KEY") || "BC3N_V7TcV1Wo-u4IdieY9eJYuHfO-zC3ghLAho4Lj2BsLtQf2lgrQURxmq_I0vNigamO5lRB1C_AG-2jLm1Cm4"
          const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "HTsnrmAK-XWgfOHMO2u2I_t9rbL-4qmaisaF00mcEdI"
          webpush.setVapidDetails(
            "mailto:hola@khora.cl",
            vapidPublicKey,
            vapidPrivateKey
          )

          const payload = JSON.stringify({
            title: "👤 ¡Nueva Alumna Registrada! 🎉",
            body: `${name.trim()} se ha registrado en tu academia.`,
            url: "/dashboard/alumnos"
          })

          console.log(`[Push Notification] Enviando alerta a ${subs.length} dispositivos del profesor ${teacherUserId}`)

          for (const sub of subs) {
            try {
              await webpush.sendNotification({
                endpoint: sub.endpoint,
                keys: {
                  p256dh: sub.p256dh,
                  auth: sub.auth
                }
              }, payload)
            } catch (pushErr: any) {
              console.error(`Error sending push to teacher subscription ${sub.id}:`, pushErr)
              if (pushErr.statusCode === 410 || pushErr.statusCode === 404) {
                await supabaseAdmin.from("PushSubscription").delete().eq("id", sub.id)
              }
            }
          }
        } else {
          console.log("El profesor no tiene suscripciones push activas.")
        }
      } catch (pushErr) {
        console.error("Error al enviar notificación push de bienvenida:", pushErr)
      }
    }



    return new Response(JSON.stringify({ userId: finalUserId }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      status: 200,
    })

  } catch (error: any) {
    console.error("Function error:", error)
    let message = error.message || "Error al procesar el registro del alumno"
    if (message.includes("Missing required fields")) {
      message = "Faltan campos obligatorios para registrar al alumno (nombre, email, contraseña o profesor)."
    } else if (message.includes("already been registered")) {
      message = "Este correo electrónico ya está registrado en la plataforma."
    } else if (message.includes("at least 6 characters")) {
      message = "La contraseña debe tener al menos 6 caracteres."
    }
    return new Response(JSON.stringify({ error: message }), {
      headers: { 
        "Content-Type": "application/json",
        "Access-Control-Allow-Origin": "*"
      },
      status: 400,
    })
  }
})
