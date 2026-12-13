"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { supabase } from "@/lib/supabase"
import { formatCurrency } from "@/lib/utils"

interface StudentBasic {
  id: string
  status: string
  name: string
  phone: string
  modalidad: string
  monthly_fee?: number
}

interface RiskRow {
  id: string
  student_id: string
  score: number
  risk_level: "BAJO" | "MEDIO" | "ALTO"
  reasons: string[]
  suggested_action: string | null
  in_grace_period: boolean
  computed_at: string
}

interface ForecastRow {
  month_key: string
  seasonal_index: number
  retained_mrr: number
  new_inflow_mrr: number
  conservative_mrr: number
  base_mrr: number
  optimistic_mrr: number
  active_students_est: number
  actual_revenue: number | null
  forecast_error_pct: number | null
}

interface WeightsRow {
  calibration_count: number
  last_calibrated_at: string | null
  seasonal_indices: Record<string, number>
}

interface RetentionActionRow {
  id: string
  student_id: string
  action_type: string
  action_at: string
  outcome: "PENDING" | "SE_QUEDO" | "PAUSO" | "SE_FUE"
}

interface PaymentRow {
  student_id: string | null
  amount: number
  date: string | null
  created_at: string
}

interface AvailRow {
  day_of_week: number
  start_time: string
  end_time: string
}

interface ClassRow {
  date: string
  status: string
}

interface WaitlistRow {
  day_of_week: number
}

interface Props {
  teacherId: string
  students: StudentBasic[]
  payments: PaymentRow[]
  waitlistRows: WaitlistRow[]
}

const MESES_CORTO: Record<string, string> = {
  "01": "Ene", "02": "Feb", "03": "Mar", "04": "Abr", "05": "May", "06": "Jun",
  "07": "Jul", "08": "Ago", "09": "Sep", "10": "Oct", "11": "Nov", "12": "Dic",
}
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"]

const ACTION_OPTIONS = [
  { key: "TOQUE_PERSONAL", label: "💬 Toque personal" },
  { key: "TAREA_CORTA", label: "🥁 Tarea + video 30s" },
  { key: "PLAN_QUINCENAL", label: "💸 Ofrecí quincenal $50k" },
  { key: "CAMBIO_HORARIO", label: "📅 Cambio de horario" },
  { key: "RECORDATORIO_PAGO", label: "🔔 Recordatorio pago" },
]

function shortM(n: number) {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`
  return formatCurrency(Math.round(n))
}

function toMin(t = "00:00") {
  const [hh, mm] = String(t).slice(0, 5).split(":").map(Number)
  return (hh || 0) * 60 + (mm || 0)
}

export default function PredictivePanel({ teacherId, students, payments, waitlistRows }: Props) {
  const [risks, setRisks] = useState<RiskRow[]>([])
  const [forecasts, setForecasts] = useState<ForecastRow[]>([])
  const [weights, setWeights] = useState<WeightsRow | null>(null)
  const [actions, setActions] = useState<RetentionActionRow[]>([])
  const [avail, setAvail] = useState<AvailRow[]>([])
  const [nextWeekClasses, setNextWeekClasses] = useState<ClassRow[]>([])
  const [loading, setLoading] = useState(true)
  const [recomputing, setRecomputing] = useState(false)
  const [openActionFor, setOpenActionFor] = useState<string | null>(null)
  const [savingAction, setSavingAction] = useState(false)

  async function loadPredictiveData() {
    setLoading(true)
    const today = new Date()
    const in1Day = new Date(today.getTime() + 86400000).toISOString().slice(0, 10)
    const in7Days = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10)

    const [rRes, fRes, wRes, aRes, avRes, clRes] = await Promise.all([
      supabase
        .from("StudentRiskScore")
        .select("id, student_id, score, risk_level, reasons, suggested_action, in_grace_period, computed_at")
        .eq("teacher_id", teacherId)
        .order("score", { ascending: false }),
      supabase
        .from("MonthlyForecast")
        .select("*")
        .eq("teacher_id", teacherId)
        .order("month_key", { ascending: true }),
      supabase
        .from("PredictiveModelWeights")
        .select("calibration_count, last_calibrated_at, seasonal_indices")
        .eq("teacher_id", teacherId)
        .maybeSingle(),
      supabase
        .from("RetentionAction")
        .select("id, student_id, action_type, action_at, outcome")
        .eq("teacher_id", teacherId)
        .order("action_at", { ascending: false })
        .limit(40),
      supabase
        .from("Availability")
        .select("day_of_week, start_time, end_time")
        .eq("teacher_id", teacherId),
      supabase
        .from("Class")
        .select("date, status")
        .eq("teacher_id", teacherId)
        .gte("date", in1Day)
        .lte("date", in7Days),
    ])

    if (!rRes.error && rRes.data) setRisks(rRes.data as RiskRow[])
    if (!fRes.error && fRes.data) setForecasts(fRes.data as ForecastRow[])
    if (!wRes.error && wRes.data) setWeights(wRes.data as WeightsRow)
    if (!aRes.error && aRes.data) setActions(aRes.data as RetentionActionRow[])
    if (!avRes.error && avRes.data) setAvail(avRes.data as AvailRow[])
    if (!clRes.error && clRes.data) setNextWeekClasses(clRes.data as ClassRow[])
    setLoading(false)
  }

  useEffect(() => {
    if (teacherId) loadPredictiveData()
  }, [teacherId])

  async function handleRecompute() {
    setRecomputing(true)
    try {
      await supabase.rpc("recompute_student_risk_scores", { p_teacher_id: teacherId })
      await loadPredictiveData()
    } finally {
      setRecomputing(false)
    }
  }

  async function handleLogAction(risk: RiskRow, actionType: string) {
    setSavingAction(true)
    try {
      const { data, error } = await supabase
        .from("RetentionAction")
        .insert({
          teacher_id: teacherId,
          student_id: risk.student_id,
          risk_score_at_action: risk.score,
          risk_level_at_action: risk.risk_level,
          action_type: actionType,
        })
        .select("id, student_id, action_type, action_at, outcome")
        .single()
      if (!error && data) {
        setActions((prev) => [data as RetentionActionRow, ...prev])
      }
      setOpenActionFor(null)
    } finally {
      setSavingAction(false)
    }
  }

  const studentById = useMemo(() => {
    const m = new Map<string, StudentBasic>()
    for (const s of students) m.set(s.id, s)
    return m
  }, [students])

  const recentActionByStudent = useMemo(() => {
    const cutoff = Date.now() - 21 * 86400000
    const m = new Map<string, RetentionActionRow>()
    for (const a of actions) {
      if (new Date(a.action_at).getTime() >= cutoff && !m.has(a.student_id)) {
        m.set(a.student_id, a)
      }
    }
    return m
  }, [actions])

  // Real historical months + OLS trend + current month projection + 3 forecast months
  const analytics = useMemo(() => {
    const now = new Date()
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`

    const revByMonth: Record<string, number> = {}
    for (const p of payments) {
      const mk = (p.date || p.created_at || "").slice(0, 7)
      if (!mk) continue
      revByMonth[mk] = (revByMonth[mk] || 0) + Number(p.amount || 0)
    }

    // Last 8 closed months before currentMonthKey
    const closedKeys = Object.keys(revByMonth)
      .filter((k) => k < currentMonthKey && revByMonth[k] > 0)
      .sort()
      .slice(-8)

    const closedHist = closedKeys.map((mk) => ({
      monthKey: mk,
      label: MESES_CORTO[mk.slice(5, 7)] || mk.slice(5, 7),
      revenue: Math.round(revByMonth[mk] || 0),
    }))

    // OLS linear regression across closedHist
    const n = closedHist.length
    let slope = 0
    let intercept = 0
    if (n >= 2) {
      const meanX = (n - 1) / 2
      const meanY = closedHist.reduce((a, b) => a + b.revenue, 0) / n
      let num = 0
      let den = 0
      for (let i = 0; i < n; i++) {
        num += (i - meanX) * (closedHist[i].revenue - meanY)
        den += (i - meanX) ** 2
      }
      slope = den > 0 ? num / den : 0
      intercept = meanY - slope * meanX
    }

    const activeStudents = students.filter((s) => s.status === "ACTIVE")
    const fullActiveMrr = activeStudents.reduce((acc, s) => acc + Number(s.monthly_fee || 90000), 0)
    const currentCollected = Math.round(revByMonth[currentMonthKey] || 0)
    const currentProjected = Math.max(currentCollected, Math.round(fullActiveMrr * 0.92))

    const futureForecasts = forecasts
      .filter((f) => f.month_key > currentMonthKey)
      .slice(0, 3)

    const highRiskNonGrace = risks.filter((r) => r.risk_level === "ALTO" && !r.in_grace_period)
    const riskMrr = highRiskNonGrace.reduce((acc, r) => {
      const st = studentById.get(r.student_id)
      return acc + Number(st?.monthly_fee || 90000)
    }, 0)

    const q1Base = futureForecasts.reduce((a, f) => a + Number(f.base_mrr || 0), 0)
    const q1Extra = futureForecasts.reduce(
      (a, f) => a + Math.max(0, Number(f.optimistic_mrr || 0) - Number(f.conservative_mrr || 0)),
      0
    )

    // Weekly capacity (Mon-Sat)
    const capacity = [1, 2, 3, 4, 5, 6].map((dow) => {
      const dayAvail = avail.filter((a) => Number(a.day_of_week) === dow)
      const totalSlots = dayAvail.reduce(
        (acc, a) => acc + Math.max(0, Math.floor((toMin(a.end_time) - toMin(a.start_time)) / 60)),
        0
      )
      const booked = nextWeekClasses.filter((c) => {
        if (/CANCEL/i.test(c.status || "")) return false
        const d = new Date(`${c.date}T12:00:00Z`).getUTCDay()
        return d === dow
      }).length
      const wait = waitlistRows.filter((w) => Number(w.day_of_week) === dow).length
      const pct = totalSlots > 0 ? Math.min(100, Math.round((booked / totalSlots) * 100)) : 0
      return { dow, day: DIAS[dow], totalSlots, booked, free: Math.max(0, totalSlots - booked), wait, pct }
    })

    // Evaluated outcomes for model precision badge
    const evaluatedActions = actions.filter((a) => a.outcome !== "PENDING")
    const retainedAfterAction = evaluatedActions.filter((a) => a.outcome === "SE_QUEDO").length

    return {
      currentMonthKey,
      currentMonthLabel: `${MESES_CORTO[currentMonthKey.slice(5, 7)] || ""}*`,
      closedHist,
      slope: Math.round(slope),
      trendAt: (i: number) => intercept + slope * i,
      currentCollected,
      currentProjected,
      futureForecasts,
      highRiskNonGrace,
      riskMrr,
      q1Base,
      q1Extra,
      capacity,
      evaluatedActionsCount: evaluatedActions.length,
      retainedAfterAction,
    }
  }, [payments, students, forecasts, risks, studentById, avail, nextWeekClasses, waitlistRows, actions])

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-white border border-neutral-200 animate-pulse" />
          ))}
        </div>
        <div className="h-72 rounded-3xl bg-white border border-neutral-200 animate-pulse" />
      </div>
    )
  }

  // Build SVG coordinates
  const totalCols = analytics.closedHist.length + 1 + analytics.futureForecasts.length
  const W = 740
  const H = 250
  const padL = 52
  const padR = 24
  const padT = 26
  const padB = 34
  const allVals = [
    ...analytics.closedHist.map((h) => h.revenue),
    analytics.currentProjected,
    ...analytics.futureForecasts.map((f) => Number(f.optimistic_mrr || 0)),
  ]
  const maxVal = Math.max(2_200_000, Math.ceil((Math.max(...allVals, 1_500_000) * 1.18) / 200_000) * 200_000)
  const stepX = totalCols > 1 ? (W - padL - padR) / (totalCols - 1) : 100
  const xAt = (i: number) => padL + i * stepX
  const yAt = (v: number) => padT + (1 - Math.min(maxVal, Math.max(0, v)) / maxVal) * (H - padT - padB)
  const curIdx = analytics.closedHist.length
  const barW = Math.min(24, Math.max(14, stepX * 0.42))

  const realLinePath = analytics.closedHist
    .map((h, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(h.revenue).toFixed(1)}`)
    .join(" ")

  const trendPath =
    analytics.closedHist.length >= 2
      ? `M${xAt(0).toFixed(1)},${yAt(analytics.trendAt(0)).toFixed(1)} L${xAt(curIdx - 1).toFixed(1)},${yAt(analytics.trendAt(curIdx - 1)).toFixed(1)}`
      : ""

  const makeScenPath = (vals: number[]) =>
    vals.length === 0
      ? ""
      : `M${xAt(curIdx).toFixed(1)},${yAt(analytics.currentProjected).toFixed(1)} ` +
        vals.map((v, idx) => `L${xAt(curIdx + 1 + idx).toFixed(1)},${yAt(v).toFixed(1)}`).join(" ")

  const optPath = makeScenPath(analytics.futureForecasts.map((f) => Number(f.optimistic_mrr)))
  const basePath = makeScenPath(analytics.futureForecasts.map((f) => Number(f.base_mrr)))
  const consPath = makeScenPath(analytics.futureForecasts.map((f) => Number(f.conservative_mrr)))

  const bandPoly =
    analytics.futureForecasts.length > 0
      ? [
          `${xAt(curIdx).toFixed(1)},${yAt(analytics.currentProjected).toFixed(1)}`,
          ...analytics.futureForecasts.map((f, idx) => `${xAt(curIdx + 1 + idx).toFixed(1)},${yAt(Number(f.optimistic_mrr)).toFixed(1)}`),
          ...analytics.futureForecasts
            .map((f, idx) => `${xAt(curIdx + 1 + idx).toFixed(1)},${yAt(Number(f.conservative_mrr)).toFixed(1)}`)
            .reverse(),
          `${xAt(curIdx).toFixed(1)},${yAt(analytics.currentProjected).toFixed(1)}`,
        ].join(" ")
      : ""

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((p) => Math.round(maxVal * p))

  return (
    <div className="space-y-5">
      {/* Header strip + learning status */}
      <div className="bg-white rounded-3xl border border-neutral-200/90 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-widest bg-violet-50 text-violet-700 border border-violet-200">
              🧠 Motor Predictivo Khora
            </span>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              Auto-calibración activa · {weights?.calibration_count ?? 0} ciclo(s)
            </span>
          </div>
          <p className="text-xs text-neutral-500 font-medium mt-1">
            Recalcula riesgo diario (03:00) y calibra pesos + estacionalidad el día 1 de cada mes según resultados reales.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={handleRecompute}
            disabled={recomputing}
            className="px-3.5 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {recomputing ? "Recalculando..." : "↻ Recalcular ahora"}
          </button>
        </div>
      </div>

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-2xl border border-neutral-200/90 p-4 shadow-sm">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-500">
            Cierre Proyectado {analytics.currentMonthLabel}
          </p>
          <p className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight mt-1">
            {shortM(analytics.currentProjected)}
          </p>
          <p className="text-[11px] text-neutral-500 font-medium mt-1">
            Cobrado: <strong className="text-neutral-800">{shortM(analytics.currentCollected)}</strong> · Pend.:{" "}
            <strong className="text-neutral-800">{shortM(Math.max(0, analytics.currentProjected - analytics.currentCollected))}</strong>
          </p>
        </div>

        <div className="bg-rose-50/60 rounded-2xl border border-rose-200 p-4 shadow-sm">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-rose-700">
            MRR en Riesgo Alto
          </p>
          <p className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight mt-1">
            {formatCurrency(analytics.riskMrr)}
          </p>
          <p className="text-[11px] text-neutral-600 font-medium mt-1">
            <strong className="text-rose-700">{analytics.highRiskNonGrace.length}</strong> alumno(s) consolidados con alerta alta
          </p>
        </div>

        <div className="bg-emerald-50/60 rounded-2xl border border-emerald-200 p-4 shadow-sm">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
            Impacto de Actuar (3m)
          </p>
          <p className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight mt-1">
            +{shortM(analytics.q1Extra)}
          </p>
          <p className="text-[11px] text-neutral-600 font-medium mt-1">
            Brecha <strong>Con Retención</strong> vs <strong>Sin Actuar</strong>
          </p>
        </div>

        <div className="bg-violet-50/60 rounded-2xl border border-violet-200 p-4 shadow-sm">
          <p className="text-[10px] font-extrabold uppercase tracking-wider text-violet-700">
            Escenario Base (Próx. 3m)
          </p>
          <p className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight mt-1">
            {shortM(analytics.q1Base)}
          </p>
          <p className="text-[11px] text-neutral-600 font-medium mt-1">
            Tendencia estructural:{" "}
            <strong className="text-neutral-900">
              {analytics.slope >= 0 ? "+" : ""}
              {formatCurrency(analytics.slope)}/m
            </strong>
          </p>
        </div>
      </div>

      {/* Main Grid: Pro Forecast Chart + Weekly Capacity */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Pro Forecast Chart */}
        <div className="xl:col-span-2 bg-white rounded-3xl border border-neutral-200/90 p-5 md:p-6 shadow-sm space-y-4">
          <div>
            <h3 className="text-base font-black text-neutral-900">
              Evolución Real + Tendencia Estructural + 3 Escenarios
            </h3>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              {analytics.currentMonthLabel} separa lo cobrado hoy de lo proyectado por cobrar; las barras futuras muestran base retenida + altas nuevas.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] font-bold text-neutral-600">
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-0.5 bg-neutral-900 inline-block" /> Real</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-0 border-t-2 border-dashed border-neutral-400 inline-block" /> Tendencia OLS</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-0.5 bg-emerald-500 inline-block" /> Con Retención + $50k</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-0.5 bg-violet-600 inline-block" /> Escenario Base</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-3.5 h-0 border-t-2 border-dashed border-rose-500 inline-block" /> Sin actuar</span>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[540px] h-auto">
              {gridTicks.map((v, idx) => {
                const y = yAt(v)
                return (
                  <g key={idx}>
                    <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#f1f5f9" strokeWidth="1" />
                    <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="10" fill="#94a3b8" fontWeight="600">
                      {v === 0 ? "$0" : `${(v / 1_000_000).toFixed(1)}M`}
                    </text>
                  </g>
                )
              })}

              {analytics.futureForecasts.length > 0 && (
                <g>
                  <rect
                    x={xAt(curIdx) + stepX * 0.45}
                    y={padT}
                    width={Math.max(20, W - padR - (xAt(curIdx) + stepX * 0.45))}
                    height={H - padT - padB}
                    fill="#faf5ff"
                    rx="6"
                  />
                  <text
                    x={xAt(curIdx + 1.5)}
                    y={padT + 12}
                    textAnchor="middle"
                    fontSize="9"
                    fill="#7c3aed"
                    fontWeight="800"
                    letterSpacing="0.08em"
                  >
                    PRONÓSTICO 3 ESCENARIOS
                  </text>
                </g>
              )}

              {/* Bars */}
              {analytics.closedHist.map((h, i) => {
                const y = yAt(h.revenue)
                return (
                  <rect
                    key={h.monthKey}
                    x={xAt(i) - barW / 2}
                    y={y}
                    width={barW}
                    height={Math.max(2, yAt(0) - y)}
                    rx="5"
                    fill="#e2e8f0"
                  />
                )
              })}

              {/* Current month split bar */}
              <rect
                x={xAt(curIdx) - barW / 2}
                y={yAt(analytics.currentProjected)}
                width={barW}
                height={Math.max(2, yAt(0) - yAt(analytics.currentProjected))}
                rx="5"
                fill="#f1f5f9"
                stroke="#cbd5e1"
                strokeDasharray="3,2"
              />
              <rect
                x={xAt(curIdx) - barW / 2}
                y={yAt(analytics.currentCollected)}
                width={barW}
                height={Math.max(2, yAt(0) - yAt(analytics.currentCollected))}
                rx="5"
                fill="#94a3b8"
              />

              {/* Future stacked bars */}
              {analytics.futureForecasts.map((f, idx) => {
                const cx = xAt(curIdx + 1 + idx)
                const yRet = yAt(Number(f.retained_mrr))
                const yBase = yAt(Number(f.base_mrr))
                return (
                  <g key={f.month_key}>
                    <rect x={cx - barW / 2} y={yRet} width={barW} height={Math.max(2, yAt(0) - yRet)} rx="4" fill="#ddd6fe" />
                    <rect x={cx - barW / 2} y={yBase} width={barW} height={Math.max(2, yRet - yBase)} rx="4" fill="#a7f3d0" />
                  </g>
                )
              })}

              {bandPoly && <polygon points={bandPoly} fill="rgba(124, 58, 237, 0.08)" />}
              {trendPath && <path d={trendPath} fill="none" stroke="#64748b" strokeWidth="1.5" strokeDasharray="4,4" />}
              {realLinePath && (
                <path d={realLinePath} fill="none" stroke="#171717" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              )}
              {analytics.closedHist.length > 0 && (
                <path
                  d={`M${xAt(curIdx - 1).toFixed(1)},${yAt(analytics.closedHist[curIdx - 1].revenue).toFixed(1)} L${xAt(curIdx).toFixed(1)},${yAt(analytics.currentProjected).toFixed(1)}`}
                  fill="none"
                  stroke="#475569"
                  strokeWidth="2"
                  strokeDasharray="4,3"
                />
              )}
              {optPath && <path d={optPath} fill="none" stroke="#10b981" strokeWidth="2.3" strokeLinecap="round" />}
              {basePath && <path d={basePath} fill="none" stroke="#7c3aed" strokeWidth="2.7" strokeLinecap="round" />}
              {consPath && <path d={consPath} fill="none" stroke="#f43f5e" strokeWidth="2" strokeDasharray="5,3" strokeLinecap="round" />}

              {/* Dots + Labels */}
              {analytics.closedHist.map((h, i) => (
                <g key={`d-${h.monthKey}`}>
                  <circle cx={xAt(i)} cy={yAt(h.revenue)} r="3.8" fill="#171717" stroke="#fff" strokeWidth="1.8" />
                  <text x={xAt(i)} y={yAt(h.revenue) - 9} textAnchor="middle" fontSize="9" fill="#334155" fontWeight="700">
                    {(h.revenue / 1e6).toFixed(2)}M
                  </text>
                  <text x={xAt(i)} y={H - 10} textAnchor="middle" fontSize="10" fill="#64748b" fontWeight="600">
                    {h.label}
                  </text>
                </g>
              ))}

              <circle cx={xAt(curIdx)} cy={yAt(analytics.currentProjected)} r="4.2" fill="#475569" stroke="#fff" strokeWidth="2" />
              <text x={xAt(curIdx)} y={yAt(analytics.currentProjected) - 9} textAnchor="middle" fontSize="9" fill="#475569" fontWeight="800">
                {(analytics.currentProjected / 1e6).toFixed(2)}M*
              </text>
              <text x={xAt(curIdx)} y={H - 10} textAnchor="middle" fontSize="10" fill="#475569" fontWeight="800">
                {analytics.currentMonthLabel}
              </text>

              {analytics.futureForecasts.map((f, idx) => {
                const cx = xAt(curIdx + 1 + idx)
                const ml = `${MESES_CORTO[f.month_key.slice(5, 7)] || f.month_key.slice(5, 7)} ${f.month_key.slice(2, 4)}`
                return (
                  <g key={`f-${f.month_key}`}>
                    <circle cx={cx} cy={yAt(Number(f.optimistic_mrr))} r="3.6" fill="#10b981" stroke="#fff" strokeWidth="1.6" />
                    <circle cx={cx} cy={yAt(Number(f.base_mrr))} r="4.4" fill="#7c3aed" stroke="#fff" strokeWidth="2" />
                    <circle cx={cx} cy={yAt(Number(f.conservative_mrr))} r="3.4" fill="#f43f5e" stroke="#fff" strokeWidth="1.6" />
                    <text x={cx} y={yAt(Number(f.optimistic_mrr)) - 8} textAnchor="middle" fontSize="9" fill="#047857" fontWeight="800">
                      {(Number(f.optimistic_mrr) / 1e6).toFixed(2)}M
                    </text>
                    <text x={cx} y={yAt(Number(f.conservative_mrr)) + 13} textAnchor="middle" fontSize="8.5" fill="#be123c" fontWeight="700">
                      {(Number(f.conservative_mrr) / 1e6).toFixed(2)}M
                    </text>
                    <text x={cx} y={H - 10} textAnchor="middle" fontSize="10" fill="#6d28d9" fontWeight="800">
                      {ml}
                    </text>
                  </g>
                )
              })}
            </svg>
          </div>

          {analytics.futureForecasts.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {analytics.futureForecasts.map((f) => {
                const ml = `${MESES_CORTO[f.month_key.slice(5, 7)] || ""} ${f.month_key.slice(0, 4)}`
                return (
                  <div key={f.month_key} className="rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-3 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black text-neutral-900">{ml}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">
                        Idx {Number(f.seasonal_index).toFixed(2)}
                      </span>
                    </div>
                    <div className="space-y-0.5 text-[11px]">
                      <div className="flex justify-between">
                        <span className="text-emerald-700 font-semibold">Con retención</span>
                        <span className="text-emerald-700 font-black">{shortM(Number(f.optimistic_mrr))}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-violet-700 font-semibold">Base</span>
                        <span className="text-violet-700 font-black">{shortM(Number(f.base_mrr))}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-rose-600 font-semibold">Sin actuar</span>
                        <span className="text-rose-600 font-black">{shortM(Number(f.conservative_mrr))}</span>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Weekly Capacity vs Waitlist */}
        <div className="bg-white rounded-3xl border border-neutral-200/90 p-5 md:p-6 shadow-sm flex flex-col justify-between gap-4">
          <div className="space-y-4">
            <div>
              <h3 className="text-base font-black text-neutral-900">Capacidad Semanal vs Demanda</h3>
              <p className="text-xs text-neutral-500 font-medium mt-0.5">
                Próximos 7 días · Ocupación real y lista de espera
              </p>
            </div>

            <div className="space-y-3">
              {analytics.capacity.map((c) => {
                const barCls = c.pct >= 75 ? "bg-rose-500" : c.pct >= 50 ? "bg-amber-400" : "bg-emerald-500"
                return (
                  <div key={c.dow} className="grid grid-cols-[34px_1fr_70px_76px] items-center gap-2">
                    <span className="text-xs font-extrabold text-neutral-800">{c.day}</span>
                    <div className="h-2.5 bg-neutral-100 rounded-full overflow-hidden">
                      <div className={`h-full rounded-full ${barCls}`} style={{ width: `${Math.max(6, c.pct)}%` }} />
                    </div>
                    <span className="text-[11px] font-bold text-neutral-500 text-right">
                      {c.booked}/{c.totalSlots} ({c.pct}%)
                    </span>
                    <div className="text-right">
                      {c.wait > 0 ? (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                          📌 {c.wait} esp.
                        </span>
                      ) : (
                        <span className="text-[10px] font-semibold text-neutral-400">{c.free} libres</span>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="rounded-2xl bg-amber-50/80 border border-amber-200/80 p-3.5 text-xs text-amber-950 leading-relaxed">
              <strong className="block mb-1">💡 Gestión de flujo sugerida:</strong>
              Dirige el formato quincenal ($50k) y clases de prueba hacia los días verdes (&lt;40% ocupación) para proteger tus bloques prime.
            </div>
            <div className="rounded-2xl bg-neutral-50 border border-neutral-200/70 p-3 text-[11px] text-neutral-600">
              <strong className="text-neutral-800">Aprendizaje de acciones:</strong>{" "}
              {analytics.evaluatedActionsCount > 0
                ? `${analytics.retainedAfterAction}/${analytics.evaluatedActionsCount} alumnos retenidos tras acción registrada.`
                : "Registra acciones abajo cuando intervengas; a los 30 días Khora mide el resultado y recalibra pesos."}
            </div>
          </div>
        </div>
      </div>

      {/* Risk Table with 1-Click RetentionAction logging (scrollable container) */}
      <div className="bg-white rounded-3xl border border-neutral-200/90 p-5 md:p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-neutral-900">
              🚨 Alumnos Activos por Nivel de Riesgo ({risks.length})
            </h3>
            <p className="text-xs text-neutral-500 font-medium mt-0.5">
              Ordenado de mayor a menor riesgo · Registra tu acción para que el modelo aprenda qué retiene mejor.
            </p>
          </div>
        </div>

        <div className="max-h-[380px] overflow-y-auto custom-scrollbar border border-neutral-100 rounded-2xl">
          {risks.length === 0 ? (
            <div className="py-10 text-center text-xs text-neutral-400 font-semibold">
              Aún no hay puntajes calculados. Presiona "↻ Recalcular ahora".
            </div>
          ) : (
            <table className="w-full border-collapse">
              <thead className="sticky top-0 bg-neutral-50/95 backdrop-blur-sm z-10 border-b border-neutral-200/80">
                <tr className="text-[10px] font-extrabold uppercase tracking-wider text-neutral-500 text-left">
                  <th className="py-2.5 px-3">Alumno</th>
                  <th className="py-2.5 px-2">Puntaje</th>
                  <th className="py-2.5 px-2">Señales detectadas</th>
                  <th className="py-2.5 px-2 hidden lg:table-cell">Acción sugerida</th>
                  <th className="py-2.5 px-3 text-right">Registrar acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {risks.map((r) => {
                  const st = studentById.get(r.student_id)
                  const recentAct = recentActionByStudent.get(r.student_id)
                  const badgeCls =
                    r.risk_level === "ALTO"
                      ? "bg-rose-50 text-rose-700 border-rose-200"
                      : r.risk_level === "MEDIO"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : "bg-emerald-50 text-emerald-700 border-emerald-200"
                  return (
                    <tr key={r.id} className="hover:bg-neutral-50/70 transition-colors">
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <Link
                          href={`/dashboard/alumnos/detalles?id=${r.student_id}`}
                          className="font-bold text-xs text-neutral-900 hover:text-violet-600 transition-colors"
                        >
                          {st?.name || "Alumno"}
                        </Link>
                        <p className="text-[10px] text-neutral-400 font-medium">
                          {st?.modalidad === "online" ? "💻 Online" : "🏠 Presencial"}
                          {r.in_grace_period ? " · Nuevo (<14d)" : ""}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 whitespace-nowrap">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${badgeCls}`}>
                          {r.score} · {r.risk_level}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 max-w-[280px]">
                        <p className="text-xs text-neutral-600 truncate" title={(r.reasons || []).join(" · ")}>
                          {r.reasons && r.reasons.length > 0 ? r.reasons.join(" · ") : "Sin alertas de riesgo"}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 hidden lg:table-cell max-w-[260px]">
                        <p className="text-xs text-violet-700 font-semibold truncate" title={r.suggested_action || ""}>
                          {r.suggested_action || "Seguimiento normal"}
                        </p>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-right relative">
                        {recentAct ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                            ✓ {recentAct.action_type.replace(/_/g, " ").toLowerCase()}
                          </span>
                        ) : openActionFor === r.id ? (
                          <div className="inline-flex flex-wrap justify-end gap-1 max-w-[260px]">
                            {ACTION_OPTIONS.map((opt) => (
                              <button
                                key={opt.key}
                                type="button"
                                disabled={savingAction}
                                onClick={() => handleLogAction(r, opt.key)}
                                className="px-2 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-[10px] font-bold cursor-pointer"
                              >
                                {opt.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setOpenActionFor(null)}
                              className="px-2 py-1 rounded-lg bg-neutral-100 text-neutral-500 text-[10px] font-bold cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setOpenActionFor(r.id)}
                            className="px-2.5 py-1 rounded-lg bg-neutral-100 hover:bg-violet-50 hover:text-violet-700 text-neutral-700 text-[11px] font-bold cursor-pointer"
                          >
                            + Registrar
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  )
}
