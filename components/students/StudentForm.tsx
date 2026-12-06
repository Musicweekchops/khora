"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { useAuth } from "@/lib/context/AuthContext"
import { supabase } from "@/lib/supabase"

interface StudentFormProps {
  mode: "create" | "edit"
  studentId?: string
}

export default function StudentForm({ mode, studentId }: StudentFormProps) {
  const router = useRouter()
  const { profile, session } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState("")
  const [form, setForm] = useState({
    name: "", email: "", phone: "", password: "",
    status: "PROSPECT", lead_source: "", modalidad: "presencial",
    preferred_day: "", preferred_time: "",
    emergency_contact: "", emergency_phone: "",
    billing_contact_name: "", billing_contact_phone: "", billing_contact_email: "",
    payment_frequency: "MONTHLY", payment_day: "5", monthly_fee: "0",
    is_dependent: false,
    child_username: "",
    create_guardian_portal: false,
    guardian_password: "",
    guardian_relationship: "Apoderado",
  })

  useEffect(() => {
    if (mode === "edit" && studentId) loadStudent()
  }, [mode, studentId])

  async function loadStudent() {
    const { data, error } = await supabase
      .from("StudentProfile")
      .select("*, User ( name, email, phone )")
      .eq("id", studentId)
      .maybeSingle()

    if (error || !data) return setError("No se pudo cargar el alumno")

    setForm({
      name: data.User?.name ?? "",
      email: data.User?.email ?? "",
      phone: data.User?.phone ?? "",
      password: "",
      status: data.status ?? "PROSPECT",
      lead_source: data.lead_source ?? "",
      modalidad: data.modalidad ?? "",
      preferred_day: data.preferred_day ?? "",
      preferred_time: data.preferred_time ?? "",
      emergency_contact: data.emergency_contact ?? "",
      emergency_phone: data.emergency_phone ?? "",
      billing_contact_name: data.billing_contact_name ?? data.emergency_contact ?? "",
      billing_contact_phone: data.billing_contact_phone ?? data.emergency_phone ?? "",
      billing_contact_email: data.billing_contact_email ?? "",
      payment_frequency: data.payment_frequency ?? "MONTHLY",
      payment_day: data.payment_day ? String(data.payment_day) : "5",
      monthly_fee: data.monthly_fee ? String(data.monthly_fee) : "0",
      is_dependent: Boolean(data.is_dependent),
      child_username: data.child_username ?? "",
      create_guardian_portal: Boolean(data.guardian_user_id),
      guardian_password: "",
      guardian_relationship: "Apoderado",
    })
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")
    setLoading(true)

    try {
      if (!profile?.teacherProfileId) {
        throw new Error("No tienes perfil de profesor. Cierra sesión y vuelve a entrar.")
      }

      console.log("[StudentForm] Starting submit, mode:", mode, "teacherId:", profile.teacherProfileId)

      if (mode === "create") {
        if (!form.name.trim()) throw new Error("El nombre es obligatorio")
        const cleanUsername = form.child_username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, "")
        let email = form.email.trim().toLowerCase()
        if (!email && form.is_dependent && cleanUsername) {
          email = `${cleanUsername}@alumno.khora.cl`
        }
        if (!email) throw new Error(form.is_dependent ? "Ingresa un correo del alumno o un usuario simple (ej: mateo.garcia)" : "El email es obligatorio")
        if (!form.modalidad) throw new Error("Debes seleccionar la modalidad de clases")
        if (form.create_guardian_portal && (!form.billing_contact_email.trim() || !form.billing_contact_name.trim())) {
          throw new Error("Para crear el Portal de Apoderados debes ingresar nombre y correo del apoderado")
        }

        const initialPassword = form.password.trim() || "student123"

        console.log("[StudentForm] Creating student via Edge Function:", email)

        // Usamos el token ya disponible en el contexto — sin llamar a getSession() para evitar lock contention
        const token = session?.access_token

        const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
        const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-student`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "apikey": anonKey,
            ...(token ? { "Authorization": `Bearer ${token}` } : { "Authorization": `Bearer ${anonKey}` })
          },
          body: JSON.stringify({
            email: email,
            password: initialPassword,
            name: form.name.trim(),
            phone: form.phone.trim() || null,
            teacher_id: profile.teacherProfileId,
            modalidad: form.modalidad,
            skipPush: true,
            skipWelcomeEmail: email.endsWith("@alumno.khora.cl"),
          })
        })

        const edgeData = await res.json()

        if (!res.ok || edgeData?.error) {
          console.error("[StudentForm] Edge Function Error:", edgeData?.error)
          throw new Error(edgeData?.error || "No se pudo crear la cuenta del alumno")
        }

        const newUserId = edgeData.userId
        console.log("[StudentForm] Student created with UID:", newUserId)

        // 1. Actualizar el StudentProfile con el resto de los campos del formulario
        const { data: updatedProfile, error: profileErr } = await supabase
          .from("StudentProfile")
          .update({
            status: form.status,
            modalidad: form.modalidad,
            lead_source: form.lead_source || null,
            preferred_day: form.preferred_day || null,
            preferred_time: form.preferred_time || null,
            emergency_contact: form.billing_contact_name || form.emergency_contact || null,
            emergency_phone: form.billing_contact_phone || form.emergency_phone || null,
            billing_contact_name: form.billing_contact_name || form.emergency_contact || null,
            billing_contact_phone: form.billing_contact_phone || form.emergency_phone || null,
            billing_contact_email: form.billing_contact_email || null,
            payment_frequency: form.payment_frequency,
            payment_day: parseInt(form.payment_day) || 5,
            monthly_fee: parseFloat(form.monthly_fee) || 0,
            is_dependent: form.is_dependent,
            child_username: cleanUsername || null,
          })
          .eq("user_id", newUserId)
          .select()

        if (profileErr) {
          console.error("[StudentForm] Profile update error:", profileErr)
          throw new Error("Alumno creado, pero hubo un error al guardar sus detalles adicionales.")
        }
        
        if (!updatedProfile || updatedProfile.length === 0) {
          console.error("[StudentForm] No rows updated. user_id:", newUserId)
          throw new Error("Alumno creado, pero no se encontró su perfil para actualizar detalles.")
        }

        console.log("[StudentForm] Profile updated successfully:", updatedProfile)

        // 2. Buscar el ID del StudentProfile
        const { data: sp } = await supabase
          .from("StudentProfile")
          .select("id")
          .eq("user_id", newUserId)
          .maybeSingle()

        // 3. Si corresponde, provisionar / vincular la cuenta del Apoderado (GUARDIAN)
        if (sp && form.is_dependent && form.create_guardian_portal && form.billing_contact_email.trim()) {
          const gRes = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/manage-guardian-account`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "apikey": anonKey,
              "Authorization": `Bearer ${token || anonKey}`,
            },
            body: JSON.stringify({
              action: "provision_guardian",
              student_id: sp.id,
              teacher_id: profile.teacherProfileId,
              guardian_email: form.billing_contact_email.trim().toLowerCase(),
              guardian_name: form.billing_contact_name.trim(),
              guardian_phone: form.billing_contact_phone.trim() || null,
              guardian_password: form.guardian_password.trim() || undefined,
              relationship: form.guardian_relationship || "Apoderado",
            }),
          })
          const gData = await gRes.json()
          if (!gRes.ok || gData?.error) {
            console.warn("[StudentForm] Aviso provisionando apoderado:", gData?.error)
          }
        }

        if (sp) {
          const loginDisplay = cleanUsername || email
          router.push(`/dashboard/alumnos/detalles?id=${sp.id}&newStudent=true&email=${encodeURIComponent(loginDisplay)}&password=${encodeURIComponent(initialPassword)}`)
          return
        }


      } else {
        // EDIT mode
        const { data: sp } = await supabase
          .from("StudentProfile")
          .select("user_id, User ( email )")
          .eq("id", studentId)
          .maybeSingle()

        if (!sp) throw new Error("Perfil no encontrado")

        const oldEmail = (sp.User as any)?.email
        const newEmail = form.email.trim().toLowerCase()
        const cleanUsername = form.child_username
          .trim()
          .toLowerCase()
          .replace(/[^a-z0-9._-]/g, "")

        if (newEmail && newEmail !== oldEmail) {
          const { error: emailErr } = await supabase.rpc("update_student_email", {
            p_user_id: sp.user_id,
            p_new_email: newEmail
          })
          if (emailErr) throw new Error(emailErr.message)
        }

        await supabase.from("User").update({
          name: form.name,
          phone: form.phone || null,
        }).eq("id", sp.user_id)

        await supabase
          .from("StudentProfile")
          .update({
            status: form.status,
            lead_source: form.lead_source || null,
            modalidad: form.modalidad,
            preferred_day: form.preferred_day || null,
            preferred_time: form.preferred_time || null,
            emergency_contact: form.billing_contact_name || form.emergency_contact || null,
            emergency_phone: form.billing_contact_phone || form.emergency_phone || null,
            billing_contact_name: form.billing_contact_name || form.emergency_contact || null,
            billing_contact_phone: form.billing_contact_phone || form.emergency_phone || null,
            billing_contact_email: form.billing_contact_email || null,
            payment_frequency: form.payment_frequency,
            payment_day: parseInt(form.payment_day) || 5,
            monthly_fee: parseFloat(form.monthly_fee) || 0,
            is_dependent: form.is_dependent,
            child_username: cleanUsername || null,
          })
          .eq("id", studentId)

        // Si marcó crear/vincular Portal de Apoderados en modo edición
        if (studentId && form.is_dependent && form.create_guardian_portal && form.billing_contact_email.trim() && form.billing_contact_name.trim()) {
          const token = session?.access_token
          const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
          const gRes = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/manage-guardian-account`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "apikey": anonKey,
              "Authorization": `Bearer ${token || anonKey}`,
            },
            body: JSON.stringify({
              action: "provision_guardian",
              student_id: studentId,
              teacher_id: profile.teacherProfileId,
              guardian_email: form.billing_contact_email.trim().toLowerCase(),
              guardian_name: form.billing_contact_name.trim(),
              guardian_phone: form.billing_contact_phone.trim() || null,
              guardian_password: form.guardian_password.trim() || undefined,
              relationship: form.guardian_relationship || "Apoderado",
            }),
          })
          const gData = await gRes.json()
          if (!gRes.ok || gData?.error) {
            throw new Error(gData?.error || "Alumno guardado, pero falló la vinculación del apoderado.")
          }
        }
      }

      router.push("/dashboard/alumnos")
    } catch (err: any) {
      console.error("[StudentForm] Error:", err)
      setError(err.message || "Error al guardar")
    } finally {
      setLoading(false)
    }
  }

  const set = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }))

  return (
    <form onSubmit={handleSubmit} className="space-y-10 pb-20">
      {error && (
        <div className="bg-red-50 text-red-700 p-4 rounded-2xl border border-red-200 text-sm font-bold flex items-center gap-3">
          ⚠️ {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-10">
        {/* Left */}
        <div className="space-y-8">
          <Section title="Identidad del Alumno" accent="bg-violet-500">
            <Field label="Nombre Completo *" icon="👤">
              <input type="text" required value={form.name} onChange={e => set("name", e.target.value)} className="input-field" placeholder="Ej: Rodrigo Tapia" />
            </Field>
            <Field label={form.is_dependent ? "Correo Electrónico del Alumno (opcional si usas usuario simple)" : "Correo Electrónico *"} icon="✉️">
              <input
                type="email"
                required={!form.is_dependent}
                value={form.email}
                onChange={e => set("email", e.target.value)}
                className="input-field"
                placeholder={form.is_dependent ? "Opcional (se genera automático con el usuario)" : "nombre@ejemplo.com"}
              />
            </Field>
            {form.is_dependent && (
              <Field label="Usuario Simple para el Hijo (sin necesidad de correo)" icon="🎮">
                <input
                  type="text"
                  value={form.child_username}
                  onChange={e => set("child_username", e.target.value)}
                  className="input-field"
                  placeholder="Ej: mateo.garcia"
                />
              </Field>
            )}
            <Field label="Teléfono / WhatsApp" icon="📞">
              <input type="tel" value={form.phone} onChange={e => set("phone", e.target.value)} className="input-field" placeholder="+56 9 ..." />
            </Field>
            {mode === "create" && (
              <Field label="Contraseña Inicial" icon="🔒">
                <input type="password" value={form.password} onChange={e => set("password", e.target.value)} className="input-field" placeholder="Dejar vacío = student123" />
              </Field>
            )}
          </Section>

          <Section title="Estado y Origen" accent="bg-amber-400">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Estado" icon="📈">
                <select value={form.status} onChange={e => set("status", e.target.value)} className="input-field">
                  <option value="PROSPECT">Prospecto</option>
                  <option value="TRIAL">Clase de Prueba</option>
                  <option value="ACTIVE">Activo</option>
                  <option value="PAUSED">Pausado</option>
                  <option value="INACTIVE">Inactivo</option>
                </select>
              </Field>
              <Field label="Fuente" icon="🔗">
                <select value={form.lead_source} onChange={e => set("lead_source", e.target.value)} className="input-field">
                  <option value="">Seleccionar…</option>
                  <option value="KHORA_AGENT">Khora Agente (WhatsApp IA)</option>
                  <option value="GIFTCARD">🎁 Gift Card</option>
                  <option value="GIFTCARD">Gift Card</option>
                  <option value="INSTAGRAM">Instagram</option>
                  <option value="FACEBOOK">Facebook</option>
                  <option value="GOOGLE">Google</option>
                  <option value="REFERRAL">Referido</option>
                  <option value="WEBSITE">Web</option>
                  <option value="OTHER">Otro</option>
                </select>
              </Field>
            </div>
          </Section>

          <Section title="Facturación (Automatización de Cobros)" accent="bg-emerald-500">
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Field label="Frecuencia" icon="💳">
                  <select value={form.payment_frequency} onChange={e => set("payment_frequency", e.target.value)} className="input-field">
                    <option value="MONTHLY">Mensual</option>
                    <option value="WEEKLY">Semanal</option>
                    <option value="PER_CLASS">Por Clase</option>
                  </select>
                </Field>
                <Field label="Día de Cobro" icon="📆">
                  <input type="number" min="1" max="31" value={form.payment_day} onChange={e => set("payment_day", e.target.value)} className="input-field" placeholder="Ej: 5" />
                </Field>
              </div>
              <div>
                <Field label="Monto a Cobrar ($ CLP)" icon="💰">
                  <input type="number" min="0" value={form.monthly_fee} onChange={e => set("monthly_fee", e.target.value)} className="input-field font-black text-emerald-600 text-lg" placeholder="Ej: 80000" />
                </Field>
              </div>
              <p className="text-[10px] text-neutral-400 font-bold uppercase tracking-wide px-1">
                La cobranza automática inicia pausada (desactivada) por defecto. Podrás activarla desde la ficha del alumno.
              </p>
            </div>
          </Section>
        </div>

        {/* Right */}
        <div className="space-y-8">
          <Section title="Preferencias" accent="bg-emerald-500">
            <Field label="Modalidad" icon="🎓">
              <div className="grid grid-cols-2 gap-3 p-1.5 bg-neutral-100 rounded-2xl">
                {(["online", "presencial"] as const).map(mod => (
                  <button
                    key={mod}
                    type="button"
                    onClick={() => set("modalidad", mod)}
                    className={`py-3 rounded-xl text-xs font-black uppercase tracking-widest transition-all ${
                      form.modalidad === mod ? "bg-white text-violet-600 shadow-sm" : "text-neutral-400"
                    }`}
                  >
                    {mod === "online" ? "📹 Virtual" : "🏠 Presencial"}
                  </button>
                ))}
              </div>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Día Preferido" icon="🗓️">
                <select value={form.preferred_day} onChange={e => set("preferred_day", e.target.value)} className="input-field">
                  <option value="">Cualquiera</option>
                  {["Lunes","Martes","Miércoles","Jueves","Viernes","Sábado"].map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Hora" icon="⏰">
                <input type="time" value={form.preferred_time} onChange={e => set("preferred_time", e.target.value)} className="input-field" />
              </Field>
            </div>
          </Section>

          <div className="bg-neutral-50 rounded-3xl p-8 border border-neutral-100 space-y-5">
            <div>
              <h3 className="text-lg font-black text-neutral-900">👨‍👩‍👧 Apoderado y Cuenta Asociada (Hijo / Menor)</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Si un adulto paga por este alumno, activa la cuenta dependiente para que el hijo practique sin ver pagos ni precios, y el apoderado gestione todo.
              </p>
            </div>

            <label className="flex items-start gap-3 p-4 rounded-2xl bg-white border border-violet-200/80 cursor-pointer">
              <input
                type="checkbox"
                checked={form.is_dependent}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    is_dependent: e.target.checked,
                    create_guardian_portal: e.target.checked ? prev.create_guardian_portal : false,
                  }))
                }
                className="mt-1 w-4 h-4 accent-violet-600 rounded"
              />
              <div>
                <span className="text-sm font-black text-neutral-900 block">
                  Cuenta asociada de Hijo / Menor (sin vista de pagos)
                </span>
                <span className="text-[11px] text-neutral-500 block mt-0.5">
                  Oculta mensualidades, precios, datos bancarios y tienda en la cuenta del alumno. Todos los correos y cobros van al apoderado.
                </span>
              </div>
            </label>

            <Field label="Nombre Apoderado / Responsable" icon="👤">
              <input type="text" value={form.billing_contact_name} onChange={e => set("billing_contact_name", e.target.value)} className="input-field" placeholder="Ej: Roberto (Papá)" />
            </Field>
            <Field label="WhatsApp / Teléfono Apoderado" icon="📞">
              <input type="tel" value={form.billing_contact_phone} onChange={e => set("billing_contact_phone", e.target.value)} className="input-field" placeholder="+56 9 ..." />
            </Field>
            <Field label="Correo Apoderado" icon="✉️">
              <input type="email" value={form.billing_contact_email} onChange={e => set("billing_contact_email", e.target.value)} className="input-field" placeholder="apoderado@correo.cl" />
            </Field>

            {form.is_dependent && (
              <div className="pt-2 border-t border-neutral-200/70 space-y-4">
                <label className="flex items-start gap-3 p-4 rounded-2xl bg-violet-50/70 border border-violet-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.create_guardian_portal}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, create_guardian_portal: e.target.checked }))
                    }
                    className="mt-1 w-4 h-4 accent-violet-600 rounded"
                  />
                  <div>
                    <span className="text-sm font-black text-violet-950 block">
                      Activar Portal de Apoderados para este adulto
                    </span>
                    <span className="text-[11px] text-violet-800/80 block mt-0.5">
                      Crea (o vincula si ya tiene otro hijo) su acceso propio a Khora para ver pagos, asistencia y cambiar la clave de su hijo.
                    </span>
                  </div>
                </label>

                {form.create_guardian_portal && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <Field label="Parentesco" icon="🤝">
                      <select
                        value={form.guardian_relationship}
                        onChange={(e) => set("guardian_relationship", e.target.value)}
                        className="input-field"
                      >
                        <option value="Apoderado">Apoderado</option>
                        <option value="Papá">Papá</option>
                        <option value="Mamá">Mamá</option>
                        <option value="Tutor">Tutor</option>
                      </select>
                    </Field>
                    <Field label="Clave Portal Apoderado (si es nuevo)" icon="🔑">
                      <input
                        type="text"
                        value={form.guardian_password}
                        onChange={(e) => set("guardian_password", e.target.value)}
                        className="input-field"
                        placeholder="Vacío = apoderado123"
                      />
                    </Field>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="sticky bottom-8 z-50 flex justify-end items-center gap-4 bg-white/50 backdrop-blur-xl p-4 rounded-3xl border border-white/20 shadow-2xl">
        <button type="button" onClick={() => router.back()} className="px-8 py-3 bg-neutral-100 text-neutral-600 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-neutral-200 transition-all">
          Descartar
        </button>
        <button type="submit" disabled={loading} className="px-10 py-3 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-600 transition-all shadow-xl disabled:opacity-50 flex items-center gap-3">
          {loading ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : "✓"}
          <span>{mode === "create" ? "Crear Alumno" : "Guardar Cambios"}</span>
        </button>
      </div>
    </form>
  )
}

function Section({ title, accent, children }: { title: string; accent: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xl font-black text-neutral-900 mb-6 flex items-center gap-3">
        <span className={`w-2 h-6 ${accent} rounded-full`} />
        {title}
      </h3>
      <div className="space-y-4">{children}</div>
    </div>
  )
}

function Field({ label, icon, children }: { label: string; icon: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest flex items-center gap-2 px-1">
        <span>{icon}</span> {label}
      </label>
      {children}
      <style jsx global>{`
        .input-field {
          width: 100%;
          padding: 0.75rem 1.25rem;
          border: 1px solid #e5e7eb;
          background: white;
          border-radius: 1rem;
          outline: none;
          font-weight: 700;
          font-size: 0.875rem;
          color: #171717;
          transition: all 0.2s;
        }
        .input-field:focus {
          border-color: #8b5cf6;
          box-shadow: 0 0 0 3px rgba(139, 92, 246, 0.1);
        }
        .input-field:disabled {
          opacity: 0.5;
        }
      `}</style>
    </div>
  )
}
