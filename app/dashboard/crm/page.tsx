"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { useAuth } from "@/lib/context/AuthContext"
import { formatCurrency } from "@/lib/utils"
import PredictivePanel from "@/components/crm/PredictivePanel"

interface Lead {
  id: string; status: string; name: string; email: string; phone: string
  lead_source: string; lifetime_value: number; created_at: string; modalidad: string; monthly_fee?: number
}

interface WhatsAppCrmLead {
  id: string
  phone: string
  name: string | null
  student_name?: string | null
  temperature: "CALIENTE" | "TIBIO" | "FRIO"
  profile_type: string | null
  modalidad: string | null
  summary: string | null
  wa_label: string | null
  status: "NEW" | "CONTACTED" | "CONVERTED" | "DISCARDED"
  followup_sent_at?: string | null
  created_at: string
  last_message_at: string
}

interface WaitlistRow {
  id: string
  prospect_name: string
  prospect_phone: string
  prospect_email: string
  day_of_week: number
  start_time: string
  end_time: string
  created_at: string
}

interface PaymentRow {
  student_id: string
  amount: number
  date: string | null
  created_at: string
}

interface MetaCapiLogRow {
  id: string
  event_name: string
  value_clp: number
  ok: boolean
  created_at: string
}

type MeterPeriod = "7d" | "30d" | "month" | "all"
type WaTab = "CALIENTE" | "WAITLIST" | "NEWSLETTER" | "TIBIO" | "ALL"

const DIAS_CORTO = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]
const DIAS_PLURAL = ["Domingos", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábados"]

const tail8 = (p?: string | null) => String(p || "").replace(/\D/g, "").slice(-8)

function formatRelativeAgo(iso?: string | null) {
  if (!iso) return "—"
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.max(1, Math.floor(diffMs / 60000))
  if (mins < 60) return `Hace ${mins}m`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `Hace ${hrs}h`
  const days = Math.floor(hrs / 24)
  return `Hace ${days}d`
}

const COLUMNS = [
  { key: "PROSPECT", label: "Prospectos", color: "border-amber-400", bg: "bg-amber-50", icon: "🎯" },
  { key: "TRIAL", label: "Clase Prueba", color: "border-sky-400", bg: "bg-sky-50", icon: "🧪" },
  { key: "ACTIVE", label: "Activos", color: "border-emerald-400", bg: "bg-emerald-50", icon: "✅" },
  { key: "PAUSED", label: "Pausados", color: "border-neutral-400", bg: "bg-neutral-50", icon: "⏸️" },
  { key: "INACTIVE", label: "Inactivos", color: "border-red-400", bg: "bg-red-50", icon: "❌" },
]

export default function CRMPage() {
  const { profile } = useAuth()
  const [leads, setLeads] = useState<Lead[]>([])
  const [allWaLeads, setAllWaLeads] = useState<WhatsAppCrmLead[]>([])
  const [waitlistRows, setWaitlistRows] = useState<WaitlistRow[]>([])
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [metaLogs, setMetaLogs] = useState<MetaCapiLogRow[]>([])
  const [metaConnected, setMetaConnected] = useState(false)
  const [loading, setLoading] = useState(true)
  const [dragging, setDragging] = useState<string | null>(null)
  const [mobileTab, setMobileTab] = useState(COLUMNS[0].key)

  // Medidor & tabla ordenada de leads WA
  const [crmView, setCrmView] = useState<"pipeline" | "pronostico">("pipeline")
  const [meterPeriod, setMeterPeriod] = useState<MeterPeriod>("30d")
  const [waTab, setWaTab] = useState<WaTab>("CALIENTE")
  const [waSearch, setWaSearch] = useState("")
  const [waCollapsed, setWaCollapsed] = useState(false)

  useEffect(() => {
    if (profile?.teacherProfileId) loadLeads(profile.teacherProfileId)
  }, [profile?.teacherProfileId])

  async function loadLeads(teacherId: string) {
    const [{ data }, waRes, wlRes, payRes, metaLogRes, metaCfgRes] = await Promise.all([
      supabase
        .from("StudentProfile")
        .select("id, status, lead_source, lifetime_value, monthly_fee, created_at, modalidad, User ( name, email, phone )")
        .eq("teacher_id", teacherId)
        .order("created_at", { ascending: false }),
      supabase
        .from("WhatsAppLead")
        .select("*")
        .eq("teacher_id", teacherId)
        .order("last_message_at", { ascending: false }),
      supabase
        .from("ScheduleWaitingList")
        .select("id, prospect_name, prospect_phone, prospect_email, day_of_week, start_time, end_time, created_at")
        .eq("teacher_id", teacherId)
        .order("created_at", { ascending: false }),
      supabase
        .from("Payment")
        .select("student_id, amount, date, created_at")
        .eq("teacher_id", teacherId),
      supabase
        .from("MetaCapiEventLog")
        .select("id, event_name, value_clp, ok, created_at")
        .eq("teacher_id", teacherId)
        .order("created_at", { ascending: false })
        .limit(200),
      supabase
        .from("TeacherBillingConfig")
        .select("meta_pixel_id, meta_capi_token")
        .eq("teacher_id", teacherId)
        .maybeSingle(),
    ])

    if (data) {
      setLeads(data.map((s: any) => ({
        id: s.id, status: s.status ?? "PROSPECT",
        name: s.User?.name ?? "—", email: s.User?.email ?? "—", phone: s.User?.phone ?? "",
        lead_source: s.lead_source ?? "", lifetime_value: s.lifetime_value ?? 0,
        created_at: s.created_at, modalidad: s.modalidad ?? "online",
        monthly_fee: Number(s.monthly_fee || 90000),
      })))
    }
    if (!waRes.error && waRes.data) {
      setAllWaLeads(waRes.data as WhatsAppCrmLead[])
    }
    if (!wlRes.error && wlRes.data) {
      setWaitlistRows(wlRes.data as WaitlistRow[])
    }
    if (!payRes.error && payRes.data) {
      setPayments(payRes.data as PaymentRow[])
    }
    if (!metaLogRes.error && metaLogRes.data) {
      setMetaLogs(metaLogRes.data as MetaCapiLogRow[])
    }
    if (!metaCfgRes.error && metaCfgRes.data) {
      setMetaConnected(Boolean(metaCfgRes.data.meta_pixel_id && metaCfgRes.data.meta_capi_token))
    }
    setLoading(false)
  }

  function exportLookalikeCsv() {
    // Exporta exclusivamente alumnos que sí han pagado en Khora (formato oficial Meta Ads Custom Audience)
    const totalPaidByStudent = new Map<string, number>()
    for (const p of payments) {
      totalPaidByStudent.set(p.student_id, (totalPaidByStudent.get(p.student_id) || 0) + Number(p.amount || 0))
    }
    const payingStudents = leads.filter(
      (l) => (totalPaidByStudent.get(l.id) || 0) > 0 || l.lifetime_value > 0 || l.status === "ACTIVE"
    )
    const rows = [["email", "phone", "fn", "ln", "country", "value"]]
    for (const s of payingStudents) {
      const cleanEmail = s.email && s.email !== "—" ? s.email.trim().toLowerCase() : ""
      const cleanPhone = String(s.phone || "").replace(/\D/g, "")
      if (!cleanEmail && cleanPhone.length < 8) continue
      const parts = String(s.name || "").trim().split(/\s+/).filter(Boolean)
      const fn = (parts[0] || "").replace(/,/g, " ")
      const ln = parts.slice(1).join(" ").replace(/,/g, " ")
      const val = Math.round(totalPaidByStudent.get(s.id) || s.lifetime_value || s.monthly_fee || 90000)
      rows.push([cleanEmail, cleanPhone, fn, ln, "CL", String(val)])
    }
    const csv = rows.map((r) => r.join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `khora_meta_lookalike_pagadores_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  async function updateWaLeadStatus(id: string, nextStatus: "CONTACTED" | "CONVERTED" | "DISCARDED") {
    setAllWaLeads(prev => prev.map(l => l.id === id ? { ...l, status: nextStatus } : l))
    await supabase.from("WhatsAppLead").update({ status: nextStatus, updated_at: new Date().toISOString() }).eq("id", id)
  }

  async function moveCard(leadId: string, newStatus: string) {
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, status: newStatus } : l))
    await supabase.from("StudentProfile").update({ status: newStatus }).eq("id", leadId)
  }

  function handleDragStart(e: React.DragEvent, leadId: string) {
    e.dataTransfer.setData("text/plain", leadId)
    setDragging(leadId)
  }

  function handleDragOver(e: React.DragEvent) { e.preventDefault() }

  function handleDrop(e: React.DragEvent, targetStatus: string) {
    e.preventDefault()
    const leadId = e.dataTransfer.getData("text/plain")
    if (leadId) moveCard(leadId, targetStatus)
    setDragging(null)
  }

  // =========================================================================
  // Medidor de Gestión — 100% exclusivo de leads gestionados por el agente IA
  // =========================================================================
  const {
    meterStats,
    openWaLeads,
    waitlistByPhone,
    tabCounts,
    filteredWaLeads,
  } = useMemo(() => {
    const now = new Date()
    const cutoffMs =
      meterPeriod === "7d"
        ? now.getTime() - 7 * 86400000
        : meterPeriod === "30d"
          ? now.getTime() - 30 * 86400000
          : meterPeriod === "month"
            ? new Date(now.getFullYear(), now.getMonth(), 1).getTime()
            : 0

    const inPeriod = (iso?: string | null) => {
      if (!cutoffMs) return true
      if (!iso) return false
      return new Date(iso).getTime() >= cutoffMs
    }

    // Teléfonos de alumnos históricos previos (no traídos por KHORA_AGENT) para jamás contaminar el medidor
    const historicalStudentPhones = new Set<string>()
    const studentByPhone = new Map<string, Lead>()
    for (const s of leads) {
      const t8 = tail8(s.phone)
      if (t8.length >= 8) {
        studentByPhone.set(t8, s)
        if (s.lead_source !== "KHORA_AGENT" && ["ACTIVE", "PAUSED", "INACTIVE"].includes(s.status)) {
          historicalStudentPhones.add(t8)
        }
      }
    }

    // Solo leads reales gestionados por el agente (excluyendo históricos)
    const pureAgentLeads = allWaLeads.filter((l) => {
      const t8 = tail8(l.phone)
      return !historicalStudentPhones.has(t8)
    })

    const allAgentPhones = new Set(pureAgentLeads.map((l) => tail8(l.phone)).filter((t) => t.length >= 8))

    // Waitlist exclusiva de leads del agente
    const agentWaitlist = waitlistRows.filter((w) => {
      const t8 = tail8(w.prospect_phone)
      return (
        (t8.length >= 8 && allAgentPhones.has(t8)) ||
        /^wa_\d+@lead\.khora\.cl$/i.test(w.prospect_email || "")
      )
    })
    const wlMap = new Map<string, WaitlistRow>()
    for (const w of agentWaitlist) {
      const t8 = tail8(w.prospect_phone)
      if (t8.length >= 8 && !wlMap.has(t8)) wlMap.set(t8, w)
    }

    // Filtrar al período seleccionado
    const periodWaLeads = pureAgentLeads.filter((l) => inPeriod(l.created_at || l.last_message_at))
    const gestionadas = periodWaLeads.length
    const conSeguimiento = periodWaLeads.filter((l) => Boolean(l.followup_sent_at)).length
    const conRescateQuincenal = periodWaLeads.filter((l) =>
      /quincenal|50\.?000/i.test(String(l.summary || ""))
    ).length

    const isNewsletterLead = (l: WhatsAppCrmLead) =>
      String(l.wa_label || "").toLowerCase() === "newsletter" ||
      /suscrito al newsletter/i.test(String(l.summary || ""))

    const newsletterCount = periodWaLeads.filter(isNewsletterLead).length

    const periodWaitlist = agentWaitlist.filter((w) => inPeriod(w.created_at))
    const waitlistCount = periodWaitlist.length
    const dayFreq: Record<number, number> = {}
    for (const w of periodWaitlist) {
      dayFreq[w.day_of_week] = (dayFreq[w.day_of_week] || 0) + 1
    }
    const topDayEntry = Object.entries(dayFreq).sort((a, b) => b[1] - a[1])[0]
    const topWaitlistDay = topDayEntry ? DIAS_PLURAL[Number(topDayEntry[0])] : null

    // Leads de pago gestionados por el agente (KHORA_AGENT o WhatsAppLead CONVERTED con StudentProfile)
    const paidStudentIds = new Set<string>()
    let paidTrial = 0
    let paidActive = 0
    for (const s of leads) {
      if (!inPeriod(s.created_at)) continue
      const t8 = tail8(s.phone)
      const matchedConvertedWa = pureAgentLeads.some(
        (l) => l.status === "CONVERTED" && tail8(l.phone) === t8 && t8.length >= 8
      )
      if (s.lead_source === "KHORA_AGENT" || matchedConvertedWa) {
        if (s.status === "TRIAL" || s.status === "ACTIVE") {
          paidStudentIds.add(s.id)
          if (s.status === "ACTIVE") paidActive++
          else paidTrial++
        }
      }
    }
    const paidCount = paidStudentIds.size
    const attributedRevenue = payments
      .filter((p) => paidStudentIds.has(p.student_id))
      .reduce((acc, p) => acc + Number(p.amount || 0), 0)

    const pct = (n: number) => (gestionadas > 0 ? Math.round((n / gestionadas) * 100) : 0)
    const totalCaptured = Math.min(gestionadas, paidCount + waitlistCount + newsletterCount)

    // Lista abierta ordenada para la tabla compacta (solo NEW y CONTACTED)
    const tempOrder: Record<string, number> = { CALIENTE: 0, TIBIO: 1, FRIO: 2 }
    const open = pureAgentLeads
      .filter((l) => l.status === "NEW" || l.status === "CONTACTED")
      .sort((a, b) => {
        const dt = (tempOrder[a.temperature] ?? 9) - (tempOrder[b.temperature] ?? 9)
        if (dt !== 0) return dt
        return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
      })

    const counts: Record<WaTab, number> = {
      CALIENTE: open.filter((l) => l.temperature === "CALIENTE" || wlMap.has(tail8(l.phone))).length,
      WAITLIST: open.filter((l) => wlMap.has(tail8(l.phone))).length,
      NEWSLETTER: open.filter(isNewsletterLead).length,
      TIBIO: open.filter((l) => l.temperature === "TIBIO" && !wlMap.has(tail8(l.phone))).length,
      ALL: open.length,
    }

    const q = waSearch.trim().toLowerCase()
    const filtered = open.filter((l) => {
      const t8 = tail8(l.phone)
      if (waTab === "CALIENTE" && !(l.temperature === "CALIENTE" || wlMap.has(t8))) return false
      if (waTab === "WAITLIST" && !wlMap.has(t8)) return false
      if (waTab === "NEWSLETTER" && !isNewsletterLead(l)) return false
      if (waTab === "TIBIO" && !(l.temperature === "TIBIO" && !wlMap.has(t8))) return false
      if (q) {
        const hay = `${l.name || ""} ${l.student_name || ""} ${l.phone || ""} ${l.summary || ""}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })

    return {
      meterStats: {
        gestionadas,
        conSeguimiento,
        conRescateQuincenal,
        newsletterCount,
        newsletterPct: pct(newsletterCount),
        waitlistCount,
        waitlistPct: pct(waitlistCount),
        topWaitlistDay,
        paidCount,
        paidTrial,
        paidActive,
        paidPct: pct(paidCount),
        attributedRevenue,
        totalCaptured,
        totalCapturedPct: pct(totalCaptured),
      },
      openWaLeads: open,
      waitlistByPhone: wlMap,
      tabCounts: counts,
      filteredWaLeads: filtered,
    }
  }, [allWaLeads, leads, waitlistRows, payments, meterPeriod, waTab, waSearch])

  const getLeadsForColumn = (status: string) => leads.filter(l => l.status === status)
  const totalLeads = leads.length
  const conversionRate = totalLeads > 0 ? Math.round((getLeadsForColumn("ACTIVE").length / totalLeads) * 100) : 0

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-black text-neutral-900 tracking-tight">CRM Pipeline</h1>
          <p className="text-neutral-500 font-medium mt-1">{totalLeads} contactos · {conversionRate}% activos</p>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Switch limpio de 2 vistas (sin recargar menú lateral) */}
          <div className="inline-flex bg-neutral-100 p-1 rounded-2xl border border-neutral-200/80">
            <button
              type="button"
              onClick={() => setCrmView("pipeline")}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                crmView === "pipeline"
                  ? "bg-white text-neutral-900 shadow-sm"
                  : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              Pipeline CRM
            </button>
            <button
              type="button"
              onClick={() => setCrmView("pronostico")}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold transition-all cursor-pointer ${
                crmView === "pronostico"
                  ? "bg-violet-600 text-white shadow-sm"
                  : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              🧠 Pronóstico IA
            </button>
          </div>

          {/* Desktop Button */}
          <Link href="/dashboard/alumnos/nuevo" className="hidden md:inline-flex px-5 py-2.5 bg-neutral-900 text-white rounded-2xl text-xs font-bold hover:bg-violet-600 transition-colors shadow-lg">
            + Nuevo Lead
          </Link>
          {/* Mobile FAB-style icon button in header */}
          <Link href="/dashboard/alumnos/nuevo" className="md:hidden w-10 h-10 flex items-center justify-center bg-neutral-900 text-white rounded-full hover:bg-violet-600 transition-colors shadow-lg text-lg font-bold flex-shrink-0">
            +
          </Link>
        </div>
      </div>

      {crmView === "pronostico" && profile?.teacherProfileId ? (
        <PredictivePanel
          teacherId={profile.teacherProfileId}
          students={leads}
          payments={payments}
          waitlistRows={waitlistRows}
        />
      ) : (
      <>

      {/* BLOQUE 1: Medidor de Gestión del Agente WhatsApp IA (100% solo leads del agente) */}
      <div className="bg-white rounded-3xl border border-neutral-200/90 p-5 md:p-6 shadow-sm space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-violet-50 text-violet-700 border border-violet-200">
                🤖 Agente WhatsApp IA
              </span>
              <h2 className="text-base md:text-lg font-black text-neutral-900">
                Medidor de Gestión
              </h2>
            </div>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              Solo leads nuevos gestionados por el agente (excluye alumnos históricos y tráfico web).
            </p>
          </div>

          <div className="inline-flex bg-neutral-100 p-1 rounded-xl gap-0.5 self-start sm:self-auto">
            {(
              [
                { key: "7d", label: "7 días" },
                { key: "30d", label: "30 días" },
                { key: "month", label: "Este mes" },
                { key: "all", label: "Todo" },
              ] as { key: MeterPeriod; label: string }[]
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setMeterPeriod(opt.key)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                  meterPeriod === opt.key
                    ? "bg-white text-neutral-900 shadow-sm"
                    : "text-neutral-500 hover:text-neutral-800"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-500">
                Gestionadas
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-neutral-700 border border-neutral-200">
                100%
              </span>
            </div>
            <p className="text-3xl font-black text-neutral-900 tracking-tight leading-none">
              {meterStats.gestionadas}
            </p>
            <p className="text-[11px] text-neutral-600 font-medium">
              <strong className="text-neutral-900">{meterStats.conSeguimiento}</strong> seguimiento 24h ·{" "}
              <strong className="text-neutral-900">{meterStats.conRescateQuincenal}</strong> rescate $50k
            </p>
          </div>

          <div className="rounded-2xl border border-violet-200/80 bg-violet-50/50 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700">
                Newsletter (sin pago)
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-violet-700 border border-violet-200">
                {meterStats.newsletterPct}%
              </span>
            </div>
            <p className="text-3xl font-black text-neutral-900 tracking-tight leading-none">
              {meterStats.newsletterCount}
            </p>
            <p className="text-[11px] text-neutral-600 font-medium">
              Leads del agente sumados a <strong className="text-neutral-900">Comunidad</strong>
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200/90 bg-amber-50/50 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-amber-800">
                Lista de Espera
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-amber-800 border border-amber-200">
                {meterStats.waitlistPct}%
              </span>
            </div>
            <p className="text-3xl font-black text-neutral-900 tracking-tight leading-none">
              {meterStats.waitlistCount}
            </p>
            <p className="text-[11px] text-neutral-600 font-medium">
              {meterStats.topWaitlistDay ? (
                <>Más pedido: <strong className="text-neutral-900">{meterStats.topWaitlistDay}</strong></>
              ) : (
                "Sin horarios en espera aún"
              )}
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/50 p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                Leads de Pago
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-white text-emerald-700 border border-emerald-200">
                {meterStats.paidPct}%
              </span>
            </div>
            <p className="text-3xl font-black text-neutral-900 tracking-tight leading-none">
              {meterStats.paidCount}
            </p>
            <p className="text-[11px] text-neutral-600 font-medium">
              Prueba: <strong className="text-neutral-900">{meterStats.paidTrial}</strong> · Activo:{" "}
              <strong className="text-neutral-900">{meterStats.paidActive}</strong>
              {meterStats.attributedRevenue > 0 && (
                <> · <strong className="text-emerald-700">{formatCurrency(meterStats.attributedRevenue)}</strong></>
              )}
            </p>
          </div>
        </div>

        {/* Barra de embudo en 1 línea */}
        <div className="pt-3 border-t border-neutral-100 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-neutral-600">
            <span>Captura total en Khora (Pago + Lista de espera + Newsletter)</span>
            <span className="text-neutral-900 font-black">
              {meterStats.totalCaptured} / {meterStats.gestionadas} ({meterStats.totalCapturedPct}%)
            </span>
          </div>
          <div className="w-full h-2.5 bg-neutral-100 rounded-full overflow-hidden flex gap-0.5">
            {meterStats.gestionadas > 0 && meterStats.paidCount > 0 && (
              <div
                className="bg-emerald-500 h-full rounded-full transition-all"
                style={{ width: `${Math.max(3, (meterStats.paidCount / meterStats.gestionadas) * 100)}%` }}
              />
            )}
            {meterStats.gestionadas > 0 && meterStats.waitlistCount > 0 && (
              <div
                className="bg-amber-400 h-full rounded-full transition-all"
                style={{ width: `${Math.max(3, (meterStats.waitlistCount / meterStats.gestionadas) * 100)}%` }}
              />
            )}
            {meterStats.gestionadas > 0 && meterStats.newsletterCount > 0 && (
              <div
                className="bg-violet-600 h-full rounded-full transition-all"
                style={{ width: `${Math.max(3, (meterStats.newsletterCount / meterStats.gestionadas) * 100)}%` }}
              />
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-neutral-500 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-500" /> De pago ({meterStats.paidCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-400" /> Lista de espera ({meterStats.waitlistCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-violet-600" /> Newsletter ({meterStats.newsletterCount})
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-neutral-300" /> En seguimiento / otros ({Math.max(0, meterStats.gestionadas - meterStats.totalCaptured)})
            </span>
          </div>

          {/* Franja compacta Meta CAPI + descarga CSV Lookalike */}
          <div className="pt-3 mt-1 border-t border-neutral-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 flex-wrap">
              <span
                className={`px-2 py-0.5 rounded-full font-black text-[10px] border ${
                  metaConnected
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-neutral-100 text-neutral-500 border-neutral-200"
                }`}
              >
                {metaConnected ? "📡 Meta CAPI Activo" : "📡 Meta CAPI sin token"}
              </span>
              {metaConnected ? (
                <span className="text-neutral-600 font-semibold">
                  Solo pagos reales enviados:{" "}
                  <strong>{metaLogs.filter((l) => l.ok && l.event_name === "Purchase").length}</strong> Compras
                  {metaLogs.filter((l) => l.ok && l.event_name === "Purchase").length > 0 && (
                    <>
                      {" "}
                      ({formatCurrency(
                        metaLogs
                          .filter((l) => l.ok && l.event_name === "Purchase")
                          .reduce((sum, l) => sum + Number(l.value_clp || 0), 0)
                      )})
                    </>
                  )}
                </span>
              ) : (
                <Link href="/dashboard/ajustes" className="text-violet-700 font-bold hover:underline">
                  Pegar token en Ajustes →
                </Link>
              )}
            </div>
            <button
              type="button"
              onClick={exportLookalikeCsv}
              className="px-3 py-1.5 rounded-xl bg-neutral-100 hover:bg-violet-50 hover:text-violet-700 text-neutral-700 font-bold text-[11px] transition-colors self-start sm:self-auto cursor-pointer"
            >
              ⬇ Exportar CSV Meta (Lookalike)
            </button>
          </div>
        </div>
      </div>

      {/* BLOQUE 2: Leads de WhatsApp IA (Ordenados con pestañas + scroll interno fijo) */}
      {openWaLeads.length > 0 && (
        <div className="bg-white rounded-3xl border border-neutral-200/90 p-4 md:p-5 shadow-sm space-y-3.5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { key: "CALIENTE", label: "🔥 Calientes" },
                  { key: "WAITLIST", label: "📌 Lista de espera" },
                  { key: "NEWSLETTER", label: "📬 Newsletter" },
                  { key: "TIBIO", label: "🟡 Tibios" },
                  { key: "ALL", label: "Todos" },
                ] as { key: WaTab; label: string }[]
              ).map((t) => {
                const active = waTab === t.key
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => {
                      setWaTab(t.key)
                      if (waCollapsed) setWaCollapsed(false)
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                      active
                        ? "bg-neutral-900 text-white shadow-sm"
                        : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200/70"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md ${active ? "bg-white/20 text-white" : "bg-white text-neutral-700"}`}>
                      {tabCounts[t.key]}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={waSearch}
                onChange={(e) => setWaSearch(e.target.value)}
                placeholder="Buscar nombre o teléfono..."
                className="flex-1 lg:w-56 px-3 py-1.5 rounded-xl border border-neutral-200 bg-neutral-50 text-xs font-medium text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:border-violet-500 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setWaCollapsed((v) => !v)}
                className="px-3 py-1.5 rounded-xl border border-neutral-200 bg-white hover:bg-neutral-50 text-xs font-bold text-neutral-600 shrink-0 cursor-pointer"
              >
                {waCollapsed ? "Expandir ▼" : "Colapsar ▲"}
              </button>
            </div>
          </div>

          {!waCollapsed && (
            <>
              {/* Contenedor con scroll interno fijo: nunca hace crecer la página completa */}
              <div className="max-h-[340px] overflow-y-auto custom-scrollbar border border-neutral-100 rounded-2xl">
                {filteredWaLeads.length === 0 ? (
                  <div className="py-10 text-center text-xs text-neutral-400 font-semibold">
                    No hay leads en esta vista.
                  </div>
                ) : (
                  <>
                    {/* Vista tabla limpia en Desktop */}
                    <table className="hidden md:table w-full border-collapse">
                      <thead className="sticky top-0 bg-neutral-50/95 backdrop-blur-sm z-10 border-b border-neutral-200/80">
                        <tr className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-500 text-left">
                          <th className="py-2.5 px-3">Contacto</th>
                          <th className="py-2.5 px-2">Estado</th>
                          <th className="py-2.5 px-2">Modalidad</th>
                          <th className="py-2.5 px-2">Resumen IA</th>
                          <th className="py-2.5 px-2">Último</th>
                          <th className="py-2.5 px-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-100">
                        {filteredWaLeads.map((wl) => {
                          const waitEntry = waitlistByPhone.get(tail8(wl.phone))
                          const isNl =
                            String(wl.wa_label || "").toLowerCase() === "newsletter" ||
                            /suscrito al newsletter/i.test(String(wl.summary || ""))
                          return (
                            <tr key={wl.id} className="hover:bg-neutral-50/70 transition-colors">
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <p className="font-bold text-xs text-neutral-900">
                                  {wl.name || `+${wl.phone}`}
                                  {wl.profile_type === "APODERADO" && (
                                    <span className="ml-1 font-medium text-neutral-400">
                                      ({wl.student_name ? `Apod. ${wl.student_name}` : "Apod."})
                                    </span>
                                  )}
                                </p>
                                <p className="text-[11px] font-mono text-neutral-400">+{wl.phone}</p>
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                {waitEntry ? (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    📌 Espera · {DIAS_CORTO[waitEntry.day_of_week]}
                                  </span>
                                ) : isNl ? (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-violet-50 text-violet-700 border border-violet-200">
                                    📬 Newsletter
                                  </span>
                                ) : wl.temperature === "CALIENTE" ? (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                                    🔥 Caliente
                                  </span>
                                ) : wl.temperature === "TIBIO" ? (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-amber-50/70 text-amber-800 border border-amber-200/70">
                                    🟡 Tibio
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                    ❄️ Frío
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap">
                                {wl.modalidad ? (
                                  <span className="px-2 py-0.5 rounded-lg text-[10px] font-bold bg-neutral-100 text-neutral-600">
                                    {wl.modalidad === "online" ? "💻 Online" : "🏠 Presencial"}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-neutral-300">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-2 max-w-[340px]">
                                <p
                                  className="text-xs text-neutral-600 truncate"
                                  title={wl.summary || ""}
                                >
                                  {wl.summary || "—"}
                                </p>
                              </td>
                              <td className="py-2.5 px-2 whitespace-nowrap text-[11px] font-semibold text-neutral-400">
                                {formatRelativeAgo(wl.last_message_at)}
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1.5">
                                  <a
                                    href={`https://wa.me/${wl.phone}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold transition-colors"
                                  >
                                    💬 WA
                                  </a>
                                  {wl.status !== "CONTACTED" && (
                                    <button
                                      type="button"
                                      onClick={() => updateWaLeadStatus(wl.id, "CONTACTED")}
                                      className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-sky-50 hover:text-sky-700 text-neutral-600 text-[11px] font-bold cursor-pointer"
                                      title="Marcar contactado"
                                    >
                                      ✓
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => updateWaLeadStatus(wl.id, "DISCARDED")}
                                    className="px-2 py-1 rounded-lg bg-neutral-100 hover:bg-rose-50 hover:text-rose-600 text-neutral-500 text-[11px] font-bold cursor-pointer"
                                    title="Descartar del CRM"
                                  >
                                    ✕
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>

                    {/* Vista compacta en Mobile (también con scroll interno) */}
                    <div className="md:hidden divide-y divide-neutral-100">
                      {filteredWaLeads.map((wl) => {
                        const waitEntry = waitlistByPhone.get(tail8(wl.phone))
                        return (
                          <div key={wl.id} className="p-3 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-bold text-xs text-neutral-900 truncate">
                                  {wl.name || `+${wl.phone}`}
                                </p>
                                <p className="text-[10px] font-mono text-neutral-400">
                                  +{wl.phone} · {formatRelativeAgo(wl.last_message_at)}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {waitEntry && (
                                  <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    📌 {DIAS_CORTO[waitEntry.day_of_week]}
                                  </span>
                                )}
                                <a
                                  href={`https://wa.me/${wl.phone}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-bold"
                                >
                                  💬 WA
                                </a>
                                <button
                                  type="button"
                                  onClick={() => updateWaLeadStatus(wl.id, "DISCARDED")}
                                  className="px-2 py-1 rounded-lg bg-neutral-100 text-neutral-500 text-[10px] font-bold"
                                >
                                  ✕
                                </button>
                              </div>
                            </div>
                            {wl.summary && (
                              <p className="text-[11px] text-neutral-600 line-clamp-1">{wl.summary}</p>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-neutral-400 font-semibold px-1">
                <span>
                  Mostrando {filteredWaLeads.length} de {openWaLeads.length} leads abiertos (scroll interno)
                </span>
                <span>Ordenados por temperatura y actividad</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* Funnel summary - Hidden on Mobile */}
      <div className="hidden md:flex gap-2 overflow-x-auto pb-2 scrollbar-hide">
        {COLUMNS.map(col => {
          const count = getLeadsForColumn(col.key).length
          return (
            <div key={col.key} className={`min-w-[140px] flex-1 ${col.bg} rounded-xl p-3 border-t-4 ${col.color}`}>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-neutral-500 uppercase tracking-widest">{col.label}</span>
                <span className="text-lg font-black text-neutral-900">{count}</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Mobile Tabs */}
      <div className="md:hidden flex overflow-x-auto gap-2 pb-2 scrollbar-none snap-x px-1">
        {COLUMNS.map(col => {
          const count = getLeadsForColumn(col.key).length
          const isSelected = mobileTab === col.key
          return (
            <button
              key={col.key}
              onClick={() => setMobileTab(col.key)}
              className={`flex-shrink-0 px-4 py-2 rounded-full text-xs font-bold transition-all snap-start flex items-center gap-2 border ${
                isSelected 
                  ? `bg-neutral-900 border-neutral-900 text-white shadow-md scale-105` 
                  : "bg-white border-neutral-200 text-neutral-500 hover:bg-neutral-50"
              }`}
            >
              <span>{col.icon}</span> 
              <span>{col.label}</span>
              <span className={`px-1.5 py-0.5 rounded-full text-[10px] ${isSelected ? "bg-neutral-700 text-white" : "bg-neutral-100 text-neutral-600"}`}>
                {count}
              </span>
            </button>
          )
        })}
      </div>

      {/* Kanban Board */}
      {loading ? (
        <div className="flex gap-4 overflow-x-auto pb-6">{[1,2,3,4,5].map(i => <div key={i} className="min-w-[300px] flex-1 bg-white rounded-2xl border p-6 animate-pulse h-[500px]" />)}</div>
      ) : (
        <div className="flex gap-4 overflow-x-auto pb-6 scrollbar-thin scrollbar-thumb-neutral-200">
          {COLUMNS.map(col => (
            <div
              key={col.key}
              onDragOver={handleDragOver}
              onDrop={e => handleDrop(e, col.key)}
              className={`md:bg-neutral-50/50 md:rounded-2xl md:p-3 flex-col w-full md:min-w-[300px] xl:w-auto xl:flex-1 max-h-[calc(100vh-240px)] ${
                mobileTab === col.key ? "flex" : "hidden md:flex"
              }`}
            >
              {/* Column Header */}
              <div className={`hidden md:flex flex-shrink-0 items-center gap-2 p-3 rounded-xl border-l-4 ${col.color} bg-white mb-3`}>
                <span>{col.icon}</span>
                <span className="text-sm font-black text-neutral-900">{col.label}</span>
                <span className="ml-auto bg-neutral-100 text-neutral-600 text-xs font-bold px-2 py-0.5 rounded-full">
                  {getLeadsForColumn(col.key).length}
                </span>
              </div>

              {/* Cards Container */}
              <div className="flex-1 overflow-y-auto space-y-3 pr-1 custom-scrollbar pb-10">
                {getLeadsForColumn(col.key).map(lead => (
                  <div key={lead.id} className="relative">
                    <Link href={`/dashboard/alumnos/detalles?id=${lead.id}`} className="block">
                      <div
                        draggable
                        onDragStart={e => handleDragStart(e, lead.id)}
                        className={`bg-white rounded-xl p-4 border border-neutral-100 shadow-sm hover:shadow-md transition-all cursor-grab active:cursor-grabbing group ${
                          dragging === lead.id ? "opacity-50 scale-95" : ""
                        }`}
                      >
                        <div className="flex items-center gap-3 mb-3">
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-violet-100 to-indigo-100 flex items-center justify-center text-xs font-bold text-violet-600">
                            {lead.name.charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-bold text-neutral-900 text-sm truncate group-hover:text-violet-600 transition-colors">{lead.name}</p>
                            <p className="text-[11px] text-neutral-400 truncate">{lead.email}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 flex-wrap">
                          {lead.lead_source && (
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                                lead.lead_source === "KHORA_AGENT"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : lead.lead_source === "GIFTCARD"
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-neutral-100 text-neutral-500"
                              }`}
                            >
                              {lead.lead_source === "KHORA_AGENT"
                                ? "🤖 Khora Agente"
                                : lead.lead_source === "GIFTCARD"
                                  ? "🎁 Gift Card"
                                  : lead.lead_source}
                            </span>
                          )}
                          <span className="bg-neutral-100 text-neutral-500 text-[10px] font-bold px-2 py-0.5 rounded-full">
                            {lead.modalidad === "online" ? "📹" : "🏠"}
                          </span>
                          {lead.lifetime_value > 0 && (
                            <span className="bg-emerald-50 text-emerald-600 text-[10px] font-bold px-2 py-0.5 rounded-full ml-auto">
                              {formatCurrency(lead.lifetime_value)}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>

                    {/* Mobile Move Selector */}
                    <div className="md:hidden mt-2">
                      <div className="relative">
                        <select 
                          value={lead.status}
                          onChange={(e) => moveCard(lead.id, e.target.value)}
                          className="w-full bg-neutral-100/50 border border-neutral-200 rounded-lg text-xs font-bold px-3 py-2 outline-none text-neutral-600 appearance-none cursor-pointer"
                        >
                          <option value="" disabled>Mover a...</option>
                          {COLUMNS.map(c => (
                            <option key={c.key} value={c.key}>Mover a: {c.label}</option>
                          ))}
                        </select>
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-neutral-400 text-xs">▼</span>
                      </div>
                    </div>
                  </div>
                ))}

                {getLeadsForColumn(col.key).length === 0 && (
                  <div className="p-6 text-center border-2 border-dashed border-neutral-200 rounded-xl mt-2 hidden md:block">
                    <p className="text-xs text-neutral-400 font-bold">Arrastra aquí</p>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      </>
      )}
      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 4px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #e5e7eb; border-radius: 10px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #d1d5db; }
      `}</style>
    </div>
  )
}
