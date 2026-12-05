import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

function slugifyUsername(raw: string): string {
  const base = String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 24)
  return base || "alumno"
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const body = await req.json()
    const {
      email,
      password,
      name,
      phone,
      teacher_id,
      academy_id,
      modalidad,
      skipPush,
      skipWelcomeEmail,
      is_guardian_registration = false,
      child_name = "",
      child_username = "",
      source = "",
      initial_status = "",
    } = body

    if (!email || !password || !name || !teacher_id) {
      throw new Error("Missing required fields")
    }
    if (is_guardian_registration && !String(child_name || "").trim()) {
      throw new Error("Debes ingresar el nombre completo de tu hijo/a.")
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    const cleanEmail = String(email).trim().toLowerCase()
    const cleanName = String(name).trim()
    const cleanPhone = phone ? String(phone).trim() : null
    const phoneDigits = String(cleanPhone || "").replace(/\D/g, "")

    // 0. Detectar atribución automática "KHORA_AGENT" (por URL ?src=khora_agent o coincidencia en WhatsAppLead)
    let isKhoraAgent = String(source || "").toLowerCase() === "khora_agent"
    let matchedLeadId: string | null = null

    if (phoneDigits.length >= 8) {
      const last8 = phoneDigits.slice(-8)
      const { data: waLead } = await supabaseAdmin
        .from("WhatsAppLead")
        .select("id")
        .eq("teacher_id", teacher_id)
        .ilike("phone", `%${last8}`)
        .limit(1)
        .maybeSingle()

      if (waLead?.id) {
        isKhoraAgent = true
        matchedLeadId = waLead.id
      }
    }

    // Obtener detalles del profesor
    let teacherName = ""
    let teacherUserId = ""
    try {
      const { data: teacherData } = await supabaseAdmin
        .from("TeacherProfile")
        .select("user_id, User ( name, email )")
        .eq("id", teacher_id)
        .maybeSingle()
      if (teacherData) {
        teacherUserId = teacherData.user_id || ""
        const u: any = Array.isArray(teacherData.User) ? teacherData.User[0] : teacherData.User
        if (u) teacherName = u.name || ""
      }
    } catch (err) {
      console.error("Error fetching teacher details:", err)
    }

    // Helper reutilizable para crear o reutilizar un usuario en Auth + public.User
    async function ensureAuthAndPublicUser(params: {
      targetEmail: string
      targetPassword: string
      targetName: string
      targetRole: "STUDENT" | "GUARDIAN"
      targetPhone: string | null
    }): Promise<string> {
      let uid: string | null = null
      const { data: preUser } = await supabaseAdmin
        .from("User")
        .select("id, role")
        .ilike("email", params.targetEmail)
        .maybeSingle()

      const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
        ...(preUser?.id ? { id: preUser.id } : {}),
        email: params.targetEmail,
        password: params.targetPassword,
        email_confirm: true,
        user_metadata: {
          name: params.targetName,
          role: params.targetRole,
          teacher_id,
          academy_id: academy_id || null,
          modalidad: modalidad || "online",
        },
      })

      if (createErr) {
        const isAlready =
          createErr.message?.toLowerCase().includes("already been registered") ||
          (createErr as any).code === "email_exists"
        if (!isAlready) {
          if (createErr.message?.toLowerCase().includes("at least 6 characters")) {
            throw new Error("La contraseña debe tener al menos 6 caracteres.")
          }
          throw createErr
        }
        if (preUser?.id) {
          uid = preUser.id
        } else {
          const { data: authList } = await supabaseAdmin.auth.admin.listUsers()
          const matched = authList?.users?.find((u: any) => u.email?.toLowerCase() === params.targetEmail)
          if (!matched) throw new Error("Este correo electrónico ya está registrado con otra cuenta.")
          uid = matched.id
        }
        if (params.targetPassword && params.targetPassword.length >= 6) {
          await supabaseAdmin.auth.admin.updateUserById(uid, { password: params.targetPassword }).catch(() => {})
        }
      } else {
        uid = created?.user?.id || null
      }

      if (!uid) throw new Error("No se pudo obtener el identificador del usuario.")

      await supabaseAdmin.from("User").upsert({
        id: uid,
        email: params.targetEmail,
        name: params.targetName,
        role: preUser?.role === "TEACHER" || preUser?.role === "ACADEMY" ? preUser.role : params.targetRole,
        ...(params.targetPhone ? { phone: params.targetPhone } : {}),
      })

      return uid
    }

    // Estado inicial: si viene por Khora Agente (o se indicó explícitamente TRIAL), entra directo como Clase de prueba (TRIAL)
    const targetStatus =
      initial_status === "TRIAL" || initial_status === "ACTIVE" || initial_status === "PROSPECT"
        ? initial_status
        : isKhoraAgent
          ? "TRIAL"
          : undefined

    // =========================================================================
    // FLUJO A: APODERADO INSCRIBIENDO A SU HIJO/A (cuentas separadas y vinculadas)
    // =========================================================================
    if (is_guardian_registration) {
      const cleanChildName = String(child_name).trim()
      const guardianUserId = await ensureAuthAndPublicUser({
        targetEmail: cleanEmail,
        targetPassword: String(password).trim(),
        targetName: cleanName,
        targetRole: "GUARDIAN",
        targetPhone: cleanPhone,
      })

      // Generar child_username único y limpio
      const baseUser = slugifyUsername(child_username || cleanChildName)
      let finalChildUsername = baseUser
      for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = attempt === 0 ? baseUser : `${baseUser}${Math.floor(10 + Math.random() * 89)}`
        const { data: taken } = await supabaseAdmin
          .from("StudentProfile")
          .select("id")
          .ilike("child_username", candidate)
          .maybeSingle()
        if (!taken) {
          finalChildUsername = candidate
          break
        }
      }

      const virtualChildEmail = `${finalChildUsername}@alumno.khora.cl`
      const childUserId = await ensureAuthAndPublicUser({
        targetEmail: virtualChildEmail,
        targetPassword: String(password).trim(),
        targetName: cleanChildName,
        targetRole: "STUDENT",
        targetPhone: null,
      })

      const { data: spRow, error: spErr } = await supabaseAdmin
        .from("StudentProfile")
        .upsert(
          {
            user_id: childUserId,
            teacher_id,
            academy_id: academy_id || null,
            modalidad: modalidad || "presencial",
            is_dependent: true,
            child_username: finalChildUsername,
            guardian_user_id: guardianUserId,
            billing_contact_name: cleanName,
            billing_contact_email: cleanEmail,
            billing_contact_phone: cleanPhone,
            ...(isKhoraAgent ? { lead_source: "KHORA_AGENT" } : {}),
            ...(targetStatus ? { status: targetStatus } : {}),
          },
          { onConflict: "user_id" }
        )
        .select("id")
        .single()

      if (spErr || !spRow?.id) {
        throw new Error(spErr?.message || "No se pudo crear la ficha del alumno.")
      }

      await supabaseAdmin.from("GuardianStudentLink").upsert(
        {
          guardian_user_id: guardianUserId,
          student_id: spRow.id,
          teacher_id,
          relationship: "Apoderado",
        },
        { onConflict: "guardian_user_id,student_id" }
      )

      // Actualizar CRM WhatsAppLead si corresponde
      if (matchedLeadId || isKhoraAgent) {
        const leadPatch = {
          name: cleanName,
          student_name: cleanChildName,
          profile_type: "APODERADO",
          status: "CONVERTED",
          wa_label: "Clase de prueba",
          updated_at: new Date().toISOString(),
        }
        if (matchedLeadId) {
          await supabaseAdmin.from("WhatsAppLead").update(leadPatch).eq("id", matchedLeadId)
        } else if (phoneDigits.length >= 8) {
          await supabaseAdmin.from("WhatsAppLead").upsert(
            { teacher_id, phone: phoneDigits, temperature: "CALIENTE", ...leadPatch },
            { onConflict: "teacher_id,phone" }
          )
        }
      }

      // Correo de bienvenida al Apoderado (con su usuario y el usuario de su hijo)
      if (!skipWelcomeEmail) {
        await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
          },
          body: JSON.stringify({
            to: cleanEmail,
            subject: `👨‍👩‍👧 Cuenta creada en Khora · Clases de ${cleanChildName}`,
            customHtml: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 20px; color: #171717;">
                <div style="display:inline-block; padding: 6px 12px; border-radius: 999px; background: #f5f3ff; color: #6d28d9; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-bottom: 14px;">Portal de Apoderados · Khora</div>
                <h2 style="margin: 0 0 10px 0; font-size: 20px; color: #0f172a;">¡Hola ${cleanName.split(" ")[0]}!</h2>
                <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 16px 0;">
                  Quedó lista tu cuenta de Apoderado con <strong>${teacherName || "tu profesor"}</strong> y la cuenta de alumno asociada para <strong>${cleanChildName}</strong>.
                </p>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; font-size: 13px; color: #334155; margin-bottom: 20px;">
                  <strong>Tu acceso (Apoderado — clases y pagos):</strong><br/>
                  • Correo: <strong>${cleanEmail}</strong><br/><br/>
                  <strong>Acceso para ${cleanChildName} (solo tareas y videos):</strong><br/>
                  • Usuario: <strong>${finalChildUsername}</strong> (misma contraseña inicial)
                </div>
                <a href="https://khora.cl/login" style="display:inline-block; background:#7c3aed; color:#ffffff !important; text-decoration:none; font-weight:700; font-size:13px; padding:12px 22px; border-radius:12px;">
                  Entrar a Khora
                </a>
              </div>
            `,
          }),
        }).catch((e) => console.warn("Error enviando bienvenida apoderado:", e))
      }

      // Push confiable al Profesor vía notify-teacher-push
      if (!skipPush && teacherUserId) {
        const tagAgente = isKhoraAgent ? " · vía Khora Agente 🤖" : ""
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
              teacherUserId,
              studentName: cleanChildName,
              date: new Date().toISOString().slice(0, 10),
              time: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }),
              title: `👨‍👩‍👧 Nuevo Apoderado + Alumno${tagAgente}`,
              message: `${cleanName} inscribió a ${cleanChildName} en Khora.`,
              url: "/dashboard/alumnos",
            },
          }),
        }).catch((e) => console.warn("Error notify-teacher-push:", e))
      }

      return new Response(
        JSON.stringify({
          userId: guardianUserId,
          studentUserId: childUserId,
          studentProfileId: spRow.id,
          childUsername: finalChildUsername,
          isGuardian: true,
          leadSource: isKhoraAgent ? "KHORA_AGENT" : null,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
      )
    }

    // =========================================================================
    // FLUJO B: ALUMNO DIRECTO (ADULTO O CREACIÓN DESDE PANEL DEL PROFESOR)
    // =========================================================================
    const finalUserId = await ensureAuthAndPublicUser({
      targetEmail: cleanEmail,
      targetPassword: String(password).trim(),
      targetName: cleanName,
      targetRole: "STUDENT",
      targetPhone: cleanPhone,
    })

    const { data: existingSpRow } = await supabaseAdmin
      .from("StudentProfile")
      .select("lead_source, status")
      .eq("user_id", finalUserId)
      .maybeSingle()

    const wasInNewsletter =
      existingSpRow?.lead_source === "NEWSLETTER_ONLY" || existingSpRow?.lead_source === "NEWSLETTER"

    const resolvedLeadSource = isKhoraAgent
      ? "KHORA_AGENT"
      : wasInNewsletter
        ? "NEWSLETTER"
        : existingSpRow?.lead_source || undefined

    const shouldSetTrial =
      targetStatus === "TRIAL" && (!existingSpRow?.status || existingSpRow.status === "PROSPECT")

    const { error: spErr } = await supabaseAdmin.from("StudentProfile").upsert(
      {
        user_id: finalUserId,
        teacher_id,
        academy_id: academy_id || null,
        modalidad: modalidad || "online",
        ...(resolvedLeadSource ? { lead_source: resolvedLeadSource } : {}),
        ...(shouldSetTrial ? { status: "TRIAL" } : targetStatus && !existingSpRow?.status ? { status: targetStatus } : {}),
      },
      { onConflict: "user_id" }
    )
    if (spErr) console.warn("Aviso actualizando StudentProfile:", spErr)

    if (matchedLeadId || (isKhoraAgent && phoneDigits.length >= 8)) {
      const leadPatch = {
        name: cleanName,
        profile_type: "ADULTO",
        status: "CONVERTED",
        wa_label: "Clase de prueba",
        updated_at: new Date().toISOString(),
      }
      if (matchedLeadId) {
        await supabaseAdmin.from("WhatsAppLead").update(leadPatch).eq("id", matchedLeadId)
      } else {
        await supabaseAdmin.from("WhatsAppLead").upsert(
          { teacher_id, phone: phoneDigits, temperature: "CALIENTE", ...leadPatch },
          { onConflict: "teacher_id,phone" }
        )
      }
    }

    const isVirtualChildEmail = cleanEmail.endsWith("@alumno.khora.cl")
    if (!skipWelcomeEmail && !isVirtualChildEmail) {
      await fetch(`${supabaseUrl}/functions/v1/send-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
        },
        body: JSON.stringify({
          to: cleanEmail,
          type: "WELCOME",
          params: {
            studentName: cleanName,
            teacherName,
            email: cleanEmail,
            tempPassword: password,
          },
        }),
      }).catch((err) => console.error("Error calling send-email welcome:", err))
    }

    if (!skipPush && teacherUserId) {
      const tagAgente = isKhoraAgent ? " · vía Khora Agente 🤖" : ""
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
            teacherUserId,
            studentName: cleanName,
            date: new Date().toISOString().slice(0, 10),
            time: new Date().toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false }),
            title: `👤 Nuevo Alumno Registrado${tagAgente}`,
            message: `${cleanName} creó su cuenta en Khora (${cleanEmail}).`,
            url: "/dashboard/alumnos",
          },
        }),
      }).catch((e) => console.warn("Error notify-teacher-push:", e))
    }

    return new Response(
      JSON.stringify({
        userId: finalUserId,
        isGuardian: false,
        leadSource: resolvedLeadSource || null,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" }, status: 200 }
    )
  } catch (error: any) {
    console.error("Function error:", error)
    let message = error.message || "Error al procesar el registro"
    if (message.includes("Missing required fields")) {
      message = "Faltan campos obligatorios para registrar la cuenta."
    } else if (message.includes("already been registered")) {
      message = "Este correo electrónico ya está registrado en la plataforma."
    } else if (message.includes("at least 6 characters")) {
      message = "La contraseña debe tener al menos 6 caracteres."
    }
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    })
  }
})
