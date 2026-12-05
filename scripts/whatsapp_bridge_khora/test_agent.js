import test from "node:test"
import assert from "node:assert/strict"
import {
  estaEnVentanaSeguimiento,
  esCierreORechazoExplicito,
} from "./seguimiento.js"
import {
  construirSystemPrompt,
  detectarModulosRelevantes,
  esConsultaReagendamientoAlumno,
  esMensajeDeLlegada,
  esSaludoPuro,
  esTemaSensibleOPersonal,
} from "./conocimiento.js"
import {
  calcularBloquesLibresDia,
  extraerEtiquetasAccion,
  limpiarEtiquetas,
  telefonosCoinciden,
} from "./agendamiento.js"

test("esSaludoPuro detecta saludos simples y no consultas reales", () => {
  assert.equal(esSaludoPuro("Hola"), true)
  assert.equal(esSaludoPuro("Buenas tardes!"), true)
  assert.equal(esSaludoPuro("Hola, cómo estás?"), true)
  assert.equal(esSaludoPuro("Hola, cuánto cuestan las clases de batería?"), false)
})

test("detectarModulosRelevantes inyecta solo los módulos pertinentes", () => {
  const modsPrecio = detectarModulosRelevantes("Cuánto sale el plan mensual con pago automático?")
  assert.ok(modsPrecio.includes("tarifas"))
  assert.ok(modsPrecio.includes("contacto_comunidad"))

  const modsUbic = detectarModulosRelevantes("Dónde quedan las clases presenciales?")
  assert.ok(modsUbic.includes("ubicacion_modalidad"))
})

test("construirSystemPrompt incluye tarifas reales y prohibiciones estrictas", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?teacher=arnaldo-allende-fdaa",
      mpSubscriptionLink: "https://mpago.la/test",
      reglasPersonalizadas: [],
      correcciones: [],
    },
    textoUsuario: "Cuánto cuesta la clase de prueba y dónde queda?",
  })
  assert.match(prompt, /25\.000/)
  assert.match(prompt, /40\.000/)
  assert.match(prompt, /90\.000/)
  assert.match(prompt, /83\.700/)
  assert.match(prompt, /Metro Ñuñoa/i)
  assert.match(prompt, /JAMÁS entregues la dirección exacta/i)
  assert.match(prompt, /PROHIBIDO decir que eres un "asistente virtual"/i)
})

test("limpiarEtiquetas y extraerEtiquetasAccion limpian tags sin filtrar JSON al cliente", () => {
  const raw =
    'Dale, le aviso enseguida a Arnaldo para revisarlo! [[NOTIFICAR_ADMIN:{"motivo":"Cambio de hora","urgencia":"alta"}]]'
  const acciones = extraerEtiquetasAccion(raw)
  assert.equal(acciones.length, 1)
  assert.equal(acciones[0].tipo, "NOTIFICAR_ADMIN")
  assert.equal(acciones[0].payload.motivo, "Cambio de hora")

  const limpio = limpiarEtiquetas(raw)
  assert.equal(limpio, "Dale, le aviso enseguida a Arnaldo para revisarlo!")
  assert.equal(limpio.includes("[["), false)
})

test("calcularBloquesLibresDia descarta bloques con colisión", () => {
  const avail = [{ start_time: "15:00", end_time: "19:00" }]
  const busy = [{ start_time: "16:00", end_time: "17:00" }]
  const libres = calcularBloquesLibresDia(avail, busy, 60)
  assert.deepEqual(libres, ["15:00", "17:00", "18:00"])
})

test("telefonosCoinciden compara últimos 8 dígitos con o sin prefijo +569", () => {
  assert.equal(telefonosCoinciden("+56 9 8765 4321", "56987654321@c.us"), true)
  assert.equal(telefonosCoinciden("987654321", "56911112222"), false)
})

test("esMensajeDeLlegada detecta avisos de llegada y no consultas largas", () => {
  assert.equal(esMensajeDeLlegada("Llegué"), true)
  assert.equal(esMensajeDeLlegada("Profe ya llegué!"), true)
  assert.equal(esMensajeDeLlegada("Estoy afuera"), true)
  assert.equal(esMensajeDeLlegada("Llegando"), true)
  assert.equal(esMensajeDeLlegada("Hola, cuánto cuestan las clases?"), false)
})

test("construirSystemPrompt activa Modo ALUMNO KHORA con tareas, agenda y cero ventas para alumnos activos", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?teacher=arnaldo-allende-fdaa",
      mpSubscriptionLink: "https://mpago.la/test",
      reglasPersonalizadas: [],
      correcciones: [],
    },
    textoUsuario: "Profe qué tarea tenía para esta semana?",
    contextoAlumno: {
      id: "std-1",
      name: "Cesar Sarria",
      status: "ACTIVE",
      isActiveStudent: true,
      modalidad: "presencial",
      proximasClasesTexto: "2026-12-03 19:00 (presencial)",
      tareasPendientesTexto: "Groove de funk 90 bpm | Paradiddle en hi-hat",
      estadoPagoMes: "Al día este mes",
      recuperacionesPendientes: 1,
      mp_subscription_status: "authorized",
    },
  })
  assert.match(prompt, /MODO ACTIVO: ALUMNO KHORA/i)
  assert.match(prompt, /Groove de funk 90 bpm/i)
  assert.match(prompt, /Al día este mes/i)
  assert.match(prompt, /PROHIBIDO hacer preguntas de prospección/i)
})

test("esConsultaReagendamientoAlumno solo activa auto-respuesta en temas de agenda/reagendamiento", () => {
  assert.equal(esConsultaReagendamientoAlumno("Profe puedo cambiar mi clase del jueves?"), true)
  assert.equal(esConsultaReagendamientoAlumno("Hoy no alcanzo a ir, podemos reagendar?"), true)
  assert.equal(esConsultaReagendamientoAlumno("Qué horarios disponibles tienes para recuperar?"), true)
  assert.equal(esConsultaReagendamientoAlumno("Buena Master! Mira este temazo en Spotify"), false)
  assert.equal(esConsultaReagendamientoAlumno("Profe una duda sobre la canción que vimos"), false)
})

test("esTemaSensibleOPersonal detecta duelos, salud y crisis personales para guardar silencio absoluto", () => {
  assert.equal(esTemaSensibleOPersonal("mi viejo fallecio hace un par de años"), true)
  assert.equal(esTemaSensibleOPersonal("hospitalizaron a mi mamá hoy"), true)
  assert.equal(esTemaSensibleOPersonal("estoy pasando por un momento difícil familiar"), true)
  assert.equal(esTemaSensibleOPersonal("Hola quiero información sobre las clases de batería"), false)
})

test("construirSystemPrompt activa Modo EX-ALUMNO con saludo 'Tanto tiempo' para PAUSED/INACTIVE", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?teacher=arnaldo-allende-fdaa",
      mpSubscriptionLink: "https://mpago.la/test",
      reglasPersonalizadas: [],
      correcciones: [],
    },
    textoUsuario: "Hola profe!",
    contextoAlumno: {
      id: "std-2",
      name: "Diego Perez",
      status: "PAUSED",
      isActiveStudent: false,
      isReturningStudent: true,
      modalidad: "presencial",
    },
  })
  assert.match(prompt, /MODO ACTIVO: EX-ALUMNO/i)
  assert.match(prompt, /Tanto tiempo/i)
  assert.match(prompt, /PROHIBIDO.*clase de prueba/i)
})

test("construirSystemPrompt exige preguntar día/horario primero y pedir permiso antes de enviar links", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?teacher=arnaldo-allende-fdaa",
      mpSubscriptionLink: "https://mpago.la/test",
      communityUrl: "https://khora.cl/comunidad",
      reglasPersonalizadas: [],
      correcciones: [],
    },
    textoUsuario: "Sí, podríamos probar una clase",
  })
  assert.match(prompt, /PROHIBIDO entregar días u horarios fijos por adelantado/i)
  assert.match(prompt, /¿Te envío el link/i)
  assert.match(prompt, /JAMÁS envíes un link sin preguntar primero/i)
})

test("estaEnVentanaSeguimiento respeta L-V almuerzo/salida, sábado 13h y domingo cerrado", () => {
  // Lunes 2026-12-07 13:30 Chile (-03:00) -> 16:30 UTC
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-07T16:30:00Z")), true)
  // Lunes 18:30 Chile -> 21:30 UTC
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-07T21:30:00Z")), true)
  // Lunes 10:30 Chile -> 13:30 UTC (fuera de ventana)
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-07T13:30:00Z")), false)
  // Lunes 16:00 Chile -> 19:00 UTC (fuera de ventana)
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-07T19:00:00Z")), false)
  // Sábado 2026-12-05 13:15 Chile -> 16:15 UTC
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-05T16:15:00Z")), true)
  // Sábado 18:30 Chile -> 21:30 UTC (sábado solo a las 13h)
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-05T21:30:00Z")), false)
  // Domingo 2026-12-06 13:15 Chile -> 16:15 UTC (silencio total)
  assert.equal(estaEnVentanaSeguimiento(new Date("2026-12-06T16:15:00Z")), false)
})

test("esCierreORechazoExplicito detecta rechazos y fechas futuras para no molestar", () => {
  assert.equal(esCierreORechazoExplicito([{ fromMe: false, body: "No me sirve gracias" }]), true)
  assert.equal(esCierreORechazoExplicito([{ fromMe: false, body: "Te aviso el lunes sin falta" }]), true)
  assert.equal(esCierreORechazoExplicito([{ fromMe: false, body: "Me gustaría aprender rock" }]), false)
})
