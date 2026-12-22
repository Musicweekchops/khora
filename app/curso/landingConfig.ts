export interface LandingTestimonio {
  nombre: string
  perfil?: string
  texto: string
}

export interface CursoLandingConfig {
  /** Rango de duración en minutos (ej. { min: 9, max: 29 }). Si es null, se calcula desde las clases reales. */
  duracionMinMax: { min: number; max: number } | null
  /** Ej: "Miércoles 20:00 hrs (hora Chile)" */
  claseVivoDiaHora: string | null
  /** Ej: 12 */
  claseVivoMaxPersonas: number | null
  /** true = queda grabada, false = solo en vivo, null = no especificado aún */
  claseVivoSeGraba: boolean | null
  /** Ej: "Acceso por 12 meses a todas las clases y actualizaciones" */
  tiempoDeAcceso: string | null
  /** Ej: "Hasta 6 cuotas con tarjeta de crédito en Mercado Pago" */
  cuotasMercadoPago: string | null
  /** Ej: "Garantía de 7 días para revisar el programa por dentro" */
  garantiaTexto: string | null
  /** Biografía breve de Arnaldo Allende. Si es null junto a instructorFoto, el bloque Quién enseña se oculta. */
  instructorBio: string | null
  /** Ruta pública o URL de foto del profesor (ej. "/arnaldo.jpg") */
  instructorFoto: string | null
  /** Lista de testimonios verificados. Si es null o vacía, el bloque de testimonios se oculta. */
  testimonios: LandingTestimonio[] | null
  /** Ej: "Soporte por WhatsApp de lunes a viernes, 10:00 a 19:00 hrs" */
  whatsappHorario: string | null
  /** Ej: "contacto@khora.cl" */
  correoContacto: string | null
  /** Ej: "Recomendado desde los 12 años." */
  edadMinimaMenores: string | null
  /** Texto opcional aclarando qué incluye el código entregado por una tienda asociada */
  queIncluyeCodigoTienda: string | null
}

/**
 * Configuración editable de la landing pública /curso.
 * Regla estricta: cualquier campo en `null` oculta automáticamente la línea o bloque que depende de él,
 * evitando mostrar placeholders o datos no confirmados al público.
 */
export const landingConfig: CursoLandingConfig = {
  duracionMinMax: null,
  claseVivoDiaHora: null,
  claseVivoMaxPersonas: null,
  claseVivoSeGraba: null,
  tiempoDeAcceso: null,
  cuotasMercadoPago: null,
  garantiaTexto: null,
  instructorBio: null,
  instructorFoto: null,
  testimonios: null,
  whatsappHorario: null,
  correoContacto: null,
  edadMinimaMenores: null,
  queIncluyeCodigoTienda:
    "El código de tienda libera el acceso a las 12 clases grabadas en video (no incluye las clases grupales en vivo semanales ni revisiones 1 a 1).",
}
