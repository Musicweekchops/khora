"use client"

import { Suspense, useEffect, useState } from "react"
import { useSearchParams } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { Printer, Gift, ArrowLeft } from "lucide-react"

interface GiftCardPreview {
  code: string
  plan_type: "TRIAL" | "MONTHLY" | "PACK_3M"
  plan_title: string
  modalidad: string
  buyer_name: string
  recipient_name: string
  dedication: string | null
  expires_at: string
  teacher_name: string
}

function PrintableGiftCardInner() {
  const params = useSearchParams()
  const codeParam = (params.get("code") || "").trim().toUpperCase()
  const [loading, setLoading] = useState(true)
  const [card, setCard] = useState<GiftCardPreview | null>(null)

  useEffect(() => {
    async function load() {
      if (!codeParam) {
        setLoading(false)
        return
      }
      const { data } = await supabase.rpc("get_gift_card_preview_by_code", {
        p_code: codeParam,
      })
      if (data && data.code) {
        setCard(data as GiftCardPreview)
      }
      setLoading(false)
    }
    load()
  }, [codeParam])

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f3ef]">
        <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
      </div>
    )
  }

  if (!card) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f5f3ef] p-6 text-center">
        <div className="bg-white rounded-3xl border border-stone-200 p-8 max-w-md space-y-3 shadow-sm">
          <Gift className="w-8 h-8 text-violet-600 mx-auto" />
          <h1 className="text-lg font-black text-stone-900">Gift Card no encontrada</h1>
          <p className="text-sm text-stone-500">
            Revisa que el código esté bien escrito o que el pago haya sido confirmado.
          </p>
          <a
            href="/regalar"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-700 hover:underline pt-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Volver a Gift Cards
          </a>
        </div>
      </div>
    )
  }

  const modalidadLabel = card.modalidad === "online" ? "Online en vivo" : "Presencial · Ñuñoa"
  const subtitle =
    card.plan_type === "TRIAL"
      ? "1 sesión personalizada (60 min) · Presencial en Ñuñoa u Online"
      : card.plan_type === "MONTHLY"
        ? "1 mes de membresía (1 clase semanal + tareas y videos de apoyo)"
        : "Pack Trimestral (3 meses completos + seguimiento semanal)"
  const redeemUrl = `https://khora.cl/regalar/canjear?code=${encodeURIComponent(card.code)}`

  return (
    <div className="min-h-screen bg-[#f5f3ef] py-8 px-4 print:bg-white print:p-0">
      {/* Barra de acciones (oculta al imprimir / guardar PDF) */}
      <div className="max-w-[640px] mx-auto mb-5 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <a
          href={`/regalar/canjear?code=${encodeURIComponent(card.code)}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-stone-600 hover:text-stone-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Ir al canje
        </a>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-black shadow-md cursor-pointer"
        >
          <Printer className="w-4 h-4" />
          Imprimir / Guardar PDF
        </button>
      </div>

      {/* Hoja imprimible A4 */}
      <main className="max-w-[640px] mx-auto bg-white border border-stone-200 rounded-3xl p-7 sm:p-10 text-center shadow-sm print:shadow-none print:border-stone-200">
        <p className="text-[11px] font-bold uppercase tracking-[0.28em] text-stone-500">
          Tienes un regalo
        </p>
        <h1 className="mt-2.5 mb-6 text-2xl sm:text-[26px] font-extrabold text-stone-900 tracking-tight leading-tight">
          {card.buyer_name} te regaló clases de batería
        </h1>

        <div
          className="rounded-[22px] p-6 sm:p-8 text-left text-white border border-violet-400/35"
          style={{
            background: "linear-gradient(125deg, #120929 0%, #24124d 52%, #130b24 100%)",
            WebkitPrintColorAdjust: "exact",
            printColorAdjust: "exact",
          }}
        >
          <div className="flex items-center justify-between gap-2 mb-10">
            <span className="text-[11px] font-extrabold tracking-[0.3em] uppercase text-white">
              {card.teacher_name.toUpperCase()}
            </span>
            <span className="text-[9px] font-bold tracking-[0.25em] uppercase text-violet-200 border border-violet-400/50 bg-violet-600/25 px-3 py-1 rounded-full">
              Gift Card
            </span>
          </div>

          <div
            className="w-10 h-[3px] rounded-full mb-3"
            style={{ background: "linear-gradient(90deg, #a78bfa, #d9bc8c)" }}
          />
          <p className="text-sm font-extrabold tracking-[0.16em] uppercase text-white/85">
            Un regalo para
          </p>
          <p className="text-3xl sm:text-[40px] leading-[1.02] font-black tracking-tight mt-1.5 text-white">
            {card.recipient_name}
          </p>
          <p className="mt-3.5 text-sm text-white/85">
            <strong className="text-white">{card.plan_title}</strong> &nbsp;·&nbsp; {modalidadLabel}
          </p>

          <div className="mt-9 pt-4 border-t border-white/15 flex items-baseline justify-between gap-3">
            <span className="text-xs text-white/75">
              De <em className="font-serif text-base text-white">{card.buyer_name}</em>
            </span>
            <span className="font-mono text-sm font-bold tracking-[0.22em] text-amber-200">
              {card.code}
            </span>
          </div>
        </div>

        {card.dedication && (
          <div className="mt-5 rounded-2xl bg-[#fffdf9] border border-stone-200 p-5 sm:p-6 text-left">
            <p className="font-serif italic text-lg leading-relaxed text-stone-800">
              “{card.dedication}”
            </p>
            <p className="mt-2.5 text-xs font-semibold text-stone-500">— {card.buyer_name}</p>
          </div>
        )}

        <p className="mt-6 text-sm text-stone-600 leading-relaxed">
          {subtitle}
          <br />
          con <strong className="text-stone-900">{card.teacher_name}</strong>. Ya está pagado, no
          necesitas pagar nada.
        </p>

        <div className="mt-5 rounded-2xl bg-violet-50 border border-violet-200 px-5 py-4 text-xs sm:text-sm text-violet-950 leading-relaxed">
          <strong>Cómo canjear tu regalo:</strong>
          <br />
          Entra a <strong className="break-all">{redeemUrl}</strong> e ingresa el código{" "}
          <strong className="font-mono">{card.code}</strong> para elegir el día y horario que más te
          acomode.
        </div>

        <p className="mt-5 text-[11px] text-stone-400">
          Código: {card.code} · Válido por 90 días · Ñuñoa, a 2 cuadras de Metro Ñuñoa (L6) · khora.cl
        </p>
      </main>
    </div>
  )
}

export default function PrintableGiftCardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f5f3ef]">
          <div className="w-8 h-8 border-4 border-violet-200 border-t-violet-600 rounded-full animate-spin" />
        </div>
      }
    >
      <PrintableGiftCardInner />
    </Suspense>
  )
}
