"use client"

import { useState } from "react"
import { useAuth } from "@/lib/context/AuthContext"
import { supabase } from "@/lib/supabase"
import AdminDashboardPage from "@/app/dashboard/admin/page"

export default function KhoraHqPage() {
  const { user, profile, loading, signOut } = useAuth()
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [err, setErr] = useState("")
  const [submitting, setSubmitting] = useState(false)

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault()
    setErr("")
    setSubmitting(true)
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(),
        password,
      })
      if (error) {
        setErr("Credenciales inválidas")
      }
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center">
        <div className="w-6 h-6 rounded-full border-2 border-neutral-300 border-t-neutral-900 animate-spin" />
      </div>
    )
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm bg-white border border-neutral-200/80 rounded-3xl p-8 shadow-sm space-y-5"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-neutral-900 flex items-center justify-center">
              <span className="text-white text-xs font-black tracking-tight">HQ</span>
            </div>
            <div>
              <h1 className="text-base font-bold text-neutral-900 leading-tight">Khora HQ</h1>
              <p className="text-[11px] text-neutral-400">Monitor de plataforma</p>
            </div>
          </div>

          <div className="space-y-3">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Correo administrador"
              className="w-full px-4 py-3 text-sm bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:bg-white focus:border-neutral-900"
            />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Contraseña"
              className="w-full px-4 py-3 text-sm bg-neutral-50 border border-neutral-200 rounded-xl outline-none focus:bg-white focus:border-neutral-900"
            />
          </div>

          {err && <p className="text-xs font-semibold text-red-600">{err}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3 bg-neutral-900 text-white rounded-xl text-xs font-bold uppercase tracking-widest hover:bg-neutral-800 disabled:opacity-50 transition-colors"
          >
            {submitting ? "Ingresando..." : "Entrar a Khora HQ"}
          </button>
        </form>
      </div>
    )
  }

  if (profile && !profile.is_admin) {
    return (
      <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-neutral-200 rounded-3xl p-8 text-center space-y-4">
          <p className="text-sm font-bold text-neutral-900">Acceso solo para administrador</p>
          <p className="text-xs text-neutral-500">
            Estás conectado como <strong>{profile.email}</strong>. Inicia sesión con tu cuenta de administrador para entrar a Khora HQ.
          </p>
          <div className="flex flex-col gap-2 pt-1">
            <button
              type="button"
              onClick={() => signOut()}
              className="w-full py-2.5 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-neutral-800 transition-colors"
            >
              Cambiar a cuenta administrador
            </button>
            <a
              href="/dashboard"
              className="w-full py-2.5 bg-neutral-100 text-neutral-700 rounded-xl text-xs font-bold hover:bg-neutral-200 transition-colors"
            >
              Volver a mi panel
            </a>
          </div>
        </div>
      </div>
    )
  }

  return <AdminDashboardPage />
}
