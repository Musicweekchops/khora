"use client"

import { useState, useEffect } from "react"
import { useAuth } from "@/lib/context/AuthContext"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { 
  User, 
  Lock, 
  Mail, 
  Phone, 
  ShieldCheck, 
  Save,
  Eye,
  EyeOff,
  CreditCard,
  Bell,
  BellOff
} from "lucide-react"

const VAPID_PUBLIC_KEY = "BC3N_V7TcV1Wo-u4IdieY9eJYuHfO-zC3ghLAho4Lj2BsLtQf2lgrQURxmq_I0vNigamO5lRB1C_AG-2jLm1Cm4"

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  const outputArray = new Uint8Array(rawData.length)
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i)
  }
  return outputArray
}

export default function AjustesPage() {
  const { profile, signOut } = useAuth()
  const [loading, setLoading] = useState(false)
  const [showPass, setShowPass] = useState(false)

  // Push notification state
  const [pushPermission, setPushPermission] = useState<NotificationPermission | "unsupported">("default")
  const [hasPushSub, setHasPushSub] = useState(false)
  const [isCurrentDeviceSubscribed, setIsCurrentDeviceSubscribed] = useState(false)
  const [loadingPush, setLoadingPush] = useState(false)
  const [testingPush, setTestingPush] = useState(false)

  useEffect(() => {
    if ("Notification" in window) {
      setPushPermission(Notification.permission)
    } else {
      setPushPermission("unsupported")
    }
    checkPushSubscription()
  }, [profile])

  async function checkPushSubscription() {
    if (!profile) return
    let currentSubscribed = false
    try {
      if ("serviceWorker" in navigator && "PushManager" in window) {
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.getSubscription()
        if (sub) {
          currentSubscribed = true
        }
      }
    } catch {}

    const { data } = await supabase
      .from("PushSubscription")
      .select("id")
      .eq("user_id", profile.id)
    
    setHasPushSub(!!(data && data.length > 0))
    setIsCurrentDeviceSubscribed(currentSubscribed)
  }

  async function handleActivatePush() {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      toast.error("Tu dispositivo no soporta notificaciones push")
      return
    }
    setLoadingPush(true)
    try {
      const permission = await Notification.requestPermission()
      setPushPermission(permission)
      if (permission !== "granted") {
        toast.error("Permiso de notificaciones denegado. Actívalas desde la configuración de tu dispositivo.")
        return
      }
      const registration = await navigator.serviceWorker.register("/sw.js")
      await navigator.serviceWorker.ready
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
      })
      const subJson = subscription.toJSON()
      if (subJson.endpoint && subJson.keys?.p256dh && subJson.keys?.auth) {
        const { data: existing } = await supabase
          .from("PushSubscription")
          .select("id")
          .eq("user_id", profile!.id)
          .eq("endpoint", subJson.endpoint)
          .maybeSingle()

        if (!existing) {
          const { error } = await supabase.from("PushSubscription").insert({
            user_id: profile!.id,
            endpoint: subJson.endpoint,
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth
          })
          if (error) {
            throw error
          }
        }
      }
      localStorage.setItem("khora-push-dismissed", "true")
      setHasPushSub(true)
      setIsCurrentDeviceSubscribed(true)
      toast.success("🔔 ¡Notificaciones activadas en este dispositivo!")
    } catch (err: any) {
      toast.error("Error al activar notificaciones: " + err.message)
    } finally {
      setLoadingPush(false)
    }
  }

  async function handleTestPush() {
    if (!profile) return
    setTestingPush(true)
    try {
      const res = await supabase.functions.invoke("notify-teacher-push", {
        body: {
          type: "TEST",
          customParams: {
            teacherUserId: profile.id,
            date: new Date().toISOString().split("T")[0],
            time: "12:00"
          }
        }
      })
      if (res.error) throw new Error(res.error.message)
      toast.success("🔔 Alerta de prueba enviada. Deberías verla en tu pantalla.")
    } catch (err: any) {
      toast.error("Error al enviar prueba: " + err.message)
    } finally {
      setTestingPush(false)
    }
  }

  async function handleDeactivatePush() {
    if (!profile) return
    setLoadingPush(true)
    try {
      if ("serviceWorker" in navigator && "PushManager" in window) {
        const reg = await navigator.serviceWorker.ready
        const sub = await reg.pushManager.getSubscription()
        if (sub) {
          await sub.unsubscribe()
        }
      }
      await supabase.from("PushSubscription").delete().eq("user_id", profile.id)
      setHasPushSub(false)
      setIsCurrentDeviceSubscribed(false)
      toast.success("Notificaciones desactivadas")
    } catch (err: any) {
      toast.error("Error: " + err.message)
    } finally {
      setLoadingPush(false)
    }
  }

  const [passForm, setPassForm] = useState({
    newPassword: "",
    confirmPassword: ""
  })

  const [instrumento, setInstrumento] = useState(profile?.instrumento || "")
  const [savingInstrumento, setSavingInstrumento] = useState(false)

  // MERCADO PAGO STATE HOOKS (For all Teachers)
  const isTeacher = profile?.role === "TEACHER"
  const [billing, setBilling] = useState({
    gateway_enabled: false,
    sandbox_mode: true,
    mp_access_token: "",
    mp_public_key: "",
    mp_sandbox_token: "",
    mp_sandbox_key: "",
    trial_class_price: 25000,
    meta_pixel_id: "",
    meta_capi_token: "",
    meta_test_event_code: "",
  })
  const [loadingBilling, setLoadingBilling] = useState(false)
  const [savingBilling, setSavingBilling] = useState(false)
  const [testingCapi, setTestingCapi] = useState(false)

  const [reminderMinutes, setReminderMinutes] = useState(60)
  const [firstClassOnly, setFirstClassOnly] = useState(false)
  const [savingReminderConfig, setSavingReminderConfig] = useState(false)

  useEffect(() => {
    if (isTeacher && profile?.teacherProfileId) {
      loadBillingConfig()
      loadTeacherReminderConfig()
    }
  }, [profile])

  async function loadTeacherReminderConfig() {
    try {
      const { data } = await supabase
        .from("TeacherProfile")
        .select("teacher_reminder_minutes, teacher_reminder_first_class_only")
        .eq("id", profile?.teacherProfileId)
        .maybeSingle()

      if (data) {
        setReminderMinutes(data.teacher_reminder_minutes ?? 60)
        setFirstClassOnly(data.teacher_reminder_first_class_only ?? false)
      }
    } catch (err) {
      console.error(err)
    }
  }

  async function handleUpdateReminderConfig(e: React.FormEvent) {
    e.preventDefault()
    if (!profile?.teacherProfileId) return
    setSavingReminderConfig(true)
    try {
      const { error } = await supabase
        .from("TeacherProfile")
        .update({
          teacher_reminder_minutes: Number(reminderMinutes),
          teacher_reminder_first_class_only: firstClassOnly
        })
        .eq("id", profile.teacherProfileId)

      if (error) {
        toast.error("Error al guardar ajustes de recordatorio: " + error.message)
      } else {
        toast.success("Ajustes de recordatorios de clase guardados")
      }
    } catch (err: any) {
      toast.error(err.message || "Error al guardar")
    } finally {
      setSavingReminderConfig(false)
    }
  }

  async function loadBillingConfig() {
    setLoadingBilling(true)
    try {
      const { data, error } = await supabase
        .from("TeacherBillingConfig")
        .select("*")
        .eq("teacher_id", profile?.teacherProfileId)
        .maybeSingle()

      if (error) {
        console.error("Error loading billing config:", error)
      } else if (data) {
        setBilling({
          gateway_enabled: data.gateway_enabled,
          sandbox_mode: data.sandbox_mode,
          mp_access_token: data.mp_access_token || "",
          mp_public_key: data.mp_public_key || "",
          mp_sandbox_token: data.mp_sandbox_token || "",
          mp_sandbox_key: data.mp_sandbox_key || "",
          trial_class_price: data.trial_class_price || 25000,
          meta_pixel_id: data.meta_pixel_id || "",
          meta_capi_token: data.meta_capi_token || "",
          meta_test_event_code: data.meta_test_event_code || "",
        })
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingBilling(false)
    }
  }

  async function handleUpdateBilling(e: React.FormEvent) {
    e.preventDefault()
    if (!profile?.teacherProfileId) return
    setSavingBilling(true)

    try {
      const { error } = await supabase
        .from("TeacherBillingConfig")
        .upsert({
          teacher_id: profile.teacherProfileId,
          gateway_enabled: billing.gateway_enabled,
          sandbox_mode: billing.sandbox_mode,
          mp_access_token: billing.mp_access_token.trim() || null,
          mp_public_key: billing.mp_public_key.trim() || null,
          mp_sandbox_token: billing.mp_sandbox_token.trim() || null,
          mp_sandbox_key: billing.mp_sandbox_key.trim() || null,
          trial_class_price: Number(billing.trial_class_price) || 25000,
          meta_pixel_id: billing.meta_pixel_id.trim() || null,
          meta_capi_token: billing.meta_capi_token.trim() || null,
          meta_test_event_code: billing.meta_test_event_code.trim() || null,
        }, { onConflict: "teacher_id" })

      if (error) {
        toast.error("Error al guardar credenciales: " + error.message)
      } else {
        toast.success("Credenciales de Mercado Pago guardadas con éxito")
      }
    } catch (err: any) {
      toast.error(err.message || "Error al guardar")
    } finally {
      setSavingBilling(false)
    }
  }

  async function handleTestMetaCapi() {
    if (!profile?.teacherProfileId) return
    if (!billing.meta_pixel_id.trim() || !billing.meta_capi_token.trim()) {
      toast.error("Ingresa tu Meta Pixel ID y el Token de Conversions API primero.")
      return
    }
    setTestingCapi(true)
    try {
      const { data: json, error } = await supabase.functions.invoke("send-email", {
        body: {
          action: "meta-capi",
          teacherId: profile.teacherProfileId,
          eventName: "Lead",
          source: "test",
          valueClp: 0,
          email: profile.email || "",
          name: profile.name || "Prueba Khora",
          pixelIdOverride: billing.meta_pixel_id.trim(),
          tokenOverride: billing.meta_capi_token.trim(),
          testEventCode: billing.meta_test_event_code.trim(),
        },
      })
      if (error) {
        toast.error("Error probando Meta CAPI: " + error.message)
      } else if (json?.ok) {
        const extra = json.ignoredInvalidTestCode
          ? " (Nota: el Test Event Code no tenía formato TEST12345 y se envió como evento normal)"
          : ""
        toast.success(`Conexión con Meta CAPI verificada (${json.eventsReceived ?? 1} evento recibido por Meta)${extra}`)
      } else {
        toast.error("Error Meta CAPI: " + (json?.error || "Revisa Pixel ID y Token"))
      }
    } catch (err: any) {
      toast.error("Error probando Meta CAPI: " + (err?.message || "red"))
    } finally {
      setTestingCapi(false)
    }
  }

  async function handleUpdateInstrumento(e: React.FormEvent) {
    e.preventDefault()
    if (!profile?.teacherProfileId) return
    setSavingInstrumento(true)
    
    const { error } = await supabase
      .from("TeacherProfile")
      .update({ instrumento })
      .eq("id", profile.teacherProfileId)

    if (error) {
      toast.error(error.message)
    } else {
      toast.success("Instrumento actualizado correctamente")
      profile.instrumento = instrumento
    }
    setSavingInstrumento(false)
  }

  async function handleUpdatePassword(e: React.FormEvent) {
    e.preventDefault()
    if (passForm.newPassword !== passForm.confirmPassword) {
      return toast.error("Las contraseñas no coinciden")
    }
    if (passForm.newPassword.length < 6) {
      return toast.error("La contraseña debe tener al menos 6 caracteres")
    }

    setLoading(true)
    const { error } = await supabase.auth.updateUser({
      password: passForm.newPassword
    })

    if (error) {
      toast.error(error.message)
    } else {
      toast.success("Contraseña actualizada correctamente")
      setPassForm({ newPassword: "", confirmPassword: "" })
    }
    setLoading(false)
  }

  if (!profile) return null

  return (
    <div className="max-w-4xl mx-auto space-y-10 pb-20">
      {/* Header */}
      <div>
        <h1 className="text-4xl font-black text-neutral-900 tracking-tight">Ajustes</h1>
        <p className="text-neutral-500 font-medium mt-2">Gestiona tu perfil y seguridad de la cuenta.</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
        {/* Left: General Info */}
        <div className="md:col-span-1 space-y-6">
          <div className="bg-white rounded-[40px] border border-neutral-100 p-8 shadow-sm text-center relative overflow-hidden">
            <div className="relative z-10">
              <div className="w-24 h-24 bg-gradient-to-br from-violet-100 to-indigo-100 rounded-3xl mx-auto mb-6 flex items-center justify-center text-4xl font-bold text-violet-600 shadow-inner">
                {profile.name.charAt(0).toUpperCase()}
              </div>
              <h3 className="text-xl font-black text-neutral-900">{profile.name}</h3>
              <p className="text-xs font-black text-violet-500 uppercase tracking-widest mt-1">{profile.role}</p>
            </div>
            {/* Background decoration */}
            <div className="absolute top-[-20%] right-[-10%] w-32 h-32 bg-violet-600/5 blur-[50px] rounded-full" />
          </div>

          <div className="bg-neutral-900 rounded-[32px] p-6 text-white space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-white/10 rounded-xl flex items-center justify-center">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
              </div>
              <p className="text-xs font-bold uppercase tracking-widest">Cuenta Verificada</p>
            </div>
            <p className="text-xs text-neutral-400 font-medium leading-relaxed">
              Tu cuenta está protegida por Supabase Auth. Los datos de acceso se almacenan de forma encriptada.
            </p>
          </div>

          <button
            onClick={() => signOut()}
            className="w-full flex items-center justify-center gap-3 px-6 py-4 bg-red-50 text-red-600 rounded-[24px] text-xs font-black uppercase tracking-widest hover:bg-red-100 transition-colors border border-red-100"
          >
            <Lock className="w-4 h-4" />
            Cerrar Sesión
          </button>
        </div>

        {/* Right: Forms */}
        <div className="md:col-span-2 space-y-8">
          {/* Profile Section */}
          <section className="bg-white rounded-[40px] border border-neutral-100 p-10 shadow-sm space-y-8">
            <h3 className="text-xl font-black text-neutral-900 flex items-center gap-3">
              <User className="w-5 h-5 text-neutral-400" />
              Datos del Perfil
            </h3>
            
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <InfoField label="Nombre Completo" value={profile.name} icon={<User className="w-4 h-4" />} />
              <InfoField label="Correo Electrónico" value={profile.email} icon={<Mail className="w-4 h-4" />} />
              <InfoField label="Rol de Usuario" value={profile.role === 'TEACHER' ? "Profesor" : "Alumno"} icon={<ShieldCheck className="w-4 h-4" />} />
              <InfoField label="Teléfono" value={profile.phone || "No registrado"} icon={<Phone className="w-4 h-4" />} />
              {profile.role === 'TEACHER' && (
                <InfoField label="Instrumento Principal" value={profile.instrumento || "No especificado"} icon={<span>🎸</span>} />
              )}
            </div>
          </section>

          {/* Instrument Section (Only for Teachers) */}
          {profile.role === 'TEACHER' && (
            <section className="bg-white rounded-[40px] border border-neutral-100 p-10 shadow-sm space-y-8">
              <h3 className="text-xl font-black text-neutral-900 flex items-center gap-3">
                <span className="text-lg">🎸</span>
                Especialidad e Instrumento
              </h3>
              
              <form onSubmit={handleUpdateInstrumento} className="space-y-6">
                <div className="space-y-4">
                  <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest px-1">Instrumento que enseñas</label>
                  <select 
                    value={instrumento}
                    onChange={e => setInstrumento(e.target.value)}
                    className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:bg-white focus:border-violet-300 transition-all appearance-none bg-no-repeat bg-[right_1.5rem_center]"
                    style={{ backgroundImage: `url("data:image/svg+xml,%3csvg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 20 20'%3e%3cpath stroke='%236b7280' stroke-linecap='round' stroke-linejoin='round' stroke-width='1.5' d='M6 8l4 4 4-4'/%3e%3c/svg%3e")`, backgroundSize: '1.25rem' }}
                    required
                  >
                    <option value="" disabled>Selecciona tu instrumento...</option>
                    <option value="Batería">🥁 Batería</option>
                    <option value="Piano / Teclado">🎹 Piano / Teclado</option>
                    <option value="Guitarra">🎸 Guitarra</option>
                    <option value="Bajo Eléctrico">🎸 Bajo Eléctrico</option>
                    <option value="Canto / Voz">🎤 Canto / Voz</option>
                    <option value="Producción Musical">🎚️ Producción Musical</option>
                    <option value="Otros">🎵 Otros</option>
                  </select>
                </div>

                <button 
                  type="submit" 
                  disabled={savingInstrumento || instrumento === profile.instrumento}
                  className="w-full sm:w-auto px-10 py-4 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-600 transition-all shadow-xl disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                >
                  {savingInstrumento ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                  Guardar Especialidad
                </button>
              </form>
            </section>
          )}

          {/* Mercado Pago Gateway Section (Exclusive to Arnaldo Allende) */}
          {isTeacher && (
            <section className="bg-white rounded-[40px] border border-neutral-100 p-10 shadow-sm space-y-8 relative overflow-hidden">
              <div className="absolute top-[-20%] right-[-10%] w-36 h-36 bg-emerald-500/5 blur-[50px] rounded-full pointer-events-none" />
              
              <h3 className="text-xl font-black text-neutral-900 flex items-center gap-3 relative z-10">
                <CreditCard className="w-5 h-5 text-emerald-500" />
                Pasarela de Pagos y Marketing
              </h3>

              {loadingBilling ? (
                <div className="space-y-4 py-4 animate-pulse">
                  <div className="h-10 bg-neutral-50 rounded-xl" />
                  <div className="h-10 bg-neutral-50 rounded-xl" />
                </div>
              ) : (
                <form onSubmit={handleUpdateBilling} className="space-y-6 relative z-10 font-sans">
                  {/* Gateway Toggle Controls */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="flex items-center justify-between p-4 bg-neutral-50 rounded-2xl border border-neutral-100">
                      <div>
                        <p className="text-xs font-bold text-neutral-800">Pasarela de Pagos</p>
                        <p className="text-[10px] text-neutral-400 font-medium mt-0.5">Activar cobros con Mercado Pago</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBilling(b => ({ ...b, gateway_enabled: !b.gateway_enabled }))}
                        className={`w-12 h-6 rounded-full p-1 transition-all ${billing.gateway_enabled ? "bg-emerald-500 flex justify-end" : "bg-neutral-200 flex justify-start"}`}
                      >
                        <span className="w-4 h-4 bg-white rounded-full shadow" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between p-4 bg-neutral-50 rounded-2xl border border-neutral-100">
                      <div>
                        <p className="text-xs font-bold text-neutral-800">Modo de Pruebas (Sandbox)</p>
                        <p className="text-[10px] text-neutral-400 font-medium mt-0.5">Usar credenciales simulatorias</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setBilling(b => ({ ...b, sandbox_mode: !b.sandbox_mode }))}
                        className={`w-12 h-6 rounded-full p-1 transition-all ${billing.sandbox_mode ? "bg-amber-500 flex justify-end" : "bg-neutral-200 flex justify-start"}`}
                      >
                        <span className="w-4 h-4 bg-white rounded-full shadow" />
                      </button>
                    </div>
                  </div>

                  {/* Config: Trial Price and Meta Pixel ID */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-3">
                      <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">Valor Clase de Prueba (CLP)</label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400 font-bold text-sm">$</span>
                        <input
                          type="number"
                          value={billing.trial_class_price}
                          onChange={e => setBilling(b => ({ ...b, trial_class_price: Number(e.target.value) }))}
                          className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl pl-10 pr-6 py-4 text-sm font-bold outline-none focus:bg-white focus:border-emerald-300 transition-all"
                          placeholder="25000"
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-3">
                      <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">ID del Píxel de Meta (Facebook Pixel)</label>
                      <input
                        type="text"
                        value={billing.meta_pixel_id}
                        onChange={e => setBilling(b => ({ ...b, meta_pixel_id: e.target.value }))}
                        className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:bg-white focus:border-emerald-300 transition-all"
                        placeholder="Ej: 3983519551741036"
                      />
                    </div>
                  </div>

                  {/* Meta Conversions API (CAPI) */}
                  <div className="space-y-4 p-5 bg-violet-500/5 border border-violet-200/60 rounded-3xl">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <p className="text-[10px] font-black text-violet-700 uppercase tracking-wider pl-1">
                          📡 Meta Conversions API (CAPI)
                        </p>
                        <p className="text-[11px] text-neutral-500 font-medium pl-1 mt-0.5">
                          Envía automáticamente leads calificados, clases de prueba y pagos reales directo a tu Pixel de Meta.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleTestMetaCapi}
                        disabled={testingCapi}
                        className="px-3.5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-[11px] font-bold transition-colors disabled:opacity-50 self-start sm:self-auto cursor-pointer"
                      >
                        {testingCapi ? "Probando..." : "Probar conexión"}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div className="md:col-span-2 space-y-2">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">
                          Access Token (Conversions API)
                        </label>
                        <input
                          type="password"
                          value={billing.meta_capi_token}
                          onChange={e => setBilling(b => ({ ...b, meta_capi_token: e.target.value }))}
                          className="w-full bg-white border border-neutral-200/80 rounded-2xl px-5 py-3.5 text-xs font-mono font-bold outline-none focus:border-violet-400 transition-all"
                          placeholder="EAA..."
                        />
                      </div>
                      <div className="space-y-2">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">
                          Test Event Code (Opcional)
                        </label>
                        <input
                          type="text"
                          value={billing.meta_test_event_code}
                          onChange={e => setBilling(b => ({ ...b, meta_test_event_code: e.target.value }))}
                          className="w-full bg-white border border-neutral-200/80 rounded-2xl px-5 py-3.5 text-xs font-mono font-bold outline-none focus:border-violet-400 transition-all"
                          placeholder="Vacío en producción (ej: TEST12345)"
                        />
                      </div>
                    </div>
                  </div>

                  {billing.sandbox_mode ? (
                    // SANDBOX CREDENTIALS
                    <div className="space-y-4 p-5 bg-amber-500/5 border border-amber-200/40 rounded-3xl space-y-4 animate-in fade-in duration-300">
                      <p className="text-[10px] font-black text-amber-700 uppercase tracking-wider pl-1">Credenciales Sandbox (Pruebas)</p>
                      
                      <div className="space-y-3">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">Public Key Sandbox</label>
                        <input
                          type="text"
                          value={billing.mp_sandbox_key}
                          onChange={e => setBilling(b => ({ ...b, mp_sandbox_key: e.target.value }))}
                          className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-xs font-mono font-bold outline-none focus:bg-white focus:border-amber-300 transition-all"
                          placeholder="TEST-c12b7..."
                        />
                      </div>

                      <div className="space-y-3">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">Access Token Sandbox</label>
                        <input
                          type="password"
                          value={billing.mp_sandbox_token}
                          onChange={e => setBilling(b => ({ ...b, mp_sandbox_token: e.target.value }))}
                          className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-xs font-mono font-bold outline-none focus:bg-white focus:border-amber-300 transition-all"
                          placeholder="TEST-4839210..."
                        />
                      </div>
                    </div>
                  ) : (
                    // PRODUCTION CREDENTIALS
                    <div className="space-y-4 p-5 bg-emerald-500/5 border border-emerald-200/40 rounded-3xl space-y-4 animate-in fade-in duration-300">
                      <p className="text-[10px] font-black text-emerald-700 uppercase tracking-wider pl-1">Credenciales de Producción (Dinero Real)</p>
                      
                      <div className="space-y-3">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">Public Key Producción</label>
                        <input
                          type="text"
                          value={billing.mp_public_key}
                          onChange={e => setBilling(b => ({ ...b, mp_public_key: e.target.value }))}
                          className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-xs font-mono font-bold outline-none focus:bg-white focus:border-emerald-300 transition-all"
                          placeholder="APP_USR-..."
                        />
                      </div>

                      <div className="space-y-3">
                        <label className="text-[9px] font-black text-neutral-400 uppercase tracking-widest px-1">Access Token Producción</label>
                        <input
                          type="password"
                          value={billing.mp_access_token}
                          onChange={e => setBilling(b => ({ ...b, mp_access_token: e.target.value }))}
                          className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-xs font-mono font-bold outline-none focus:bg-white focus:border-emerald-300 transition-all"
                          placeholder="APP_USR-..."
                        />
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={savingBilling}
                    className="w-full sm:w-auto px-10 py-4 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-emerald-600 transition-all shadow-xl disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-3"
                  >
                    {savingBilling ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                    Guardar Configuración de Pago
                  </button>
                </form>
              )}
            </section>
          )}

            {/* Push Notifications Section */}
          <section className="bg-white rounded-[40px] border border-neutral-100 p-10 shadow-sm space-y-6">
            <h3 className="text-xl font-black text-neutral-900 flex items-center gap-3">
              <Bell className="w-5 h-5 text-violet-500" />
              Notificaciones Push
            </h3>

            <div className={`flex items-start gap-4 p-5 rounded-3xl border ${
              hasPushSub
                ? "bg-emerald-50 border-emerald-100"
                : "bg-neutral-50 border-neutral-100"
            }`}>
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 ${
                hasPushSub ? "bg-emerald-100" : "bg-neutral-100"
              }`}>
                {hasPushSub
                  ? <Bell className="w-5 h-5 text-emerald-600" />
                  : <BellOff className="w-5 h-5 text-neutral-400" />}
              </div>
              <div className="flex-1">
                <p className={`text-sm font-black ${
                  hasPushSub ? "text-emerald-700" : "text-neutral-700"
                }`}>
                  {hasPushSub ? "Notificaciones activas" : "Notificaciones desactivadas"}
                </p>
                <p className="text-xs text-neutral-400 font-medium mt-1 leading-relaxed">
                  {hasPushSub
                    ? "Recibirás alertas al instante cuando un alumno agende, cancele o reprograme, y tu recordatorio previo de clase."
                    : "Actívalas para recibir alertas al instante en tu pantalla de bloqueo."}
                </p>
                {pushPermission === "denied" && (
                  <p className="text-xs text-red-500 font-bold mt-2">
                    ⚠️ Bloqueadas en el dispositivo. Ve a Ajustes → Notificaciones → Khora para habilitarlas.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap gap-3">
              {!hasPushSub ? (
                <button
                  onClick={handleActivatePush}
                  disabled={loadingPush || pushPermission === "denied" || pushPermission === "unsupported"}
                  className="flex items-center gap-2 px-6 py-3 bg-violet-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-700 transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-violet-200"
                >
                  {loadingPush
                    ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    : <Bell className="w-4 h-4" />}
                  Activar Alertas Push
                </button>
              ) : (
                <>
                  {!isCurrentDeviceSubscribed && (
                    <button
                      onClick={handleActivatePush}
                      disabled={loadingPush}
                      className="flex items-center gap-2 px-6 py-3 bg-emerald-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-emerald-700 transition-all disabled:opacity-40 shadow-lg shadow-emerald-100"
                    >
                      {loadingPush
                        ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                        : <Bell className="w-4 h-4" />}
                      Sincronizar este dispositivo
                    </button>
                  )}
                  <button
                    onClick={handleTestPush}
                    disabled={testingPush}
                    className="flex items-center gap-2 px-6 py-3 bg-violet-600 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-700 transition-all disabled:opacity-40 shadow-lg shadow-violet-100"
                  >
                    {testingPush
                      ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                      : <span>🔔</span>}
                    {testingPush ? "Enviando..." : "Enviar Notificación de Prueba"}
                  </button>
                  <button
                    onClick={handleDeactivatePush}
                    disabled={loadingPush}
                    className="flex items-center gap-2 px-6 py-3 bg-neutral-100 text-neutral-600 rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-red-50 hover:text-red-600 transition-all disabled:opacity-40"
                  >
                    {loadingPush
                      ? <div className="w-4 h-4 border-2 border-neutral-300 border-t-neutral-600 rounded-full animate-spin" />
                      : <BellOff className="w-4 h-4" />}
                    Desactivar
                  </button>
                </>
              )}
            </div>

            {/* Configuración de Recordatorios de Agenda del Profesor */}
            {isTeacher && hasPushSub && (
              <div className="mt-8 pt-8 border-t border-neutral-100 space-y-6">
                <h4 className="text-sm font-black text-neutral-900 flex items-center gap-2">
                  <span>⏰</span> Recordatorio Previo a la Clase
                </h4>

                <form onSubmit={handleUpdateReminderConfig} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-2 px-1">Anticipación de Alerta</label>
                      <select
                        value={reminderMinutes}
                        onChange={e => setReminderMinutes(Number(e.target.value))}
                        className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:bg-white focus:border-violet-300 transition-all"
                      >
                        <option value={30}>30 Minutos Antes</option>
                        <option value={60}>1 Hora Antes (Recomendado)</option>
                        <option value={90}>1 Hora y 30 Minutos Antes</option>
                        <option value={120}>2 Horas Antes</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-2 px-1">Filtro de Clases</label>
                      <select
                        value={firstClassOnly ? "true" : "false"}
                        onChange={e => setFirstClassOnly(e.target.value === "true")}
                        className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-4 py-3 text-xs font-bold outline-none focus:bg-white focus:border-violet-300 transition-all"
                      >
                        <option value="false">Recordar Todas las Clases</option>
                        <option value="true">Solo la 1ª Clase de la Jornada</option>
                      </select>
                    </div>
                  </div>

                  <p className="text-[11px] text-neutral-400 font-medium leading-relaxed">
                    Te notificará vía Push a tu teléfono antes de iniciar tu jornada para asegurarte de salir hacia el estudio a tiempo.
                  </p>

                  <button
                    type="submit"
                    disabled={savingReminderConfig}
                    className="px-6 py-3 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-600 transition-all disabled:opacity-30 flex items-center gap-2"
                  >
                    {savingReminderConfig ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    Guardar Preferencias de Alerta
                  </button>
                </form>
              </div>
            )}
          </section>

          {/* Security Section */}
          <section className="bg-white rounded-[40px] border border-neutral-100 p-10 shadow-sm space-y-8">
            <h3 className="text-xl font-black text-neutral-900 flex items-center gap-3">
              <Lock className="w-5 h-5 text-neutral-400" />
              Seguridad
            </h3>

            <form onSubmit={handleUpdatePassword} className="space-y-6">
              <div className="space-y-4">
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest px-1">Nueva Contraseña</label>
                <div className="relative">
                  <input 
                    type={showPass ? "text" : "password"}
                    value={passForm.newPassword}
                    onChange={e => setPassForm(p => ({...p, newPassword: e.target.value}))}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:bg-white focus:border-violet-300 transition-all pr-14"
                    required
                  />
                  <button 
                    type="button" 
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-4 top-1/2 -translate-y-1/2 p-2 text-neutral-300 hover:text-neutral-500 transition-colors"
                  >
                    {showPass ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-4">
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest px-1">Confirmar Nueva Contraseña</label>
                <input 
                  type={showPass ? "text" : "password"}
                  value={passForm.confirmPassword}
                  onChange={e => setPassForm(p => ({...p, confirmPassword: e.target.value}))}
                  placeholder="Repite la contraseña"
                  className="w-full bg-neutral-50 border border-neutral-100 rounded-2xl px-6 py-4 text-sm font-bold outline-none focus:bg-white focus:border-violet-300 transition-all"
                  required
                />
              </div>

              <button 
                type="submit" 
                disabled={loading || !passForm.newPassword}
                className="w-full sm:w-auto px-10 py-4 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-violet-600 transition-all shadow-xl disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-3"
              >
                {loading ? <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" /> : <Save className="w-4 h-4" />}
                Actualizar Contraseña
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  )
}

function InfoField({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="p-5 bg-neutral-50/50 rounded-3xl border border-neutral-100/50">
      <div className="flex items-center gap-2 mb-1.5 opacity-40 text-neutral-900">
        {icon}
        <p className="text-[9px] font-black uppercase tracking-widest leading-none">{label}</p>
      </div>
      <p className="text-sm font-bold text-neutral-900 truncate">{value}</p>
    </div>
  )
}
