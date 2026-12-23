"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Gift, Sparkles, Clock, CheckCircle2, ArrowRight, ShieldCheck } from "lucide-react"

interface GiftPlan {
  type: "TRIAL" | "MONTHLY" | "PACK_3M"
  title: string
  badge?: string
  price: number
  priceLabel: string
  subtitle: string
}

const GIFT_PLANS: GiftPlan[] = [
  {
    type: "TRIAL",
    title: "🥁 Clase de Prueba 1:1",
    price: 25000,
    priceLabel: "$25.000",
    subtitle: "1 sesión inicial de 60 min (descontable si sigue)",
  },
  {
    type: "MONTHLY",
    title: "🔥 1 Mes de Clases",
    badge: "Regalo Top",
    price: 90000,
    priceLabel: "$90.000",
    subtitle: "1 clase semanal (60 min) + tareas y videos de apoyo",
  },
  {
    type: "PACK_3M",
    title: "🏆 Pack Trimestral (3 Meses)",
    price: 250000,
    priceLabel: "$250.000",
    subtitle: "Programa completo de 3 meses + seguimiento semanal",
  },
]

function buildSantiagoDeliverIso(dateStr: string, timeStr: string): string {
  // Chile en diciembre–marzo es -03:00 (y resto del año -04:00). Calculamos el offset real de America/Santiago para esa fecha.
  try {
    const probe = new Date(`${dateStr}T${timeStr}:00Z`)
    const tzPart = new Intl.DateTimeFormat("en-US", {
      timeZone: "America/Santiago",
      timeZoneName: "shortOffset",
    })
      .formatToParts(probe)
      .find((p) => p.type === "timeZoneName")?.value || "GMT-3"
    const match = tzPart.match(/GMT([+-]\d{1,2})(?::?(\d{2}))?/i)
    if (match) {
      const sign = match[1].startsWith("-") ? "-" : "+"
      const hh = String(Math.abs(Number(match[1]))).padStart(2, "0")
      const mm = match[2] || "00"
      return new Date(`${dateStr}T${timeStr}:00${sign}${hh}:${mm}`).toISOString()
    }
  } catch {
    // fallback -03:00
  }
  return new Date(`${dateStr}T${timeStr}:00-03:00`).toISOString()
}

export default function RegalarPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
        </div>
      }
    >
      <RegalarPage />
    </Suspense>
  )
}

function RegalarPage() {
  const searchParams = useSearchParams()
  const teacherSlug = searchParams.get("p") || searchParams.get("teacher") || "arnaldo-allende-fdaa"
  const mpStatus = searchParams.get("status")

  const [teacher, setTeacher] = useState<{ id: string; name: string; slug: string } | null>(null)
  const [loadingTeacher, setLoadingTeacher] = useState(true)
  const [selectedPlan, setSelectedPlan] = useState<GiftPlan>(GIFT_PLANS[1])
  const [modalidad, setModalidad] = useState<"presencial" | "online">("presencial")
  const [deliverMode, setDeliverMode] = useState<"scheduled" | "now">("scheduled")

  const [form, setForm] = useState({
    recipientName: "",
    recipientEmail: "",
    buyerName: "",
    buyerEmail: "",
    buyerPhone: "",
    dedication: "¡Feliz Navidad! Para que cumplas por fin el sueño de tocar batería 🥁",
    deliverDate: "2026-12-25",
    deliverTime: "00:00",
  })

  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    async function load() {
      const { data } = await supabase
        .from("TeacherProfile")
        .select("id, slug, User(name)")
        .eq("slug", teacherSlug)
        .maybeSingle()
      if (data) {
        const u: any = Array.isArray(data.User) ? data.User[0] : data.User
        setTeacher({ id: data.id, slug: data.slug, name: u?.name || "Arnaldo Allende" })
      }
      setLoadingTeacher(false)
    }
    load()
  }, [teacherSlug])

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault()
    if (!teacher) return
    setError("")
    setSubmitting(true)

    try {
      const deliverAtIso =
        deliverMode === "now"
          ? new Date().toISOString()
          : buildSantiagoDeliverIso(form.deliverDate, form.deliverTime)

      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/create-gift-card`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""}`,
        },
        body: JSON.stringify({
          teacher_id: teacher.id,
          plan_type: selectedPlan.type,
          modalidad,
          buyer_name: form.buyerName.trim(),
          buyer_email: form.buyerEmail.trim().toLowerCase(),
          buyer_phone: form.buyerPhone.trim(),
          recipient_name: form.recipientName.trim(),
          recipient_email: form.recipientEmail.trim().toLowerCase(),
          dedication: form.dedication.trim(),
          deliver_at_iso: deliverAtIso,
        }),
      })

      const data = await res.json()
      if (!res.ok || !data?.checkoutUrl) {
        throw new Error(data?.error || "No se pudo conectar con Mercado Pago.")
      }

      window.location.href = data.checkoutUrl
    } catch (err: any) {
      setError(err?.message || "Ocurrió un error al preparar tu Gift Card.")
      setSubmitting(false)
    }
  }

  if (loadingTeacher) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!teacher) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-center">
        <div className="bg-white rounded-3xl p-8 border border-neutral-200 max-w-md space-y-3">
          <p className="text-lg font-black text-neutral-900">Profesor no encontrado</p>
          <p className="text-sm text-neutral-500">Revisa el enlace recibido para regalar clases.</p>
        </div>
      </div>
    )
  }

  if (mpStatus === "success") {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-[32px] border border-neutral-200 p-8 text-center shadow-lg space-y-5">
          <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-black text-neutral-900">¡Gift Card Confirmada!</h1>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Tu pago fue aprobado. Te enviamos el comprobante a tu correo, una copia en PDF a tu WhatsApp (si dejaste tu número) y la Gift Card llegará al correo elegido en la fecha programada.
            </p>
          </div>
          <div className="pt-2 flex flex-col gap-2">
            <a
              href={`/regalar?p=${encodeURIComponent(teacher.slug)}`}
              className="w-full py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider"
            >
              Regalar otra Gift Card
            </a>
          </div>
        </div>
      </div>
    )
  }

  const displayTo = form.recipientName.trim() || "Mateo"
  const displayFrom = form.buyerName.trim() || "Alguien especial"
  const displaySchedule =
    deliverMode === "now" ? "Entrega inmediata al aprobar pago" : `${form.deliverDate} a las ${form.deliverTime} hrs`

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 md:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Cabecera */}
        <div className="bg-white rounded-3xl border border-neutral-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-violet-100 text-violet-700 text-[11px] font-black uppercase tracking-wider mb-2">
              <Gift className="w-3.5 h-3.5" /> Gift Card · {teacher.name}
            </span>
            <h1 className="text-2xl md:text-3xl font-black tracking-tight text-neutral-900">
              Regala Clases de Batería
            </h1>
            <p className="text-xs md:text-sm text-neutral-500 mt-1">
              Personaliza la tarjeta y programa el día y hora exacta en que llegará a su correo.
            </p>
          </div>
          <a
            href={`/regalar/canjear`}
            className="text-xs font-black text-violet-700 bg-violet-50 hover:bg-violet-100 border border-violet-200 px-4 py-2.5 rounded-2xl transition-colors self-start md:self-center"
          >
            ¿Tienes un código? Canjear aquí →
          </a>
        </div>

        {mpStatus === "failure" && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
            El pago no se completó en Mercado Pago. Puedes intentarlo nuevamente abajo.
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Formulario */}
          <form
            onSubmit={handleCheckout}
            className="lg:col-span-6 bg-white rounded-3xl border border-neutral-200 p-6 shadow-sm space-y-5"
          >
            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400">
                1 · Elige qué quieres regalar
              </span>
              <div className="grid grid-cols-1 gap-2.5 mt-2">
                {GIFT_PLANS.map((plan) => {
                  const active = selectedPlan.type === plan.type
                  return (
                    <button
                      key={plan.type}
                      type="button"
                      onClick={() => setSelectedPlan(plan)}
                      className={`text-left p-3.5 rounded-2xl border-2 transition-all flex items-center justify-between ${
                        active
                          ? "border-violet-600 bg-violet-50/40"
                          : "border-neutral-200 hover:border-violet-300"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-black text-neutral-900">{plan.title}</p>
                          {plan.badge && (
                            <span className="text-[10px] font-black bg-violet-600 text-white px-2 py-0.5 rounded-full">
                              {plan.badge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-neutral-500">{plan.subtitle}</p>
                      </div>
                      <span className="text-sm font-black text-violet-700 shrink-0 ml-2">
                        {plan.priceLabel}
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400 block mb-2">
                2 · Modalidad sugerida
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-100 rounded-2xl">
                <button
                  type="button"
                  onClick={() => setModalidad("presencial")}
                  className={`py-2 rounded-xl text-xs font-black transition-all ${
                    modalidad === "presencial" ? "bg-white text-violet-700 shadow-sm" : "text-neutral-500"
                  }`}
                >
                  🏠 Presencial (Ñuñoa)
                </button>
                <button
                  type="button"
                  onClick={() => setModalidad("online")}
                  className={`py-2 rounded-xl text-xs font-black transition-all ${
                    modalidad === "online" ? "bg-white text-violet-700 shadow-sm" : "text-neutral-500"
                  }`}
                >
                  💻 Online 1:1 en vivo
                </button>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-neutral-100">
              <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400 block">
                3 · Para quién es el regalo
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Nombre destinatario *</label>
                  <input
                    type="text"
                    required
                    value={form.recipientName}
                    onChange={(e) => setForm((p) => ({ ...p, recipientName: e.target.value }))}
                    placeholder="Ej: Mateo"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold focus:outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Correo donde llegará *</label>
                  <input
                    type="email"
                    required
                    value={form.recipientEmail}
                    onChange={(e) => setForm((p) => ({ ...p, recipientEmail: e.target.value }))}
                    placeholder="mateo@correo.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold focus:outline-none focus:border-violet-500"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[10px] font-bold text-neutral-500 mb-1">Dedicatoria personal</label>
                <textarea
                  rows={2}
                  value={form.dedication}
                  onChange={(e) => setForm((p) => ({ ...p, dedication: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-medium focus:outline-none focus:border-violet-500"
                />
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" /> ¿Cuándo enviamos el correo?
                </span>
                <div className="flex gap-1 bg-amber-100/80 p-0.5 rounded-lg text-[10px] font-black">
                  <button
                    type="button"
                    onClick={() => setDeliverMode("now")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${deliverMode === "now" ? "bg-white text-amber-900 shadow-sm" : "text-amber-700"}`}
                  >
                    Ahora mismo
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliverMode("scheduled")}
                    className={`px-2.5 py-1 rounded-md cursor-pointer ${deliverMode === "scheduled" ? "bg-white text-amber-900 shadow-sm" : "text-amber-700"}`}
                  >
                    Programar envío
                  </button>
                </div>
              </div>
              {deliverMode === "scheduled" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] font-bold text-neutral-500 mb-1">Fecha de envío del correo</label>
                    <input
                      type="date"
                      required
                      value={form.deliverDate}
                      onChange={(e) => setForm((p) => ({ ...p, deliverDate: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-neutral-500 mb-1">Hora de envío (Chile)</label>
                    <input
                      type="time"
                      required
                      value={form.deliverTime}
                      onChange={(e) => setForm((p) => ({ ...p, deliverTime: e.target.value }))}
                      className="w-full px-3 py-2 rounded-xl border border-amber-200 bg-white text-xs font-bold"
                    />
                  </div>
                </div>
              ) : (
                <p className="text-xs text-amber-900 font-medium">
                  Se enviará al correo de <strong>{displayTo}</strong> apenas se confirme el pago (ideal si quieres imprimirla o entregarla en persona).
                </p>
              )}
              <p className="text-[11px] text-amber-800/80 leading-snug">
                Nota: esto es solo para la entrega del correo, <strong>no es el horario de la clase</strong> (el horario se elige al canjear el regalo). También te enviaremos un PDF de respaldo por WhatsApp.
              </p>
            </div>

            <div className="space-y-3 pt-2 border-t border-neutral-100">
              <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400 block">
                4 · Tus datos (comprador)
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  required
                  value={form.buyerName}
                  onChange={(e) => setForm((p) => ({ ...p, buyerName: e.target.value }))}
                  placeholder="Tu nombre *"
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs font-semibold"
                />
                <input
                  type="email"
                  required
                  value={form.buyerEmail}
                  onChange={(e) => setForm((p) => ({ ...p, buyerEmail: e.target.value }))}
                  placeholder="Tu correo *"
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs font-semibold"
                />
                <input
                  type="tel"
                  value={form.buyerPhone}
                  onChange={(e) => setForm((p) => ({ ...p, buyerPhone: e.target.value }))}
                  placeholder="Tu WhatsApp"
                  className="px-3.5 py-2.5 rounded-xl border border-neutral-200 text-xs font-semibold"
                />
              </div>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-4 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider shadow-lg shadow-violet-200 transition-all flex items-center justify-center gap-2"
            >
              {submitting ? (
                <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <>
                  <span>Pagar {selectedPlan.priceLabel} y Programar Regalo</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Vista Previa en Vivo */}
          <div className="lg:col-span-6 space-y-4 lg:sticky lg:top-8">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-black uppercase tracking-widest text-neutral-400 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-violet-500" /> Vista previa en vivo
              </span>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                Vigencia 90 días
              </span>
            </div>

            <div
              className="relative w-full overflow-hidden rounded-[22px] text-white"
              style={{
                aspectRatio: "1.586",
                backgroundImage: "url('/giftcard-bg.jpg')",
                backgroundSize: "cover",
                backgroundPosition: "center 62%",
                boxShadow:
                  "0 40px 80px -30px rgba(30,14,70,0.55), 0 12px 24px -12px rgba(0,0,0,0.35)",
              }}
            >
              <div
                className="absolute inset-0"
                style={{
                  background:
                    "linear-gradient(100deg, rgba(14,8,32,0.92) 0%, rgba(20,10,48,0.66) 46%, rgba(30,14,70,0.12) 100%), linear-gradient(0deg, rgba(10,6,24,0.6) 0%, transparent 42%), radial-gradient(circle at 90% 8%, rgba(139,92,246,0.35), transparent 45%)",
                }}
              />
              <div className="absolute inset-0 rounded-[22px] border border-white/10 pointer-events-none" />
              <div className="relative z-10 h-full flex flex-col justify-between p-[7%]">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[10px] sm:text-xs font-bold tracking-[0.32em] whitespace-nowrap">
                    ARNALDO ALLENDE
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.3em] text-violet-200 px-3 py-1 rounded-full border border-violet-400/45 bg-violet-600/20 backdrop-blur-sm whitespace-nowrap">
                    Gift Card
                  </span>
                </div>

                <div>
                  <span
                    className="block w-9 h-[3px] rounded-full mb-2.5"
                    style={{ background: "linear-gradient(90deg, #a78bfa, #d9bc8c)" }}
                  />
                  <span className="block text-sm sm:text-lg font-extrabold uppercase tracking-[0.14em]">
                    Un regalo para
                  </span>
                  <span
                    className={`block font-black leading-[0.92] tracking-[-0.035em] mt-1 truncate ${
                      displayTo.length > 14 ? "text-3xl sm:text-5xl" : "text-4xl sm:text-6xl"
                    }`}
                    style={{ textShadow: "0 2px 24px rgba(76,29,149,0.55)" }}
                  >
                    {displayTo}
                  </span>
                  <span className="block mt-3 text-xs sm:text-sm text-white/85">
                    <strong className="font-bold text-white">
                      {selectedPlan.title.replace(/^[^\p{L}\d]+\s*/u, "")}
                    </strong>
                    {"  ·  "}
                    {modalidad === "online" ? "Online" : "Presencial, Ñuñoa"}
                  </span>
                </div>

                <div className="flex items-end justify-between gap-3">
                  <span className="text-xs sm:text-sm text-white/75 truncate">
                    De <em className="font-serif italic text-base sm:text-lg text-white">{displayFrom}</em>
                  </span>
                  <span className="font-mono text-[10px] sm:text-xs tracking-[0.22em] text-[#d9bc8c] shrink-0">
                    AA-XXXXX
                  </span>
                </div>
              </div>
            </div>

            {form.dedication.trim() && (
              <div className="bg-[#fffdf9] border border-[#e7e1d6] rounded-2xl p-6 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.25)]">
                <p className="font-serif italic text-lg leading-snug text-stone-800">
                  “{form.dedication.trim()}”
                </p>
                <p className="mt-3 text-xs text-stone-500">— {displayFrom}</p>
              </div>
            )}

            <div className="bg-white rounded-2xl border border-neutral-200 p-4 flex items-center justify-between text-xs text-neutral-600">
              <span>
                📅 Entrega: <strong className="text-neutral-900">{displaySchedule}</strong>
              </span>
              <span className="flex items-center gap-1 text-emerald-700 font-bold">
                <ShieldCheck className="w-4 h-4" /> Mercado Pago
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
