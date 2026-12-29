import test from "node:test"
import assert from "node:assert/strict"
import {
  estaEnVentanaSeguimiento,
  esCierreORechazoExplicito,
  esSeguimientoFrenoEnPrecio,
} from "./seguimiento.js"
import {
  construirSystemPrompt,
  debeActivarRescateQuincenal,
  detectarComportamientoLead,
  detectarConversacionPostergada,
  detectarModulosRelevantes,
  esClienteOcupadoAhora,
  esConsultaReagendamientoAlumno,
  esFrenoInmediatoOcupado,
  esMensajeDeLlegada,
  esPeticionDireccionExacta,
  esSaludoPuro,
  esSenalAccionOConfirmacion,
  esTemaSensibleOPersonal,
} from "./conocimiento.js"
import {
  calcularBloquesLibresDia,
  calcularTemperaturaObjetivaLead,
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
      trialBookingUrl: "https://khora.cl/agendar?p=arnaldo-allende-fdaa",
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
      trialBookingUrl: "https://khora.cl/agendar?p=arnaldo-allende-fdaa",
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
  assert.match(prompt, /agente automático de Arnaldo/i)
  assert.match(prompt, /PROHIBIDO DAR DATOS/i)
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
      trialBookingUrl: "https://khora.cl/agendar?p=arnaldo-allende-fdaa",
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
  assert.match(prompt, /agente automático de Arnaldo/i)
  assert.match(prompt, /PROHIBIDO DAR DATOS/i)
  assert.match(prompt, /PROHIBIDO.*clase de prueba/i)
})

test("construirSystemPrompt exige preguntar día/horario primero y pedir permiso antes de enviar links", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?p=arnaldo-allende-fdaa",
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

test("calcularBloquesLibresDia iguala lib/availability.ts y rechaza huecos huérfanos", () => {
  // Ventana 10:00-12:30 (150 min) con clases de 60 min: 10:30 o 11:00 dejan hueco muerto de 30 min -> solo 10:00 y 11:30 son válidos
  const slots = calcularBloquesLibresDia(
    [{ start_time: "10:00:00", end_time: "12:30:00" }],
    [],
    60,
    60
  )
  assert.deepEqual(slots, ["10:00", "11:30"])
  assert.equal(slots.includes("11:00"), false)
})

test("debeActivarRescateQuincenal aplica doble candado y jamás filtra $50.000 antes de precios", () => {
  const histSinPrecios = [
    { fromMe: false, body: "Hola quiero info" },
    { fromMe: true, body: "Hola, cómo estás? Las clases serían para ti o para alguien más?" },
  ]
  const histConPrecios = [
    ...histSinPrecios,
    { fromMe: true, body: "• Membresía mensual — $90.000/mes con transferencia bancaria o $83.700/mes con pago automático" },
  ]
  const histYaOfrecido = [
    ...histConPrecios,
    { fromMe: true, body: "También tengo formato quincenal (2 clases al mes por $50.000)" },
  ]

  // Jamás antes de mostrar precios (salvo pregunta explícita por quincenal)
  assert.equal(debeActivarRescateQuincenal("Lo voy a evaluar", histSinPrecios), false)
  assert.equal(debeActivarRescateQuincenal("Cuánto sale?", histSinPrecios), false)
  assert.equal(debeActivarRescateQuincenal("Tienen plan quincenal de 2 clases al mes?", histSinPrecios), true)

  // Después de ver precios: activa en presupuesto/tiempo/duda, NO en preguntas normales
  assert.equal(debeActivarRescateQuincenal("Gracias, lo voy a evaluar", histConPrecios), true)
  assert.equal(debeActivarRescateQuincenal("Ok, gracias seguiré cotizando", histConPrecios), true)
  assert.equal(debeActivarRescateQuincenal("Está un poco caro para mi presupuesto ahora", histConPrecios), true)
  assert.equal(debeActivarRescateQuincenal("No puedo todas las semanas por tiempo", histConPrecios), true)
  assert.equal(debeActivarRescateQuincenal("Genial, qué horarios tienes el jueves?", histConPrecios), false)

  // Nunca repite si ya se ofreció y nunca aplica a alumnos activos
  assert.equal(debeActivarRescateQuincenal("Lo voy a pensar", histYaOfrecido), false)
  assert.equal(debeActivarRescateQuincenal("Está caro", histConPrecios, { isActiveStudent: true }), false)
})

test("esSeguimientoFrenoEnPrecio detecta silencio tras precios y no dispara antes", () => {
  assert.equal(
    esSeguimientoFrenoEnPrecio([
      { fromMe: false, body: "Sí, dime los valores" },
      { fromMe: true, body: "Así funcionan los valores:" },
      { fromMe: true, body: "• Membresía mensual — $90.000/mes con transferencia bancaria" },
    ]),
    true
  )
  assert.equal(
    esSeguimientoFrenoEnPrecio([
      { fromMe: false, body: "Para mí" },
      { fromMe: true, body: "Buena. Es algo que querías hacer hace tiempo?" },
    ]),
    false
  )
  assert.equal(
    esSeguimientoFrenoEnPrecio([
      { fromMe: true, body: "• Membresía mensual — $90.000/mes" },
      { fromMe: true, body: "También tengo formato quincenal por $50.000" },
    ]),
    false
  )
})

test("esPeticionDireccionExacta y esSenalAccionOConfirmacion detectan post-pago y petición de dirección", () => {
  assert.equal(esPeticionDireccionExacta("Me mandas la dirección por favor"), true)
  assert.equal(esPeticionDireccionExacta("Cuál es la dirección exacta?"), true)
  assert.equal(esPeticionDireccionExacta("En qué comuna quedas?"), false)

  assert.equal(esSenalAccionOConfirmacion("Tomé mañana a las 11"), true)
  assert.equal(esSenalAccionOConfirmacion("Ya pagué la clase de prueba"), true)
  assert.equal(esSenalAccionOConfirmacion("Quiero información sobre las clases"), false)
})

test("construirSystemPrompt activa Modo CLIENTE CONFIRMADO tras pago verificado sin precios ni datos de pago", () => {
  const prompt = construirSystemPrompt({
    config: {},
    textoUsuario: "Me mandas la dirección por favor",
    reservaConfirmada: {
      confirmado: true,
      name: "Juan Carlos Zamora",
      date: "2026-12-11",
      diaSemana: "viernes",
      startTime: "11:00",
    },
    historial: [],
  })
  assert.match(prompt, /PAGO Y RESERVA CONFIRMADOS/)
  assert.match(prompt, /Ricardo Lyon 3505, Ñuñoa/)
  assert.match(prompt, /JAMÁS vuelvas a mencionar precios/)
  assert.match(prompt, /JAMÁS ofrezcas ni menciones "datos de pago"/)
  assert.match(prompt, /CONOCERLO UN POCO MÁS/)
})

test("calcularTemperaturaObjetivaLead califica por hechos concretos y evita falsos CALIENTES", () => {
  // 1 solo mensaje -> FRIO
  assert.equal(
    calcularTemperaturaObjetivaLead([{ fromMe: false, body: "Quiero información sobre las clases" }]),
    "FRIO"
  )
  // Solo preguntó cuánto vale y no ha avanzado -> TIBIO (NO CALIENTE)
  assert.equal(
    calcularTemperaturaObjetivaLead([
      { fromMe: false, body: "Quiero info" },
      { fromMe: true, body: "Hola, para ti o alguien más?" },
      { fromMe: false, body: "Para mí, cuánto cuestan?" },
    ]),
    "TIBIO"
  )
  // Propuso día/horario concreto tras ver precios -> CALIENTE
  assert.equal(
    calcularTemperaturaObjetivaLead([
      { fromMe: false, body: "Quiero info" },
      { fromMe: false, body: "Para mí" },
      { fromMe: true, body: "Membresía mensual $90.000" },
      { fromMe: false, body: "Sí me sirve, puedes los sábados?" },
    ]),
    "CALIENTE"
  )
})

test("detectarComportamientoLead clasifica los 6 perfiles reales y activa rescate en objeciones suaves", () => {
  // 1. Fuera de zona
  assert.equal(
    detectarComportamientoLead("Soy de Rancagua, tiene sucursal?", []).perfil,
    "FUERA_DE_ZONA"
  )
  // 2. Comparador tras precios ("estoy viendo alternativas" / "ver los presupuestos")
  const histPrecios = [
    { fromMe: false, body: "Quiero info" },
    { fromMe: true, body: "Membresía mensual $90.000" },
  ]
  assert.equal(
    detectarComportamientoLead("no aún, estoy viendo alternativas", histPrecios).perfil,
    "COMPARADOR_PRECIO"
  )
  assert.equal(debeActivarRescateQuincenal("no aún, estoy viendo alternativas", histPrecios), true)
  assert.equal(debeActivarRescateQuincenal("lo hablaremos con mi señora para ver los presupuestos", histPrecios), true)
  // 3. Decidido directo
  assert.equal(
    detectarComportamientoLead("Hay donde estacionar cerca? Quiero la clase de prueba", []).perfil,
    "DECIDIDO_DIRECTO"
  )
  // 4. Apoderado
  assert.equal(
    detectarComportamientoLead("Es para mi hijo de 8 años, está de vacaciones del colegio", []).perfil,
    "APODERADO"
  )
  // 5. Inseguro emocional
  assert.equal(
    detectarComportamientoLead("He soñado con hacerlo pero tengo miedo y no tengo batería", []).perfil,
    "INSEGURO_EMOCIONAL"
  )
  // 6. Trabado en horario
  assert.equal(
    detectarComportamientoLead("Esta semana estoy turno de noche, solo puedo los sábados", []).perfil,
    "TRABADO_HORARIO"
  )
})

test("limpiarEtiquetas elimina corchetes temporales filtrados como [este Viernes]", () => {
  assert.equal(
    limpiarEtiquetas("Perfecto, para este [este Viernes] 18 de diciembre tengo a las 10:00"),
    "Perfecto, para este Viernes 18 de diciembre tengo a las 10:00"
  )
  assert.equal(
    limpiarEtiquetas("Para [próximo sábado] 26 tengo libre"),
    "Para próximo sábado 26 tengo libre"
  )
})

test("freno conversacional: recuerda 'te escribo el lunes', baja presión y frena ante 'estoy ocupado / modo niños'", () => {
  const ahora = Date.now()
  const histPostergado = [
    { fromMe: false, body: "Quiero información sobre las clases", timestamp: ahora - 3600_000 },
    { fromMe: true, body: "Hola Francisco, las clases serían para ti o alguien más?", timestamp: ahora - 3500_000 },
    { fromMe: false, body: "Para mí", timestamp: ahora - 3000_000 },
    { fromMe: false, body: "Te escribo el lunes", timestamp: ahora - 600_000 },
    { fromMe: true, body: "Dale, sin problema Francisco. Te espero el lunes entonces.", timestamp: ahora - 590_000 },
  ]

  // 1) Comentario relajado tras decir "Te escribo el lunes" -> BAJA PRESIÓN (prohibido empujar embudo)
  const compBateria = detectarComportamientoLead(
    "Tengo este cacharro para practicar pero no se tocar, mi onda es thrash",
    histPostergado
  )
  assert.equal(compBateria.perfil, "POSTERGADO_BAJA_PRESION")
  assert.match(compBateria.estrategia, /PROHIBIDO empujar el embudo/i)

  // 2) Si explícitamente pide info ("Cuéntame") pese a haber postergado -> entrega SOLO info sin presionar cierre
  const compInfo = detectarComportamientoLead("Cuéntame", histPostergado)
  assert.equal(compInfo.perfil, "POSTERGADO_SOLO_INFO")
  assert.match(compInfo.estrategia, /SOLO ENTREGAR LO PEDIDO/i)

  // 3) Respuesta tentativa tras precios ("Quizás 2 veces por semana, ahí armamos algo") -> BAJA PRESIÓN (NO pedir horario)
  const histConPrecios = [
    ...histPostergado,
    { fromMe: true, body: "• Membresía mensual — $90.000/mes con transferencia bancaria", timestamp: ahora - 200_000 },
  ]
  const compTentativo = detectarComportamientoLead(
    "Quizás 2 veces por semana, ahí armamos algo",
    histConPrecios
  )
  assert.equal(compTentativo.perfil, "POSTERGADO_BAJA_PRESION")

  // 4) Freno duro ("Veamos el lunes. Estoy ocupado ahora. Modo niños. Porfa") -> POSTERGADO_FRENO + ocupado ahora + NO rescate quincenal
  const msgFreno = "Veamos el lunes. Estoy ocupado ahora . Modo niños Porfa"
  assert.equal(esFrenoInmediatoOcupado(msgFreno), true)
  assert.equal(esClienteOcupadoAhora(msgFreno), true)
  assert.equal(esClienteOcupadoAhora("Te escribo el lunes"), false)
  assert.equal(debeActivarRescateQuincenal(msgFreno, histConPrecios), false)
  const compFreno = detectarComportamientoLead(msgFreno, histConPrecios)
  assert.equal(compFreno.perfil, "POSTERGADO_FRENO")
  assert.match(compFreno.estrategia, /FRENO INMEDIATO ACTIVADO/i)

  // 5) Prompt en modo postergado incluye bloqueo prioritario sobre el embudo
  const promptPost = construirSystemPrompt({
    config: {},
    textoUsuario: "No sé ni prenderla compadre",
    historial: histPostergado,
  })
  assert.match(promptPost, /POSTERGADO_BAJA_PRESION/)
  assert.match(promptPost, /REGLA DE FRENO ACTIVA/)
  assert.match(promptPost, /FRENO CONVERSACIONAL Y CERO PRESIÓN/)

  // 6) Seguimiento 24h respeta "Te escribo el lunes" y "Veamos el lunes"
  assert.equal(esCierreORechazoExplicito([{ fromMe: false, body: "Te escribo el lunes." }]), true)
  assert.equal(esCierreORechazoExplicito([{ fromMe: false, body: "Veamos el lunes. Estoy ocupado ahora" }]), true)
  assert.equal(detectarConversacionPostergada("Hola", histPostergado).postergoAntes, true)
})
