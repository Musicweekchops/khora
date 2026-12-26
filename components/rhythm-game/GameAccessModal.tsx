"use client"

import React, { useEffect, useMemo, useState } from "react"
import { supabase } from "@/lib/supabase"
import { toast } from "sonner"
import { Loader2, Search, ShieldCheck, X } from "lucide-react"

interface StudentRow {
  id: string
  name: string
  email: string
  story: boolean
  arcade: boolean
}

interface GameAccessModalProps {
  open: boolean
  onClose: () => void
}

export function GameAccessModal({ open, onClose }: GameAccessModalProps) {
  const [loading, setLoading] = useState(false)
  const [savingKey, setSavingKey] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [rows, setRows] = useState<StudentRow[]>([])

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    supabase
      .from("StudentProfile")
      .select("id, story_game_enabled, arcade_game_enabled, User ( name, email )")
      .order("id", { ascending: true })
      .then(({ data, error }) => {
        if (!active) return
        setLoading(false)
        if (error) {
          toast.error("Ejecuta la migración 076 actualizada en Supabase para gestionar accesos por juego.")
          return
        }
        const mapped: StudentRow[] = (data || []).map((r: any) => {
          const u = Array.isArray(r.User) ? r.User[0] : r.User
          return {
            id: r.id,
            name: u?.name || "Alumno",
            email: u?.email || "",
            story: Boolean(r.story_game_enabled),
            arcade: Boolean(r.arcade_game_enabled),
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

  const storyCount = useMemo(() => rows.filter((r) => r.story).length, [rows])
  const arcadeCount = useMemo(() => rows.filter((r) => r.arcade).length, [rows])

  const toggleFlag = async (row: StudentRow, which: "story" | "arcade") => {
    const nextStory = which === "story" ? !row.story : row.story
    const nextArcade = which === "arcade" ? !row.arcade : row.arcade
    const nextAny = nextStory || nextArcade
    const key = `${row.id}-${which}`

    setSavingKey(key)
    const { error } = await supabase
      .from("StudentProfile")
      .update({
        story_game_enabled: nextStory,
        arcade_game_enabled: nextArcade,
        game_access_enabled: nextAny,
      })
      .eq("id", row.id)
    setSavingKey(null)

    if (error) {
      toast.error("No se pudo actualizar el acceso. Revisa la migración 076 en Supabase.")
      return
    }

    setRows((prev) =>
      prev.map((r) =>
        r.id === row.id ? { ...r, story: nextStory, arcade: nextArcade } : r
      )
    )
    const label = which === "story" ? "Modo Historia" : "Drummerlingo"
    const state = (which === "story" ? nextStory : nextArcade) ? "habilitado" : "deshabilitado"
    toast.success(`${label} ${state} para ${row.name}`)
  }

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[120] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-3xl bg-white border border-neutral-200 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-neutral-100 bg-neutral-50/70 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-amber-600">
              <ShieldCheck className="w-3.5 h-3.5" />
              Control de acceso independiente
            </span>
            <h3 className="text-base font-black text-neutral-950 truncate">
              Historia ({storyCount}) · Drummerlingo ({arcadeCount})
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

        {/* Column hint */}
        <div className="px-5 py-2 border-b border-neutral-100 bg-neutral-50/50 flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-neutral-400">
          <span>Alumno</span>
          <div className="flex items-center gap-2 pr-1">
            <span className="w-24 text-center">Historia</span>
            <span className="w-28 text-center">Drummerlingo</span>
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
              const busyStory = savingKey === `${row.id}-story`
              const busyArcade = savingKey === `${row.id}-arcade`
              return (
                <div
                  key={row.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl border border-neutral-200 px-3.5 py-2.5 bg-white"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black text-neutral-950 truncate">{row.name}</p>
                    <p className="text-[11px] font-medium text-neutral-500 truncate">
                      {row.email || "Sin correo"}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busyStory}
                      onClick={() => toggleFlag(row, "story")}
                      className={`w-24 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border ${
                        row.story
                          ? "bg-amber-500 hover:bg-amber-600 text-neutral-950 border-amber-500"
                          : "bg-neutral-100 hover:bg-neutral-200 text-neutral-500 border-neutral-200"
                      } ${busyStory ? "opacity-60 cursor-wait" : ""}`}
                    >
                      {busyStory ? "..." : row.story ? "ON" : "OFF"}
                    </button>
                    <button
                      type="button"
                      disabled={busyArcade}
                      onClick={() => toggleFlag(row, "arcade")}
                      className={`w-28 py-1.5 rounded-xl text-[11px] font-black transition-all cursor-pointer border ${
                        row.arcade
                          ? "bg-emerald-500 hover:bg-emerald-600 text-white border-emerald-600"
                          : "bg-neutral-100 hover:bg-neutral-200 text-neutral-500 border-neutral-200"
                      } ${busyArcade ? "opacity-60 cursor-wait" : ""}`}
                    >
                      {busyArcade ? "..." : row.arcade ? "ON" : "OFF"}
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
