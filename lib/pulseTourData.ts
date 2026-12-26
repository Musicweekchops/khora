"use client"

// =============================================================================
// Motor de datos universal beat/duration para el Modo Historia (Rítmica Khora)
// Permite representar 2/4, 3/4, 4/4, 2/2, 6/8, 9/8, 12/8, 5/8, 7/8,
// tresillos, quintillos, seisillos, septillos, notas largas, silencios y ligaduras.
// =============================================================================

export const GAME_WORKING_TITLE = "Modo Historia · Rítmica"

export type CharacterId =
  | "player"
  | "tic"
  | "clave"
  | "rosa"
  | "nico"
  | "maca"
  | "julian"
  | "tona"
  | "desfase"

export interface CharacterMeta {
  id: CharacterId
  name: string
  role: string
  accent: string
  avatar?: string
}

export const CHARACTERS: Record<CharacterId, CharacterMeta> = {
  player: {
    id: "player",
    name: "Tú",
    role: "Músico novato",
    accent: "#38bdf8",
    avatar: "/images/pulse-tour/char-player.jpg",
  },
  tic: {
    id: "tic",
    name: "Tic",
    role: "Metrónomo con patas",
    accent: "#f59e0b",
    avatar: "/images/pulse-tour/char-tic.jpg",
  },
  clave: {
    id: "clave",
    name: "La Profe Clave",
    role: "Baterista veterana",
    accent: "#fb7185",
    avatar: "/images/pulse-tour/char-clave.jpg",
  },
  rosa: {
    id: "rosa",
    name: "Rosa",
    role: "Bajista callejera",
    accent: "#34d399",
    avatar: "/images/pulse-tour/char-rosa.jpg",
  },
  nico: { id: "nico", name: "Nico", role: "Guitarrista de oído", accent: "#a78bfa" },
  maca: { id: "maca", name: "Maca", role: "Tecladista y locutora", accent: "#22d3ee" },
  julian: { id: "julian", name: "Julián", role: "Cantante perfeccionista", accent: "#f472b6" },
  tona: { id: "tona", name: "Toña", role: "Trompetista de ruta", accent: "#fbbf24" },
  desfase: { id: "desfase", name: "El Desfase", role: "Interferencia", accent: "#c084fc" },
}

export interface PulseEvent {
  /** Posición exacta dentro del compás en pulsos (0-indexed) */
  beat: number
  /** Duración en pulsos (1 = negra, 2 = blanca, 3 = blanca., 4 = redonda, 0.5 = corchea) */
  duration: number
  /** Tipo de figura */
  type: "note" | "rest"
  /** Etiqueta pedagógica corta para mostrar en la cinta rítmica */
  label: string
  /** Si true, exige mantener presionado (TAP & Hold) al menos ~65% de su duración */
  requireHold?: boolean
  accent?: boolean
}

export interface PulseMeasure {
  numerator: number
  denominator: 2 | 4 | 8
  grouping?: number[]
  events: PulseEvent[]
}

export interface StoryLine {
  speaker: CharacterId
  line: string
}

export interface LessonCard {
  symbol: string
  name: string
  meaning: string
  durationText: string
}

export interface PulseLevel {
  id: string
  worldId: number
  stageId: 1 | 2 | 3
  title: string
  rhythmicFocus: string
  bpm: number
  hasTic: boolean
  isConcert?: boolean
  holdTutorial?: boolean
  /** Nivel ultra-suave sin penalizaciones para principiantes absolutos */
  gentleMode?: boolean
  /** Tarjeta visual simple antes de tocar: explica el símbolo desde cero */
  lessonCard?: LessonCard
  storyIntro: StoryLine[]
  storyOutro: string
  measures: PulseMeasure[]
  pdfRef?: string
}

export interface PulseWorld {
  id: number
  stageId: 1 | 2 | 3
  stageName: string
  title: string
  setting: string
  summary: string
  color: string
  bannerImage?: string
  playable: boolean
  unlocksLabel?: string
  pdfRef?: string
}

export interface PulseLevelProgress {
  stars: 0 | 1 | 2 | 3
  bestAccuracy: number
  bestScore: number
  attempts: number
  completedAt?: string
}

export interface PulseTourSave {
  xp: number
  streakDays: number
  lastPlayedDate: string | null
  seenIntro?: boolean
  levels: Record<string, PulseLevelProgress>
}

export const PULSE_WORLDS: PulseWorld[] = [
  // Etapa 1 · El barrio
  {
    id: 1,
    stageId: 1,
    stageName: "Etapa 1 · El barrio",
    title: "La sala de ensayo",
    setting: "Un reloj detenido y un cuaderno con polvo.",
    summary: "Negra, blanca, redonda, puntillo, silencios, 2/4 y 3/4.",
    color: "#f59e0b",
    bannerImage: "/images/pulse-tour/world1-rehearsal.jpg",
    playable: true,
    unlocksLabel: "Reloj activo",
    pdfRef: "Base previa Khora",
  },
  {
    id: 2,
    stageId: 1,
    stageName: "Etapa 1 · El barrio",
    title: "La plaza",
    setting: "Semáforos parpadeando sin orden.",
    summary: "Corcheas, silencio de corchea, negra con punto y corchea.",
    color: "#10b981",
    bannerImage: "/images/pulse-tour/world2-plaza.jpg",
    playable: true,
    unlocksLabel: "Suma a Rosa",
    pdfRef: "Base + Study #14–15",
  },
  {
    id: 3,
    stageId: 1,
    stageName: "Etapa 1 · El barrio",
    title: "El bar de la esquina",
    setting: "El público aplaude donde no corresponde.",
    summary: "Contratiempo y síncopa de negra dentro y entre pulsos.",
    color: "#a78bfa",
    playable: false,
    unlocksLabel: "Suma a Nico",
    pdfRef: "Ref. 4-2 Dueto y 5-2",
  },
  {
    id: 4,
    stageId: 1,
    stageName: "Etapa 1 · El barrio",
    title: "La radio local",
    setting: "Solo estática en toda la ciudad.",
    summary: "Semicorcheas y síncopa de semicorcheas.",
    color: "#22d3ee",
    playable: false,
    unlocksLabel: "Suma a Maca + Medalla Etapa 1",
    pdfRef: "Ref. Study #23–24 y 4-3",
  },
  // Etapa 2 · La gira
  {
    id: 5,
    stageId: 2,
    stageName: "Etapa 2 · La gira",
    title: "Estudio de grabación",
    setting: "Cada toma sale distinta.",
    summary: "Ligaduras, acentos, dinámicas y calderón.",
    color: "#f472b6",
    playable: false,
    unlocksLabel: "Suma a Julián",
    pdfRef: "Rítmica II · 3.) Técnica / Accents",
  },
  {
    id: 6,
    stageId: 2,
    stageName: "Etapa 2 · La gira",
    title: "La carretera",
    setting: "Kilómetros que no calzan con el reloj.",
    summary: "Silencio de semicorchea y cambios 2/4 · 3/4 · 4/4.",
    color: "#fb923c",
    playable: false,
    unlocksLabel: "Suma a Toña",
    pdfRef: "Rítmica II · Lessons Five & Six",
  },
  {
    id: 7,
    stageId: 2,
    stageName: "Etapa 2 · La gira",
    title: "El puerto",
    setting: "Sirenas al doble o a la mitad.",
    summary: "Compás partido 2/2, doble y mitad de tempo.",
    color: "#38bdf8",
    playable: false,
    unlocksLabel: "Mitad de partitura",
    pdfRef: "Rítmica II · Lessons Two & Four",
  },
  {
    id: 8,
    stageId: 2,
    stageName: "Etapa 2 · La gira",
    title: "La peña",
    setting: "Nadie encuentra el tres.",
    summary: "Compases compuestos 6/8, 9/8 y 12/8.",
    color: "#fbbf24",
    playable: false,
    unlocksLabel: "Premio: Clase Online 1:1",
    pdfRef: "Rítmica II · Lesson Three y 6-13–16",
  },
  // Etapa 3 · El festival
  {
    id: 9,
    stageId: 3,
    stageName: "Etapa 3 · El festival",
    title: "El club de jazz",
    setting: "Sin Tic. Ahora el reloj eres tú.",
    summary: "Tresillos y swing sin metrónomo visible.",
    color: "#818cf8",
    playable: false,
    unlocksLabel: "Aparece Baltasar",
    pdfRef: "Rítmica II · 5.) Swing (J. Riley)",
  },
  {
    id: 10,
    stageId: 3,
    stageName: "Etapa 3 · El festival",
    title: "La ciudad torcida",
    setting: "Calles que miden cinco o siete.",
    summary: "5/8, 7/8, 5/4, 7/4 y cambios de cifra.",
    color: "#c084fc",
    playable: false,
    unlocksLabel: "Rescate de Tic",
    pdfRef: "Rítmica II · Lesson Seven y 6-9–12",
  },
  {
    id: 11,
    stageId: 3,
    stageName: "Etapa 3 · El festival",
    title: "El laboratorio",
    setting: "La máquina que fabrica el ruido.",
    summary: "Quintillo (5:4), seisillo (6:4) y septillo (7:4).",
    color: "#e879f9",
    playable: false,
    unlocksLabel: "Máquina detenida",
    pdfRef: "Rítmica II · 8.) Figuras irregulares",
  },
  {
    id: 12,
    stageId: 3,
    stageName: "Etapa 3 · El festival",
    title: "El Gran Festival",
    setting: "La ciudad entera vuelve a escuchar.",
    summary: "Backbeat, grooves cantados, dúo y guía rítmica final.",
    color: "#fde047",
    playable: false,
    unlocksLabel: "Premio: Clase Real + Diploma",
    pdfRef: "Rítmica II · Backbeat, Vocal, Dúos",
  },
]

// =============================================================================
// MUNDO 1 COMPLETO (7 niveles: parte desde CERO absoluto en 1.0 → 1.6)
// =============================================================================
export const WORLD_1_LEVELS: PulseLevel[] = [
  {
    id: "1.0",
    worldId: 1,
    stageId: 1,
    title: "Caminar parejo",
    rhythmicFocus: "1 golpe en cada paso del reloj",
    bpm: 60,
    hasTic: true,
    gentleMode: true,
    lessonCard: {
      symbol: "1 · 2 · 3 · 4",
      name: "El latido de la canción",
      meaning: "Imagina que caminas parejo: un paso, otro paso, sin correr ni frenar. Aprieta el botón junto con cada sonido de Tic.",
      durationText: "Sin pausas · Muy lento",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "¡Hola! No hace falta saber nada antes de empezar. Solo escucha mi «tic… tic…» como un reloj.",
      },
      {
        speaker: "tic",
        line: "Cuando la línea amarilla pase por cada número, aprieta el botón. ¡Vamos juntos!",
      },
    ],
    storyOutro: "¡Lo lograste! Eso que sentiste con tu dedo es el corazón de cualquier canción.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "TA", accent: true },
          { beat: 1, duration: 1, type: "note", label: "TA" },
          { beat: 2, duration: 1, type: "note", label: "TA" },
          { beat: 3, duration: 1, type: "note", label: "TA" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "TA", accent: true },
          { beat: 1, duration: 1, type: "note", label: "TA" },
          { beat: 2, duration: 1, type: "note", label: "TA" },
          { beat: 3, duration: 1, type: "note", label: "TA" },
        ],
      },
    ],
  },
  {
    id: "1.1",
    worldId: 1,
    stageId: 1,
    title: "Aplauso y «shhh»",
    rhythmicFocus: "Negra (tocar) y silencio (callar)",
    bpm: 64,
    hasTic: true,
    lessonCard: {
      symbol: "♩  /  𝄽",
      name: "Tocar y callar",
      meaning: "La negra (♩) es UN aplauso corto: di «TA». El silencio (𝄽) es guardar silencio un paso: di «SHHH» sin tocar el botón.",
      durationText: "Cada una dura 1 paso",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "Esta figurita negra (♩) significa: haz un sonido cortito en ese paso.",
      },
      {
        speaker: "player",
        line: "Y este zigzag (𝄽) significa «shhh» — dejo las manos quietas un paso.",
      },
    ],
    storyOutro: "¡Muy bien! El reloj avanzó. Acabas de leer tu primer ritmo real.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "rest", label: "𝄽" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
    ],
  },
  {
    id: "1.2",
    worldId: 1,
    stageId: 1,
    title: "Estirar el sonido",
    rhythmicFocus: "Blanca (mantener 2 pasos)",
    bpm: 64,
    hasTic: true,
    holdTutorial: true,
    lessonCard: {
      symbol: "𝅗𝅥",
      name: "La nota larga de 2 pasos",
      meaning: "Es como decir «TAA-AA» sin cortar. Aprieta el botón cuando empieza y NO lo sueltes hasta que pase el segundo paso.",
      durationText: "Dura 2 pasos pegados",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "Una blanca dura dos pulsos. Mantén presionado hasta que se llene la barra.",
      },
      {
        speaker: "tic",
        line: "Con cada nota larga bien sostenida, una ampolleta vuelve a encenderse.",
      },
    ],
    storyOutro: "La luz cálida volvió a la sala. Se ven las baquetas sobre el amplificador.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
          { beat: 2, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
          { beat: 2, duration: 2, type: "rest", label: "𝄼" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "rest", label: "𝄼" },
          { beat: 2, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
    ],
  },
  {
    id: "1.3",
    worldId: 1,
    stageId: 1,
    title: "El silencio",
    rhythmicFocus: "Redonda (dura 4 pulsos)",
    bpm: 70,
    hasTic: true,
    lessonCard: {
      symbol: "𝅝  /  𝄻",
      name: "La nota gigante de 4 pasos",
      meaning: "Es un «TAA-AA-AA-AA» que dura toda la fila. Aprieta en el 1 y no sueltes hasta terminar el 4. Cuando la caja esté vacía, descansa en calma.",
      durationText: "Toda la fila (4 pasos)",
    },
    storyIntro: [
      {
        speaker: "clave",
        line: "Callar a tiempo también es tocar.",
      },
      {
        speaker: "clave",
        line: "Sostén cuatro pulsos enteros. Y en el compás mudo, ni respires antes de tiempo.",
      },
    ],
    storyOutro: "La Profe Clave asintió apenas una vez. Con ella, eso equivale a un aplauso.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [{ beat: 0, duration: 4, type: "note", label: "𝅝", requireHold: true }],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [{ beat: 0, duration: 4, type: "rest", label: "𝄻" }],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [{ beat: 0, duration: 4, type: "note", label: "𝅝", requireHold: true }],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "note", label: "♩" },
        ],
      },
    ],
  },
  {
    id: "1.4",
    worldId: 1,
    stageId: 1,
    title: "El póster",
    rhythmicFocus: "Blanca con punto (3 pulsos)",
    bpm: 72,
    hasTic: true,
    lessonCard: {
      symbol: "𝅗𝅥.",
      name: "Nota larga con un «extra»",
      meaning: "Ese puntito al lado le regala un paso más (2 + 1 = 3). Mantén apretado 3 pasos: «TAA-AA-AA».",
      durationText: "Dura 3 pasos pegados",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "Detrás de ese afiche roto está el aviso del Gran Festival. Doce escenarios.",
      },
      {
        speaker: "clave",
        line: "El puntillo suma la mitad del valor. Una blanca con punto vale tres pulsos. Sostén.",
      },
    ],
    storyOutro: "Doce escenarios por delante. El cuaderno se siente un poco más liviano.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true },
          { beat: 3, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩" },
          { beat: 1, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
    ],
  },
  {
    id: "1.5",
    worldId: 1,
    stageId: 1,
    title: "La puerta",
    rhythmicFocus: "Cambios de 3/4 y 2/4",
    bpm: 72,
    hasTic: true,
    lessonCard: {
      symbol: "3/4  ↔  2/4",
      name: "Filas de 3 pasos o de 2 pasos",
      meaning: "El número de arriba te avisa cuántos pasos caben antes de empezar de nuevo: «1-2-3» (como vals) o «1-2» (como marcha).",
      durationText: "Cuenta en voz alta",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "La puerta de salida está trabada. Cambia entre 3/4 y 2/4 sin perder el primer pulso.",
      },
      {
        speaker: "clave",
        line: "Mira el número de arriba en cada compás antes de entrar.",
      },
    ],
    storyOutro: "Clic. El pestillo cedió en el exacto tiempo 1.",
    measures: [
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true, accent: true },
          { beat: 2, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 2,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 2,
        denominator: 4,
        events: [{ beat: 0, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true, accent: true }],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [{ beat: 0, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true, accent: true }],
      },
    ],
  },
  {
    id: "1.6",
    worldId: 1,
    stageId: 1,
    title: "Concierto: Primer ensayo",
    rhythmicFocus: "Repaso completo del Mundo 1",
    bpm: 74,
    hasTic: true,
    isConcert: true,
    lessonCard: {
      symbol: "♩ · 𝅗𝅥 · 𝅝 · 𝄽",
      name: "Concierto del barrio",
      meaning: "Todo lo aprendido en una sola pasada continua. Lee el símbolo antes de que llegue la barra.",
      durationText: "Sin ayuda extra",
    },
    storyIntro: [
      {
        speaker: "clave",
        line: "Un solo intento continuo: negra, blanca, puntillo, silencios y cambio a 3/4.",
      },
      {
        speaker: "desfase",
        line: "…Vas a correr. Todos corren…",
      },
    ],
    storyOutro: "El reloj camina solo por primera vez en días. La plaza te espera afuera.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "rest", label: "𝄽" },
          { beat: 1, duration: 3, type: "note", label: "𝅗𝅥.", requireHold: true },
        ],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "rest", label: "𝄽" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 2,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [{ beat: 0, duration: 4, type: "note", label: "𝅝", requireHold: true, accent: true }],
      },
    ],
  },
]

// =============================================================================
// MUNDO 2 COMPLETO · LA PLAZA (6 niveles: Corcheas, silencios, puntillo y Rosa)
// =============================================================================
export const WORLD_2_LEVELS: PulseLevel[] = [
  {
    id: "2.1",
    worldId: 2,
    stageId: 1,
    title: "El cruce",
    rhythmicFocus: "Dos corcheas en 1 paso (TI-TI)",
    bpm: 64,
    hasTic: true,
    lessonCard: {
      symbol: "♪ ♪",
      name: "Dos corcheas (mitad + mitad)",
      meaning: "Partes 1 paso del reloj en DOS golpes iguales: «TI-TI». Como decir «co-rro» dentro de un solo paso.",
      durationText: "2 golpes en 1 paso",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "Los semáforos de la plaza se pegaron. Ahora cada paso se parte en dos: «TI-TI».",
      },
      {
        speaker: "player",
        line: "Un golpe en el número, y otro justo a la mitad antes del siguiente.",
      },
    ],
    storyOutro: "El primer semáforo volvió a verde y rojo con orden. ¡Alguien mira desde la banca!",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 0.5, type: "note", label: "♪" },
          { beat: 3.5, duration: 0.5, type: "note", label: "♪" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "note", label: "♪", accent: true },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
    ],
  },
  {
    id: "2.2",
    worldId: 2,
    stageId: 1,
    title: "La bajista",
    rhythmicFocus: "Mezcla de negras (TA) y corcheas (TI-TI)",
    bpm: 68,
    hasTic: true,
    lessonCard: {
      symbol: "♩  +  ♪ ♪",
      name: "Caminar y trotar",
      meaning: "Combina pasos normales («TA») con pasos dobles («TI-TI») sin apurar el pulso del reloj.",
      durationText: "Alterna 1 y 2 golpes",
    },
    storyIntro: [
      {
        speaker: "rosa",
        line: "¿Para dónde vas con tanta prisa, campeón? Si me sigues sin apurarte, me quedo.",
      },
    ],
    storyOutro: "Rosa sonrió y apoyó el bajo en su hombro. «Nada mal, novato.»",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "note", label: "♪", accent: true },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 0.5, type: "note", label: "♪" },
          { beat: 2.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
    ],
  },
  {
    id: "2.3",
    worldId: 2,
    stageId: 1,
    title: "El respiro",
    rhythmicFocus: "Silencio de corchea (entrar a destiempo)",
    bpm: 64,
    hasTic: true,
    lessonCard: {
      symbol: "𝄾  ♪",
      name: "Pausa cortita y entrada",
      meaning: "La primera mitad del paso es un «shh» cortito, y tocas en la segunda mitad («shh-TI»).",
      durationText: "Medio paso en silencio",
    },
    storyIntro: [
      {
        speaker: "rosa",
        line: "Aquí dejo huecos a propósito. El silencio también cobra. Espera el medio paso.",
      },
    ],
    storyOutro: "Lograste entrar justo en la mitad exacta. La gente empezó a frenar para mirar.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "rest", label: "𝄾" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "rest", label: "𝄾" },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 0.5, type: "rest", label: "𝄾" },
          { beat: 2.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 3, duration: 1, type: "note", label: "♩" },
        ],
      },
    ],
  },
  {
    id: "2.4",
    worldId: 2,
    stageId: 1,
    title: "El organillero",
    rhythmicFocus: "Negra con punto + corchea (1½ + ½)",
    bpm: 64,
    hasTic: true,
    lessonCard: {
      symbol: "♩.  ♪",
      name: "Salto largo-corto",
      meaning: "La negra con punto dura 1 paso y medio («TAA-a») y la corchea entra rapidito justo antes del siguiente número («TI»).",
      durationText: "1½ + ½ = 2 pasos",
    },
    storyIntro: [
      {
        speaker: "tic",
        line: "El organillo de la plaza quedó pegado en un salto: «TAA-a-TI». Sostén y salta.",
      },
    ],
    storyOutro: "La rueda del organillo volvió a girar. La melodía cruzó toda la plaza.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1.5, type: "note", label: "♩.", requireHold: true, accent: true },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1.5, type: "note", label: "♩.", requireHold: true, accent: true },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1.5, type: "note", label: "♩.", requireHold: true },
          { beat: 3.5, duration: 0.5, type: "note", label: "♪" },
        ],
      },
    ],
  },
  {
    id: "2.5",
    worldId: 2,
    stageId: 1,
    title: "La feria",
    rhythmicFocus: "Corcheas cambiando entre 2/4 y 3/4",
    bpm: 66,
    hasTic: true,
    lessonCard: {
      symbol: "2/4  ↔  3/4",
      name: "Pregones de feria",
      meaning: "Sigue las corcheas («TI-TI») fijándote en la etiqueta amarilla cuando la fila pasa de 2 pasos a 3.",
      durationText: "2 pasos o 3 pasos",
    },
    storyIntro: [
      {
        speaker: "rosa",
        line: "Los feriantes recuperan sus pregones uno por compás. Ojo con el cambio de cifra.",
      },
    ],
    storyOutro: "Toda la cuadra volvió a sonar viva. Ahora falta tocar juntos.",
    measures: [
      {
        numerator: 2,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "note", label: "♪", accent: true },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 2,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "rest", label: "𝄾" },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 1.5, type: "note", label: "♩.", requireHold: true, accent: true },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
        ],
      },
    ],
  },
  {
    id: "2.6",
    worldId: 2,
    stageId: 1,
    title: "Concierto: Tocata en la plaza",
    rhythmicFocus: "Repaso completo del Mundo 2",
    bpm: 70,
    hasTic: true,
    isConcert: true,
    lessonCard: {
      symbol: "♩ · ♪♪ · 𝄾 · ♩.",
      name: "Primera tocata callejera",
      meaning: "Todo lo del Mundo 2 seguido. Cuando termines, Rosa entra oficialmente a la banda.",
      durationText: "Concierto en vivo",
    },
    storyIntro: [
      {
        speaker: "rosa",
        line: "La plaza nos está mirando. Marca firme y nos vamos de gira.",
      },
    ],
    storyOutro: "¡La plaza entera aplaudió a tiempo! Rosa se suma a la banda.",
    measures: [
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1.5, type: "note", label: "♩.", requireHold: true },
          { beat: 3.5, duration: 0.5, type: "note", label: "♪" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 0.5, type: "rest", label: "𝄾" },
          { beat: 0.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 1, duration: 1, type: "note", label: "♩" },
          { beat: 2, duration: 0.5, type: "note", label: "♪" },
          { beat: 2.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 3, duration: 1, type: "rest", label: "𝄽" },
        ],
      },
      {
        numerator: 3,
        denominator: 4,
        events: [
          { beat: 0, duration: 1.5, type: "note", label: "♩.", requireHold: true, accent: true },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 1, type: "note", label: "♩" },
        ],
      },
      {
        numerator: 4,
        denominator: 4,
        events: [
          { beat: 0, duration: 1, type: "note", label: "♩", accent: true },
          { beat: 1, duration: 0.5, type: "note", label: "♪" },
          { beat: 1.5, duration: 0.5, type: "note", label: "♪" },
          { beat: 2, duration: 2, type: "note", label: "𝅗𝅥", requireHold: true },
        ],
      },
    ],
  },
]

export const ALL_PLAYABLE_LEVELS: PulseLevel[] = [...WORLD_1_LEVELS, ...WORLD_2_LEVELS]

export function getLevelsForWorld(worldId: number): PulseLevel[] {
  if (worldId === 1) return WORLD_1_LEVELS
  if (worldId === 2) return WORLD_2_LEVELS
  return []
}

export function getDefaultPulseSave(): PulseTourSave {
  return {
    xp: 0,
    streakDays: 1,
    lastPlayedDate: null,
    seenIntro: false,
    levels: {},
  }
}

export function getPulseStorageKey(userId?: string | null): string {
  return `khora_pulse_tour_v1_${userId || "guest"}`
}

export function loadPulseSave(userId?: string | null): PulseTourSave {
  if (typeof window === "undefined") return getDefaultPulseSave()
  try {
    const raw = window.localStorage.getItem(getPulseStorageKey(userId))
    if (!raw) return getDefaultPulseSave()
    const parsed = JSON.parse(raw) as Partial<PulseTourSave>
    return {
      xp: Number(parsed.xp) || 0,
      streakDays: Number(parsed.streakDays) || 1,
      lastPlayedDate: parsed.lastPlayedDate || null,
      seenIntro: Boolean(parsed.seenIntro),
      levels: parsed.levels || {},
    }
  } catch {
    return getDefaultPulseSave()
  }
}

export function savePulseSave(save: PulseTourSave, userId?: string | null) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(getPulseStorageKey(userId), JSON.stringify(save))
  } catch {
    // ignore storage quota errors
  }
}

export function isPulseLevelUnlocked(levelId: string, save: PulseTourSave): boolean {
  const idx = ALL_PLAYABLE_LEVELS.findIndex((l) => l.id === levelId)
  if (idx <= 0) return true
  const prev = ALL_PLAYABLE_LEVELS[idx - 1]
  const minStarsToAdvance = prev.gentleMode ? 1 : 2
  return (save.levels[prev.id]?.stars || 0) >= minStarsToAdvance
}
