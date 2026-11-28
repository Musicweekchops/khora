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
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? ""
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
    const supabaseAdmin = createClient(supabaseUrl, supabaseKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })

    // Verificar autenticación del llamante
    const authHeader = req.headers.get("Authorization") || ""
    const jwt = authHeader.replace(/^Bearer\s+/i, "").trim()
    if (!jwt) {
      return new Response(JSON.stringify({ error: "No autorizado" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    const { data: callerAuth, error: callerErr } = await supabaseAdmin.auth.getUser(jwt)
    if (callerErr || !callerAuth?.user) {
      return new Response(JSON.stringify({ error: "Sesión inválida" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }
    const callerId = callerAuth.user.id

    const body = await req.json()
    const action = String(body.action || "")

    // =========================================================================
    // ACCIÓN 1: PROVISIONAR O VINCULAR CUENTA DE APODERADO A UN ALUMNO (HIJO)
    // =========================================================================
    if (action === "provision_guardian") {
      const {
        student_id,
        teacher_id,
        guardian_email,
        guardian_name,
        guardian_phone,
        guardian_password,
        relationship = "Apoderado",
        send_welcome_email = true,
      } = body

      if (!student_id || !teacher_id || !guardian_email || !guardian_name) {
        return new Response(
          JSON.stringify({ error: "Faltan datos obligatorios del apoderado o alumno." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        )
      }

      // Verificar que el llamante sea dueño del TeacherProfile o admin
      const [{ data: teacherRow }, { data: callerUserRow }] = await Promise.all([
        supabaseAdmin
          .from("TeacherProfile")
          .select("id, user_id, User(name)")
          .eq("id", teacher_id)
          .maybeSingle(),
        supabaseAdmin.from("User").select("is_admin").eq("id", callerId).maybeSingle(),
      ])

      const isAuthorizedTeacher =
        teacherRow?.user_id === callerId || Boolean(callerUserRow?.is_admin)

      if (!isAuthorizedTeacher) {
        return new Response(JSON.stringify({ error: "No tienes permiso sobre este profesor." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        })
      }

      const cleanEmail = String(guardian_email).trim().toLowerCase()
      const cleanName = String(guardian_name).trim()
      const cleanPhone = guardian_phone ? String(guardian_phone).trim() : null
      const tempPassword =
        guardian_password && String(guardian_password).trim().length >= 6
          ? String(guardian_password).trim()
          : "apoderado123"

      let guardianUserId: string | null = null
      let isNewGuardian = false

      // Buscar si ya existe usuario con ese correo
      const { data: existingUser } = await supabaseAdmin
        .from("User")
        .select("id, role, name, phone")
        .ilike("email", cleanEmail)
        .maybeSingle()

      if (existingUser?.id) {
        guardianUserId = existingUser.id
        // Actualizar teléfono si estaba vacío, pero NUNCA pisar rol de TEACHER o ACADEMY
        if (cleanPhone && !existingUser.phone) {
          await supabaseAdmin.from("User").update({ phone: cleanPhone }).eq("id", guardianUserId)
        }
      } else {
        // Crear cuenta Auth + public.User con rol GUARDIAN
        const { data: createdAuth, error: createAuthErr } =
          await supabaseAdmin.auth.admin.createUser({
            email: cleanEmail,
            password: tempPassword,
            email_confirm: true,
            user_metadata: {
              name: cleanName,
              role: "GUARDIAN",
            },
          })

        if (createAuthErr) {
          const alreadyExists =
            createAuthErr.message?.toLowerCase().includes("already been registered") ||
            (createAuthErr as any).code === "email_exists"

          if (alreadyExists) {
            const { data: authList } = await supabaseAdmin.auth.admin.listUsers()
            const matched = authList?.users?.find(
              (u: any) => u.email?.toLowerCase() === cleanEmail
            )
            if (!matched) {
              throw new Error("El correo del apoderado ya existe pero no pudo resolverse.")
            }
            guardianUserId = matched.id
            await supabaseAdmin.from("User").upsert({
              id: guardianUserId,
              email: cleanEmail,
              name: cleanName,
              phone: cleanPhone,
              role: "GUARDIAN",
              completed_onboarding: true,
            })
          } else {
            throw createAuthErr
          }
        } else if (createdAuth?.user) {
          guardianUserId = createdAuth.user.id
          isNewGuardian = true
          await supabaseAdmin.from("User").upsert({
            id: guardianUserId,
            email: cleanEmail,
            name: cleanName,
            phone: cleanPhone,
            role: "GUARDIAN",
            completed_onboarding: true,
          })
        }
      }

      if (!guardianUserId) {
        throw new Error("No se pudo obtener el ID del apoderado.")
      }

      // Crear vínculo en GuardianStudentLink
      const { error: linkErr } = await supabaseAdmin
        .from("GuardianStudentLink")
        .upsert(
          {
            guardian_user_id: guardianUserId,
            student_id,
            teacher_id,
            relationship: relationship || "Apoderado",
          },
          { onConflict: "guardian_user_id,student_id" }
        )

      if (linkErr) throw linkErr

      // Actualizar StudentProfile
      await supabaseAdmin
        .from("StudentProfile")
        .update({
          is_dependent: true,
          guardian_user_id: guardianUserId,
          billing_contact_name: cleanName,
          billing_contact_email: cleanEmail,
          billing_contact_phone: cleanPhone,
        })
        .eq("id", student_id)

      // Enviar correo de bienvenida al nuevo apoderado si corresponde
      if (isNewGuardian && send_welcome_email) {
        const { data: studentRow } = await supabaseAdmin
          .from("StudentProfile")
          .select("User(name)")
          .eq("id", student_id)
          .maybeSingle()

        const sUser: any = Array.isArray(studentRow?.User) ? studentRow?.User[0] : studentRow?.User
        const childName = sUser?.name || "tu hijo/a"
        const tUser: any = Array.isArray(teacherRow?.User) ? teacherRow?.User[0] : teacherRow?.User
        const teacherName = tUser?.name || "tu profesor"

        await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseKey,
            Authorization: `Bearer ${supabaseKey}`,
          },
          body: JSON.stringify({
            to: cleanEmail,
            subject: `👨‍👩‍👧 Tu acceso de Apoderado en Khora · Clases de ${childName}`,
            customHtml: `
              <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 520px; margin: 0 auto; padding: 28px; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 20px; color: #171717;">
                <div style="display:inline-block; padding: 6px 12px; border-radius: 999px; background: #f5f3ff; color: #6d28d9; font-size: 11px; font-weight: 800; text-transform: uppercase; margin-bottom: 14px;">Portal de Apoderados · Khora</div>
                <h2 style="margin: 0 0 10px 0; font-size: 20px; color: #0f172a;">¡Hola ${cleanName.split(" ")[0]}!</h2>
                <p style="font-size: 14px; color: #475569; line-height: 1.6; margin: 0 0 16px 0;">
                  <strong>${teacherName}</strong> creó tu cuenta de Apoderado en Khora asociada a las clases de <strong>${childName}</strong>. Desde tu portal podrás ver mensualidades, comprobantes, asistencia y gestionar el acceso de tu hijo/a (quien en su cuenta solo verá sus clases, tareas y videos, sin información de pagos).
                </p>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px; padding: 16px; font-size: 13px; color: #334155; margin-bottom: 20px;">
                  <strong>Tus datos de acceso:</strong><br/>
                  • Web: <a href="https://khora.cl/login" style="color: #7c3aed;">https://khora.cl/login</a><br/>
                  • Correo: <strong>${cleanEmail}</strong><br/>
                  • Contraseña temporal: <strong>${tempPassword}</strong>
                </div>
                <a href="https://khora.cl/login" style="display:inline-block; background:#7c3aed; color:#ffffff !important; text-decoration:none; font-weight:700; font-size:13px; padding:12px 22px; border-radius:12px;">
                  Entrar al Portal de Apoderados
                </a>
              </div>
            `,
          }),
        }).catch((e) => console.warn("[manage-guardian] Error enviando correo bienvenida:", e))
      }

      return new Response(
        JSON.stringify({
          success: true,
          guardianUserId,
          guardianEmail: cleanEmail,
          isNewGuardian,
          tempPassword: isNewGuardian ? tempPassword : null,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    // =========================================================================
    // ACCIÓN 2: RESTABLECER CONTRASEÑA DEL HIJO DESDE EL PORTAL DE APODERADOS
    // =========================================================================
    if (action === "reset_child_password") {
      const { student_id, new_password } = body
      if (!student_id || !new_password || String(new_password).trim().length < 6) {
        return new Response(
          JSON.stringify({ error: "La nueva contraseña debe tener al menos 6 caracteres." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        )
      }

      // Verificar vínculo Guardian -> Student
      const { data: linkRow } = await supabaseAdmin
        .from("GuardianStudentLink")
        .select("id")
        .eq("guardian_user_id", callerId)
        .eq("student_id", student_id)
        .maybeSingle()

      if (!linkRow) {
        return new Response(
          JSON.stringify({ error: "No estás vinculado como apoderado de este alumno." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        )
      }

      const { data: studentRow } = await supabaseAdmin
        .from("StudentProfile")
        .select("user_id")
        .eq("id", student_id)
        .maybeSingle()

      if (!studentRow?.user_id) {
        return new Response(JSON.stringify({ error: "Alumno no encontrado." }), {
          status: 404,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        })
      }

      const { error: updErr } = await supabaseAdmin.auth.admin.updateUserById(
        studentRow.user_id,
        { password: String(new_password).trim() }
      )
      if (updErr) throw updErr

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    return new Response(JSON.stringify({ error: `Acción no soportada: ${action}` }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  } catch (err: any) {
    console.error("[manage-guardian-account] Error:", err)
    return new Response(JSON.stringify({ error: err?.message || "Error interno" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    })
  }
})
