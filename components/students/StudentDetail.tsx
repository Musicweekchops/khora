"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { supabase } from "@/lib/supabase"
import { formatCurrency, formatDate, formatTime } from "@/lib/utils"
import ScheduleManager from "@/components/students/ScheduleManager"
import { toast } from "sonner"
import { Lock, Save, Trash2, Edit3, BookOpen, ExternalLink, Plus, PlayCircle, FileText, Video, Mail } from "lucide-react"
import LastSeenBadge from "@/components/ui/LastSeenBadge"
import { RichText } from "@/components/ui/RichText"
import LibraryPickerModal from "@/components/ui/LibraryPickerModal"
import ReceiptUploader, { ParsedReceiptData } from "@/components/ui/ReceiptUploader"
import ExerciseFeedbackModal, { SubmissionData } from "@/components/students/ExerciseFeedbackModal"
import TeacherSendVideoModal from "@/components/students/TeacherSendVideoModal"
import StudentTestEmailModal from "@/components/students/StudentTestEmailModal"

import StudentClassReportModal from "@/components/students/StudentClassReportModal"
import { calculateClassCounters, formatSpanishShortDate, getClassUnits } from "@/lib/classCounter"
import { logClassEvent } from "@/lib/classLogger"

interface StudentData {
  id: string; user_id: string; teacher_id: string; status: string; modalidad: string; lead_source: string
  preferred_day: string; preferred_time: string; emergency_contact: string; emergency_phone: string
  lifetime_value: number; created_at: string; collection_active: boolean; monthly_fee: number; last_seen_at: string | null
  mp_preapproval_id?: string | null
  mp_subscription_status?: string | null
  mp_subscription_amount?: number | null
  mp_subscription_cancelled_at?: string | null
  mp_subscription_payer_email?: string | null
  is_dependent?: boolean
  child_username?: string | null
  billing_contact_name?: string | null
  billing_contact_email?: string | null
  user: { name: string; email: string; phone: string }
}

interface ClassRow { 
  id: string; 
  date: string; 
  start_time: string; 
  end_time: string; 
  duration?: number;
  status: string; 
  modalidad: string; 
  is_recovery_pending?: boolean;
  is_recovery?: boolean;
  original_class_date?: string | null;
  is_special?: boolean;
  special_note?: string | null;
}
interface TaskRow { 
  id: string; 
  title: string; 
  description?: string;
  completed: boolean; 
  created_at: string; 
  class_date: string;
  attached_page?: string | null;
  LibraryContent?: { title: string; url: string; type: string } | null;
  LibraryPlaylist?: { title: string } | null;
}
interface PaymentRow { id: string; amount: number; method: string; date: string; created_at: string; notes?: string; receipt_url?: string | null; transfer_id?: string | null }
interface NoteRow { id: string; content: string; created_at: string; class_date: string }

export default function StudentDetail({ studentId }: { studentId: string }) {
  const router = useRouter()
  const [student, setStudent] = useState<StudentData | null>(null)
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [tasks, setTasks] = useState<TaskRow[]>([])
  const [payments, setPayments] = useState<PaymentRow[]>([])
  const [selectedPaymentIds, setSelectedPaymentIds] = useState<Set<string>>(new Set())
  const [confirmDeletePayments, setConfirmDeletePayments] = useState<PaymentRow[] | null>(null)
  const [deletingPayments, setDeletingPayments] = useState(false)

  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set())
  const [confirmDeleteClasses, setConfirmDeleteClasses] = useState<ClassRow[] | null>(null)
  const [deletingClasses, setDeletingClasses] = useState(false)
  const [showAddPaymentModal, setShowAddPaymentModal] = useState(false)
  const [newPaymentForm, setNewPaymentForm] = useState<{
    amount: string
    method: string
    date: string
    notes: string
    receipt_url?: string | null
    transfer_id?: string | null
  }>({
    amount: "",
    method: "TRANSFER",
    date: new Date().toISOString().split("T")[0],
    notes: "",
    receipt_url: null,
    transfer_id: null,
  })
  const [showReportModal, setShowReportModal] = useState(false)
  const [enrichedMap, setEnrichedMap] = useState<Map<string, any>>(new Map())
  const [notes, setNotes] = useState<NoteRow[]>([])
  const [submissions, setSubmissions] = useState<SubmissionData[]>([])
  const [selectedSubmission, setSelectedSubmission] = useState<SubmissionData | null>(null)
  const [showSendVideoModal, setShowSendVideoModal] = useState(false)
  const [showTestEmailModal, setShowTestEmailModal] = useState(false)
  const [teacherName, setTeacherName] = useState("")
  const [teacherCourses, setTeacherCourses] = useState<Array<{ id: string; title: string; price: number }>>([])
  const [enrolledCourseIds, setEnrolledCourseIds] = useState<Set<string>>(new Set())
  const [togglingCourseId, setTogglingCourseId] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState<"overview" | "schedule" | "classes" | "tasks" | "payments" | "notes" | "materiales" | "videos">("overview")
  const [newNote, setNewNote] = useState("")
  const [addingNote, setAddingNote] = useState(false)
  const [showPreviewModal, setShowPreviewModal] = useState(false)
  const [generatingLink, setGeneratingLink] = useState(false)

  // Deletar / Migración de alumnos
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [otherStudents, setOtherStudents] = useState<{ id: string; name: string; email: string }[]>([])
  const [selectedTargetId, setSelectedTargetId] = useState("")
  const [deleting, setDeleting] = useState(false)
  const [deleteMode, setDeleteMode] = useState<"total" | "migrate">("migrate")

  // Materiales asignados
  const [accessList, setAccessList] = useState<any[]>([])
  const [library, setLibrary] = useState<any[]>([])
  const [playlists, setPlaylists] = useState<any[]>([])
  const [assignId, setAssignId] = useState("")
  const [assignTitle, setAssignTitle] = useState("")
  const [assigning, setAssigning] = useState(false)
  const [showModal, setShowModal] = useState(false)

  const [successParams, setSuccessParams] = useState<{ email: string; pass: string } | null>(null)

  useEffect(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search)
      if (params.get("newStudent") === "true") {
        setSuccessParams({
          email: params.get("email") || "",
          pass: params.get("password") || ""
        })
      }
    }
  }, [])

  useEffect(() => { loadAll() }, [studentId])

  async function loadAll() {
    setLoading(true)

    // Student profile
    const { data: sp } = await supabase
      .from("StudentProfile")
      .select("*, User ( name, email, phone, last_sign_in_at )")
      .eq("id", studentId).maybeSingle()

    if (sp) {
      setStudent({
        id: sp.id, user_id: sp.user_id, teacher_id: sp.teacher_id, status: sp.status ?? "PROSPECT",
        modalidad: sp.modalidad ?? "online", lead_source: sp.lead_source ?? "",
        preferred_day: sp.preferred_day ?? "", preferred_time: sp.preferred_time ?? "",
        emergency_contact: sp.emergency_contact ?? "", emergency_phone: sp.emergency_phone ?? "",
        lifetime_value: sp.lifetime_value ?? 0, created_at: sp.created_at,
        collection_active: sp.collection_active ?? false, monthly_fee: sp.monthly_fee ?? 0,
        last_seen_at: sp.User?.last_sign_in_at ?? null,
        mp_preapproval_id: sp.mp_preapproval_id ?? null,
        mp_subscription_status: sp.mp_subscription_status ?? null,
        mp_subscription_amount: sp.mp_subscription_amount ?? null,
        mp_subscription_cancelled_at: sp.mp_subscription_cancelled_at ?? null,
        mp_subscription_payer_email: sp.mp_subscription_payer_email ?? null,
        is_dependent: Boolean(sp.is_dependent),
        child_username: sp.child_username ?? null,
        billing_contact_name: sp.billing_contact_name ?? null,
        billing_contact_email: sp.billing_contact_email ?? null,
        user: { name: sp.User?.name ?? "—", email: sp.User?.email ?? "—", phone: sp.User?.phone ?? "" },
      })

      if (sp.teacher_id) {
        supabase
          .from("TeacherProfile")
          .select("User ( name )")
          .eq("id", sp.teacher_id)
          .maybeSingle()
          .then(({ data }) => {
            if (data?.User) {
              setTeacherName((data.User as any)?.name || "")
            }
          })

        // Cargar cursos del profesor y accesos activos de este alumno (para activación 1-clic por transferencia)
        Promise.all([
          supabase
            .from("Product")
            .select("id, title, price")
            .eq("teacher_id", sp.teacher_id)
            .eq("type", "COURSE")
            .order("created_at", { ascending: false }),
          supabase
            .from("Purchase")
            .select("product_id")
            .eq("student_id", studentId)
            .eq("status", "COMPLETED"),
        ]).then(([cRes, pRes]) => {
          if (cRes.data) {
            setTeacherCourses(
              cRes.data.map((c: any) => ({ id: c.id, title: c.title, price: Number(c.price || 0) }))
            )
          }
          if (pRes.data) {
            setEnrolledCourseIds(new Set(pRes.data.map((p: any) => p.product_id)))
          }
        })
      }
    }

    // Classes
    const { data: cl } = await supabase
      .from("Class")
      .select("id, date, start_time, end_time, duration, status, modalidad, is_recovery_pending, is_recovery, original_class_date, is_special, special_note")
      .eq("student_id", studentId)
      .order("date", { ascending: false })

    if (cl) {
      setClasses(cl)
      const counters = calculateClassCounters(cl)
      setEnrichedMap(counters)
    }

    // Tasks
    const { data: tk } = await supabase
      .from("Task")
      .select("id, title, description, completed, created_at, attached_page, Class ( date ), LibraryContent ( title, url, type ), LibraryPlaylist ( title )")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })

    if (tk) setTasks(tk.map((t: any) => ({
      id: t.id, 
      title: t.title, 
      description: t.description || "",
      completed: t.completed,
      created_at: t.created_at, 
      class_date: t.Class?.date ?? "",
      attached_page: t.attached_page,
      LibraryContent: t.LibraryContent,
      LibraryPlaylist: t.LibraryPlaylist
    })))

    // Payments
    let { data: py, error: pyErr } = await supabase
      .from("Payment")
      .select("id, amount, method, date, created_at, notes, receipt_url, transfer_id")
      .eq("student_id", studentId)
      .order("date", { ascending: false })

    if (pyErr) {
      console.warn("[StudentDetail] Fallback Payment query:", pyErr.message)
      const fallback = await supabase
        .from("Payment")
        .select("id, amount, method, date, created_at, notes")
        .eq("student_id", studentId)
        .order("date", { ascending: false })
      py = (fallback.data || []).map((p: any) => ({ ...p, receipt_url: null, transfer_id: null }))
    }

    if (py) setPayments(py)

    // Notes from all classes of this student
    const { data: nt } = await supabase
      .from("ClassNote")
      .select("id, content, created_at, Class!inner ( date, student_id )")
      .eq("Class.student_id", studentId)
      .order("created_at", { ascending: false })

    if (nt) setNotes(nt.map((n: any) => ({
      id: n.id, content: n.content, created_at: n.created_at, class_date: n.Class?.date ?? "",
    })))

    // Assigned materials & playlists
    if (sp?.teacher_id) {
      const [acc, lib, pl] = await Promise.all([
        supabase.from("StudentLibraryAccess").select("id, created_at, LibraryContent(id, title, type, url), LibraryPlaylist(id, title, description)").eq("student_id", studentId),
        supabase.from("LibraryContent").select("id, title, type, category, url").eq("teacher_id", sp.teacher_id).order("title"),
        supabase.from("LibraryPlaylist").select("id, title, description").eq("teacher_id", sp.teacher_id).order("title")
      ])
      if (acc.data) setAccessList(acc.data)
      if (lib.data) setLibrary(lib.data)
      if (pl.data) setPlaylists(pl.data)
    }

    // Cargar otros alumnos del profesor para opción de migración
    if (sp?.teacher_id) {
      const { data: otherS } = await supabase
        .from("StudentProfile")
        .select("id, User ( name, email )")
        .eq("teacher_id", sp.teacher_id)
        .neq("id", studentId)
        .order("created_at", { ascending: false })

      if (otherS) {
        setOtherStudents(otherS.map((s: any) => ({
          id: s.id,
          name: s.User?.name || "Alumno Sin Nombre",
          email: s.User?.email || "Sin email"
        })))
      }
    }

    // Exercise Video Submissions
    const { data: subms } = await supabase
      .from("ExerciseSubmission")
      .select("*")
      .eq("student_id", studentId)
      .order("created_at", { ascending: false })

    if (subms) {
      setSubmissions(subms.map((s: any) => ({
        ...s,
        student_name: sp?.User?.name || "Alumno"
      })))
    }

    setLoading(false)
  }

  async function handleAssignAccess() {
    if (!assignId || !student) return
    setAssigning(true)

    const isPlaylist = assignId.startsWith("playlist_")
    const contentId = !isPlaylist ? assignId.replace("item_", "") : null
    const playlistId = isPlaylist ? assignId.replace("playlist_", "") : null

    const { error } = await supabase.from("StudentLibraryAccess").upsert({
      student_id: studentId,
      content_id: contentId || null,
      playlist_id: playlistId || null,
      assigned_by: student.teacher_id
    }, { onConflict: contentId ? 'student_id,content_id' : 'student_id,playlist_id' })

    if (error) toast.error("Error al asignar: " + error.message)
    else {
      toast.success("Asignado exitosamente")
      setAssignId("")
      setAssignTitle("")
      await loadAll()
    }
    setAssigning(false)
  }

  async function handleRemoveAccess(id: string) {
    if (!confirm("¿Quitar acceso a este material o serie?")) return
    const { error } = await supabase.from("StudentLibraryAccess").delete().eq("id", id)
    if (error) toast.error("Error al quitar acceso")
    else {
      toast.success("Acceso removido")
      setAccessList(prev => prev.filter(a => a.id !== id))
    }
  }

  async function toggleTask(taskId: string, completed: boolean) {
    await supabase.from("Task").update({ completed: !completed }).eq("id", taskId)
    setTasks(prev => prev.map(t => t.id === taskId ? { ...t, completed: !completed } : t))
  }

  async function updateStatus(newStatus: string) {
    await supabase.from("StudentProfile").update({ status: newStatus }).eq("id", studentId)
    setStudent(prev => prev ? { ...prev, status: newStatus } : prev)
  }

  async function toggleCollectionActive() {
    if (!student) return
    const newState = !student.collection_active
    await supabase.from("StudentProfile").update({ collection_active: newState }).eq("id", studentId)
    setStudent(prev => prev ? { ...prev, collection_active: newState } : prev)
    toast.success(newState ? "Cobranza automática activada" : "Cobranza desactivada para este ciclo")
  }

  async function confirmDelete() {
    if (deleteMode === "migrate" && !selectedTargetId) {
      toast.error("Por favor, selecciona un alumno de destino para migrar el historial.")
      return
    }

    setDeleting(true)
    try {
      const targetStudentId = deleteMode === "migrate" && selectedTargetId ? selectedTargetId : null

      console.log("[StudentDetail] Invoking migrate_and_delete_student, target:", targetStudentId ?? "none (delete only)")

      // PostgREST no puede inferir el tipo de `null` cuando viene de JS.
      // Usamos la sobrecarga de 1 parámetro para borrado simple y la de 2 para migración.
      const { error } = targetStudentId
        ? await supabase.rpc("migrate_and_delete_student", {
            p_source_student_id: studentId,
            p_target_student_id: targetStudentId
          })
        : await supabase.rpc("migrate_and_delete_student", {
            p_source_student_id: studentId
          })

      if (error) {
        console.error("[StudentDetail] RPC Error:", JSON.stringify(error))
        toast.error("Error al eliminar alumno: " + (error.message || error.details || "Error de servidor"))
      } else {
        toast.success(targetStudentId ? "¡Alumno eliminado e historial migrado con éxito!" : "Alumno eliminado y todo su historial borrado.")
        window.location.href = "/dashboard/alumnos"
      }

    } catch (err: any) {
      toast.error("Error inesperado: " + err.message)
    } finally {
      setDeleting(false)
      setShowDeleteModal(false)
    }
  }
  
  async function handleResetPassword() {
    const newPass = prompt("Ingresa la nueva contraseña temporal para el alumno:")
    if (!newPass) return
    if (newPass.length < 6) return toast.error("La contraseña debe tener al menos 6 caracteres")

    const { error } = await supabase.rpc('reset_student_password', {
      p_user_id: student?.user_id,
      p_new_password: newPass
    })

    if (error) {
      toast.error("Error al restablecer contraseña: " + error.message)
    } else {
      toast.success("Contraseña restablecida con éxito")
    }
  }

  async function handleCopyPaymentLink() {
    if (!student) return
    setGeneratingLink(true)
    try {
      const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ""
      const res = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/mercadopago-checkout`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": anonKey,
          "Authorization": `Bearer ${anonKey}`
        },
        body: JSON.stringify({
          teacher_id: student.teacher_id,
          student_id: student.id,
          item_type: "MONTHLY"
        })
      })

      const data = await res.json()
      if (res.ok && data.checkoutUrl) {
        await navigator.clipboard.writeText(data.checkoutUrl)
        toast.success("¡Link de pago copiado al portapapeles! Envíalo a los padres por WhatsApp.")
      } else {
        toast.error(data.error || "No se pudo generar el link de pago.")
      }
    } catch (err) {
      toast.error("Error al conectar con la pasarela de pagos.")
    } finally {
      setGeneratingLink(false)
    }
  }

  async function handleSendWhatsAppPaymentMessage() {
    if (!student?.user?.phone) {
      toast.error("El alumno no tiene número de teléfono registrado.")
      return
    }
    const firstName = student.user.name.split(" ")[0] || student.user.name
    const currentMonthName = new Date().toLocaleDateString("es-CL", { month: "long" })
    let feeText = ""
    if (student.monthly_fee && student.monthly_fee > 0) {
      feeText = ` (Monto: $${student.monthly_fee.toLocaleString("es-CL")})`
    }
    const message = `Hola ${firstName}! ¿Cómo estás? Espero que todo bien! 🎵\n\nPasaba a recordar el pago de las clases de este mes de ${currentMonthName}${feeText}.\n\n¡Saludos!`

    let cleanPhone = student.user.phone.replace(/[^0-9]/g, "")
    if (cleanPhone.length === 9 && cleanPhone.startsWith("9")) {
      cleanPhone = "56" + cleanPhone
    }

    const whatsappUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
    window.open(whatsappUrl, "_blank")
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

      if (studentId) loadAll()
    } catch (err: any) {
      console.error("Error deleting payment:", err)
      toast.error("Error al eliminar los cobros.")
    } finally {
      setDeletingPayments(false)
    }
  }

  function toggleSelectClass(id: string) {
    setSelectedClassIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function toggleSelectAllClasses() {
    if (selectedClassIds.size === classes.length) {
      setSelectedClassIds(new Set())
    } else {
      setSelectedClassIds(new Set(classes.map(c => c.id)))
    }
  }

  async function handleDeleteClasses(classesToDelete: ClassRow[]) {
    if (classesToDelete.length === 0) return
    setDeletingClasses(true)
    try {
      const ids = classesToDelete.map(c => c.id)

      // 1. Eliminar dependencias child primero para evitar bloqueos por Foreign Key
      await supabase.from("ClassNote").delete().in("class_id", ids)
      await supabase.from("Task").delete().in("class_id", ids)

      // 2. Registrar eventos en bitácora (sin pasar class_id para evitar FK constraints si ClassLog no tuviera CASCADE)
      if (studentId && student?.teacher_id) {
        for (const c of classesToDelete) {
          logClassEvent({
            student_id: studentId,
            teacher_id: student.teacher_id,
            action_type: "CLASS_DELETED",
            description: `Clase del ${c.date} ${c.start_time.slice(0, 5)} eliminada en bloque`,
            metadata: { class_id: c.id, date: c.date, start_time: c.start_time }
          })
        }
      }

      // 3. Eliminar las clases
      const { error } = await supabase.from("Class").delete().in("id", ids)
      if (error) throw error

      toast.success(ids.length === 1 ? "Clase eliminada exitosamente" : `${ids.length} clases eliminadas exitosamente`)
      setClasses(prev => prev.filter(c => !ids.includes(c.id)))
      setSelectedClassIds(new Set())
      setConfirmDeleteClasses(null)

      if (studentId) loadAll()
    } catch (err: any) {
      console.error("Error deleting classes:", err)
      toast.error("Error al eliminar las clases: " + (err.message || "fallo en la base de datos"))
    } finally {
      setDeletingClasses(false)
    }
  }

  async function handleCreatePayment() {
    if (!studentId || !student?.teacher_id || !newPaymentForm.amount) return
    try {
      const amt = parseFloat(newPaymentForm.amount)
      const monthlyFee = student.monthly_fee && student.monthly_fee > 0 ? student.monthly_fee : 90000
      const classesIncluded = amt >= monthlyFee * 0.7 ? 4 : 1

      const { data: insertedPay, error } = await supabase.from("Payment").insert({
        student_id: studentId,
        teacher_id: student.teacher_id,
        amount: amt,
        classes_included: classesIncluded,
        method: newPaymentForm.method,
        date: newPaymentForm.date,
        billing_month: newPaymentForm.date ? newPaymentForm.date.slice(0, 7) : null,
        notes: newPaymentForm.notes || null,
        receipt_url: newPaymentForm.receipt_url || null,
        transfer_id: newPaymentForm.transfer_id || null,
      }).select("id").single()
      if (error) throw error

      // Enviar señal Purchase con monto real a Meta CAPI
      if (amt > 0) {
        supabase.functions
          .invoke("send-email", {
            body: {
              action: "meta-capi",
              teacherId: student.teacher_id,
              eventName: "Purchase",
              source: "student_detail_payment",
              valueClp: amt,
              email: student.billing_contact_email || student.user?.email || "",
              phone: student.user?.phone || "",
              name: student.user?.name || "",
              eventId: insertedPay?.id ? `khora_pay_${insertedPay.id}` : undefined,
            },
          })
          .catch(() => {})
      }
      toast.success("Pago registrado exitosamente")
      setShowAddPaymentModal(false)
      setNewPaymentForm({
        amount: "",
        method: "TRANSFER",
        date: new Date().toISOString().split("T")[0],
        notes: "",
        receipt_url: null,
        transfer_id: null,
      })
      loadAll()
    } catch (err: any) {
      toast.error("Error al registrar pago: " + err.message)
    }
  }

  async function handleToggleCourseAccess(course: { id: string; title: string; price: number }) {
    if (!studentId || !student?.teacher_id || togglingCourseId) return
    setTogglingCourseId(course.id)
    const hasAccess = enrolledCourseIds.has(course.id)
    try {
      if (hasAccess) {
        const { error } = await supabase
          .from("Purchase")
          .delete()
          .eq("student_id", studentId)
          .eq("product_id", course.id)
        if (error) throw error
        setEnrolledCourseIds((prev) => {
          const next = new Set(prev)
          next.delete(course.id)
          return next
        })
        toast.success(`Acceso revocado: ${course.title}`)
      } else {
        const { error } = await supabase.from("Purchase").upsert(
          {
            student_id: studentId,
            product_id: course.id,
            teacher_id: student.teacher_id,
            amount_paid: course.price || 0,
            payment_method: "TRANSFER",
            status: "COMPLETED",
          },
          { onConflict: "student_id,product_id" }
        )
        if (error) throw error
        setEnrolledCourseIds((prev) => new Set(prev).add(course.id))
        toast.success(`Acceso activado a "${course.title}" — ya puede verlo en Mi Programa`)
      }
    } catch (err: any) {
      toast.error("No se pudo actualizar el acceso: " + (err?.message || "error"))
    } finally {
      setTogglingCourseId(null)
    }
  }

  if (loading) return <div className="animate-pulse space-y-4">{[1,2,3].map(i => <div key={i} className="h-24 bg-white rounded-2xl" />)}</div>
  if (!student) return <p className="text-neutral-500">Alumno no encontrado</p>

  const statusConfig: Record<string, { label: string; color: string; bg: string }> = {
    PROSPECT: { label: "Prospecto", color: "text-amber-700", bg: "bg-amber-100" },
    TRIAL: { label: "Prueba", color: "text-sky-700", bg: "bg-sky-100" },
    ACTIVE: { label: "Activo", color: "text-emerald-700", bg: "bg-emerald-100" },
    PAUSED: { label: "Pausado", color: "text-neutral-600", bg: "bg-neutral-100" },
    INACTIVE: { label: "Inactivo", color: "text-red-600", bg: "bg-red-100" },
  }
  const sc = statusConfig[student.status] ?? statusConfig.PROSPECT

  const daysSinceJoined = Math.floor((Date.now() - new Date(student.created_at).getTime()) / (1000 * 60 * 60 * 24))
  const completedClasses = classes.filter(c => c.status === "COMPLETED").reduce((acc, c) => acc + getClassUnits(c), 0)
  const completedTasks = tasks.filter(t => t.completed).length
  const totalPaid = payments.reduce((s, p) => s + p.amount, 0)

  // Monthly class progress
  const now = new Date()
  const thisMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`
  const thisMonthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0)
  const thisMonthEndStr = `${thisMonthEnd.getFullYear()}-${String(thisMonthEnd.getMonth() + 1).padStart(2, "0")}-${String(thisMonthEnd.getDate()).padStart(2, "0")}`
  const monthClasses = classes.filter(c => c.date >= thisMonthStart && c.date <= thisMonthEndStr)
  const monthCompleted = monthClasses.filter(c => c.status === "COMPLETED").reduce((acc, c) => acc + getClassUnits(c), 0)
  const monthTotal = monthClasses.reduce((acc, c) => acc + (c.status === "CANCELLED" ? 0 : getClassUnits(c)), 0)

  const tabs = [
    { key: "overview", label: "Resumen", icon: "📊" },
    { key: "videos", label: `Videos (${submissions.length})`, icon: "🎬" },
    { key: "schedule", label: "Horario", icon: "↻" },
    { key: "classes", label: `Clases (${classes.length})`, icon: "📖" },
    { key: "tasks", label: `Tareas (${tasks.length})`, icon: "📝" },
    { key: "payments", label: `Pagos (${payments.length})`, icon: "💰" },
    { key: "notes", label: `Notas (${notes.length})`, icon: "📋" },
    { key: "materiales", label: `Materiales (${accessList.length})`, icon: "📚" },
  ]

  return (
    <div className="space-y-6">
      {successParams && (
        <div className="bg-emerald-600 text-white rounded-3xl p-6 md:p-8 shadow-xl shadow-emerald-900/10 space-y-4 animate-in fade-in slide-in-from-top-4 duration-300">
          <div className="flex items-start gap-4">
            <span className="text-3xl">🎉</span>
            <div className="flex-1 space-y-1">
              <h2 className="text-lg font-black leading-tight uppercase tracking-wider">¡Alumno Registrado con Éxito!</h2>
              <p className="text-xs text-emerald-100 font-medium leading-relaxed">
                El perfil de {student.user.name} ha sido creado y su cuenta de acceso de estudiante ya está lista.
              </p>
            </div>
            <button 
              onClick={() => setSuccessParams(null)}
              className="text-white/60 hover:text-white p-1"
            >
              ✕
            </button>
          </div>
          
          <div className="bg-black/10 border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <div className="text-xs space-y-1 font-bold">
              <p><span className="opacity-60">Usuario/Email:</span> <span className="underline">{successParams.email}</span></p>
              <p><span className="opacity-60">Contraseña temporal:</span> <span className="font-mono bg-black/20 px-1.5 py-0.5 rounded">{successParams.pass}</span></p>
            </div>
            
            <button
              onClick={() => {
                const welcomeMsg = `¡Hola ${student.user.name.split(" ")[0]}! Te saluda tu profesor. Te he creado tu cuenta de acceso en Khora 🎵\n\nEntra en: ${window.location.origin}/login\nUsuario: ${successParams.email}\nContraseña temporal: ${successParams.pass}\n\nAllí podrás revisar tus clases, tareas asignadas y más.`
                navigator.clipboard.writeText(welcomeMsg)
                toast.success("¡Datos copiados para WhatsApp!")
              }}
              className="w-full md:w-auto bg-white text-emerald-700 px-5 py-2.5 rounded-xl text-xs font-black uppercase tracking-widest hover:bg-emerald-50 active:scale-98 transition-all flex items-center justify-center gap-2"
            >
              📱 Copiar para WhatsApp
            </button>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="mb-4">
        <button 
          onClick={() => router.back()} 
          className="text-neutral-500 hover:text-neutral-900 text-sm font-bold flex items-center gap-1.5 transition-colors"
        >
          <span className="text-lg leading-none">‹</span> Volver
        </button>
      </div>
      <div className="bg-white rounded-2xl md:rounded-3xl border border-neutral-100 p-4 md:p-8">
        <div className="flex flex-col md:flex-row items-start justify-between gap-6">
          <div className="flex items-center gap-4 md:gap-6">
            <div className="w-16 h-16 md:w-20 md:h-20 rounded-2xl bg-gradient-to-br from-violet-100 to-indigo-100 flex items-center justify-center text-2xl md:text-3xl font-bold text-violet-600 shadow-inner">
              {student.user.name.charAt(0).toUpperCase()}
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-2xl md:text-3xl font-black text-neutral-900 tracking-tight">{student.user.name}</h1>
                {(student.lead_source === "NEWSLETTER" || student.lead_source === "NEWSLETTER_ONLY") && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider bg-violet-100 text-violet-700 border border-violet-200">
                    🥁 Newsletter
                  </span>
                )}
                {student.lead_source === "KHORA_AGENT" && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider bg-emerald-100 text-emerald-700 border border-emerald-200">
                    🤖 Khora Agente
                  </span>
                )}
                {student.lead_source === "GIFTCARD" && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider bg-amber-100 text-amber-700 border border-amber-200">
                    🎁 Gift Card
                  </span>
                )}
                {student.is_dependent && (
                  <span
                    title={`Cuenta asociada sin vista de pagos${student.billing_contact_name ? ` · Apoderado: ${student.billing_contact_name}` : ""}${student.child_username ? ` · Usuario: ${student.child_username}` : ""}`}
                    className="px-2.5 py-1 rounded-lg text-xs font-black bg-sky-50 text-sky-700 border border-sky-200"
                  >
                    👨‍👩‍👧 Cuenta Hijo (Sin Pagos){student.billing_contact_name ? ` · ${student.billing_contact_name}` : ""}
                  </span>
                )}
                {student.mp_subscription_status === "authorized" && (
                  <span
                    title={`Suscripción automática activa en Mercado Pago${student.mp_subscription_payer_email ? ` (${student.mp_subscription_payer_email})` : ""}`}
                    className="px-2.5 py-1 rounded-lg text-xs font-black bg-indigo-50 text-indigo-700 border border-indigo-200"
                  >
                    ⚡ Pago Automático MP
                  </span>
                )}
                {student.mp_subscription_status === "cancelled" && (
                  <span
                    title={`Canceló el pago automático en Mercado Pago${student.mp_subscription_cancelled_at ? ` el ${new Date(student.mp_subscription_cancelled_at).toLocaleDateString("es-CL")}` : ""}`}
                    className="px-2.5 py-1 rounded-lg text-xs font-black bg-rose-50 text-rose-700 border border-rose-200"
                  >
                    ⚠️ Desafiliado MP
                    {student.mp_subscription_cancelled_at
                      ? ` · ${new Date(student.mp_subscription_cancelled_at).toLocaleDateString("es-CL")}`
                      : ""}
                  </span>
                )}
                {student.mp_subscription_status === "paused" && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-amber-50 text-amber-800 border border-amber-200">
                    ⏸️ MP Pausado
                  </span>
                )}
                {student.mp_subscription_status === "payment_failed" && (
                  <span className="px-2.5 py-1 rounded-lg text-xs font-black bg-red-100 text-red-700 border border-red-200">
                    ❌ Cobro MP Rechazado
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2.5 mt-1 flex-wrap">
                <p className="text-neutral-500 font-medium text-sm md:text-base">{student.user.email}</p>
                <button
                  type="button"
                  onClick={() => setShowTestEmailModal(true)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-bold border border-sky-200/60 transition-colors"
                  title="Enviar correo de prueba a esta dirección"
                >
                  <Mail className="w-3.5 h-3.5 text-sky-600" />
                  <span>Probar</span>
                </button>
                <LastSeenBadge lastSeenAt={student.last_seen_at} size="md" />
              </div>
              {student.user.phone && <p className="text-neutral-400 text-xs md:text-sm mt-0.5">📞 {student.user.phone}</p>}
            </div>
          </div>
          <div className="flex items-center gap-2 md:gap-3 w-full md:w-auto">
            {/* Status selector */}
            <select
              value={student.status}
              onChange={e => updateStatus(e.target.value)}
              className={`flex-1 md:flex-none px-3 md:px-4 py-2 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-wider border-0 outline-none cursor-pointer ${sc.bg} ${sc.color}`}
            >
              {Object.entries(statusConfig).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setShowTestEmailModal(true)}
                className="px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-bold bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200/80 shadow-sm transition-all flex items-center gap-2"
                title={`Enviar correo de prueba a ${student.user.email}`}
              >
                <Mail className="w-4 h-4 text-sky-600" />
                <span className="hidden sm:inline">Correo de Prueba</span>
              </button>
              <button
                type="button"
                onClick={() => setShowSendVideoModal(true)}
                className="px-3.5 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-bold bg-violet-600 hover:bg-violet-700 text-white shadow-md shadow-violet-900/10 transition-all flex items-center gap-2"
                title="Grabar o enviar video a este alumno"
              >
                <Video className="w-4 h-4" />
                <span>Enviar Video</span>
              </button>
              <button
                onClick={handleSendWhatsAppPaymentMessage}
                title={student.user.phone ? "Enviar mensaje de cobro por WhatsApp" : "El alumno no tiene teléfono registrado"}
                className={`px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-bold transition-all flex items-center gap-2 ${
                  student.user.phone
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-900/10"
                    : "bg-neutral-100 text-neutral-400 cursor-not-allowed"
                }`}
              >
                <span className="text-base leading-none">💬</span>
                <span className="hidden sm:inline">Cobrar por WhatsApp</span>
              </button>
              <button
                onClick={() => setShowReportModal(true)}
                className="px-3 py-2 md:px-4 md:py-2.5 rounded-xl text-xs md:text-sm font-bold bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-md shadow-purple-900/10 transition-all flex items-center gap-2"
                title="Ver y exportar reporte completo de Clases vs. Pagos"
              >
                <FileText className="w-4 h-4" />
                <span className="hidden sm:inline">Reporte Clases vs. Pagos</span>
              </button>
              <button 
                onClick={handleResetPassword}
                title="Restablecer Contraseña"
                className="p-2.5 bg-neutral-100 text-neutral-500 rounded-xl hover:bg-amber-100 hover:text-amber-700 transition-all"
              >
                <Lock className="w-4 h-4" />
              </button>
              <Link href={`/dashboard/alumnos/editar?id=${studentId}`} className="p-2.5 md:px-5 md:py-2.5 bg-neutral-100 text-neutral-700 rounded-xl text-sm font-bold hover:bg-neutral-200 transition-colors flex items-center gap-2">
                <Edit3 className="w-4 h-4" />
                <span className="hidden sm:inline">Editar</span>
              </Link>
              <button onClick={() => setShowDeleteModal(true)} className="p-2.5 bg-red-50 text-red-600 rounded-xl hover:bg-red-100 transition-colors" title="Eliminar Alumno">
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Quick stats */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 md:gap-4 mt-8">
          <MiniStat label="Mes" value={`${monthCompleted}/${monthTotal}`} icon="↻" />
          <MiniStat label="Días" value={String(daysSinceJoined)} icon="📅" />
          <MiniStat label="Clases" value={String(completedClasses)} icon="📖" />
          <MiniStat label="Tareas" value={`${completedTasks}/${tasks.length}`} icon="✅" />
          <MiniStat label="Pagado" value={formatCurrency(totalPaid)} icon="💰" />
          <MiniStat label="Tipo" value={student.modalidad === "online" ? "Virtual" : "Casa"} icon="🎓" />
        </div>

        {/* Acceso 1-clic a Programas / Cursos (para pagos por transferencia) */}
        {teacherCourses.length > 0 && (
          <div className="mt-5 pt-4 border-t border-neutral-100 flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-widest text-neutral-400 mr-1">
              Acceso a Programas:
            </span>
            {teacherCourses.map((course) => {
              const active = enrolledCourseIds.has(course.id)
              const busy = togglingCourseId === course.id
              return (
                <button
                  key={course.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleToggleCourseAccess(course)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer disabled:opacity-50 ${
                    active
                      ? "bg-violet-600 text-white border-violet-600 shadow-sm hover:bg-violet-700"
                      : "bg-neutral-50 text-neutral-600 border-neutral-200 hover:border-violet-300 hover:text-violet-700"
                  }`}
                >
                  {busy ? "..." : active ? `✓ ${course.title}` : `+ Activar ${course.title}`}
                </button>
              )
            })}
          </div>
        )}
      </div>

      {/* TABS */}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {tabs.map(tab => (
          <button
            key={tab.key}
            onClick={() => setActiveTab(tab.key as any)}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap transition-all ${
              activeTab === tab.key
                ? "bg-neutral-900 text-white shadow-lg"
                : "bg-white text-neutral-500 border border-neutral-100 hover:border-neutral-200"
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      {/* TAB CONTENT */}
      <div className="min-h-[400px]">
        {activeTab === "overview" && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Info */}
            <div className="bg-white rounded-3xl border border-neutral-100 p-6 space-y-4">
              <h3 className="font-black text-neutral-900 flex items-center gap-2"><span className="w-2 h-5 bg-violet-500 rounded-full" /> Información</h3>
              <InfoRow label="Estado" value={sc.label} />
              <InfoRow
                label="Fuente"
                value={
                  student.lead_source === "KHORA_AGENT"
                    ? "🤖 Khora Agente (WhatsApp IA)"
                    : student.lead_source === "GIFTCARD"
                      ? "🎁 Gift Card"
                      : student.lead_source || "—"
                }
              />
              <InfoRow label="Día preferido" value={student.preferred_day || "—"} />
              <InfoRow label="Hora preferida" value={student.preferred_time || "—"} />
              <InfoRow label="Miembro desde" value={new Date(student.created_at).toLocaleDateString("es-CL")} />
              <InfoRow label="Canal de Pago" value={payments.some(p => p.method === "MERCADOPAGO") ? "💳 Mercado Pago (Automatizado)" : "💵 Registro Manual"} />
            </div>
            {/* Emergency */}
            <div className="bg-white rounded-3xl border border-neutral-100 p-6 space-y-4">
              <h3 className="font-black text-neutral-900 flex items-center gap-2"><span className="w-2 h-5 bg-red-500 rounded-full" /> Contacto de Emergencia</h3>
              <InfoRow label="Nombre" value={student.emergency_contact || "No registrado"} />
              <InfoRow label="Teléfono" value={student.emergency_phone || "—"} />
              <div className="pt-4 border-t border-neutral-50">
                <h4 className="font-bold text-neutral-900 text-sm mb-3">Últimas Clases</h4>
                {classes.slice(0, 3).map(c => (
                  <Link key={c.id} href={`/dashboard/clases/detalles?id=${c.id}`} className="flex items-center justify-between py-2 text-sm hover:bg-violet-50 -mx-2 px-2 rounded-lg transition-colors group">
                    <span className="text-neutral-600 group-hover:text-violet-600 font-medium transition-colors flex items-center gap-1.5">
                      <span>{new Date(c.date + "T12:00").toLocaleDateString("es-CL")}</span>
                      {c.is_recovery_pending && <span className="text-xs" title="Recuperación pendiente">🔄</span>}
                    </span>
                    <span className={`text-xs font-bold uppercase ${c.status === "COMPLETED" ? "text-emerald-600" : "text-sky-600"}`}>{c.status === "COMPLETED" ? "Completada" : "Programada"}</span>
                  </Link>
                ))}
                {classes.length === 0 && <p className="text-neutral-400 text-sm">Sin clases registradas</p>}
              </div>
            </div>
          </div>
        )}

        {activeTab === "schedule" && (
          <div className="bg-white rounded-3xl border border-neutral-100 p-8 shadow-sm">
            <ScheduleManager studentId={studentId} teacherId={student.teacher_id} />
          </div>
        )}

        {activeTab === "classes" && (
          <div className="bg-white rounded-2xl md:rounded-3xl border border-neutral-100 overflow-hidden">
            {selectedClassIds.size > 0 && (
              <div className="bg-red-50 border-b border-red-100 p-4 flex items-center justify-between animate-in fade-in duration-200">
                <div className="flex items-center gap-2 text-red-900 text-xs font-bold">
                  <span>⚠️</span>
                  <span>{selectedClassIds.size} clase{selectedClassIds.size > 1 ? "s" : ""} seleccionada{selectedClassIds.size > 1 ? "s" : ""}</span>
                </div>
                <button
                  onClick={() => setConfirmDeleteClasses(classes.filter(c => selectedClassIds.has(c.id)))}
                  className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-black transition-all shadow-sm flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Eliminar Seleccionada{selectedClassIds.size > 1 ? "s" : ""} ({selectedClassIds.size})</span>
                </button>
              </div>
            )}

            {classes.length === 0 ? (
              <div className="p-12 text-center"><span className="text-4xl opacity-30 block mb-3">📖</span><p className="text-neutral-500 font-bold">Sin clases registradas</p></div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-sm min-w-[600px] md:min-w-0">
                <thead>
                  <tr className="border-b border-neutral-100 bg-neutral-50/50">
                    <th className="px-4 py-4 w-10 text-center">
                      <input
                        type="checkbox"
                        checked={classes.length > 0 && selectedClassIds.size === classes.length}
                        onChange={toggleSelectAllClasses}
                        className="rounded border-neutral-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                      />
                    </th>
                    <th className="text-left px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">N° Clase</th>
                    <th className="text-left px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">Fecha</th>
                    <th className="text-left px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">Horario</th>
                    <th className="text-left px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">Modalidad</th>
                    <th className="text-left px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">Estado</th>
                    <th className="text-right px-6 py-4 text-xs font-bold text-neutral-400 uppercase tracking-widest">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {classes.map(c => {
                    const enriched = enrichedMap.get(c.id)
                    const counter = enriched?.counterLabel || "Clase"
                    const isRecovery = c.is_recovery || Boolean(c.original_class_date)
                    const isSelected = selectedClassIds.has(c.id)

                    return (
                      <tr 
                        key={c.id} 
                        className={`border-b border-neutral-50 cursor-pointer transition-colors ${
                          isSelected ? "bg-red-50/40 hover:bg-red-50/60" : c.is_recovery_pending ? "bg-amber-50/60 hover:bg-amber-100/60" : "hover:bg-violet-50/30"
                        }`} 
                        onClick={() => window.location.href = `/dashboard/clases/detalles?id=${c.id}`}
                      >
                        <td className="px-4 py-4 text-center" onClick={e => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => toggleSelectClass(c.id)}
                            className="w-4 h-4 rounded border-neutral-300 text-red-600 focus:ring-red-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-6 py-4 font-black text-violet-600">
                          <span className={`px-2.5 py-1 rounded-xl text-xs font-black ${
                            enriched?.isSpecial
                              ? "bg-purple-100 text-purple-900 border border-purple-200"
                              : "bg-violet-50 border border-violet-100"
                          }`}>
                            {counter}
                          </span>
                          {enriched?.durationMinutes && enriched.durationMinutes >= 90 && !enriched.isSpecial && (
                            <span className="ml-2 text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700 font-bold tracking-tight">
                              2 hrs
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 font-bold text-neutral-900 flex flex-col justify-center">
                          <span>{new Date(c.date + "T12:00").toLocaleDateString("es-CL", { weekday: "short", day: "numeric", month: "short" })}</span>
                          {isRecovery && (
                            <span className="text-[10px] text-amber-700 font-bold mt-0.5">
                              🔄 Rec. del día {formatSpanishShortDate(c.original_class_date || "")}
                            </span>
                          )}
                          {!isRecovery && c.is_recovery_pending && (
                            <span className="text-[10px] text-amber-700 font-bold mt-0.5">
                              ⚠️ Pendiente por recuperar
                            </span>
                          )}
                        </td>
                        <td className="px-6 py-4 text-neutral-600">{formatTime(c.start_time)} – {formatTime(c.end_time)}</td>
                        <td className="px-6 py-4 text-neutral-500">{c.modalidad === "online" ? "📹 Virtual" : "🏠 Presencial"}</td>
                        <td className="px-6 py-4">
                          <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase ${
                            c.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700" : c.status === "CANCELLED" ? "bg-red-100 text-red-600" : "bg-sky-100 text-sky-700"
                          }`}>{c.status === "COMPLETED" ? "Completada" : c.status === "CANCELLED" ? "Cancelada" : "Programada"}</span>
                        </td>
                        <td className="px-6 py-4 text-right" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => setConfirmDeleteClasses([c])}
                            title="Eliminar clase"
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

          {/* CONFIRMATION DELETE CLASSES MODAL */}
          {confirmDeleteClasses && (
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-neutral-950/70 backdrop-blur-md animate-in fade-in duration-200">
              <div className="bg-white rounded-3xl max-w-md w-full p-6 md:p-8 shadow-2xl border border-neutral-100 space-y-6 relative animate-in zoom-in-95 duration-200">
                <div className="w-14 h-14 bg-red-50 text-red-600 rounded-2xl flex items-center justify-center border border-red-100 mx-auto">
                  <Trash2 className="w-7 h-7" />
                </div>

                <div className="text-center space-y-2">
                  <h3 className="text-xl font-black text-neutral-900 tracking-tight">
                    {confirmDeleteClasses.length === 1 ? "¿Eliminar esta clase?" : `¿Eliminar ${confirmDeleteClasses.length} clases seleccionadas?`}
                  </h3>
                  <p className="text-sm text-neutral-500 font-medium leading-relaxed">
                    Esta acción eliminará las clases registradas de la agenda de forma permanente.
                  </p>
                </div>

                <div className="bg-neutral-50 border border-neutral-100 rounded-2xl p-4 space-y-2 text-xs font-semibold text-neutral-700 max-h-44 overflow-y-auto scrollbar-thin">
                  {confirmDeleteClasses.map(c => (
                    <div key={c.id} className="flex justify-between items-center py-1.5 border-b border-neutral-200/60 last:border-0">
                      <span className="font-bold text-neutral-900">
                        📅 {formatSpanishShortDate(c.date)} ({formatTime(c.start_time)})
                      </span>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase ${
                        c.status === "COMPLETED" ? "bg-emerald-100 text-emerald-700" : c.status === "CANCELLED" ? "bg-red-100 text-red-600" : "bg-sky-100 text-sky-700"
                      }`}>
                        {c.status === "COMPLETED" ? "Completada" : c.status === "CANCELLED" ? "Cancelada" : "Programada"}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="flex gap-3 pt-2">
                  <button
                    onClick={() => setConfirmDeleteClasses(null)}
                    disabled={deletingClasses}
                    className="flex-1 py-3 bg-neutral-100 text-neutral-700 rounded-2xl text-xs font-bold hover:bg-neutral-200 transition-colors"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={() => handleDeleteClasses(confirmDeleteClasses)}
                    disabled={deletingClasses}
                    className="flex-1 py-3 bg-red-600 hover:bg-red-700 text-white rounded-2xl text-xs font-black transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {deletingClasses ? (
                      <div className="w-4 h-4 border-2 border-white/20 border-t-white rounded-full animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                    <span>{deletingClasses ? "Eliminando..." : "Sí, Eliminar"}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        )}

        {activeTab === "tasks" && (
          <div className="space-y-3">
            {tasks.length === 0 ? (
              <div className="bg-white rounded-3xl border p-12 text-center"><span className="text-4xl opacity-30 block mb-3">📝</span><p className="text-neutral-500 font-bold">Sin tareas asignadas</p></div>
            ) : tasks.map(t => (
              <div key={t.id} className="bg-white rounded-2xl border border-neutral-100 p-5 flex items-start gap-4 group hover:shadow-sm transition-all">
                <button onClick={() => toggleTask(t.id, t.completed)} className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition-all mt-0.5 flex-shrink-0 ${t.completed ? "bg-emerald-500 border-emerald-500 text-white" : "border-neutral-300 hover:border-violet-400"}`}>
                  {t.completed && "✓"}
                </button>
                <div className="flex-1 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`font-bold text-base ${t.completed ? "line-through text-neutral-400" : "text-neutral-900"}`}>{t.title}</p>
                    <span className={`px-2.5 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${t.completed ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                      {t.completed ? "Completada" : "Pendiente"}
                    </span>
                  </div>

                  {t.description && (
                    <RichText text={t.description} className="text-xs text-neutral-600 font-medium" />
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-neutral-400 font-medium">
                    {t.class_date && <span>📅 Clase: {new Date(t.class_date + "T12:00").toLocaleDateString("es-CL")}</span>}
                    {t.LibraryContent && (
                      <a 
                        href={t.LibraryContent.url + (t.attached_page ? `#page=${t.attached_page}` : '')} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        onClick={(e) => {
                          if (t.attached_page && typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)) {
                            e.preventDefault();
                            window.open(`/visor-pdf?url=${encodeURIComponent(t.LibraryContent!.url)}&page=${t.attached_page}`, "_blank");
                          }
                        }}
                        className="bg-violet-50 text-violet-700 hover:bg-violet-600 hover:text-white transition-all px-2 py-0.5 rounded-md text-[10px] font-bold"
                      >
                        📖 {t.LibraryContent.title}
                      </a>
                    )}
                    {t.LibraryPlaylist && <span className="bg-amber-50 text-amber-700 px-2 py-0.5 rounded-md text-[10px] font-bold">📚 Serie: {t.LibraryPlaylist.title}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === "payments" && (
          <div className="bg-white rounded-2xl md:rounded-3xl border border-neutral-100 overflow-hidden">
            <div className="p-6 bg-gradient-to-r from-emerald-50 to-emerald-100/50 border-b border-emerald-100 flex items-center justify-between">
              <div>
                <p className="text-xs font-bold text-emerald-600 uppercase tracking-widest">Total Pagado</p>
                <p className="text-3xl font-black text-emerald-700">{formatCurrency(totalPaid)}</p>
              </div>
              <div className="flex flex-col items-end">
                <p className="text-[10px] font-bold text-emerald-600 uppercase mb-1">Automatización</p>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setShowAddPaymentModal(true)}
                    className="px-4 py-2 rounded-xl text-xs font-black transition-all bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 shadow-sm"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Registrar Pago</span>
                  </button>
                  <button
                    onClick={handleCopyPaymentLink}
                    disabled={generatingLink}
                    className="px-3 py-2 rounded-xl text-xs font-black transition-all border bg-white text-violet-600 border-violet-200 hover:bg-violet-50 flex items-center gap-2 disabled:opacity-50"
                  >
                    {generatingLink ? (
                      <span className="w-3 h-3 border-2 border-violet-600/30 border-t-violet-600 rounded-full animate-spin" />
                    ) : (
                      "🔗"
                    )}
                    <span>{generatingLink ? "Generando..." : "Copiar Link de Pago"}</span>
                  </button>
                  <button
                    onClick={() => setShowPreviewModal(true)}
                    className="px-3 py-2 rounded-xl text-xs font-black transition-all border bg-white text-neutral-600 border-neutral-200 hover:bg-neutral-50 flex items-center gap-2"
                  >
                    👁️ Ver Correo
                  </button>
                  <button
                    onClick={toggleCollectionActive}
                    className={`px-4 py-2 rounded-xl text-xs font-black transition-all border flex items-center gap-2 ${
                      student.collection_active
                        ? "bg-amber-100 text-amber-700 border-amber-200 hover:bg-amber-200"
                        : "bg-neutral-100 text-neutral-500 border-neutral-200 hover:bg-neutral-200"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${student.collection_active ? "bg-amber-500 animate-pulse" : "bg-neutral-400"}`} />
                    {student.collection_active ? "Cobranza Activa (Desactivar)" : "Cobranza Pausada (Activar)"}
                  </button>
                </div>
              </div>
            </div>

            {/* ADD PAYMENT MODAL */}
            {showAddPaymentModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-sm">
                <div className="bg-white rounded-3xl max-w-md w-full p-6 md:p-8 shadow-2xl border border-neutral-100 space-y-6 animate-in zoom-in-95 duration-200">
                  <div className="flex justify-between items-center pb-2 border-b border-neutral-100">
                    <div>
                      <h3 className="font-black text-xl text-neutral-900">Registrar Pago</h3>
                      <p className="text-xs text-neutral-500 font-medium">Alumno: {student.user.name}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowAddPaymentModal(false)}
                      className="w-8 h-8 flex items-center justify-center bg-neutral-100 rounded-full text-neutral-500 hover:bg-neutral-200"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-4">
                    <ReceiptUploader
                      currentReceiptUrl={newPaymentForm.receipt_url}
                      onParsedData={(data: ParsedReceiptData) => {
                        setNewPaymentForm(p => ({
                          ...p,
                          amount: data.amount != null ? String(data.amount) : p.amount,
                          date: data.date ? data.date : p.date,
                          notes: data.notes ? (p.notes ? `${p.notes} · ${data.notes}` : data.notes) : p.notes,
                          receipt_url: data.receiptUrl !== undefined ? data.receiptUrl : p.receipt_url,
                          transfer_id: data.transferId !== undefined ? data.transferId : p.transfer_id,
                        }))
                      }}
                    />

                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-1">Monto ($) *</label>
                      <input
                        type="number"
                        placeholder="Monto pagado"
                        value={newPaymentForm.amount}
                        onChange={e => setNewPaymentForm(p => ({ ...p, amount: e.target.value }))}
                        className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all text-sm"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-1">Método de Pago</label>
                      <select
                        value={newPaymentForm.method}
                        onChange={e => setNewPaymentForm(p => ({ ...p, method: e.target.value }))}
                        className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all text-sm bg-white"
                      >
                        <option value="TRANSFER">💸 Transferencia Bancaria</option>
                        <option value="CASH">💵 Efectivo</option>
                        <option value="CARD">💳 Tarjeta</option>
                        <option value="OTHER">⚙️ Otro</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-1">Fecha de Pago</label>
                      <input
                        type="date"
                        value={newPaymentForm.date}
                        onChange={e => setNewPaymentForm(p => ({ ...p, date: e.target.value }))}
                        className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all text-sm"
                      />
                    </div>

                    <div>
                      <label className="text-[10px] font-black text-neutral-400 uppercase tracking-widest block mb-1">Notas / Comentarios</label>
                      <input
                        type="text"
                        placeholder="Ej: Transferencia del mes"
                        value={newPaymentForm.notes}
                        onChange={e => setNewPaymentForm(p => ({ ...p, notes: e.target.value }))}
                        className="w-full px-4 py-3 border border-neutral-200 rounded-2xl font-bold text-neutral-900 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 transition-all text-sm"
                      />
                    </div>
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => setShowAddPaymentModal(false)}
                      className="flex-1 py-3 bg-neutral-100 text-neutral-700 rounded-2xl text-xs font-bold hover:bg-neutral-200 transition-colors"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      onClick={handleCreatePayment}
                      className="flex-1 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-2xl text-xs font-black transition-all shadow-md"
                    >
                      Guardar Pago
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* PREVIEW MODAL */}
            {showPreviewModal && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-900/50 backdrop-blur-sm">
                <div className="bg-white rounded-3xl max-w-lg w-full overflow-hidden shadow-2xl animate-in fade-in zoom-in duration-200">
                  <div className="flex justify-between items-center p-4 border-b border-neutral-100">
                    <h3 className="font-black text-neutral-900">Vista Previa de Correo Automático</h3>
                    <button onClick={() => setShowPreviewModal(false)} className="w-8 h-8 flex items-center justify-center bg-neutral-100 rounded-full text-neutral-500 hover:bg-neutral-200">✕</button>
                  </div>
                  <div className="bg-neutral-50 p-6 flex justify-center">
                    {/* The Email UI */}
                    <div className="w-full max-w-sm bg-white rounded-2xl shadow-sm border border-neutral-100 overflow-hidden text-left font-sans">
                      <div className="h-1.5 bg-gradient-to-r from-violet-500 to-blue-500 w-full" />
                      <div className="p-8">
                        <div className="w-12 h-12 bg-neutral-100 rounded-xl flex items-center justify-center text-xl text-violet-500 font-bold mb-6">💳</div>
                        <h1 className="text-xl font-black text-neutral-900 mb-2 tracking-tight">Hola {student.user.name.split(' ')[0]}</h1>
                        <p className="text-sm text-neutral-600 mb-8 leading-relaxed">Tu resumen de cuenta de <strong>{new Date().toLocaleDateString("es-CL", { month: "long" })}</strong> ya está disponible.</p>
                        
                        <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-6 text-center mb-8">
                          <p className="text-[10px] font-bold text-neutral-500 uppercase tracking-widest mb-2">Total a pagar</p>
                          <p className="text-3xl font-black text-neutral-900 tracking-tighter">${(student.monthly_fee || 0).toLocaleString("es-CL")}</p>
                        </div>

                        <div className="bg-red-50 border-l-2 border-red-500 p-3 rounded-r-xl mb-8">
                          <p className="text-xs text-red-900 leading-relaxed">Por favor, ponte en contacto con tu profesor para gestionar la transferencia.</p>
                        </div>
                        <hr className="border-dashed border-neutral-200 mb-6" />
                        <p className="text-[10px] text-center text-neutral-400">Si ya realizaste el pago, ignora este mensaje.<br/><em>Enviado automáticamente por Khora</em></p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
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
              <div className="p-12 text-center"><span className="text-4xl opacity-30 block mb-3">💰</span><p className="text-neutral-500 font-bold">Sin pagos registrados</p></div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-sm min-w-[550px] md:min-w-0">
                  <thead>
                    <tr className="border-b border-neutral-100 bg-neutral-50/50 text-[10px] font-bold text-neutral-400 uppercase tracking-widest text-left">
                      <th className="px-4 py-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={payments.length > 0 && selectedPaymentIds.size === payments.length}
                          onChange={toggleSelectAllPayments}
                          className="rounded border-neutral-300 text-violet-600 focus:ring-violet-500 cursor-pointer"
                        />
                      </th>
                      <th className="px-6 py-3">Fecha</th>
                      <th className="px-6 py-3">Monto</th>
                      <th className="px-6 py-3">Método</th>
                      <th className="px-6 py-3">Notas / Comentarios</th>
                      <th className="px-4 py-3 text-right">Acciones</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.map(p => {
                      const isSelected = selectedPaymentIds.has(p.id)
                      return (
                        <tr 
                          key={p.id} 
                          className={`border-b border-neutral-50 transition-colors ${isSelected ? "bg-red-50/40" : "hover:bg-neutral-50/50"}`}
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
                            {p.created_at ? `${new Date(p.created_at).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })} hs` : p.date}
                          </td>
                          <td className="px-6 py-4 font-black text-emerald-600 whitespace-nowrap">
                            {formatCurrency(p.amount)}
                          </td>
                          <td className="px-6 py-4 text-neutral-500 font-medium whitespace-nowrap">
                            {p.method === "TRANSFER" ? "💸 Transferencia" : p.method === "CASH" ? "💵 Efectivo" : p.method === "CARD" ? "💳 Tarjeta" : p.method === "MERCADOPAGO" ? "💳 Mercado Pago" : p.method ?? "—"}
                          </td>
                          <td className="px-6 py-4 text-neutral-600 text-xs">
                            <div className="space-y-1.5">
                              {p.notes ? (
                                <div className="bg-neutral-50 border border-neutral-100 rounded-xl p-2.5 max-w-md font-medium text-neutral-600 leading-relaxed shadow-sm flex items-start gap-2">
                                  <span className="text-sm mt-0.5">💬</span>
                                  <span>{p.notes}</span>
                                </div>
                              ) : (
                                <span className="text-neutral-300 italic">—</span>
                              )}
                              {p.receipt_url && (
                                <div>
                                  <a
                                    href={p.receipt_url}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 text-violet-700 hover:bg-violet-100 border border-violet-100 text-[11px] font-bold transition-all shadow-sm"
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
                        <span>{new Date(p.created_at).toLocaleDateString("es-CL")}</span>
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
        )}

        {activeTab === "notes" && (
          <div className="space-y-4">
            {/* Add note */}
            <div className="bg-white rounded-2xl border border-neutral-100 p-5">
              <textarea
                value={newNote}
                onChange={e => setNewNote(e.target.value)}
                placeholder="Escribe una nota sobre este alumno…"
                rows={3}
                className="w-full border-0 outline-none text-sm font-medium resize-none text-neutral-700 placeholder:text-neutral-300"
              />
              <div className="flex justify-end mt-2">
                <button
                  disabled={!newNote.trim() || addingNote}
                  onClick={async () => {
                    if (!newNote.trim() || !classes.length) return
                    setAddingNote(true)
                    await supabase.from("ClassNote").insert({ class_id: classes[0].id, content: newNote.trim() })
                    setNewNote("")
                    await loadAll()
                    setAddingNote(false)
                  }}
                  className="px-5 py-2 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-violet-600 transition-colors disabled:opacity-30"
                >
                  {addingNote ? "Guardando..." : "💾 Guardar Nota"}
                </button>
              </div>
            </div>

            {notes.length === 0 ? (
              <div className="bg-white rounded-3xl border p-12 text-center"><span className="text-4xl opacity-30 block mb-3">📋</span><p className="text-neutral-500 font-bold">Sin notas todavía</p></div>
            ) : notes.map(n => (
              <div key={n.id} className="bg-white rounded-2xl border border-neutral-100 p-5">
                <div onClick={e => e.stopPropagation()}>
                  <RichText text={n.content} className="text-sm text-neutral-800 font-medium" />
                </div>
                <p className="text-xs text-neutral-400 mt-3">{new Date(n.created_at).toLocaleDateString("es-CL")} {n.class_date ? `· Clase del ${new Date(n.class_date + "T12:00").toLocaleDateString("es-CL")}` : ""}</p>
              </div>
            ))}
          </div>
        )}

        {activeTab === "materiales" && (
          <div className="bg-white rounded-[40px] border border-neutral-100 p-8 space-y-6 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <h3 className="font-black text-xl text-neutral-900 flex items-center gap-3">
                <div className="w-10 h-10 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center font-bold">📚</div>
                Materiales y Series Asignadas
              </h3>
            </div>

            <div className="bg-neutral-50 rounded-[32px] p-6 flex flex-col sm:flex-row items-center justify-between gap-4 border border-neutral-100">
              <div className="flex items-center gap-3 w-full sm:w-auto min-w-0">
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className={`w-full sm:w-auto px-6 py-3.5 rounded-2xl text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 border transition-all truncate shadow-sm ${
                    assignId
                      ? "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                      : "bg-white text-neutral-600 border-neutral-200 hover:border-indigo-300 hover:text-neutral-900"
                  }`}
                >
                  <BookOpen className="w-4 h-4 flex-shrink-0" />
                  <span className="truncate">{assignId ? `📎 ${assignTitle || "Material Seleccionado"}` : "📎 Seleccionar Material o Serie"}</span>
                </button>
                {assignId && (
                  <button
                    type="button"
                    onClick={() => { setAssignId(""); setAssignTitle(""); }}
                    className="p-3 text-neutral-400 hover:text-red-600 rounded-xl hover:bg-red-50 transition-all flex-shrink-0"
                    title="Quitar selección"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
              <button 
                onClick={handleAssignAccess}
                disabled={!assignId || assigning}
                className="w-full sm:w-auto px-8 py-3.5 bg-neutral-900 text-white rounded-2xl text-xs font-black uppercase tracking-widest hover:bg-indigo-600 disabled:opacity-30 flex items-center justify-center gap-2 shadow-lg shadow-neutral-900/10 transition-all"
              >
                <Plus className="w-4 h-4" />
                {assigning ? "Asignando..." : "Asignar Acceso"}
              </button>
            </div>

            <div className="space-y-4">
              {accessList.length === 0 ? (
                <div className="text-center py-12 bg-neutral-50/50 rounded-[32px] border border-dashed border-neutral-200">
                  <p className="text-sm text-neutral-400 font-bold italic">No hay series ni materiales asignados explícitamente</p>
                </div>
              ) : accessList.map(acc => (
                <div key={acc.id} className="p-5 bg-white rounded-3xl border border-neutral-100 flex items-center justify-between group hover:shadow-md hover:border-indigo-100 transition-all">
                  <div className="flex items-center gap-4">
                    <div className={`w-12 h-12 rounded-2xl flex items-center justify-center font-bold ${acc.LibraryPlaylist ? 'bg-indigo-50 text-indigo-600' : 'bg-violet-50 text-violet-600'}`}>
                      {acc.LibraryPlaylist ? "📚" : (acc.LibraryContent?.type === 'video' ? <PlayCircle className="w-5 h-5" /> : <FileText className="w-5 h-5" />)}
                    </div>
                    <div>
                      <p className="font-black text-neutral-900 text-base">{acc.LibraryPlaylist ? acc.LibraryPlaylist.title : acc.LibraryContent?.title}</p>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-neutral-400 mt-0.5">
                        {acc.LibraryPlaylist ? "Serie Completa" : acc.LibraryContent?.type} · Asignado el {new Date(acc.created_at).toLocaleDateString("es-CL")}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {acc.LibraryPlaylist ? (
                      <Link href={`/dashboard/biblioteca?playlist=${acc.LibraryPlaylist.id}`} className="p-3 bg-neutral-50 text-neutral-700 rounded-2xl hover:bg-indigo-600 hover:text-white transition-all shadow-sm">
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    ) : (acc.LibraryContent?.url && (
                      <a href={acc.LibraryContent.url} target="_blank" rel="noopener noreferrer" className="p-3 bg-neutral-50 text-neutral-700 rounded-2xl hover:bg-violet-600 hover:text-white transition-all shadow-sm">
                        <ExternalLink className="w-4 h-4" />
                      </a>
                    ))}
                    <button 
                      onClick={() => handleRemoveAccess(acc.id)} 
                      title="Quitar acceso"
                      className="p-3 bg-red-50 text-red-600 rounded-2xl hover:bg-red-600 hover:text-white transition-all opacity-0 group-hover:opacity-100"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VIDEOS Y ENTREGAS DE PRÁCTICA */}
        {activeTab === "videos" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="kh-section-title">Videos y Entregas de Práctica</h3>
                <p className="kh-section-desc">Videos y demostraciones técnicas para este alumno con audio de alta fidelidad.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowSendVideoModal(true)}
                className="px-4 py-2.5 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-lg shadow-violet-600/20 transition-all active:scale-95 shrink-0"
              >
                <Video className="w-4 h-4" />
                <span>Grabar Video para este Alumno</span>
              </button>
            </div>

            {submissions.length === 0 ? (
              <div className="text-center py-12 bg-neutral-50/50 rounded-[32px] border border-dashed border-neutral-200">
                <span className="text-3xl block mb-2 opacity-50">🎬</span>
                <p className="text-sm text-neutral-400 font-bold italic">El alumno aún no ha enviado grabaciones de ejercicios.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {submissions.map(sub => (
                  <div
                    key={sub.id}
                    className="p-5 bg-white rounded-3xl border border-neutral-100 shadow-sm hover:shadow-md hover:border-violet-200 transition-all flex flex-col justify-between space-y-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className={`text-[9px] font-black uppercase tracking-widest px-2.5 py-0.5 rounded-full inline-block ${
                          sub.status === "APPROVED"
                            ? "bg-emerald-50 text-emerald-700 border border-emerald-100"
                            : sub.status === "NEEDS_WORK"
                            ? "bg-amber-50 text-amber-700 border border-amber-100"
                            : "bg-violet-50 text-violet-700 border border-violet-100"
                        }`}>
                          {sub.status === "APPROVED" ? "✓ Aprobado" : sub.status === "NEEDS_WORK" ? "⚠️ Requiere Corrección" : "⏳ Pendiente"}
                        </span>
                        <h4 className="font-black text-neutral-900 text-base leading-snug">{sub.title}</h4>
                        <p className="text-[11px] text-neutral-400 font-medium">
                          Enviado el {new Date(sub.created_at).toLocaleDateString("es-CL", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                          {sub.video_duration ? ` · ${sub.video_duration}s` : ""}
                        </p>
                      </div>
                    </div>

                    {sub.student_notes && (
                      <p className="text-xs text-neutral-600 bg-neutral-50 p-3 rounded-2xl border border-neutral-100 italic">
                        "{sub.student_notes}"
                      </p>
                    )}

                    {sub.timestamp_markers && sub.timestamp_markers.length > 0 && (
                      <div className="flex items-center gap-1.5 text-[11px] font-bold text-violet-700 bg-violet-50 px-3 py-1.5 rounded-xl w-fit">
                        <span>📍</span>
                        <span>{sub.timestamp_markers.length} nota{sub.timestamp_markers.length === 1 ? "" : "s"} por segundo</span>
                      </div>
                    )}

                    <button
                      onClick={() => setSelectedSubmission(sub)}
                      className="w-full py-2.5 rounded-2xl bg-neutral-900 hover:bg-violet-600 text-white font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-sm"
                    >
                      <span>{sub.status === "PENDING" ? "Revisar y Corregir" : "Ver Devolución"}</span>
                      <span>→</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <LibraryPickerModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSelect={(selectedId, item) => {
          setAssignId(selectedId)
          setAssignTitle(item.title)
        }}
        library={library}
        playlists={playlists}
        currentSelectedId={assignId}
      />

      {/* MODAL DE ELIMINACIÓN Y MIGRACIÓN */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-[#1a1a24] text-white border border-[#2d2d3d] rounded-[32px] max-w-lg w-full overflow-hidden shadow-2xl relative p-8 md:p-10 animate-in zoom-in duration-200 font-sans">
            
            {/* Fondo geométrico sutil */}
            <div className="absolute top-[-30%] right-[-10%] w-64 h-64 bg-red-500/5 blur-[80px] rounded-full" />
            <div className="absolute bottom-[-10%] left-[5%] w-48 h-48 bg-violet-500/5 blur-[80px] rounded-full" />

            <div className="relative z-10 space-y-6">
              {/* Encabezado */}
              <div className="text-center">
                <div className="w-16 h-16 bg-red-500/10 border border-red-500/30 text-red-400 rounded-full flex items-center justify-center mx-auto shadow-lg mb-4">
                  <Trash2 className="w-8 h-8" />
                </div>
                <h3 className="text-2xl font-black tracking-tight text-white">Eliminar Alumno</h3>
                <p className="text-neutral-400 text-sm mt-2 leading-relaxed">
                  ¿Seguro que deseas dar de baja la cuenta de <strong className="text-white">{student.user.name}</strong>? Su correo electrónico (<span className="text-violet-300 font-semibold">{student.user.email}</span>) quedará liberado inmediatamente.
                </p>
              </div>

              {/* Selección de Modo */}
              <div className="space-y-3">
                <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-1">Selecciona una opción de borrado:</p>
                
                {/* Opción Migrar (Recomendada) */}
                <button
                  type="button"
                  onClick={() => setDeleteMode("migrate")}
                  className={`w-full text-left p-4 rounded-2xl border transition-all ${
                    deleteMode === "migrate"
                      ? "bg-violet-950/20 border-violet-500/50 shadow-md"
                      : "bg-[#13131a] border-[#2d2d3d] hover:border-neutral-700"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xl">🔄</span>
                    <div>
                      <p className="text-xs font-black text-white uppercase tracking-wider">Eliminar y Migrar Historial (Recomendado)</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        Transfiere sus clases, tareas, pagos y materiales a otro alumno. Ideal para cambios de correo.
                      </p>
                    </div>
                  </div>
                </button>

                {/* Opción Borrado Total */}
                <button
                  type="button"
                  onClick={() => setDeleteMode("total")}
                  className={`w-full text-left p-4 rounded-2xl border transition-all ${
                    deleteMode === "total"
                      ? "bg-red-950/20 border-red-500/50 shadow-md"
                      : "bg-[#13131a] border-[#2d2d3d] hover:border-neutral-700"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span className="text-xl">🗑️</span>
                    <div>
                      <p className="text-xs font-black text-white uppercase tracking-wider">Borrado Total (Sin Traspaso)</p>
                      <p className="text-[11px] text-neutral-400 mt-0.5 leading-relaxed">
                        Elimina al alumno de raíz. Todo su historial de pagos y accesos se borrará de forma permanente.
                      </p>
                    </div>
                  </div>
                </button>
              </div>

              {/* Selector de alumno destino si elige Migrar */}
              {deleteMode === "migrate" && (
                <div className="space-y-2 animate-in slide-in-from-top duration-200">
                  <label className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest px-1">
                    👥 Alumno Destino de la Migración:
                  </label>
                  {otherStudents.length === 0 ? (
                    <div className="p-4 bg-amber-500/10 border border-amber-500/30 text-amber-300 rounded-2xl text-xs font-bold text-center leading-relaxed">
                      ⚠️ No tienes otros alumnos registrados en el sistema para poder migrar el historial. Debes crear el alumno nuevo primero.
                    </div>
                  ) : (
                    <select
                      value={selectedTargetId}
                      onChange={(e) => setSelectedTargetId(e.target.value)}
                      className="w-full bg-[#13131a] border border-[#2d2d3d] text-white rounded-2xl p-3.5 text-sm font-bold focus:outline-none focus:border-violet-500 transition-all cursor-pointer"
                    >
                      <option value="">-- Seleccionar Alumno Destino --</option>
                      {otherStudents.map(s => (
                        <option key={s.id} value={s.id}>{s.name} ({s.email})</option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {/* Botones de acción */}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowDeleteModal(false)
                    setSelectedTargetId("")
                  }}
                  disabled={deleting}
                  className="flex-1 py-3.5 bg-neutral-800 text-neutral-300 hover:bg-neutral-700 rounded-2xl text-xs font-black uppercase tracking-widest transition-all disabled:opacity-50"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={confirmDelete}
                  disabled={deleting || (deleteMode === "migrate" && (!selectedTargetId || otherStudents.length === 0))}
                  className={`flex-1 py-3.5 text-white rounded-2xl text-xs font-black uppercase tracking-widest transition-all disabled:opacity-30 shadow-lg flex items-center justify-center gap-2 ${
                    deleteMode === "migrate"
                      ? "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-violet-950/20"
                      : "bg-red-600 hover:bg-red-500 shadow-red-950/20"
                  }`}
                >
                  {deleting ? (
                    <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    "✓"
                  )}
                  <span>{deleteMode === "migrate" ? "Migrar y Eliminar" : "Eliminar de Raíz"}</span>
                </button>
              </div>
            </div>

          </div>
        </div>
      )}

      {/* Modal Reporte Clases vs Pagos */}
      <StudentClassReportModal
        studentId={studentId}
        isOpen={showReportModal}
        onClose={() => setShowReportModal(false)}
      />

      {/* Modal de Feedback y Revisión de Video de Ejercicio */}
      {selectedSubmission && (
        <ExerciseFeedbackModal
          submission={selectedSubmission}
          isTeacher={true}
          isOpen={!!selectedSubmission}
          onClose={() => setSelectedSubmission(null)}
          onUpdate={() => {
            supabase
              .from("ExerciseSubmission")
              .select("*")
              .eq("student_id", studentId)
              .order("created_at", { ascending: false })
              .then(({ data }) => {
                if (data) {
                  setSubmissions(data.map((s: any) => ({
                    ...s,
                    student_name: student?.user?.name || "Alumno"
                  })))
                }
              })
          }}
        />
      )}

      {/* Modal para enviar Video Directo al Alumno */}
      {showSendVideoModal && student && (
        <TeacherSendVideoModal
          studentId={studentId}
          teacherId={student.teacher_id}
          studentName={student.user?.name || "Alumno"}
          studentUserId={student.user_id}
          isOpen={showSendVideoModal}
          onClose={() => setShowSendVideoModal(false)}
          onSuccess={() => {
            supabase
              .from("ExerciseSubmission")
              .select("*")
              .eq("student_id", studentId)
              .order("created_at", { ascending: false })
              .then(({ data }) => {
                if (data) {
                  setSubmissions(data.map((s: any) => ({
                    ...s,
                    student_name: student?.user?.name || "Alumno"
                  })))
                }
              })
          }}
        />
      )}

      {/* Modal para enviar Correo de Prueba al Alumno */}
      {showTestEmailModal && student && (
        <StudentTestEmailModal
          isOpen={showTestEmailModal}
          onClose={() => setShowTestEmailModal(false)}
          studentName={student.user?.name || "Alumno"}
          studentEmail={student.user?.email || ""}
          teacherName={teacherName}
        />
      )}
    </div>
  )
}

function MiniStat({ label, value, icon }: { label: string; value: string; icon: string }) {
  return (
    <div className="bg-neutral-50 rounded-2xl p-4 text-center">
      <span className="text-lg">{icon}</span>
      <p className="text-xl font-black text-neutral-900 mt-1">{value}</p>
      <p className="text-[10px] font-bold text-neutral-400 uppercase tracking-widest mt-0.5">{label}</p>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between py-2 border-b border-neutral-50 last:border-0">
      <span className="text-sm text-neutral-500">{label}</span>
      <span className="text-sm font-bold text-neutral-900">{value}</span>
    </div>
  )
}
