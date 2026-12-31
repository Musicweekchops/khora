"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { useAuth } from "@/lib/context/AuthContext"
import { useEffect, useState } from "react"
import { supabase } from "@/lib/supabase"

/* ── SVG Icon system (lightweight, no dependencies) ── */
const Icons = {
  dashboard: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="7" height="7" rx="1" /><rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" /><rect x="14" y="14" width="7" height="7" rx="1" />
    </svg>
  ),
  students: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M16 21v-2a4 4 0 00-4-4H6a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 00-3-3.87" /><path d="M16 3.13a4 4 0 010 7.75" />
    </svg>
  ),
  crm: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2l3.09 6.26L22 9.27l-5 4.87L18.18 22 12 18.56 5.82 22 7 14.14l-5-4.87 6.91-1.01z" />
    </svg>
  ),
  calendar: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" /><line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" /><line x1="3" y1="10" x2="21" y2="10" />
    </svg>
  ),
  classes: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19.5A2.5 2.5 0 016.5 17H20" /><path d="M4 4.5A2.5 2.5 0 016.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15z" />
    </svg>
  ),
  financial: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="1" x2="12" y2="23" /><path d="M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6" />
    </svg>
  ),
  logout: (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  ),
  library: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m16 6 4 14" /><path d="M12 6v14" /><path d="M8 8v12" /><path d="M4 4v16" />
    </svg>
  ),
  settings: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.1a2 2 0 0 1-1-1.72v-.51a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ),
  roadmap: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      <polyline points="9 22 9 12 15 12 15 22" />
    </svg>
  ),
  courses: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="2" y="7" width="20" height="15" rx="2" ry="2" />
      <polyline points="17 2 12 7 7 2" />
    </svg>
  ),
  video: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="m22 8-6 4 6 4V8Z" />
      <rect width="14" height="12" x="2" y="6" rx="2" ry="2" />
    </svg>
  ),
  practice: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  ),
  game: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <line x1="6" y1="12" x2="10" y2="12" />
      <line x1="8" y1="10" x2="8" y2="14" />
      <line x1="15" y1="13" x2="15.01" y2="13" />
      <line x1="18" y1="11" x2="18.01" y2="11" />
      <rect x="2" y="6" width="20" height="12" rx="4" />
    </svg>
  ),
}

const TEACHER_NAV = [
  { name: "Dashboard", href: "/dashboard", icon: Icons.dashboard },
  { name: "Alumnos", href: "/dashboard/alumnos", icon: Icons.students },
  { name: "Videos", href: "/dashboard/videos", icon: Icons.video },
  { name: "CRM", href: "/dashboard/crm", icon: Icons.crm },
  { name: "Agenda", href: "/dashboard/agenda", icon: Icons.calendar },
  { name: "Mis Cursos", href: "/dashboard/cursos", icon: Icons.courses },
  { name: "Clases", href: "/dashboard/clases", icon: Icons.classes },
  { name: "Biblioteca", href: "/dashboard/biblioteca", icon: Icons.library },
  { name: "Práctica", href: "/dashboard/practica", icon: Icons.practice },
  { name: "Juego", href: "/dashboard/juego", icon: Icons.game },
  { name: "Financiero", href: "/dashboard/financiero", icon: Icons.financial },
  { name: "Mi Landing", href: "/dashboard/landing", icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
      <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
      <line x1="12" y1="22.08" x2="12" y2="12"></line>
    </svg>
  )},
  { name: "Ajustes", href: "/dashboard/ajustes", icon: Icons.settings },
]

const ACADEMY_TEACHER_NAV = [
  { name: "Dashboard", href: "/dashboard", icon: Icons.dashboard },
  { name: "Mis Alumnos", href: "/dashboard/alumnos", icon: Icons.students },
  { name: "Videos", href: "/dashboard/videos", icon: Icons.video },
  { name: "Agenda", href: "/dashboard/agenda", icon: Icons.calendar },
  { name: "Clases", href: "/dashboard/clases", icon: Icons.classes },
  { name: "Biblioteca", href: "/dashboard/biblioteca", icon: Icons.library },
  { name: "Práctica", href: "/dashboard/practica", icon: Icons.practice },
  { name: "Juego", href: "/dashboard/juego", icon: Icons.game },
  { name: "Mi Landing", href: "/dashboard/landing", icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path>
      <polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline>
      <line x1="12" y1="22.08" x2="12" y2="12"></line>
    </svg>
  )},
  { name: "Ajustes", href: "/dashboard/ajustes", icon: Icons.settings },
]

const ACADEMY_NAV = [
  { name: "Dashboard", href: "/dashboard", icon: Icons.dashboard },
  { name: "Profesores", href: "/dashboard/academy/profesores", icon: Icons.students },
  { name: "Alumnos", href: "/dashboard/academy/alumnos", icon: (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" /><circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75" />
    </svg>
  )},
  { name: "Agenda", href: "/dashboard/academy/agenda", icon: Icons.calendar },
  { name: "Financiero", href: "/dashboard/academy/financiero", icon: Icons.financial },
  { name: "Biblioteca", href: "/dashboard/academy/biblioteca", icon: Icons.library },
  { name: "Ajustes", href: "/dashboard/academy/ajustes", icon: Icons.settings },
]

const STUDENT_NAV = [
  { name: "Videos", href: "/dashboard/videos", icon: Icons.video },
  { name: "Agendar Clase", href: "/dashboard/agendar", icon: Icons.calendar },
  { name: "Mis Tareas", href: "/dashboard/tareas", icon: Icons.classes },
  { name: "Juego", href: "/dashboard/juego", icon: Icons.game },
  { name: "Práctica", href: "/dashboard/practica", icon: Icons.practice },
  { name: "Biblioteca", href: "/dashboard/biblioteca", icon: Icons.library },
  { name: "Ajustes", href: "/dashboard/ajustes", icon: Icons.settings },
]

const GUARDIAN_NAV = [
  { name: "Mi Familia", href: "/dashboard", icon: Icons.students },
  { name: "Ajustes", href: "/dashboard/ajustes", icon: Icons.settings },
]

interface SidebarProps {
  user: { name: string; role: string; is_admin?: boolean }
}

export default function Sidebar({ user }: SidebarProps) {
  const pathname = usePathname()
  const { profile, signOut } = useAuth()
  const [academyBrand, setAcademyBrand] = useState<{ name: string; logo_url: string | null } | null>(null)
  const [pendingBookings, setPendingBookings] = useState(0)
  const [studentHasCourse, setStudentHasCourse] = useState(false)
  const [studentHasGameAccess, setStudentHasGameAccess] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  useEffect(() => {
    const targetAcademyId = profile?.academyId || profile?.academyProfileId
    if (targetAcademyId) {
      supabase
        .from("AcademyProfile")
        .select("name, logo_url")
        .eq("id", targetAcademyId)
        .single()
        .then(({ data }) => {
          if (data) setAcademyBrand(data)
        })
    }
  }, [profile])

  // Fetch pending bookings count for teachers
  useEffect(() => {
    if (!profile?.teacherProfileId) return
    const fetchPending = () => {
      supabase
        .from("Booking")
        .select("id", { count: "exact", head: true })
        .eq("teacher_id", profile.teacherProfileId!)
        .eq("status", "PENDING")
        .then(({ count }) => setPendingBookings(count ?? 0))
    }
    fetchPending()
    // Re-check every 60 seconds
    const interval = setInterval(fetchPending, 60000)
    return () => clearInterval(interval)
  }, [profile?.teacherProfileId])

  useEffect(() => {
    if (user.role !== "STUDENT" || !profile?.studentProfileId) return
    supabase
      .from("Purchase")
      .select("id, Product!inner(type)")
      .eq("student_id", profile.studentProfileId)
      .eq("status", "COMPLETED")
      .eq("Product.type", "COURSE")
      .limit(1)
      .then(({ data }) => {
        setStudentHasCourse(Boolean(data && data.length > 0))
      })

    supabase
      .from("StudentProfile")
      .select("game_access_enabled, story_game_enabled, arcade_game_enabled")
      .eq("id", profile.studentProfileId)
      .single()
      .then(({ data }) => {
        setStudentHasGameAccess(
          Boolean(
            data?.game_access_enabled ||
              data?.story_game_enabled ||
              data?.arcade_game_enabled
          )
        )
      })
  }, [user.role, profile?.studentProfileId])

  const COURSE_STUDENT_NAV = [
    { name: "Mi Programa", href: "/dashboard/roadmap", icon: Icons.roadmap },
    { name: "Revisiones 1 a 1", href: "/dashboard/revisiones", icon: Icons.video },
    { name: "Juego", href: "/dashboard/juego", icon: Icons.game },
    { name: "Práctica", href: "/dashboard/practica", icon: Icons.practice },
    { name: "Ajustes", href: "/dashboard/ajustes", icon: Icons.settings },
  ]

  // Determinar navegación según rol y si el profesor pertenece a una academia
  let navItems =
    user.role === 'ACADEMY'
      ? [...ACADEMY_NAV]
      : user.role === 'GUARDIAN'
        ? [...GUARDIAN_NAV]
        : user.role === 'TEACHER' && profile?.academyId
          ? [...ACADEMY_TEACHER_NAV]
          : user.role === 'TEACHER'
            ? [...TEACHER_NAV]
            : studentHasCourse
              ? [...COURSE_STUDENT_NAV]
              : [...STUDENT_NAV]

  const isArnaldo = profile?.email === 'arnaldoallende@hotmail.com'
  if (isArnaldo && user.role === 'TEACHER' && !profile?.academyId) {
    const agendaIndex = navItems.findIndex(item => item.href === "/dashboard/agenda")
    if (agendaIndex !== -1) {
      navItems.splice(agendaIndex + 1, 0, {
        name: "Roadmap LMS",
        href: "/dashboard/roadmap",
        icon: Icons.roadmap,
      })
      navItems.splice(agendaIndex + 2, 0, {
        name: "Revisiones 1 a 1",
        href: "/dashboard/revisiones",
        icon: Icons.video,
      })
    }
    const crmIndex = navItems.findIndex(item => item.href === "/dashboard/crm")
    if (crmIndex !== -1) {
      navItems.splice(crmIndex + 1, 0, {
        name: "Lista de Espera",
        href: "/dashboard/espera",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <polyline points="12 6 12 12 16 14" />
          </svg>
        )
      })
      
      navItems.splice(crmIndex + 2, 0, {
        name: "Productos",
        href: "/dashboard/productos",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
        )
      })

      navItems.splice(crmIndex + 3, 0, {
        name: "Funnel",
        href: "/dashboard/funnel",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
            <polyline points="22,6 12,13 2,6" />
          </svg>
        )
      })

      navItems.splice(crmIndex + 4, 0, {
        name: "WhatsApp",
        href: "/dashboard/whatsapp",
        icon: (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        )
      })
    }
  }

  // El menú Juego lo ven: admin, dueño (Arnaldo) o alumnos habilitados desde /dashboard/juego
  if (!user.is_admin && !isArnaldo && !studentHasGameAccess) {
    navItems = navItems.filter(item => item.href !== "/dashboard/juego")
  }

  // Laboratorio de Separador de Pistas (HTDemucs): solo admin / dueño durante pruebas
  if (user.is_admin || isArnaldo) {
    const practicaIdx = navItems.findIndex(item => item.href === "/dashboard/practica")
    const stemsItem = {
      name: "Pistas (Lab)",
      href: "/dashboard/stems",
      icon: (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2 12h3" />
          <path d="M7 6v12" />
          <path d="M12 3v18" />
          <path d="M17 8v8" />
          <path d="M22 12h-3" />
        </svg>
      ),
    }
    if (practicaIdx !== -1) {
      navItems.splice(practicaIdx + 1, 0, stemsItem)
    } else {
      navItems.push(stemsItem)
    }
  }

  const themeColor = user.role === 'ACADEMY' ? 'emerald' : user.role === 'TEACHER' ? 'violet' : 'neutral'
  const isStudent = profile?.role === 'STUDENT'

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col h-screen w-[240px] fixed left-0 top-0 z-50 border-r bg-white border-neutral-200/80 text-neutral-900">
        {/* Logo */}
        <div className="h-16 flex items-center gap-3 px-5 border-b border-neutral-100">
          {academyBrand ? (
            <>
              {academyBrand.logo_url ? (
                <img src={academyBrand.logo_url} alt={academyBrand.name} className="w-8 h-8 rounded-lg object-cover" />
              ) : (
                <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center shadow-sm shadow-emerald-200">
                  <span className="text-white text-sm font-bold">{academyBrand.name.charAt(0).toUpperCase()}</span>
                </div>
              )}
              <div className="min-w-0">
                <h1 className="text-sm font-semibold text-neutral-900 tracking-tight leading-none truncate">{academyBrand.name}</h1>
                <p className="text-[9px] text-emerald-600 font-black uppercase tracking-widest mt-0.5 leading-none">Academia</p>
              </div>
            </>
          ) : (
            <>
              <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${user.role === 'TEACHER' ? 'bg-violet-600 shadow-sm shadow-violet-200' : 'bg-neutral-900'}`}>
                <span className="text-white text-sm font-bold">K</span>
              </div>
              <div>
                <h1 className="text-sm font-semibold tracking-tight leading-none text-neutral-900">Khora</h1>
                <p className="text-[10px] font-medium mt-0.5 text-neutral-400">Gestión de clases</p>
              </div>
            </>
          )}
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-4 space-y-0.5 overflow-y-auto scrollbar-thin">
          {navItems.map(item => {
            const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href))
            const isAgenda = item.href === "/dashboard/agenda" || item.href === "/dashboard/academy/agenda"
            const showBadge = isAgenda && pendingBookings > 0
            return (
              <Link key={item.name} href={item.href}>
                <div className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 ${
                  isActive
                    ? "bg-neutral-100 text-neutral-900"
                    : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-50"
                }`}>
                  <span className={`transition-colors ${isActive ? "text-neutral-900" : "text-neutral-400"}`}>
                    {item.icon}
                  </span>
                  <span className="flex-1">{item.name}</span>
                  {showBadge && (
                    <span className="min-w-[18px] h-[18px] bg-amber-500 text-white text-[10px] font-black rounded-full flex items-center justify-center px-1 animate-pulse">
                      {pendingBookings}
                    </span>
                  )}
                </div>
              </Link>
            )
          })}
          {user.is_admin && (
            <>
              <div className="my-2 mx-1 border-t border-neutral-100" />
              <Link href="/dashboard/admin">
                <div className={`flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-150 ${
                  pathname?.startsWith('/dashboard/admin') ? "bg-rose-50 text-rose-600" : "text-neutral-500 hover:text-rose-600 hover:bg-rose-50"
                }`}>
                  <span className={pathname?.startsWith('/dashboard/admin') ? "text-rose-600" : "text-neutral-400"}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>
                  </span>
                  <span>Super Admin</span>
                </div>
              </Link>
            </>
          )}
        </nav>

        {/* Profile */}
        <div className="p-3 border-t border-neutral-100 bg-neutral-50/50">
          <div className="flex items-center gap-3 px-3 py-2 mb-1">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-semibold ${user.role === 'TEACHER' ? 'bg-violet-100 text-violet-700' : 'bg-neutral-200 text-neutral-700'}`}>
              {user.name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium truncate leading-tight text-neutral-900">{user.name}</p>
              {user.role === 'TEACHER' ? (
                <p className="text-[9px] font-black uppercase tracking-widest text-violet-600 mt-0.5 px-1.5 py-0.5 bg-violet-100/50 rounded inline-block">Profesor</p>
              ) : (
                <p className="text-[11px] capitalize mt-0.5 text-neutral-400">{user.role.toLowerCase()}</p>
              )}
            </div>
          </div>
          
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("khora-trigger-onboarding"))}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-[13px] font-medium mb-1 text-neutral-500 hover:text-violet-600 hover:bg-violet-50"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>Guía Rápida</span>
          </button>

          <button
            onClick={() => signOut()}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg transition-colors text-[13px] font-medium text-neutral-500 hover:text-red-650 hover:bg-red-50"
          >
            {Icons.logout}
            <span>Cerrar Sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Bottom Navigation (Incluye acceso directo a Juego en alumnos y profesores + Menú completo) */}
      <nav 
        className="lg:hidden fixed left-3 right-3 z-50 backdrop-blur-md border shadow-[0_8px_32px_rgba(0,0,0,0.1)] py-2.5 px-1.5 rounded-2xl animate-in slide-in-from-bottom duration-300 bg-white/95 border-neutral-200/70"
        style={{ bottom: 'calc(env(safe-area-inset-bottom, 12px) + 8px)' }}
      >
        <div className="flex items-center justify-around">
          {(() => {
            const gameItem = navItems.find(i => i.href === "/dashboard/juego")
            const baseItems = navItems
              .filter(i => i.href !== "/dashboard/ajustes" && i.href !== "/dashboard/juego")
              .slice(0, gameItem ? 3 : 4)
            const mobilePrimary = gameItem ? [...baseItems, gameItem] : baseItems
            return mobilePrimary.map(item => {
              const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href))
              const shortLabel =
                item.href === "/dashboard/agendar"
                  ? "Agendar"
                  : item.href === "/dashboard/revisiones"
                    ? "Revisión"
                    : item.href === "/dashboard/roadmap"
                      ? "Programa"
                      : item.href === "/dashboard/tareas"
                        ? "Tareas"
                        : item.name
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex-1 min-w-0"
                >
                  <div className={`flex flex-col items-center justify-center gap-1 py-0.5 transition-all duration-200 ${
                    isActive 
                      ? "text-violet-600 scale-105"
                      : "text-neutral-500"
                  }`}>
                    <span className="mb-0.5">{item.icon}</span>
                    <span className="text-[10px] font-bold uppercase tracking-tighter truncate max-w-[66px]">
                      {shortLabel}
                    </span>
                  </div>
                </Link>
              )
            })
          })()}

          {/* Botón Menú Completo Mobile (abre todas las secciones de Khora en celular) */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(v => !v)}
            className={`flex-1 flex flex-col items-center justify-center gap-1 py-0.5 cursor-pointer ${
              mobileMenuOpen ? "text-violet-600" : "text-neutral-500"
            }`}
          >
            <span className="mb-0.5">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            </span>
            <span className="text-[10px] font-bold uppercase tracking-tighter">Menú</span>
          </button>
        </div>
      </nav>

      {/* Gaveta / Menú Mobile con todas las secciones del usuario */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white border-t border-neutral-200 p-5 pb-10 max-h-[82vh] overflow-y-auto space-y-4 animate-in slide-in-from-bottom duration-200"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-neutral-100">
              <div className="flex items-center gap-2.5">
                <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${user.role === 'TEACHER' ? 'bg-violet-100 text-violet-700' : 'bg-neutral-200 text-neutral-700'}`}>
                  {user.name.charAt(0).toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-bold text-neutral-900">{user.name}</p>
                  <p className="text-[11px] text-neutral-400">Menú Khora Mobile</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="w-8 h-8 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-600 text-sm font-bold"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems.map(item => {
                const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname?.startsWith(item.href))
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs font-bold transition-colors ${
                      isActive
                        ? "bg-violet-50 border-violet-300 text-violet-800"
                        : "bg-neutral-50 border-neutral-200/80 text-neutral-700"
                    }`}
                  >
                    <span className={isActive ? "text-violet-600" : "text-neutral-500"}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.name}</span>
                  </Link>
                )
              })}
            </div>

            <div className="pt-2 border-t border-neutral-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false)
                  window.dispatchEvent(new CustomEvent("khora-trigger-onboarding"))
                }}
                className="flex-1 py-2.5 px-3 rounded-xl bg-neutral-100 text-neutral-700 text-xs font-bold"
              >
                Guía Rápida
              </button>
              <button
                type="button"
                onClick={() => signOut()}
                className="flex-1 py-2.5 px-3 rounded-xl bg-rose-50 text-rose-600 text-xs font-bold"
              >
                Cerrar Sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
