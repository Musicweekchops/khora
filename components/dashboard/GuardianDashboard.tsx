"use client"

import React, { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"
import { useAuth, UserProfile } from "@/lib/context/AuthContext"
import { toast } from "sonner"
import {
  Calendar,
  CheckCircle2,
  ClipboardList,
  Clock,
  KeyRound,
  ShieldCheck,
  UserCheck,
  Users,
  Video,
} from "lucide-react"
import StudentMonthlyPlanCard from "@/components/dashboard/student/StudentMonthlyPlanCard"
import {
  DEFAULT_BILLING_RULES,
  getMonthlyPaymentStatus,
  getSantiagoTodayStr,
  MonthlyPaymentStatus,
} from "@/lib/billingRules"
import {
  getStudentMonthSessionsSummary,
  StudentMonthSessionsSummary,
} from "@/lib/classCounter"

interface LinkedChildBundle {
  studentId: string
  teacherId: string
  relationship: string
  name: string
  email: string
  childUsername: string | null
  modalidad: string
  status: string
  monthlyFee: number
  pausedMonths: string[]
  mpSubscriptionStatus: string | null
  bankDetails: string | null
  billingDay: number
  graceDay: number
  gatewayEnabled: boolean
  paymentStatus: MonthlyPaymentStatus
  monthSummary: StudentMonthSessionsSummary
  nextClass: {
    id: string
    date: string
    start_time: string
    modalidad: string
    status: string
  } | null
  pendingTasksCount: number
  completedTasksCount: number
}

export default function GuardianDashboard({ profile }: { profile: UserProfile }) {
  const { session } = useAuth()
  const [childrenList, setChildrenList] = useState<LinkedChildBundle[]>([])
  const [selectedChildId, setSelectedChildId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [payingStudentId, setPayingStudentId] = useState<string | null>(null)
  const [resetModalChild, setResetModalChild] = useState<LinkedChildBundle | null>(null)
  const [newChildPassword, setNewChildPassword] = useState("")
  const [savingPassword, setSavingPassword] = useState(false)

  const todayStr = getSantiagoTodayStr()
  const currentMonthKey = todayStr.slice(0, 7)

  useEffect(() => {
    loadFamilyData()
  }, [profile.id])

  async function loadFamilyData() {
    setLoading(true)
    try {
      const { data: links, error: linksErr } = await supabase
        .from("GuardianStudentLink")
        .select("student_id, teacher_id, relationship")
        .eq("guardian_user_id", profile.id)
        .order("created_at", { ascending: true })

      if (linksErr) throw linksErr
      if (!links || links.length === 0) {
        setChildrenList([])
        setLoading(false)
        return
      }

      const studentIds = links.map((l) => l.student_id)
      const teacherIds = Array.from(new Set(links.map((l) => l.teacher_id)))

      const [spRes, classesRes, paymentsRes, tasksRes, cfgRes] = await Promise.all([
        supabase
          .from("StudentProfile")
          .select(
            "id, teacher_id, status, modalidad, monthly_fee, paused_months, mp_subscription_status, child_username, User ( name, email )"
          )
          .in("id", studentIds),
        supabase
          .from("Class")
          .select(
            "id, student_id, date, start_time, end_time, duration, status, modalidad, is_recovery_pending, is_recovery, original_class_date, recovery_origin_type, recovery_expires_at, recovery_reason, is_special, special_note"
          )
          .in("student_id", studentIds)
          .order("date", { ascending: true }),
        supabase
          .from("Payment")
          .select("id, student_id, amount, date, billing_month, method, notes")
          .in("student_id", studentIds)
          .order("date", { ascending: false }),
        supabase
          .from("Task")
          .select("id, student_id, completed")
          .in("student_id", studentIds),
        supabase
          .from("TeacherBillingConfig")
          .select("teacher_id, gateway_enabled, bank_details, billing_day, grace_day")
          .in("teacher_id", teacherIds),
      ])

      const spMap = new Map<string, any>()
      ;(spRes.data || []).forEach((sp: any) => spMap.set(sp.id, sp))

      const cfgMap = new Map<string, any>()
      ;(cfgRes.data || []).forEach((c: any) => cfgMap.set(c.teacher_id, c))

      const bundles: LinkedChildBundle[] = []

      for (const link of links) {
        const sp = spMap.get(link.student_id)
        if (!sp) continue

        const u = Array.isArray(sp.User) ? sp.User[0] : sp.User
        const cfg = cfgMap.get(link.teacher_id) || {}
        const billingDay = Number(cfg.billing_day) || DEFAULT_BILLING_RULES.billingDay
        const graceDay = Number(cfg.grace_day) || DEFAULT_BILLING_RULES.graceDay

        const childClasses = (classesRes.data || []).filter(
          (c: any) => c.student_id === sp.id
        )
        const childPayments = (paymentsRes.data || []).filter(
          (p: any) => p.student_id === sp.id
        )
        const childTasks = (tasksRes.data || []).filter(
          (t: any) => t.student_id === sp.id
        )

        const paymentStatus = getMonthlyPaymentStatus({
          monthKey: currentMonthKey,
          payments: childPayments,
          pausedMonths: sp.paused_months || [],
          todayStr,
          config: { billingDay, graceDay },
        })

        const monthSummary = getStudentMonthSessionsSummary({
          classes: childClasses,
          monthKey: currentMonthKey,
          studentId: sp.id,
          todayStr,
        })

        const upcoming = childClasses.find(
          (c: any) => c.date >= todayStr && c.status === "SCHEDULED"
        )

        bundles.push({
          studentId: sp.id,
          teacherId: link.teacher_id,
          relationship: link.relationship || "Apoderado",
          name: u?.name || "Alumno",
          email: u?.email || "",
          childUsername: sp.child_username || null,
          modalidad: sp.modalidad || "presencial",
          status: sp.status || "ACTIVE",
          monthlyFee: Number(sp.monthly_fee) || 90000,
          pausedMonths: sp.paused_months || [],
          mpSubscriptionStatus: sp.mp_subscription_status || null,
          bankDetails: cfg.bank_details || null,
          billingDay,
          graceDay,
          gatewayEnabled: Boolean(cfg.gateway_enabled),
          paymentStatus,
          monthSummary,
          nextClass: upcoming
            ? {
                id: upcoming.id,
                date: upcoming.date,
                start_time: upcoming.start_time,
                modalidad: upcoming.modalidad,
                status: upcoming.status,
              }
            : null,
          pendingTasksCount: childTasks.filter((t: any) => !t.completed).length,
          completedTasksCount: childTasks.filter((t: any) => t.completed).length,
        })
      }

      setChildrenList(bundles)
      if (bundles.length > 0) {
        setSelectedChildId((prev) =>
          prev && bundles.some((b) => b.studentId === prev)
            ? prev
            : bundles[0].studentId
        )
      }
    } catch (err: any) {
      console.error("[GuardianDashboard] Error loading family data:", err)
      toast.error("No se pudieron cargar los datos de tus hijos")
    } finally {
      setLoading(false)
    }
  }

  async function handlePayOnline(child: LinkedChildBundle) {
    setPayingStudentId(child.studentId)
    try {
      const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
      const res = await fetch(`${supabaseUrl}/functions/v1/mercadopago-checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({
          teacher_id: child.teacherId,
          student_id: child.studentId,
          item_type: "MONTHLY",
        }),
      })
      const data = await res.json()
      if (res.ok && data.checkoutUrl) {
        window.location.href = data.checkoutUrl
      } else {
        toast.error(data.error || "No se pudo abrir la pasarela de pago")
      }
    } catch {
      toast.error("Error conectando con Mercado Pago")
    } finally {
      setPayingStudentId(null)
    }
  }

  async function handleResetChildPassword(e: React.FormEvent) {
    e.preventDefault()
    if (!resetModalChild) return
    if (newChildPassword.trim().length < 6) {
      toast.error("La contraseña debe tener al menos 6 caracteres")
      return
    }
    setSavingPassword(true)
    try {
      const token = session?.access_token
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/manage-guardian-account`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: anonKey,
            Authorization: `Bearer ${token || anonKey}`,
          },
          body: JSON.stringify({
            action: "reset_child_password",
            student_id: resetModalChild.studentId,
            new_password: newChildPassword.trim(),
          }),
        }
      )
      const data = await res.json()
      if (!res.ok || data?.error) {
        throw new Error(data?.error || "No se pudo cambiar la contraseña")
      }
      toast.success(`Contraseña de ${resetModalChild.name} actualizada`)
      setResetModalChild(null)
      setNewChildPassword("")
    } catch (err: any) {
      toast.error(err?.message || "Error al actualizar contraseña")
    } finally {
      setSavingPassword(false)
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-32 bg-white rounded-3xl animate-pulse" />
        ))}
      </div>
    )
  }

  const activeChild =
    childrenList.find((c) => c.studentId === selectedChildId) || childrenList[0] || null

  return (
    <div className="space-y-6 pb-12">
      {/* Cabecera Portal de Apoderados */}
      <div className="bg-gradient-to-br from-violet-950 via-neutral-900 to-neutral-950 rounded-3xl md:rounded-[36px] p-6 md:p-8 text-white shadow-xl border border-violet-900/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest bg-violet-500/20 text-violet-200 border border-violet-400/30">
              <Users className="w-3.5 h-3.5" /> Portal de Apoderados
            </span>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight">
              Hola, {profile.name.split(" ")[0]}
            </h1>
            <p className="text-xs md:text-sm text-neutral-300 font-medium max-w-xl">
              Aquí gestionas las mensualidades, comprobantes, asistencia y el acceso de tus hijos. En su cuenta, ellos solo ven sus clases, tareas y videos (sin información de pagos).
            </p>
          </div>
          <div className="flex items-center gap-2 bg-white/10 border border-white/15 rounded-2xl px-4 py-3 text-xs font-bold shrink-0">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {childrenList.length}{" "}
              {childrenList.length === 1 ? "alumno asociado" : "alumnos asociados"}
            </span>
          </div>
        </div>

        {/* Selector de hijos si hay más de uno */}
        {childrenList.length > 1 && (
          <div className="flex flex-wrap gap-2 mt-5 pt-5 border-t border-white/10">
            {childrenList.map((child) => {
              const isSelected = child.studentId === activeChild?.studentId
              return (
                <button
                  key={child.studentId}
                  type="button"
                  onClick={() => setSelectedChildId(child.studentId)}
                  className={`px-4 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 ${
                    isSelected
                      ? "bg-white text-neutral-900 shadow-md"
                      : "bg-white/10 text-white/80 hover:bg-white/20"
                  }`}
                >
                  <span>🎵 {child.name}</span>
                  {child.paymentStatus === "AL_DIA" ? (
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  ) : (
                    <span className="w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {!activeChild ? (
        <div className="bg-white rounded-3xl border border-neutral-100 p-10 text-center space-y-2">
          <span className="text-4xl block">👨‍👩‍👧</span>
          <h3 className="text-lg font-black text-neutral-900">
            Aún no tienes alumnos asociados
          </h3>
          <p className="text-xs text-neutral-500 max-w-md mx-auto">
            Pídele a tu profesor que vincule tu correo ({profile.email}) a la ficha de tu hijo/a para ver aquí sus pagos y progreso.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Resumen rápido del hijo seleccionado */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white rounded-3xl border border-neutral-100 p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                <Calendar className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
                  Próxima Clase de {activeChild.name.split(" ")[0]}
                </p>
                {activeChild.nextClass ? (
                  <>
                    <p className="text-sm font-black text-neutral-900 truncate">
                      {new Date(activeChild.nextClass.date + "T12:00").toLocaleDateString(
                        "es-CL",
                        { weekday: "short", day: "numeric", month: "short" }
                      )}{" "}
                      · {activeChild.nextClass.start_time.slice(0, 5)} hs
                    </p>
                    <p className="text-[11px] text-neutral-500 font-medium flex items-center gap-1">
                      <Video className="w-3 h-3" />
                      {activeChild.nextClass.modalidad === "online"
                        ? "Virtual"
                        : "Presencial"}
                    </p>
                  </>
                ) : (
                  <p className="text-xs font-bold text-neutral-500 mt-0.5">
                    Sin clase agendada próximamente
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-neutral-100 p-5 shadow-sm flex items-center gap-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <ClipboardList className="w-5 h-5" />
              </div>
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400">
                  Tareas de Práctica
                </p>
                <p className="text-sm font-black text-neutral-900">
                  {activeChild.completedTasksCount} completadas ·{" "}
                  {activeChild.pendingTasksCount} pendientes
                </p>
                <p className="text-[11px] text-neutral-500 font-medium">
                  Seguimiento de estudio semanal
                </p>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-neutral-100 p-5 shadow-sm flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-black uppercase tracking-wider text-neutral-400 flex items-center gap-1">
                  <UserCheck className="w-3 h-3 text-violet-500" /> Acceso del Alumno
                </p>
                <p className="text-xs font-black text-neutral-900 truncate mt-0.5">
                  {activeChild.childUsername || activeChild.email}
                </p>
                <p className="text-[11px] text-neutral-500 font-medium">
                  Cuenta sin vista de pagos
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setResetModalChild(activeChild)
                  setNewChildPassword("")
                }}
                className="px-3 py-2 rounded-xl bg-neutral-100 hover:bg-violet-100 hover:text-violet-700 text-neutral-700 text-xs font-black transition-colors flex items-center gap-1.5 shrink-0"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Clave</span>
              </button>
            </div>
          </div>

          {/* Tarjeta de Mensualidad, Sesiones y Pagos (reutiliza StudentMonthlyPlanCard) */}
          <StudentMonthlyPlanCard
            studentId={activeChild.studentId}
            teacherId={activeChild.teacherId}
            studentName={activeChild.name}
            monthKey={currentMonthKey}
            paymentStatus={activeChild.paymentStatus}
            monthlyFee={activeChild.monthlyFee}
            bankDetails={activeChild.bankDetails}
            billingDay={activeChild.billingDay}
            graceDay={activeChild.graceDay}
            summary={activeChild.monthSummary}
            gatewayEnabled={activeChild.gatewayEnabled}
            mpSubscriptionStatus={activeChild.mpSubscriptionStatus}
            onPayGateway={() => handlePayOnline(activeChild)}
            payingGateway={payingStudentId === activeChild.studentId}
            onPaymentRegistered={loadFamilyData}
          />
        </div>
      )}

      {/* Modal para cambiar contraseña del hijo */}
      {resetModalChild && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 md:p-7 shadow-2xl border border-neutral-100 space-y-4">
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-violet-600">
                Acceso de {resetModalChild.name}
              </span>
              <h3 className="text-lg font-black text-neutral-900 mt-0.5">
                Cambiar contraseña del alumno
              </h3>
              <p className="text-xs text-neutral-500 mt-1">
                Usuario para entrar en <strong>khora.cl/login</strong>:{" "}
                <code className="bg-neutral-100 px-1.5 py-0.5 rounded font-bold text-neutral-800">
                  {resetModalChild.childUsername || resetModalChild.email}
                </code>
              </p>
            </div>

            <form onSubmit={handleResetChildPassword} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-neutral-600 block mb-1">
                  Nueva contraseña (mínimo 6 caracteres)
                </label>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newChildPassword}
                  onChange={(e) => setNewChildPassword(e.target.value)}
                  placeholder="Ej: bateria2026"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-bold text-neutral-900 outline-none focus:border-violet-500"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setResetModalChild(null)}
                  className="flex-1 py-2.5 rounded-xl bg-neutral-100 text-neutral-700 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="flex-1 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black disabled:opacity-50"
                >
                  {savingPassword ? "Guardando..." : "Actualizar Contraseña"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
