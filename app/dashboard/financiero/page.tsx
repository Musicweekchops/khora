"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import { formatCurrency } from "@/lib/utils"
import { toast } from "sonner"
import { Trash2, ChevronDown, Users, CheckCircle2, AlertCircle, Clock, ArrowUpDown, DollarSign, Wallet } from "lucide-react"
import ReceiptUploader, { ParsedReceiptData } from "@/components/ui/ReceiptUploader"
import MonthlyBillingTracker, { MonthlyTrackerStudent, UnresolvedMpEvent } from "@/components/dashboard/teacher/MonthlyBillingTracker"
import { DEFAULT_BILLING_RULES } from "@/lib/billingRules"

interface PaymentRow { 
  id: string
  amount: number
  date: string
  billing_month?: string | null
  student_id: string
  method?: string
  notes?: string | null
  created_at?: string
  student_name?: string
  receipt_url?: string | null
  transfer_id?: string | null
}

interface StudentRow { id: string; status: string; lifetime_value: number; created_at: string; lead_source: string; name: string; email?: string; monthly_fee: number; modalidad: string }
interface UnpaidStudent { id: string; name: string; email: string; modalidad: string; monthly_fee: number; paid_this_month: number }
interface PaymentModal { 
  studentId: string
  studentName: string
  amount: string
  method: string
  date?: string
  notes: string
  receipt_url?: string | null
  transfer_id?: string | null
}

export default function FinancieroPage() {
  const { profile } = useAuth()
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(new Set())
  const [confirmDeletePayments, setConfirmDeletePayments] = useState<PaymentRow[] | null>(null)
  const [deletingPayments, setDeletingPayments] = useState(false)
  const [students, setStudents] = useState<StudentRow[]>([])
  const [trackerStudents, setTrackerStudents] = useState<MonthlyTrackerStudent[]>([])
  const [unresolvedMpEvents, setUnresolvedMpEvents] = useState<UnresolvedMpEvent[]>([])
  const [bankDetailsCfg, setBankDetailsCfg] = useState<string | null>(null)
  const [billingDayCfg, setBillingDayCfg] = useState<number>(DEFAULT_BILLING_RULES.billingDay)
  const [graceDayCfg, setGraceDayCfg] = useState<number>(DEFAULT_BILLING_RULES.graceDay)
  const [unpaidStudents, setUnpaidStudents] = useState<UnpaidStudent[]>([])
  const [feeFilter, setFeeFilter] = useState<"ALL" | "UNDER_90K" | "NO_FEE">("ALL")
  const [editingFee, setEditingFee] = useState<{ id: string, amount: string } | null>(null)
  const [classes, setClasses] = useState<{ id: string, student_id: string, date: string }[]>([])
  const [chartMode, setChartMode] = useState<"MONTH" | "ALL">("MONTH")
  const [feeTierSort, setFeeTierSort] = useState<"AMOUNT_DESC" | "COUNT_DESC">("AMOUNT_DESC")
  const [expandedTiers, setExpandedTiers] = useState<Set<number>>(new Set())
  const [loading, setLoading] = useState(true)
  const [modal, setModal] = useState<PaymentModal | null>(null)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState("")

  const teacherId = profile?.teacherProfileId

  useEffect(() => {
    if (teacherId) loadAll(teacherId)
  }, [teacherId])

  async function loadAll(teacherId: string) {
    setLoading(true)
    const now = new Date()
    const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`

    let { data: py, error: pyErr } = await supabase
      .from("Payment")
      .select("id, amount, date, billing_month, method, notes, created_at, receipt_url, transfer_id, student_id, StudentProfile ( User ( name ) )")
      .eq("teacher_id", teacherId)
      .order("date", { ascending: false })

    if (pyErr) {
      console.warn("[Financiero] Fallback Payment query:", pyErr.message)
      const fallback = await supabase
        .from("Payment")
        .select("id, amount, date, method, notes, created_at, student_id, StudentProfile ( User ( name ) )")
        .eq("teacher_id", teacherId)
        .order("date", { ascending: false })
      py = (fallback.data || []).map((p: any) => ({ ...p, billing_month: null, receipt_url: null, transfer_id: null }))
    }

    const [{ data: sp }, activeStudentsRes, { data: billingCfg }, mpEventsRes] = await Promise.all([
      supabase.from("StudentProfile").select("id, status, lifetime_value, created_at, lead_source, monthly_fee, modalidad, paused_months, billing_contact_name, billing_contact_phone, billing_contact_email, emergency_contact, emergency_phone, User ( name, email, phone )").eq("teacher_id", teacherId),
      supabase.from("StudentProfile")
        .select("id, modalidad, monthly_fee, paused_months, billing_contact_name, billing_contact_phone, billing_contact_email, emergency_contact, emergency_phone, mp_preapproval_id, mp_subscription_status, mp_subscription_amount, mp_subscription_cancelled_at, mp_subscription_payer_email, User ( name, email, phone )")
        .eq("teacher_id", teacherId)
        .eq("status", "ACTIVE"),
      supabase.from("TeacherBillingConfig")
        .select("bank_details, billing_day, grace_day")
        .eq("teacher_id", teacherId)
        .maybeSingle(),
      supabase.from("MpSubscriptionEvent")
        .select("id, mp_preapproval_id, payer_email, status, amount, reason, raw_payload, created_at")
        .eq("teacher_id", teacherId)
        .eq("resolved", false)
        .order("created_at", { ascending: false }),
    ])

    let activeStudents: any[] | null = activeStudentsRes.data
    if (activeStudentsRes.error) {
      console.warn("[Financiero] Fallback activeStudents query:", activeStudentsRes.error.message)
      const fallbackActive = await supabase
        .from("StudentProfile")
        .select("id, modalidad, monthly_fee, paused_months, billing_contact_name, billing_contact_phone, billing_contact_email, emergency_contact, emergency_phone, User ( name, email, phone )")
        .eq("teacher_id", teacherId)
        .eq("status", "ACTIVE")
      activeStudents = fallbackActive.data
    }

    if (!mpEventsRes.error && mpEventsRes.data) {
      setUnresolvedMpEvents(mpEventsRes.data as UnresolvedMpEvent[])
    } else {
      setUnresolvedMpEvents([])
    }

    if (billingCfg) {
      if (billingCfg.bank_details) setBankDetailsCfg(billingCfg.bank_details)
      if (billingCfg.billing_day) setBillingDayCfg(Number(billingCfg.billing_day))
      if (billingCfg.grace_day) setGraceDayCfg(Number(billingCfg.grace_day))
    }

    if (activeStudents) {
      setTrackerStudents(activeStudents.map((s: any) => {
        const u = Array.isArray(s?.User) ? s.User[0] : s?.User
        return {
          id: s.id,
          name: u?.name ?? "—",
          email: u?.email ?? "",
          phone: u?.phone ?? null,
          modalidad: s.modalidad ?? "online",
          monthly_fee: Number(s.monthly_fee ?? 0),
          paused_months: s.paused_months ?? [],
          billing_contact_name: s.billing_contact_name ?? null,
          billing_contact_phone: s.billing_contact_phone ?? null,
          billing_contact_email: s.billing_contact_email ?? null,
          emergency_contact: s.emergency_contact ?? null,
          emergency_phone: s.emergency_phone ?? null,
          mp_preapproval_id: s.mp_preapproval_id ?? null,
          mp_subscription_status: s.mp_subscription_status ?? null,
          mp_subscription_amount: s.mp_subscription_amount ?? null,
          mp_subscription_cancelled_at: s.mp_subscription_cancelled_at ?? null,
          mp_subscription_payer_email: s.mp_subscription_payer_email ?? null,
        }
      }))
    }

    if (py) {
      setPayments(py.map((p: any) => {
        const sp = p.StudentProfile
        const u = Array.isArray(sp?.User) ? sp.User[0] : sp?.User
        return {
          id: p.id,
          amount: Number(p.amount ?? 0),
          date: p.date,
          billing_month: p.billing_month || (p.date ? p.date.slice(0, 7) : null),
          method: p.method,
          notes: p.notes,
          created_at: p.created_at || p.date,
          student_id: p.student_id,
          student_name: u?.name ?? "Alumno",
          receipt_url: p.receipt_url,
          transfer_id: p.transfer_id,
        }
      }))
    }

    if (sp) setStudents(sp
      .filter((s: any) => !((s.status ?? "PROSPECT") === "PROSPECT" && s.lead_source === "NEWSLETTER_ONLY"))
      .map((s: any) => {
        const u = Array.isArray(s?.User) ? s.User[0] : s?.User
        return {
          id: s.id, status: s.status ?? "PROSPECT", lifetime_value: s.lifetime_value ?? 0,
          created_at: s.created_at, lead_source: s.lead_source ?? "", name: u?.name ?? "—",
          email: u?.email ?? "",
          monthly_fee: Number(s.monthly_fee ?? 0), modalidad: s.modalidad ?? "online"
        }
      }))

    // Alumnos activos sin pago COMPLETO este mes
    if (activeStudents && py) {
      const paymentsThisMonth = py.filter((p: any) => p.date >= startOfMonth)
      const paidByStudent = new Map<string, number>()
      paymentsThisMonth.forEach((p: any) => {
        paidByStudent.set(p.student_id, (paidByStudent.get(p.student_id) || 0) + Number(p.amount || 0))
      })

      const pendingStudents = activeStudents.map((s: any) => {
        const paid = paidByStudent.get(s.id) || 0
        return {
          id: s.id,
          name: s.User?.name ?? "—",
          email: s.User?.email ?? "—",
          modalidad: s.modalidad ?? "online",
          monthly_fee: Number(s.monthly_fee || 0),
          paid_this_month: paid
        }
      }).filter((s) => {
        if (s.monthly_fee > 0) return s.paid_this_month < s.monthly_fee // Debe algo
        return s.paid_this_month === 0 // No tiene fee, si pagó algo asumimos que pagó todo
      })

      setUnpaidStudents(pendingStudents)
    }

    // Cargar clases para el gráfico de días de la semana
    let allClasses: any[] = [];
    let hasMore = true;
    let page = 0;
    while (hasMore) {
      const { data: cls, error: clsErr } = await supabase
        .from("Class")
        .select("id, student_id, date")
        .eq("teacher_id", teacherId)
        .in("status", ["SCHEDULED", "COMPLETED"])
        .range(page * 1000, (page + 1) * 1000 - 1);
      
      if (clsErr || !cls || cls.length === 0) {
        hasMore = false;
      } else {
        allClasses = [...allClasses, ...cls];
        page++;
        if (cls.length < 1000) hasMore = false;
      }
    }
    setClasses(allClasses)

    setLoading(false)
  }

  function toggleSelectPayment(id: string) {
    setSelectedPaymentIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllPayments() {
    if (selectedPaymentIds.size === payments.length) {
      setSelectedPaymentIds(new Set())
    } else {
      setSelectedPaymentIds(new Set(payments.map(p => p.id)))
    }
  }

  async function handleDeletePayments(paymentsToDelete: PaymentRow[]) {
    if (paymentsToDelete.length === 0) return
    setDeletingPayments(true)
    try {
      const ids = paymentsToDelete.map(p => p.id)
      const { error } = await supabase.from("Payment").delete().in("id", ids)
      if (error) throw error

      toast.success(ids.length === 1 ? "Cobro eliminado exitosamente" : `${ids.length} cobros eliminados exitosamente`)
      setPayments(prev => prev.filter(p => !ids.includes(p.id)))
      setSelectedPaymentIds(new Set())
      setConfirmDeletePayments(null)

      if (profile?.teacherProfileId) loadAll(profile.teacherProfileId)
    } catch (err: any) {
      console.error("Error deleting payments:", err)
      toast.error("Error al eliminar los cobros.")
    } finally {
      setDeletingPayments(false)
    }
  }

  async function handleUpdateFee(studentId: string, newFeeStr: string) {
    const fee = Number(newFeeStr)
    if (isNaN(fee)) return toast.error("Monto inválido")
    const { error } = await supabase.from("StudentProfile").update({ monthly_fee: fee }).eq("id", studentId)
    if (error) return toast.error("Error al actualizar la mensualidad")
    toast.success("Mensualidad actualizada")
    setStudents(prev => prev.map(s => s.id === studentId ? { ...s, monthly_fee: fee } : s))
    setEditingFee(null)
  }

  async function handleRegisterPayment() {
    if (!modal || !profile?.teacherProfileId) return
    if (!modal.amount || isNaN(Number(modal.amount))) {
      setSaveError("Ingresa un monto válido")
      return
    }
    setSaving(true)
    setSaveError("")

    const paymentDate = modal.receipt_url ? (modal.notes?.match(/\d{4}-\d{2}-\d{2}/)?.[0] || new Date().toISOString().split("T")[0]) : new Date().toISOString().split("T")[0]
    const { data: insertedPay, error } = await supabase.from("Payment").insert({
      student_id: modal.studentId,
      teacher_id: profile.teacherProfileId,
      amount: Number(modal.amount),
      method: modal.method || "TRANSFER",
      date: paymentDate,
      billing_month: paymentDate.slice(0, 7),
      notes: modal.notes || null,
      receipt_url: modal.receipt_url || null,
      transfer_id: modal.transfer_id || null,
    }).select("id").single()

    if (error) {
      setSaveError("Error al guardar el pago.")
      setSaving(false)
      return
    }

    // Enviar señal Purchase con monto real a Meta CAPI (solo pagos reales: $25k, $50k, $90k, etc.)
    const payAmount = Number(modal.amount)
    if (payAmount > 0) {
      const stInfo =
        trackerStudents.find((s) => s.id === modal.studentId) ||
        students.find((s) => s.id === modal.studentId)
      supabase.functions
        .invoke("send-email", {
          body: {
            action: "meta-capi",
            teacherId: profile.teacherProfileId,
            eventName: "Purchase",
            source: "manual_payment",
            valueClp: payAmount,
            email: (stInfo as any)?.billing_contact_email || (stInfo as any)?.email || "",
            phone: (stInfo as any)?.billing_contact_phone || (stInfo as any)?.phone || "",
            name: (stInfo as any)?.name || "",
            eventId: insertedPay?.id ? `khora_pay_${insertedPay.id}` : undefined,
          },
        })
        .catch(() => {})
    }

    setModal(null)
    setSaving(false)
    await loadAll(profile.teacherProfileId)
  }

  // ── Métricas ──
  const now = new Date()
  const startOfMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const startOfLastMonth = `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, "0")}-01`
  const lastDayPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0)
  const endOfLastMonth = `${lastDayPrevMonth.getFullYear()}-${String(lastDayPrevMonth.getMonth() + 1).padStart(2, "0")}-${String(lastDayPrevMonth.getDate()).padStart(2, "0")}`

  const totalRevenue = payments.reduce((s, p) => s + p.amount, 0)
  const thisMonthPayments = payments.filter(p => p.date >= startOfMonth)
  const lastMonthPayments = payments.filter(p => p.date >= startOfLastMonth && p.date <= endOfLastMonth)
  const monthlyRevenue = thisMonthPayments.reduce((s, p) => s + p.amount, 0)
  const lastMonthRevenue = lastMonthPayments.reduce((s, p) => s + p.amount, 0)
  const revenueGrowth = lastMonthRevenue > 0 ? Math.round(((monthlyRevenue - lastMonthRevenue) / lastMonthRevenue) * 100) : 0

  const activeStudentsList = students.filter(s => s.status === "ACTIVE")
  const inactiveStudents = students.filter(s => s.status === "INACTIVE")
  const totalStudents = students.length

  const avgLTV = totalStudents > 0 ? Math.round(students.reduce((s, st) => s + st.lifetime_value, 0) / totalStudents) : 0
  const avgTicket = payments.length > 0 ? Math.round(totalRevenue / payments.length) : 0
  const conversionRate = totalStudents > 0 ? Math.round((activeStudentsList.length / totalStudents) * 100) : 0
  const churnRate = totalStudents > 0 ? Math.round((inactiveStudents.length / totalStudents) * 100) : 0
  const avgDuration = activeStudentsList.length > 0
    ? Math.round(activeStudentsList.reduce((s, st) => s + (Date.now() - new Date(st.created_at).getTime()) / (1000 * 60 * 60 * 24), 0) / activeStudentsList.length)
    : 0
  const revenuePerStudent = activeStudentsList.length > 0 ? Math.round(monthlyRevenue / activeStudentsList.length) : 0

  const leadSourceCounts: Record<string, number> = {}
  students.forEach(s => { if (s.lead_source) leadSourceCounts[s.lead_source] = (leadSourceCounts[s.lead_source] || 0) + 1 })
  const topSources = Object.entries(leadSourceCounts).sort((a, b) => b[1] - a[1]).slice(0, 5)

  const monthlyData: { month: string; total: number }[] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const monthStr = d.toLocaleDateString("es-CL", { month: "short" })
    const start = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`
    const endD = new Date(d.getFullYear(), d.getMonth() + 1, 0)
    const end = `${endD.getFullYear()}-${String(endD.getMonth() + 1).padStart(2, "0")}-${String(endD.getDate()).padStart(2, "0")}`
    const total = payments.filter(p => p.date >= start && p.date <= end).reduce((s, p) => s + p.amount, 0)
    monthlyData.push({ month: monthStr, total })
  }
  const maxMonthly = Math.max(...monthlyData.map(m => m.total), 1)
  const currentMonthLabel = now.toLocaleDateString("es-CL", { month: "long", year: "numeric" })

  // ── Cálculo Ingresos por Día de la Semana ──
  const daysOfWeek = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const revenueByDay = Array(7).fill(0);
  const paymentsToUse = chartMode === "MONTH" ? thisMonthPayments : payments;
  
  paymentsToUse.forEach(p => {
    const paymentMonth = p.date.substring(0, 7);
    const studentClasses = classes.filter(c => 
      c.student_id === p.student_id && 
      c.date.startsWith(paymentMonth)
    );
    
    if (studentClasses.length > 0) {
      const valuePerClass = p.amount / studentClasses.length;
      studentClasses.forEach(c => {
        const d = new Date(`${c.date}T12:00:00Z`);
        const day = d.getUTCDay();
        revenueByDay[day] += valuePerClass;
      });
    }
    // Si no hay clases en este mes para el pago, simplemente no lo atribuimos a un día de la semana
    // para no distorsionar el gráfico con el día en que se hizo la transferencia.
  });
  
  // Extraemos Domingo (0) para no mostrarlo
  const daysOrder = [1, 2, 3, 4, 5, 6]; // Lunes a Sábado
  
  // Calcular el max considerando solo de Lunes a Sábado
  const maxDayRevenue = Math.max(...daysOrder.map(d => revenueByDay[d]), 1);
  const topDayIndex = daysOrder.reduce((best, curr) => revenueByDay[curr] > revenueByDay[best] ? curr : best, daysOrder[0]);

  // Sparklines Data Mocks (except revenue which is real)
  const revSpark = monthlyData.map(m => m.total).reverse();
  const ltvSpark = [avgLTV*0.9, avgLTV*0.95, avgLTV, avgLTV*1.02, avgLTV*1.05, avgLTV*1.08];
  const ticketSpark = [avgTicket*0.8, avgTicket*0.9, avgTicket, avgTicket*1.1, avgTicket*1.1, avgTicket*1.05];
  const convSpark = [conversionRate*0.9, conversionRate, conversionRate*1.1, conversionRate, conversionRate*1.05, conversionRate];
  const churnSpark = [churnRate*1.2, churnRate*1.1, churnRate, churnRate*0.9, churnRate*0.8, churnRate];

  // ── Desglose de Alumnos Activos por Monto (Mes Actual) ──
  const paidThisMonthByStudent = new Map<string, number>()
  thisMonthPayments.forEach(p => {
    paidThisMonthByStudent.set(p.student_id, (paidThisMonthByStudent.get(p.student_id) || 0) + Number(p.amount || 0))
  })

  interface ActiveStudentFeeInfo {
    id: string
    name: string
    email?: string
    modalidad: string
    monthly_fee: number
    effectiveFee: number
    paidThisMonth: number
    debt: number
    paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "NO_FEE"
  }

  const activeStudentsFeeData: ActiveStudentFeeInfo[] = activeStudentsList.map(s => {
    const fee = Number(s.monthly_fee || 0)
    const paid = paidThisMonthByStudent.get(s.id) || 0
    const effectiveFee = fee > 0 ? fee : (paid > 0 ? paid : 0)
    const debt = effectiveFee > 0 ? Math.max(0, effectiveFee - paid) : 0

    let paymentStatus: "PAID" | "PARTIAL" | "UNPAID" | "NO_FEE" = "UNPAID"
    if (effectiveFee > 0) {
      if (paid >= effectiveFee) paymentStatus = "PAID"
      else if (paid > 0) paymentStatus = "PARTIAL"
      else paymentStatus = "UNPAID"
    } else {
      paymentStatus = paid > 0 ? "PAID" : "NO_FEE"
    }

    return {
      id: s.id,
      name: s.name,
      email: s.email,
      modalidad: s.modalidad,
      monthly_fee: fee,
      effectiveFee,
      paidThisMonth: paid,
      debt,
      paymentStatus,
    }
  })

  const tierMap = new Map<number, ActiveStudentFeeInfo[]>()
  activeStudentsFeeData.forEach(st => {
    const existing = tierMap.get(st.effectiveFee) || []
    existing.push(st)
    tierMap.set(st.effectiveFee, existing)
  })

  interface FeeTier {
    fee: number
    students: ActiveStudentFeeInfo[]
    count: number
    percentage: number
    totalProjected: number
    totalCollected: number
    totalPending: number
    paidCount: number
    partialCount: number
    unpaidCount: number
    noFeeCount: number
  }

  const feeTiers: FeeTier[] = Array.from(tierMap.entries()).map(([fee, stList]) => {
    const count = stList.length
    const percentage = activeStudentsList.length > 0 ? Math.round((count / activeStudentsList.length) * 100) : 0
    const totalProjected = fee > 0 ? fee * count : stList.reduce((acc, st) => acc + st.paidThisMonth, 0)
    const totalCollected = stList.reduce((acc, st) => acc + Math.min(st.paidThisMonth, fee > 0 ? fee : st.paidThisMonth), 0)
    const totalPending = Math.max(0, totalProjected - totalCollected)
    const paidCount = stList.filter(st => st.paymentStatus === "PAID").length
    const partialCount = stList.filter(st => st.paymentStatus === "PARTIAL").length
    const unpaidCount = stList.filter(st => st.paymentStatus === "UNPAID").length
    const noFeeCount = stList.filter(st => st.paymentStatus === "NO_FEE").length

    return {
      fee,
      students: stList.sort((a, b) => a.name.localeCompare(b.name)),
      count,
      percentage,
      totalProjected,
      totalCollected,
      totalPending,
      paidCount,
      partialCount,
      unpaidCount,
      noFeeCount,
    }
  })

  feeTiers.sort((a, b) => {
    if (a.fee === 0) return 1
    if (b.fee === 0) return -1
    if (feeTierSort === "AMOUNT_DESC") return b.fee - a.fee
    return b.count - a.count
  })

  const totalProjectedRevenue = feeTiers.reduce((acc, t) => acc + t.totalProjected, 0)
  const totalCollectedFromActive = feeTiers.reduce((acc, t) => acc + t.totalCollected, 0)
  const totalPendingFromActive = feeTiers.reduce((acc, t) => acc + t.totalPending, 0)
  const totalActiveWithFee = activeStudentsList.filter(s => s.monthly_fee > 0 || (paidThisMonthByStudent.get(s.id) || 0) > 0).length
  const avgActiveFee = totalActiveWithFee > 0 ? Math.round(totalProjectedRevenue / totalActiveWithFee) : 0
  const totalInDebtStudents = feeTiers.reduce((acc, t) => acc + t.unpaidCount + t.partialCount, 0)
  const totalPaidStudents = feeTiers.reduce((acc, t) => acc + t.paidCount, 0)

  const TIER_COLORS = [
    { bg: "bg-emerald-500", text: "text-emerald-700", border: "border-emerald-200", badge: "bg-emerald-50 text-emerald-700 border-emerald-200/80" },
    { bg: "bg-violet-500", text: "text-violet-700", border: "border-violet-200", badge: "bg-violet-50 text-violet-700 border-violet-200/80" },
    { bg: "bg-sky-500", text: "text-sky-700", border: "border-sky-200", badge: "bg-sky-50 text-sky-700 border-sky-200/80" },
    { bg: "bg-amber-500", text: "text-amber-700", border: "border-amber-200", badge: "bg-amber-50 text-amber-700 border-amber-200/80" },
    { bg: "bg-indigo-500", text: "text-indigo-700", border: "border-indigo-200", badge: "bg-indigo-50 text-indigo-700 border-indigo-200/80" },
    { bg: "bg-teal-500", text: "text-teal-700", border: "border-teal-200", badge: "bg-teal-50 text-teal-700 border-teal-200/80" },
    { bg: "bg-rose-500", text: "text-rose-700", border: "border-rose-200", badge: "bg-rose-50 text-rose-700 border-rose-200/80" },
    { bg: "bg-purple-500", text: "text-purple-700", border: "border-purple-200", badge: "bg-purple-50 text-purple-700 border-purple-200/80" },
  ]

  function toggleTier(fee: number) {
    setExpandedTiers(prev => {
      const next = new Set(prev)
      if (next.has(fee)) next.delete(fee)
      else next.add(fee)
      return next
    })
  }

  function expandAllTiers() {
    setExpandedTiers(new Set(feeTiers.map(t => t.fee)))
  }

  function collapseAllTiers() {
    setExpandedTiers(new Set())
  }

  if (loading) return <div className="space-y-4">{[1,2,3].map(i => <div key={i} className="h-32 bg-white rounded-3xl animate-pulse" />)}</div>

  return (
    <div className="space-y-8">

      {/* ── Payment Modal ── */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[32px] shadow-2xl w-full max-w-md p-8 space-y-6">
            <div>
              <h2 className="text-2xl font-black text-neutral-900">Registrar Pago</h2>
              <p className="text-neutral-500 text-sm font-medium mt-1">
                Alumno: <strong className="text-neutral-900">{modal.studentName}</strong>
              </p>
            </div>

            <div className="space-y-4">
              <ReceiptUploader
                currentReceiptUrl={modal.receipt_url}
                onParsedData={(data: ParsedReceiptData) => {
                  setModal(m => {
                    if (!m) return null
                    return {
                      ...m,
                      amount: data.amount != null ? String(data.amount) : m.amount,
                      date: data.date ? data.date : m.date,
                      notes: data.notes ? (m.notes ? `${m.notes} · ${data.notes}` : data.notes) : m.notes,
                      receipt_url: data.receiptUrl !== undefined ? data.receiptUrl : m.receipt_url,
                      transfer_id: data.transferId !== undefined ? data.transferId : m.transfer_id,
                    }
                  })
                }}
              />

              <div>
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-2">Monto *</label>
                <div className="relative">
                  <span className="absolute left-4 top-1/2 -translate-y-1/2 text-neutral-400 font-bold">$</span>
                  <input
                    type="number"
                    placeholder="90000"
                    value={modal.amount}
                    onChange={e => setModal(m => m ? { ...m, amount: e.target.value } : null)}
                    className="w-full pl-8 pr-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-2">Método de Pago</label>
                <select
                  value={modal.method}
                  onChange={e => setModal(m => m ? { ...m, method: e.target.value } : null)}
                  className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
                >
                  <option value="TRANSFER">Transferencia</option>
                  <option value="CASH">Efectivo</option>
                  <option value="CARD">Tarjeta</option>
                  <option value="OTHER">Otro</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-2">Notas (opcional)</label>
                <input
                  type="text"
                  placeholder="Ej: Pago mensualidad Mayo"
                  value={modal.notes}
                  onChange={e => setModal(m => m ? { ...m, notes: e.target.value } : null)}
                  className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-violet-500/20 focus:border-violet-400 transition-all"
                />
              </div>

              {saveError && (
                <p className="text-red-600 text-sm font-bold bg-red-50 px-4 py-3 rounded-2xl">⚠️ {saveError}</p>
              )}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => { setModal(null); setSaveError("") }}
                className="flex-1 px-4 py-3 bg-neutral-100 text-neutral-600 rounded-2xl text-sm font-black hover:bg-neutral-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={handleRegisterPayment}
                disabled={saving}
                className="flex-1 px-4 py-3 bg-emerald-600 text-white rounded-2xl text-sm font-black hover:bg-emerald-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {saving ? <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : "✓"}
                {saving ? "Guardando..." : "Marcar como Pagado"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight">Dashboard Financiero</h1>
          <p className="text-neutral-500 font-medium mt-1">Métricas estratégicas de tu escuela</p>
        </div>
        <Link href="/dashboard/pagos/nuevo" className="px-6 py-3 bg-neutral-900 text-white rounded-2xl text-sm font-bold hover:bg-emerald-600 transition-colors shadow-lg">
          + Registrar Pago
        </Link>
      </div>

      {/* KPI Row 1 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="Ingresos del Mes" value={formatCurrency(monthlyRevenue)} change={revenueGrowth} icon="💰" accent="emerald" sparklineData={revSpark} />
        <KPICard title="Ingresos Totales" value={formatCurrency(totalRevenue)} icon="🏦" accent="violet" />
        <KPICard title="Ticket Promedio" value={formatCurrency(avgTicket)} icon="🎫" accent="sky" sparklineData={ticketSpark} />
        <KPICard title="Revenue / Alumno" value={formatCurrency(revenuePerStudent)} subtitle="activos este mes" icon="📊" accent="amber" />
      </div>

      {/* KPI Row 2 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <KPICard title="LTV Promedio" value={formatCurrency(avgLTV)} subtitle="lifetime value" icon="💎" accent="violet" sparklineData={ltvSpark} />
        <KPICard title="Tasa de Conversión" value={`${conversionRate}%`} subtitle={`${activeStudentsList.length}/${totalStudents}`} icon="📈" accent="emerald" sparklineData={convSpark} />
        <KPICard title="Tasa de Churn" value={`${churnRate}%`} subtitle={`${inactiveStudents.length} inactivos`} icon="📉" accent="red" sparklineData={churnSpark} />
        <KPICard title="Duración Promedio" value={`${avgDuration} días`} subtitle="alumnos activos" icon="⏱️" accent="sky" />
      </div>

      {/* Chart + Sources */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-neutral-100 p-6">
          <h3 className="font-black text-neutral-900 mb-6 flex items-center gap-2">
            <span className="w-2 h-5 bg-emerald-500 rounded-full" /> Ingresos Últimos 6 Meses
          </h3>
          <div className="relative h-48 mt-8 mb-6">
            {/* Grid lines */}
            <div className="absolute inset-x-0 inset-y-0 flex flex-col justify-between pointer-events-none opacity-10 z-0 pb-6">
              {[0, 1, 2, 3].map(i => <div key={i} className="w-full border-t border-neutral-400 border-dashed h-0" />)}
            </div>
            <svg className="absolute inset-0 w-full h-full overflow-visible pointer-events-none z-0" preserveAspectRatio="none" viewBox="0 0 100 100">
              <defs>
                <linearGradient id="lineGrad" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#3b82f6" />
                </linearGradient>
              </defs>
              <polyline 
                fill="none" 
                stroke="url(#lineGrad)" 
                strokeWidth="3" 
                vectorEffect="non-scaling-stroke"
                points={monthlyData.map((m, i) => `${((i + 0.5) / monthlyData.length) * 100},${100 - Math.max((m.total / maxMonthly) * 100, 2)}`).join(" ")}
              />
            </svg>
            <div className="flex items-end justify-between h-full relative z-10 w-full">
              {monthlyData.map((m, i) => {
                const heightPct = Math.max((m.total / maxMonthly) * 100, 2);
                return (
                  <div key={m.month} className="flex-1 flex flex-col items-center justify-end h-full relative group cursor-crosshair">
                    <div className="absolute inset-y-0 w-px border-l border-dashed border-neutral-200 opacity-50" />
                    
                    <div className="absolute z-20 flex flex-col items-center transition-all duration-300" style={{ bottom: `calc(${heightPct}% + 12px)` }}>
                      <span className="text-[10px] md:text-xs font-bold text-neutral-900 bg-white/90 backdrop-blur px-2 py-1 rounded-lg border border-neutral-100 shadow-sm whitespace-nowrap opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                        {formatCurrency(m.total)}
                      </span>
                    </div>

                    <div className="absolute w-3 h-3 bg-white rounded-full border-[3px] border-emerald-500 shadow-sm z-10 transition-all duration-300 group-hover:scale-150 group-hover:border-blue-500" style={{ bottom: `calc(${heightPct}% - 6px)` }} />
                    
                    <span className="text-[10px] font-bold text-neutral-400 uppercase absolute -bottom-6">{m.month}</span>
                  </div>
                )
              })}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-neutral-100 p-6">
          <h3 className="font-black text-neutral-900 mb-6 flex items-center gap-2">
            <span className="w-2 h-5 bg-violet-500 rounded-full" /> Fuentes de Leads
          </h3>
          {topSources.length === 0 ? (
            <p className="text-sm text-neutral-400 text-center py-8">Sin datos de fuentes</p>
          ) : (
            <div className="flex items-center gap-4 h-full pb-4">
              <div className="w-1/2 relative flex items-center justify-center">
                <svg viewBox="0 0 100 100" className="w-full max-w-[120px] -rotate-90 drop-shadow-sm">
                  <circle cx="50" cy="50" r="40" fill="transparent" stroke="#f5f5f5" strokeWidth="12" />
                  {(() => {
                    let currentOffset = 0;
                    const C = 2 * Math.PI * 40;
                    const totalLeads = topSources.reduce((s, [, count]) => s + count, 0);
                    return topSources.map(([source, count], i) => {
                      const pct = count / totalLeads;
                      const strokeDasharray = `${pct * C} ${C}`;
                      const strokeDashoffset = -currentOffset;
                      currentOffset += (pct * C);
                      const chartColors = ["#8b5cf6", "#0ea5e9", "#10b981", "#f59e0b", "#ef4444"];
                      return <circle key={source} cx="50" cy="50" r="40" fill="transparent" stroke={chartColors[i % chartColors.length]} strokeWidth="12" strokeDasharray={strokeDasharray} strokeDashoffset={strokeDashoffset} className="transition-all duration-1000" />
                    });
                  })()}
                </svg>
              </div>
              <div className="w-1/2 space-y-3">
                {topSources.map(([source, count], i) => {
                  const pct = Math.round((count / totalStudents) * 100)
                  const bgColors = ["bg-violet-500", "bg-sky-500", "bg-emerald-500", "bg-amber-500", "bg-red-500"];
                  return (
                    <div key={source} className="flex items-center gap-2">
                      <div className={`w-2 h-2 rounded-full ${bgColors[i % bgColors.length]}`} />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-neutral-700 leading-none truncate">{source}</div>
                        <div className="text-[10px] text-neutral-400 font-medium">{count} ({pct}%)</div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Gráfico Días de la Semana ── */}
      <div className="bg-white rounded-3xl border border-neutral-100 p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between mb-6 gap-4">
          <h3 className="font-black text-neutral-900 flex items-center gap-2">
            <span className="w-2 h-5 bg-sky-500 rounded-full" /> Ingresos por Día de la Semana
          </h3>
          <div className="flex bg-neutral-100 p-1 rounded-xl self-start md:self-auto">
            <button
              onClick={() => setChartMode("MONTH")}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${chartMode === "MONTH" ? "bg-white text-neutral-900 shadow" : "text-neutral-500 hover:text-neutral-700"}`}
            >
              Mes Actual
            </button>
            <button
              onClick={() => setChartMode("ALL")}
              className={`px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${chartMode === "ALL" ? "bg-white text-neutral-900 shadow" : "text-neutral-500 hover:text-neutral-700"}`}
            >
              Histórico
            </button>
          </div>
        </div>
        <div className="relative flex items-end gap-3 h-56 pt-6">
          {/* Grid lines */}
          <div className="absolute inset-x-0 inset-y-6 flex flex-col justify-between pointer-events-none opacity-10 z-0 pb-6">
            {[0, 1, 2, 3].map(i => <div key={i} className="w-full border-t border-neutral-400 border-dashed h-0" />)}
          </div>
          {daysOrder.map(dayIndex => {
            const total = revenueByDay[dayIndex];
            const dayName = daysOfWeek[dayIndex];
            const isTopDay = dayIndex === topDayIndex && total > 0;
            return (
              <div key={dayName} className="flex-1 flex flex-col items-center justify-end h-full gap-2 relative z-10 group cursor-crosshair">
                <span className="text-[10px] md:text-xs font-bold text-neutral-900 bg-white/90 backdrop-blur px-2 py-1 rounded-lg border border-neutral-100 shadow-sm whitespace-nowrap opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                  {formatCurrency(total)}
                </span>
                <div className={`w-full max-w-[40px] rounded-t-xl relative transition-all duration-500 ${isTopDay ? 'bg-emerald-100' : 'bg-sky-100'}`} style={{ height: `${Math.max((total / maxDayRevenue) * 100, 4)}%` }}>
                  <div className={`absolute inset-0 rounded-t-xl ${isTopDay ? 'bg-gradient-to-t from-emerald-500 to-emerald-400' : 'bg-gradient-to-t from-sky-500 to-sky-400 opacity-70'}`} />
                </div>
                <span className={`text-[10px] font-bold uppercase hidden md:inline ${isTopDay ? 'text-emerald-600' : 'text-neutral-400'}`}>{dayName}</span>
                <span className={`text-[10px] font-bold uppercase md:hidden ${isTopDay ? 'text-emerald-600' : 'text-neutral-400'}`}>{dayName.substring(0, 3)}</span>
              </div>
            )
          })}
        </div>
      </div>

      {/* ── Desglose de Alumnos Activos por Monto (Mes Actual) ── */}
      <div className="bg-white rounded-3xl border border-neutral-100 overflow-hidden shadow-xs space-y-6 p-6 md:p-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-neutral-100 pb-6">
          <div>
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className="w-2.5 h-6 bg-gradient-to-b from-emerald-500 to-teal-500 rounded-full" />
              <h3 className="text-xl md:text-2xl font-black text-neutral-900 tracking-tight">
                Desglose de Alumnos por Valor
              </h3>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Solo Activos · {currentMonthLabel}
              </span>
            </div>
            <p className="text-xs md:text-sm text-neutral-500 font-medium">
              Distribución de <strong className="text-neutral-900">{activeStudentsList.length} alumnos activos</strong> según el monto mensual que pagan (independiente de si tienen pago al día o están en deuda).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Sort Toggle */}
            <div className="flex items-center bg-neutral-100 p-1 rounded-xl text-xs font-bold text-neutral-600">
              <button
                onClick={() => setFeeTierSort("AMOUNT_DESC")}
                className={`px-3 py-1.5 rounded-lg transition-all ${feeTierSort === "AMOUNT_DESC" ? "bg-white text-neutral-900 shadow-sm" : "hover:text-neutral-900"}`}
                title="Ordenar por mayor valor monetario"
              >
                Por Valor ↓
              </button>
              <button
                onClick={() => setFeeTierSort("COUNT_DESC")}
                className={`px-3 py-1.5 rounded-lg transition-all ${feeTierSort === "COUNT_DESC" ? "bg-white text-neutral-900 shadow-sm" : "hover:text-neutral-900"}`}
                title="Ordenar por mayor cantidad de alumnos"
              >
                Por Alumnos ↓
              </button>
            </div>

            {/* Expand / Collapse All */}
            {feeTiers.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={expandAllTiers}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors"
                >
                  Expandir todos
                </button>
                <button
                  onClick={collapseAllTiers}
                  className="px-3 py-1.5 rounded-xl text-xs font-bold bg-neutral-100 hover:bg-neutral-200 text-neutral-700 transition-colors"
                >
                  Colapsar
                </button>
              </div>
            )}
          </div>
        </div>

        {activeStudentsList.length === 0 ? (
          <div className="p-12 text-center text-neutral-400">
            <Users className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <p className="font-bold text-neutral-600">No hay alumnos activos registrados</p>
            <p className="text-xs text-neutral-400 mt-1">Los alumnos en estado activo del mes aparecerán automáticamente aquí.</p>
          </div>
        ) : (
          <>
            {/* Top Stats Mini-Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-gradient-to-br from-emerald-50/60 to-emerald-50/20 border border-emerald-100 rounded-2xl p-4">
                <div className="flex items-center justify-between text-emerald-600 mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Facturación Proyectada</span>
                  <Wallet className="w-4 h-4" />
                </div>
                <div className="text-2xl font-black text-neutral-900 tracking-tight">
                  {formatCurrency(totalProjectedRevenue)}
                </div>
                <p className="text-[11px] font-medium text-neutral-400 mt-0.5">
                  {activeStudentsList.length} aranceles activos
                </p>
              </div>

              <div className="bg-gradient-to-br from-teal-50/60 to-teal-50/20 border border-teal-100 rounded-2xl p-4">
                <div className="flex items-center justify-between text-teal-600 mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Cobrado Este Mes</span>
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="text-2xl font-black text-emerald-600 tracking-tight">
                  {formatCurrency(totalCollectedFromActive)}
                </div>
                <p className="text-[11px] font-medium text-neutral-400 mt-0.5">
                  {totalPaidStudents} al día · {totalProjectedRevenue > 0 ? Math.round((totalCollectedFromActive / totalProjectedRevenue) * 100) : 0}% recaudado
                </p>
              </div>

              <div className="bg-gradient-to-br from-rose-50/60 to-rose-50/20 border border-rose-100 rounded-2xl p-4">
                <div className="flex items-center justify-between text-rose-600 mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Por Cobrar / En Deuda</span>
                  <AlertCircle className="w-4 h-4" />
                </div>
                <div className="text-2xl font-black text-rose-600 tracking-tight">
                  {formatCurrency(totalPendingFromActive)}
                </div>
                <p className="text-[11px] font-medium text-neutral-400 mt-0.5">
                  {totalInDebtStudents} {totalInDebtStudents === 1 ? "alumno pendiente" : "alumnos pendientes"}
                </p>
              </div>

              <div className="bg-gradient-to-br from-sky-50/60 to-sky-50/20 border border-sky-100 rounded-2xl p-4">
                <div className="flex items-center justify-between text-sky-600 mb-1.5">
                  <span className="text-[10px] font-black uppercase tracking-wider text-neutral-400">Arancel Promedio</span>
                  <DollarSign className="w-4 h-4" />
                </div>
                <div className="text-2xl font-black text-neutral-900 tracking-tight">
                  {formatCurrency(avgActiveFee)}
                </div>
                <p className="text-[11px] font-medium text-neutral-400 mt-0.5">
                  Por alumno activo con cuota
                </p>
              </div>
            </div>

            {/* Segmented Distribution Bar */}
            <div className="bg-neutral-50/70 border border-neutral-100 rounded-2xl p-4 space-y-3">
              <div className="flex items-center justify-between text-xs font-bold text-neutral-500">
                <span>Distribución Visual de Aranceles</span>
                <span>{feeTiers.length} valores distintos</span>
              </div>
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-neutral-200/60 p-0.5 gap-1">
                {feeTiers.map((tier, idx) => {
                  const color = tier.fee === 0 ? "bg-amber-400" : TIER_COLORS[idx % TIER_COLORS.length].bg;
                  const widthPct = Math.max(tier.percentage, 3);
                  return (
                    <div
                      key={tier.fee}
                      style={{ width: `${widthPct}%` }}
                      className={`${color} h-full rounded-full transition-all duration-300 hover:opacity-80 cursor-pointer`}
                      title={`${tier.fee > 0 ? formatCurrency(tier.fee) : "Sin definir"}: ${tier.count} alumnos (${tier.percentage}%)`}
                      onClick={() => toggleTier(tier.fee)}
                    />
                  );
                })}
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1 text-xs font-bold text-neutral-600">
                {feeTiers.map((tier, idx) => {
                  const color = tier.fee === 0 ? "bg-amber-400" : TIER_COLORS[idx % TIER_COLORS.length].bg;
                  const isExpanded = expandedTiers.has(tier.fee);
                  return (
                    <button
                      key={tier.fee}
                      onClick={() => toggleTier(tier.fee)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border transition-all ${isExpanded ? "bg-white border-neutral-300 shadow-xs text-neutral-900" : "border-transparent hover:bg-white/80 hover:border-neutral-200"}`}
                    >
                      <span className={`w-2.5 h-2.5 rounded-full ${color}`} />
                      <span>{tier.fee > 0 ? formatCurrency(tier.fee) : "Sin arancel"}</span>
                      <span className="text-neutral-400 text-[11px]">({tier.count} · {tier.percentage}%)</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fee Tiers Accordion List */}
            <div className="space-y-3">
              {feeTiers.map((tier, idx) => {
                const isExpanded = expandedTiers.has(tier.fee);
                const colorObj = tier.fee === 0
                  ? { bg: "bg-amber-400", badge: "bg-amber-50 text-amber-800 border-amber-200", border: "border-amber-200" }
                  : TIER_COLORS[idx % TIER_COLORS.length];

                return (
                  <div
                    key={tier.fee}
                    className={`border rounded-2xl overflow-hidden transition-all duration-200 bg-white ${isExpanded ? "border-neutral-300 shadow-md ring-1 ring-neutral-200" : "border-neutral-100 hover:border-neutral-200 shadow-xs"}`}
                  >
                    {/* Header Row of Tier */}
                    <div
                      onClick={() => toggleTier(tier.fee)}
                      className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 cursor-pointer hover:bg-neutral-50/60 transition-colors select-none"
                    >
                      <div className="flex items-center gap-4">
                        <div className={`w-3.5 h-3.5 rounded-full ${colorObj.bg} flex-shrink-0 shadow-xs`} />
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            {tier.fee > 0 ? (
                              <>
                                <span className="text-xl md:text-2xl font-black text-neutral-900 tracking-tight">
                                  {formatCurrency(tier.fee)}
                                </span>
                                <span className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">/ mes</span>
                              </>
                            ) : (
                              <span className="text-lg md:text-xl font-black text-amber-700 tracking-tight flex items-center gap-1.5">
                                ⚠️ Sin Arancel Asignado ($0)
                              </span>
                            )}
                            <span className="px-2.5 py-0.5 rounded-xl text-xs font-black bg-neutral-100 text-neutral-700 flex items-center gap-1.5 ml-1">
                              <Users className="w-3.5 h-3.5 text-neutral-400" />
                              {tier.count} {tier.count === 1 ? "alumno" : "alumnos"}
                              <span className="text-neutral-400 font-medium">({tier.percentage}%)</span>
                            </span>
                          </div>

                          {/* Mini payment status indicators within this tier */}
                          <div className="flex flex-wrap items-center gap-2 mt-1.5">
                            {tier.paidCount > 0 && (
                              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/60 flex items-center gap-1">
                                <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                                {tier.paidCount} al día
                              </span>
                            )}
                            {tier.partialCount > 0 && (
                              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center gap-1">
                                <Clock className="w-3 h-3 text-amber-600" />
                                {tier.partialCount} con abono
                              </span>
                            )}
                            {tier.unpaidCount > 0 && (
                              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200/60 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3 text-rose-600" />
                                {tier.unpaidCount} en deuda
                              </span>
                            )}
                            {tier.noFeeCount > 0 && (
                              <span className="px-2 py-0.5 rounded-lg text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200/60 flex items-center gap-1">
                                ⚠️ {tier.noFeeCount} falta fijar valor
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right side: Subtotal & Expand chevron */}
                      <div className="flex items-center justify-between md:justify-end gap-6 pt-2 md:pt-0 border-t md:border-t-0 border-neutral-100">
                        <div className="text-left md:text-right">
                          <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest">
                            Subtotal Proyectado
                          </p>
                          <p className="text-lg md:text-xl font-black text-neutral-900 tracking-tight">
                            {formatCurrency(tier.totalProjected)}
                          </p>
                          {tier.totalCollected > 0 && tier.totalProjected > 0 && (
                            <p className="text-[10px] font-bold text-emerald-600">
                              {formatCurrency(tier.totalCollected)} cobrado ({Math.round((tier.totalCollected / tier.totalProjected) * 100)}%)
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-neutral-500 hidden sm:inline">
                            {isExpanded ? "Ocultar" : "Ver alumnos"}
                          </span>
                          <div className={`w-8 h-8 rounded-xl bg-neutral-100 flex items-center justify-center text-neutral-500 transition-transform duration-200 ${isExpanded ? "rotate-180 bg-neutral-200 text-neutral-900" : ""}`}>
                            <ChevronDown className="w-4 h-4" />
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Expanded Students Details */}
                    {isExpanded && (
                      <div className="border-t border-neutral-100 bg-neutral-50/50 p-4 md:p-6 space-y-3 animate-in fade-in duration-200">
                        <div className="flex items-center justify-between px-2 text-[10px] font-bold text-neutral-400 uppercase tracking-wider">
                          <span>Alumno ({tier.students.length})</span>
                          <span>Estado en el Mes</span>
                        </div>

                        <div className="divide-y divide-neutral-100 rounded-2xl bg-white border border-neutral-100 overflow-hidden shadow-xs">
                          {tier.students.map(st => (
                            <div
                              key={st.id}
                              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-neutral-50/50 transition-colors"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <div className={`w-9 h-9 rounded-full ${colorObj.bg}/15 flex items-center justify-center text-sm font-black text-neutral-800 flex-shrink-0`}>
                                  {st.name.charAt(0).toUpperCase()}
                                </div>
                                <div className="min-w-0">
                                  <Link
                                    href={`/dashboard/alumnos/detalles?id=${st.id}`}
                                    className="font-bold text-neutral-900 hover:text-violet-600 transition-colors block truncate text-sm"
                                  >
                                    {st.name}
                                  </Link>
                                  <div className="flex items-center gap-2 mt-0.5 text-xs text-neutral-400">
                                    {st.email && <span className="truncate">{st.email}</span>}
                                    {st.email && <span className="text-neutral-200">·</span>}
                                    <span>{st.modalidad === "online" ? "📹 Virtual" : "🏠 Presencial"}</span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-50">
                                {/* Payment Status Badge */}
                                {st.paymentStatus === "PAID" && (
                                  <span className="px-3 py-1 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center gap-1.5">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    Al día · Pagó {formatCurrency(st.paidThisMonth)}
                                  </span>
                                )}

                                {st.paymentStatus === "PARTIAL" && (
                                  <span className="px-3 py-1 rounded-xl text-xs font-bold bg-amber-50 text-amber-700 border border-amber-200/80 flex items-center gap-1.5">
                                    <Clock className="w-3.5 h-3.5 text-amber-600" />
                                    Abonó {formatCurrency(st.paidThisMonth)} · Saldo: {formatCurrency(st.debt)}
                                  </span>
                                )}

                                {st.paymentStatus === "UNPAID" && (
                                  <span className="px-3 py-1 rounded-xl text-xs font-bold bg-rose-50 text-rose-700 border border-rose-200/80 flex items-center gap-1.5">
                                    <AlertCircle className="w-3.5 h-3.5 text-rose-600" />
                                    En deuda · Debe {formatCurrency(st.debt)}
                                  </span>
                                )}

                                {st.paymentStatus === "NO_FEE" && (
                                  <span className="px-3 py-1 rounded-xl text-xs font-bold bg-neutral-100 text-neutral-600 border border-neutral-200 flex items-center gap-1.5">
                                    ⚠️ Sin cuota definida
                                  </span>
                                )}

                                {/* Action Buttons */}
                                <div className="flex items-center gap-2">
                                  {(st.debt > 0 || st.paymentStatus === "UNPAID" || st.paymentStatus === "PARTIAL") && (
                                    <button
                                      onClick={() => setModal({
                                        studentId: st.id,
                                        studentName: st.name,
                                        amount: st.debt > 0 ? String(st.debt) : (st.effectiveFee > 0 ? String(st.effectiveFee) : ""),
                                        method: "TRANSFER",
                                        notes: "",
                                      })}
                                      className="px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-black hover:bg-emerald-700 transition-colors shadow-xs flex items-center gap-1 whitespace-nowrap"
                                    >
                                      💳 Registrar Pago
                                    </button>
                                  )}

                                  {/* Quick Fee Editor */}
                                  {editingFee?.id === st.id ? (
                                    <div className="flex items-center gap-1.5 bg-neutral-100 rounded-xl p-1 pr-2">
                                      <span className="pl-2 text-xs font-bold text-neutral-400">$</span>
                                      <input
                                        type="number"
                                        autoFocus
                                        className="w-20 bg-transparent text-xs font-black text-neutral-900 outline-none"
                                        value={editingFee.amount}
                                        onChange={e => setEditingFee({ id: st.id, amount: e.target.value })}
                                        onKeyDown={e => e.key === "Enter" && handleUpdateFee(st.id, editingFee.amount)}
                                      />
                                      <button
                                        onClick={() => handleUpdateFee(st.id, editingFee.amount)}
                                        className="text-[10px] bg-emerald-500 text-white font-bold px-2 py-1 rounded-lg"
                                      >
                                        ✓
                                      </button>
                                      <button
                                        onClick={() => setEditingFee(null)}
                                        className="text-[10px] text-neutral-400 hover:text-neutral-600 font-bold px-1.5 py-1"
                                      >
                                        ✕
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      onClick={() => setEditingFee({ id: st.id, amount: st.monthly_fee ? String(st.monthly_fee) : "" })}
                                      title="Modificar valor de mensualidad"
                                      className="px-2.5 py-1.5 text-[11px] font-bold text-neutral-500 hover:text-neutral-900 hover:bg-neutral-100 rounded-xl transition-colors whitespace-nowrap border border-neutral-200"
                                    >
                                      {st.monthly_fee > 0 ? "Ajustar cuota" : "Fijar cuota"}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ── Seguimiento Mensual deInicio de Mes (Al día, Pendiente, Atrasado, En pausa) ── */}
      {teacherId && (
        <MonthlyBillingTracker
          teacherId={teacherId}
          students={trackerStudents}
          payments={payments}
          unresolvedMpEvents={unresolvedMpEvents}
          initialBankDetails={bankDetailsCfg}
          initialBillingDay={billingDayCfg}
          initialGraceDay={graceDayCfg}
          onRefresh={() => loadAll(teacherId)}
        />
      )}

      {/* ── Unpaid Students Section ── */}
      <div className="bg-white rounded-3xl border border-neutral-100 overflow-hidden">
        <div className="p-6 border-b border-neutral-100 flex items-center justify-between bg-red-50/40">
          <div>
            <h3 className="font-black text-neutral-900 flex items-center gap-2">
              <span className="w-2 h-5 bg-red-500 rounded-full" />
              Sin Pago — {currentMonthLabel}
            </h3>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              {unpaidStudents.length > 0
                ? `${unpaidStudents.length} alumno${unpaidStudents.length > 1 ? "s activos" : " activo"} sin pago registrado`
                : "¡Todos los alumnos activos tienen pago registrado! 🎉"}
            </p>
          </div>
          {unpaidStudents.length > 0 && (
            <span className="bg-red-100 text-red-700 text-xs font-black px-3 py-1.5 rounded-full">
              {unpaidStudents.length} pendiente{unpaidStudents.length > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {unpaidStudents.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl block mb-3">✅</span>
            <p className="text-neutral-500 font-bold">Todo al día este mes</p>
          </div>
        ) : (
          <div className="divide-y divide-neutral-50">
            {unpaidStudents.map(s => {
              const debt = s.monthly_fee > s.paid_this_month ? s.monthly_fee - s.paid_this_month : 0;
              return (
              <div key={s.id} className="px-6 py-4 flex items-center gap-4 hover:bg-neutral-50/50 transition-colors">
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-100 to-rose-100 flex items-center justify-center text-sm font-black text-red-500 flex-shrink-0">
                  {s.name.charAt(0).toUpperCase()}
                </div>

                <div className="flex-1 min-w-0">
                  <Link
                    href={`/dashboard/alumnos/detalles?id=${s.id}`}
                    className="font-bold text-neutral-900 hover:text-violet-600 transition-colors block truncate text-sm"
                  >
                    {s.name}
                  </Link>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-xs text-neutral-400 truncate">{s.email}</span>
                    <span className="text-neutral-200 text-xs">·</span>
                    <span className="text-xs text-neutral-400">{s.modalidad === "online" ? "📹 Virtual" : "🏠 Presencial"}</span>
                    {s.monthly_fee > 0 && (
                      <>
                        <span className="text-neutral-200 text-xs">·</span>
                        {s.paid_this_month === 0 ? (
                          <span className="text-[10px] font-bold text-red-600 bg-red-50 px-1.5 py-0.5 rounded">Debe {formatCurrency(s.monthly_fee)}</span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">
                            Abonó {formatCurrency(s.paid_this_month)} / Saldo: {formatCurrency(debt)}
                          </span>
                        )}
                      </>
                    )}
                  </div>
                </div>

                <button
                  onClick={() => setModal({
                    studentId: s.id,
                    studentName: s.name,
                    amount: debt > 0 ? String(debt) : "",
                    method: "TRANSFER",
                    notes: "",
                  })}
                  className="flex-shrink-0 px-4 py-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl text-xs font-black hover:bg-emerald-600 hover:text-white hover:border-emerald-600 transition-all"
                >
                  💳 Registrar Pago
                </button>
              </div>
            )})}
          </div>
        )}
      </div>

      {/* ── Auditoría de Mensualidades ── */}
      <div className="bg-white rounded-3xl border border-neutral-100 overflow-hidden">
        <div className="p-6 border-b border-neutral-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-sky-50/40">
          <div>
            <h3 className="font-black text-neutral-900 flex items-center gap-2">
              <span className="w-2 h-5 bg-sky-500 rounded-full" />
              Auditoría de Mensualidades
            </h3>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              Revisa y ajusta los valores mensuales configurados por alumno
            </p>
          </div>
          <div className="flex bg-neutral-100 p-1 rounded-xl w-full md:w-auto">
            <button
              onClick={() => setFeeFilter("ALL")}
              className={`flex-1 md:flex-none px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${feeFilter === "ALL" ? "bg-white text-neutral-900 shadow" : "text-neutral-500 hover:text-neutral-700"}`}
            >
              Todos
            </button>
            <button
              onClick={() => setFeeFilter("UNDER_90K")}
              className={`flex-1 md:flex-none px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${feeFilter === "UNDER_90K" ? "bg-white text-neutral-900 shadow" : "text-neutral-500 hover:text-neutral-700"}`}
            >
              {"< $90k"}
            </button>
            <button
              onClick={() => setFeeFilter("NO_FEE")}
              className={`flex-1 md:flex-none px-4 py-1.5 text-xs font-bold rounded-lg transition-colors ${feeFilter === "NO_FEE" ? "bg-white text-neutral-900 shadow" : "text-neutral-500 hover:text-neutral-700"}`}
            >
              Sin Valor
            </button>
          </div>
        </div>

        <div className="divide-y divide-neutral-50">
          {students
            .filter(s => s.status === "ACTIVE")
            .filter(s => {
              if (feeFilter === "UNDER_90K") return s.monthly_fee > 0 && s.monthly_fee < 90000;
              if (feeFilter === "NO_FEE") return !s.monthly_fee || s.monthly_fee === 0;
              return true;
            })
            .sort((a, b) => b.monthly_fee - a.monthly_fee)
            .map(s => (
            <div key={s.id} className="px-6 py-4 flex items-center gap-4 hover:bg-neutral-50/50 transition-colors">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-sky-100 to-indigo-100 flex items-center justify-center text-sm font-black text-sky-600 flex-shrink-0">
                {s.name.charAt(0).toUpperCase()}
              </div>

              <div className="flex-1 min-w-0">
                <Link
                  href={`/dashboard/alumnos/detalles?id=${s.id}`}
                  className="font-bold text-neutral-900 hover:text-violet-600 transition-colors block truncate text-sm"
                >
                  {s.name}
                </Link>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="text-neutral-500 text-xs">{s.modalidad === "online" ? "📹 Virtual" : "🏠 Presencial"}</span>
                  {s.monthly_fee === 0 && <span className="bg-red-100 text-red-600 px-2 py-0.5 rounded text-[10px] font-bold">Falta valor</span>}
                  {s.monthly_fee > 0 && s.monthly_fee < 90000 && <span className="bg-amber-100 text-amber-700 px-2 py-0.5 rounded text-[10px] font-bold">Bajo</span>}
                </div>
              </div>

              <div className="flex-shrink-0 flex items-center gap-2">
                {editingFee?.id === s.id ? (
                  <div className="flex items-center gap-2 bg-neutral-100 rounded-xl p-1 pr-2">
                    <span className="pl-2 text-xs font-bold text-neutral-400">$</span>
                    <input
                      type="number"
                      autoFocus
                      className="w-20 bg-transparent text-sm font-black text-neutral-900 outline-none"
                      value={editingFee.amount}
                      onChange={e => setEditingFee({ id: s.id, amount: e.target.value })}
                      onKeyDown={e => e.key === "Enter" && handleUpdateFee(s.id, editingFee.amount)}
                    />
                    <button onClick={() => handleUpdateFee(s.id, editingFee.amount)} className="text-xs bg-emerald-500 text-white font-bold px-2 py-1 rounded-lg">Guardar</button>
                    <button onClick={() => setEditingFee(null)} className="text-xs text-neutral-400 hover:text-neutral-600 font-bold px-2 py-1">✕</button>
                  </div>
                ) : (
                  <button
                    onClick={() => setEditingFee({ id: s.id, amount: s.monthly_fee ? String(s.monthly_fee) : "" })}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition-all border ${s.monthly_fee > 0 ? "bg-white border-neutral-200 text-neutral-700 hover:border-violet-300 hover:text-violet-600" : "bg-red-50 border-red-200 text-red-600 hover:bg-red-100"}`}
                  >
                    {s.monthly_fee > 0 ? formatCurrency(s.monthly_fee) : "Definir valor"}
                  </button>
                )}
              </div>
            </div>
          ))}
          {students.filter(s => s.status === "ACTIVE").filter(s => {
              if (feeFilter === "UNDER_90K") return s.monthly_fee > 0 && s.monthly_fee < 90000;
              if (feeFilter === "NO_FEE") return !s.monthly_fee || s.monthly_fee === 0;
              return true;
            }).length === 0 && (
            <div className="p-8 text-center text-neutral-400 text-sm font-bold">
              No hay alumnos en esta categoría
            </div>
          )}
        </div>
      </div>

      {/* ── Historial de Cobros Registrados ── */}
      <div className="bg-white rounded-3xl border border-neutral-100 overflow-hidden space-y-0">
        <div className="p-6 border-b border-neutral-100 flex items-center justify-between bg-neutral-50/40">
          <div>
            <h3 className="font-black text-neutral-900 flex items-center gap-2">
              <span className="w-2 h-5 bg-emerald-500 rounded-full" />
              Historial de Cobros Registrados
            </h3>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              Todos los cobros recibidos e ingresados en el sistema
            </p>
          </div>
          {payments.length > 0 && (
            <span className="text-xs text-neutral-400 font-bold">
              {payments.length} cobro{payments.length > 1 ? "s" : ""} registrado{payments.length > 1 ? "s" : ""}
            </span>
          )}
        </div>

        {selectedPaymentIds.size > 0 && (
          <div className="bg-red-50 border-b border-red-100 p-4 flex items-center justify-between animate-in fade-in duration-200">
            <div className="flex items-center gap-2 text-red-900 text-xs font-bold">
              <span>⚠️</span>
              <span>{selectedPaymentIds.size} cobro{selectedPaymentIds.size > 1 ? "s" : ""} seleccionado{selectedPaymentIds.size > 1 ? "s" : ""}</span>
            </div>
            <button
              onClick={() => setConfirmDeletePayments(payments.filter(p => selectedPaymentIds.has(p.id)))}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black transition-all shadow-sm flex items-center gap-2"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Eliminar Seleccionado{selectedPaymentIds.size > 1 ? "s" : ""} ({selectedPaymentIds.size})</span>
            </button>
          </div>
        )}

        {payments.length === 0 ? (
          <div className="p-12 text-center">
            <span className="text-4xl opacity-30 block mb-3">💰</span>
            <p className="text-neutral-500 font-bold">Sin cobros registrados</p>
          </div>
        ) : (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full text-sm min-w-[600px] md:min-w-0">
              <thead>
                <tr className="border-b border-neutral-100 bg-neutral-50/50 text-[10px] font-bold text-neutral-400 uppercase tracking-widest text-left">
                  <th className="px-4 py-3.5 w-10 text-center">
                    <input
                      type="checkbox"
                      checked={payments.length > 0 && selectedPaymentIds.size === payments.length}
                      onChange={toggleSelectAllPayments}
                      className="rounded border-neutral-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                    />
                  </th>
                  <th className="px-6 py-3.5">Alumno</th>
                  <th className="px-6 py-3.5">Monto</th>
                  <th className="px-6 py-3.5">Fecha</th>
                  <th className="px-6 py-3.5">Método</th>
                  <th className="px-6 py-3.5">Notas</th>
                  <th className="px-4 py-3.5 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-50">
                {payments.map(p => {
                  const isSelected = selectedPaymentIds.has(p.id)
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-neutral-50/50 transition-colors ${isSelected ? "bg-red-50/40" : ""}`}
                    >
                      <td className="px-4 py-4 text-center">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectPayment(p.id)}
                          className="rounded border-neutral-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                        />
                      </td>
                      <td className="px-6 py-4 font-bold text-neutral-900 whitespace-nowrap">
                        {p.student_name}
                      </td>
                      <td className="px-6 py-4 font-black text-emerald-600 whitespace-nowrap">
                        {formatCurrency(p.amount)}
                      </td>
                      <td className="px-6 py-4 text-neutral-500 text-xs whitespace-nowrap">
                        {p.date}
                      </td>
                      <td className="px-6 py-4 text-xs font-semibold text-neutral-600 whitespace-nowrap">
                        {p.method === "TRANSFER" ? "💸 Transferencia" : p.method === "CASH" ? "💵 Efectivo" : p.method === "CARD" ? "💳 Tarjeta" : p.method === "MERCADOPAGO" ? "💳 MercadoPago" : p.method ?? "—"}
                      </td>
                      <td className="px-6 py-4 text-xs text-neutral-500 max-w-xs">
                        <div className="space-y-1">
                          <div>{p.notes || "—"}</div>
                          {p.receipt_url && (
                            <div>
                              <a
                                href={p.receipt_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-100 text-[10px] font-bold transition-all"
                              >
                                🧾 Ver Comprobante
                              </a>
                            </div>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-4 text-right">
                        <button
                          onClick={() => setConfirmDeletePayments([p])}
                          title="Eliminar Cobro"
                          className="p-2 text-neutral-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition-all inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* CONFIRMATION DELETE MODAL */}
      {confirmDeletePayments && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-neutral-950/70 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 md:p-8 shadow-2xl border border-neutral-100 space-y-6 relative animate-in zoom-in-95 duration-200">
            <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center border border-red-100 mx-auto">
              <Trash2 className="w-7 h-7" />
            </div>

            <div className="text-center space-y-2">
              <h3 className="text-xl font-black text-neutral-900 tracking-tight">
                {confirmDeletePayments.length === 1 ? "¿Eliminar este cobro?" : `¿Eliminar ${confirmDeletePayments.length} cobros seleccionados?`}
              </h3>
              <p className="text-sm text-neutral-500 font-medium leading-relaxed">
                Esta acción eliminará el registro financiero de forma permanente.
              </p>
            </div>

            <div className="bg-neutral-50 border border-neutral-100 rounded-2xl p-4 space-y-2 text-xs font-semibold text-neutral-700 max-h-40 overflow-y-auto scrollbar-thin">
              {confirmDeletePayments.map(p => (
                <div key={p.id} className="flex justify-between items-center py-1 border-b border-neutral-100 last:border-0">
                  <span>{p.student_name} ({p.date})</span>
                  <span className="font-black text-emerald-600">{formatCurrency(p.amount)}</span>
                </div>
              ))}
            </div>

            <div className="flex gap-3 pt-2">
              <button
                onClick={() => setConfirmDeletePayments(null)}
                disabled={deletingPayments}
                className="flex-1 py-3 bg-neutral-100 text-neutral-700 rounded-2xl text-xs font-bold hover:bg-neutral-200 transition-colors"
              >
                Cancelar
              </button>
              <button
                onClick={() => handleDeletePayments(confirmDeletePayments)}
                disabled={deletingPayments}
                className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {deletingPayments ? (
                  <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>{deletingPayments ? "Eliminando..." : "Sí, Eliminar"}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function KPICard({ title, value, subtitle, change, icon, accent, sparklineData = [] }: {
  title: string; value: string; subtitle?: string; change?: number; icon: string
  accent: "emerald" | "violet" | "sky" | "amber" | "red"
  sparklineData?: number[]
}) {
  const colors = {
    emerald: { bg: "from-emerald-500/10 to-emerald-500/5", border: "border-emerald-200", stroke: "#10b981" },
    violet: { bg: "from-violet-500/10 to-violet-500/5", border: "border-violet-200", stroke: "#8b5cf6" },
    sky: { bg: "from-sky-500/10 to-sky-500/5", border: "border-sky-200", stroke: "#0ea5e9" },
    amber: { bg: "from-amber-500/10 to-amber-500/5", border: "border-amber-200", stroke: "#f59e0b" },
    red: { bg: "from-red-500/10 to-red-500/5", border: "border-red-200", stroke: "#ef4444" },
  }
  
  const sparkline = sparklineData.length > 1 ? (() => {
    const min = Math.min(...sparklineData);
    const max = Math.max(...sparklineData) || 1;
    const range = max - min || 1;
    const points = sparklineData.map((val, i) => `${(i / (sparklineData.length - 1)) * 100},${100 - (((val - min) / range) * 80 + 10)}`).join(" ");
    return (
      <svg className="absolute bottom-0 left-0 w-full h-12 opacity-30 pointer-events-none" preserveAspectRatio="none" viewBox="0 0 100 100">
         <polyline fill="none" stroke={colors[accent].stroke} strokeWidth="3" vectorEffect="non-scaling-stroke" points={points} />
      </svg>
    )
  })() : null;

  return (
    <div className={`bg-gradient-to-br ${colors[accent].bg} ${colors[accent].border} rounded-2xl p-5 border relative overflow-hidden`}>
      {sparkline}
      <div className="flex items-center justify-between mb-2 relative z-10">
        <span className="text-lg">{icon}</span>
        {change !== undefined && (
          <span className={`text-xs font-black ${change >= 0 ? "text-emerald-600" : "text-red-600"}`}>
            {change >= 0 ? "↑" : "↓"} {Math.abs(change)}%
          </span>
        )}
      </div>
      <p className="text-xs font-bold text-neutral-500 uppercase tracking-widest">{title}</p>
      <p className="text-2xl font-black text-neutral-900 mt-1">{value}</p>
      {subtitle && <p className="text-[10px] text-neutral-400 font-bold uppercase mt-0.5">{subtitle}</p>}
    </div>
  )
}
