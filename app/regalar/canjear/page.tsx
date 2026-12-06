"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Gift, CheckCircle2, ArrowRight, Search } from "lucide-react"

interface GiftCardLookup {
  code: string
  plan_type: string
  plan_title: string
  modalidad: "presencial" | "online"
  amount: number
  buyer_name: string
  recipient_name: string
  dedication: string | null
  payment_status: string
  redeemed_at: string | null
  expires_at: string
  teacher_slug: string
  teacher_name: string
}

export default function CanjearPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50">
          <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
        </div>
      }
    >
      <CanjearGiftCardPage />
    </Suspense>
  )
}

function CanjearGiftCardPage() {
  const searchParams = useSearchParams()
  const initialCode = (searchParams.get("code") || "").trim().toUpperCase()

  const [codeInput, setCodeInput] = useState(initialCode)
  const [giftCard, setGiftCard] = useState<GiftCardLookup | null>(null)
  const [lookingUp, setLookingUp] = useState(Boolean(initialCode))
  const [error, setError] = useState("")

  const [form, setForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    modalidad: "presencial" as "presencial" | "online",
  })
  const [redeeming, setRedeeming] = useState(false)

  async function lookupCode(targetCode: string) {
    const clean = targetCode.trim().toUpperCase()
    if (!clean) return
    setLookingUp(true)
    setError("")
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/redeem-gift-card`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""}`,
        },
        body: JSON.stringify({ action: "lookup", code: clean }),
      })
      const data = await res.json()
      if (!res.ok || !data?.giftCard) {
        throw new Error(data?.error || "Código inválido o no encontrado.")
      }
      setGiftCard(data.giftCard)
      setForm((p) => ({
        ...p,
        name: data.giftCard.recipient_name || "",
        modalidad: data.giftCard.modalidad === "online" ? "online" : "presencial",
      }))
    } catch (err: any) {
      setError(err?.message || "No se pudo validar el código.")
      setGiftCard(null)
    } finally {
      setLookingUp(false)
    }
  }

  useEffect(() => {
    if (initialCode) lookupCode(initialCode)
  }, [initialCode])

  async function handleRedeem(e: React.FormEvent) {
    e.preventDefault()
    if (!giftCard) return
    setRedeeming(true)
    setError("")

    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/redeem-gift-card`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "",
          Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""}`,
        },
        body: JSON.stringify({
          action: "redeem",
          code: giftCard.code,
          name: form.name.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          password: form.password.trim(),
          modalidad: form.modalidad,
        }),
      })

      const data = await res.json()
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "No se pudo canjear la Gift Card.")
      }

      await supabase.auth.signInWithPassword({
        email: form.email.trim().toLowerCase(),
        password: form.password.trim(),
      })

      window.location.href = `/agendar?p=${encodeURIComponent(data.teacherSlug || giftCard.teacher_slug)}&flow=regular`
    } catch (err: any) {
      setError(err?.message || "Ocurrió un error al canjear tu regalo.")
      setRedeeming(false)
    }
  }

  const alreadyRedeemed = Boolean(giftCard?.redeemed_at)
  const unpaid = giftCard && giftCard.payment_status !== "PAID"

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4">
      <div className="max-w-lg mx-auto space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 flex items-center justify-center mx-auto">
            <Gift className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-black text-neutral-900">Canjear tu Gift Card</h1>
          <p className="text-xs text-neutral-500">Ingresa tu código para activar tu regalo y elegir horario.</p>
        </div>

        {!giftCard && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              lookupCode(codeInput)
            }}
            className="bg-white rounded-3xl border border-neutral-200 p-6 shadow-sm space-y-4"
          >
            <label className="block text-[10px] font-black uppercase tracking-wider text-neutral-400">
              Código de regalo
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                placeholder="Ej: AA-A1B2C"
                className="flex-1 px-4 py-3 rounded-xl border border-neutral-200 font-mono text-sm font-bold uppercase"
              />
              <button
                type="submit"
                disabled={lookingUp}
                className="px-5 py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5"
              >
                <Search className="w-4 h-4" />
                <span>{lookingUp ? "Buscando..." : "Validar"}</span>
              </button>
            </div>
            {error && <p className="text-xs font-bold text-red-600">{error}</p>}
          </form>
        )}

        {giftCard && (
          <div className="space-y-5">
            <div
              className="relative w-full overflow-hidden rounded-[22px] text-white"
              style={{
                aspectRatio: "1.586",
                backgroundImage: "url('/giftcard-bg.jpg')",
                backgroundSize: "cover",
                backgroundPosition: "center 62%",
                boxShadow: "0 40px 80px -30px rgba(30,14,70,0.55), 0 12px 24px -12px rgba(0,0,0,0.35)",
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
                  <span className="text-[10px] sm:text-xs font-bold tracking-[0.32em] whitespace-nowrap">ARNALDO ALLENDE</span>
                  <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.3em] text-violet-200 px-3 py-1 rounded-full border border-violet-400/45 bg-violet-600/20 backdrop-blur-sm whitespace-nowrap">
                    Gift Card
                  </span>
                </div>
                <div>
                  <span
                    className="block w-9 h-[3px] rounded-full mb-2.5"
                    style={{ background: "linear-gradient(90deg, #a78bfa, #d9bc8c)" }}
                  />
                  <span className="block text-sm sm:text-lg font-extrabold uppercase tracking-[0.14em]">Un regalo para</span>
                  <span
                    className="block font-black leading-[0.92] tracking-[-0.035em] mt-1 truncate text-4xl sm:text-5xl"
                    style={{ textShadow: "0 2px 24px rgba(76,29,149,0.55)" }}
                  >
                    {giftCard.recipient_name}
                  </span>
                  <span className="block mt-3 text-xs sm:text-sm font-bold text-white">{giftCard.plan_title}</span>
                </div>
                <div className="flex items-end justify-between gap-3">
                  <span className="text-xs sm:text-sm text-white/75 truncate">
                    De <em className="font-serif italic text-base sm:text-lg text-white">{giftCard.buyer_name}</em>
                  </span>
                  <span className="font-mono text-[10px] sm:text-xs tracking-[0.22em] text-[#d9bc8c] shrink-0">
                    {giftCard.code}
                  </span>
                </div>
              </div>
            </div>

            {giftCard.dedication && (
              <div className="bg-[#fffdf9] border border-[#e7e1d6] rounded-2xl p-6 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.25)]">
                <p className="font-serif italic text-lg leading-snug text-stone-800">“{giftCard.dedication}”</p>
                <p className="mt-3 text-xs text-stone-500">— {giftCard.buyer_name}</p>
              </div>
            )}

            {alreadyRedeemed ? (
              <div className="bg-white rounded-3xl border border-neutral-200 p-6 text-center space-y-3">
                <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                <p className="text-sm font-black text-neutral-900">Esta Gift Card ya fue canjeada</p>
                <a
                  href={`/agendar?p=${encodeURIComponent(giftCard.teacher_slug)}&flow=regular`}
                  className="inline-block px-6 py-3 rounded-xl bg-violet-600 text-white text-xs font-black uppercase"
                >
                  Ir a agendar mis clases →
                </a>
              </div>
            ) : unpaid ? (
              <div className="bg-amber-50 rounded-3xl border border-amber-200 p-6 text-center text-xs font-bold text-amber-800">
                Esta Gift Card aún tiene pago pendiente en Mercado Pago.
              </div>
            ) : (
              <form
                onSubmit={handleRedeem}
                className="bg-white rounded-3xl border border-neutral-200 p-6 shadow-sm space-y-4"
              >
                <h2 className="text-base font-black text-neutral-900">Activa tu cuenta para elegir horario</h2>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Tu Nombre Completo *</label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Tu Correo *</label>
                  <input
                    type="email"
                    required
                    value={form.email}
                    onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
                    placeholder="tu@correo.com"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Tu WhatsApp</label>
                  <input
                    type="tel"
                    value={form.phone}
                    onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="+56912345678"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">
                    Crea una contraseña (mín. 6 caracteres) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={form.password}
                    onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 text-sm font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-neutral-500 mb-1">Modalidad</label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, modalidad: "presencial" }))}
                      className={`py-2 rounded-lg text-xs font-black ${form.modalidad === "presencial" ? "bg-white text-violet-700 shadow-sm" : "text-neutral-500"}`}
                    >
                      🏠 Presencial Ñuñoa
                    </button>
                    <button
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, modalidad: "online" }))}
                      className={`py-2 rounded-lg text-xs font-black ${form.modalidad === "online" ? "bg-white text-violet-700 shadow-sm" : "text-neutral-500"}`}
                    >
                      💻 Online
                    </button>
                  </div>
                </div>
                {error && <p className="text-xs font-bold text-red-600">{error}</p>}
                <button
                  type="submit"
                  disabled={redeeming}
                  className="w-full py-3.5 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  {redeeming ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Activar mi regalo y elegir horario</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
