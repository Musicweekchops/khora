"use client"

import React, { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { Loader2, Search, ShieldCheck, X } from "lucide-react"

interface StudentRow {
  id: string
  name: string
  email: string
  enabled: boolean
}

interface GameAccessModalProps {
  open: boolean
  onClose: () => void
}

export function GameAccessModal({ open, onClose }: GameAccessModalProps) {
  const [loading, setLoading] = useState(false)
  const [savingId, setSavingId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<StudentRow[]>([])

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    supabase
      .from("StudentProfile")
      .select("id, game_access_enabled, User ( name, email )")
      .order("id", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return
        setLoading(false)
        if (error) {
          toast.error("Falta ejecutar la migración 076 en Supabase para gestionar accesos.")
          return
        }
        const mapped: StudentRow[] = (data || []).map((r: any) => {
          const u = Array.isArray(r.User) ? r.User[0] : r.User
          return {
            id: r.id,
            name: u?.name || "Alumno",
            email: u?.email || "",
            enabled: Boolean(r.game_access_enabled),
          }
        })
        mapped.sort((a, b) => a.name.localeCompare(b.name))
        setRows(mapped)
      })
    return () => {
      active = false
    }
  }, [open])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return rows
    return rows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)
    )
  }, [rows, query])

  const enabledCount = useMemo(() => rows.filter((r) => r.enabled).length, [rows])

  const toggleStudent = async (row: StudentRow) => {
    const nextVal = !row.enabled
    setSavingId(row.id)
    const { error } = await supabase
      .from("StudentProfile")
      .update({ game_access_enabled: nextVal })
      .eq("id", row.id)
    setSavingId(null)
    if (error) {
      toast.error("No se pudo actualizar el acceso. Revisa permisos/migración 076.")
      return
    }
    setRows((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, enabled: nextVal } : r))
    )
    toast.success(
      nextVal
        ? `Juego habilitado para ${row.name}`
        : `Juego deshabilitado para ${row.name}`
    )
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-100 bg-neutral-50/70 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-600">
              <ShieldCheck className="w-3.5 h-3.5" />
              Control de acceso
            </span>
            <h3 className="text-base font-black text-neutral-950 truncate">
              Compartir Juego con alumnos ({enabledCount} habilitados)
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-xl bg-white border border-neutral-200 flex items-center justify-center text-neutral-500 hover:text-neutral-950 cursor-pointer shrink-0"
            aria-label="Cerrar"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search */}
        <div className="px-5 py-3 border-b border-neutral-100">
          <div className="relative">
            <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Buscar por nombre o correo..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-neutral-100 border border-neutral-200 text-xs font-semibold text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:border-amber-400"
            />
          </div>
        </div>

        {/* Student list */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading ? (
            <div className="py-10 flex items-center justify-center text-neutral-400 text-xs font-bold gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Cargando alumnos...
            </div>
          ) : filtered.length === 0 ? (
            <p className="py-10 text-center text-xs font-semibold text-neutral-400">
              No se encontraron alumnos.
            </p>
          ) : (
            filtered.map((row) => {
              const busy = savingId === row.id
              return (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-neutral-200 px-3.5 py-2.5 bg-white"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-neutral-950 truncate">{row.name}</p>
                    <p className="text-[11px] font-medium text-neutral-500 truncate">
                      {row.email || "Sin correo"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => toggleStudent(row)}
                    className={`px-3.5 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer shrink-0 border ${
                      row.enabled
                        ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600"
                        : "bg-neutral-100 hover:bg-neutral-200 text-neutral-600 border-neutral-200"
                    } ${busy ? "opacity-60 cursor-wait" : ""}`}
                  >
                    {busy ? "..." : row.enabled ? "Habilitado" : "Deshabilitado"}
                  </button>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
