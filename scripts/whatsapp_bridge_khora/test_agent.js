import test from "node:test"
import assert from "node:assert/strict"
import {
  construirSystemPrompt,
  detectarModulosRelevantes,
  esMensajeDeLlegada,
  esSaludoPuro,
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

test("construirSystemPrompt incluye descuento de prueba en 1ra mensualidad y link comunidad", () => {
  const prompt = construirSystemPrompt({
    config: {
      trialBookingUrl: "https://khora.cl/agendar?teacher=arnaldo-allende-fdaa",
      mpSubscriptionLink: "https://mpago.la/test",
      communityUrl: "https://khora.cl/comunidad",
      reglasPersonalizadas: [],
      correcciones: [],
    },
    textoUsuario: "Cuánto cuesta y soy de provincia, tienen online?",
  })
  assert.match(prompt, /se descuentan de tu primera mensualidad/i)
  assert.match(prompt, /khora\.cl\/comunidad/i)
  assert.match(prompt, /100% ONLINE/i)
})
