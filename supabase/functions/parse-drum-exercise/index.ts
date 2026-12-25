import { serve } from "https://deno.land/std@0.168.0/http/server.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }

  try {
    const geminiApiKey = Deno.env.get("GEMINI_API_KEY")
    if (!geminiApiKey) {
      return new Response(
        JSON.stringify({ error: "Falta configurar el secret GEMINI_API_KEY en Supabase." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    const body = await req.json()
    const base64Image = String(body?.base64Image || "")
    const mimeType = String(body?.mimeType || "image/jpeg")
    const targetPage = Math.max(1, Number(body?.page) || 1)
    const targetNum = Math.max(1, Number(body?.exerciseNumber) || 1)
    const isCropped = Boolean(body?.isCropped)
    const vectorHints = body?.vectorHints && body.vectorHints.staffDetected ? body.vectorHints : null

    if (!base64Image) {
      return new Response(
        JSON.stringify({ error: "Falta la imagen de la página de partitura." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    const introLine = isCropped
      ? `Esta imagen es un RECORTE AMPLIADO de un único ejercicio de batería (Ejercicio ${targetNum}, página ${targetPage}). Transcribe con precisión milimétrica este único compás completo.`
      : `En esta hoja de partitura (página ${targetPage}), localiza ÚNICAMENTE el EJERCICIO NÚMERO ${targetNum} (ignora todos los demás ejercicios de la página).`

    const vectorGuideBlock = vectorHints
      ? `\nCALIBRACIÓN DE VECTORES HORIZONTALES PRE-DETECTADA (MUY IMPORTANTE):
La imagen ya tiene superpuesto el vector ROJO horizontal anclado en el Espacio 3 (CAJA / snare) y marcadores de color sobre cada golpe detectado:
- VIOLETA = "crash" (× con línea adicional arriba)
- CELESTE/TEAL = "hihat_closed" (× sobre la línea superior)
- NARANJO = "ride" (× sobre la línea superior 5)
- AMARILLO = "tom1" (Espacio 4)
- ROJO = "snare" (Espacio 3, vector guía)
- VERDE = "floor" (Espacio 2)
- AZUL/CYAN = "kick" (Espacio 1)
- ROSADO = "hihat_pedal" (× debajo de la línea inferior)
Secuencia calibrada de izquierda a derecha (posición % dentro del compás):
${vectorHints.summaryText || "(sin golpes pre-detectados)"}
Usa los colores y esta secuencia como referencia de ALTURA (qué pieza exacta es cada cabeza de nota) para no confundir jamás caja con tom o timbal en fills densos, y usa las barras rítmicas (simple = corcheas, doble = semicorcheas) y letras R/L de la partitura para ubicar cada golpe en su índice exacto 0..15.\n`
      : ""

    const prompt = `Eres un baterista profesional y transcriptor de partituras de batería con precisión milimétrica.
${introLine}${vectorGuideBlock}

LEYENDA DE NOTACIÓN DE BATERÍA (clave de percusión de 5 líneas, contando de abajo hacia arriba):
- Espacio 1 (entre línea 1 y 2), cabeza negra ● = "kick" (bombo)
- Espacio 2 (entre línea 2 y 3), cabeza negra ● = "floor" (tom de piso)
- Espacio 3 (entre línea 3 y 4), cabeza negra ● = "snare" (caja)
- Línea 4, cabeza negra ● = "tom2" (tom medio)
- Espacio 4 (entre línea 4 y 5), cabeza negra ● = "tom1" (tom agudo)
- Línea 5 (línea superior), cabeza en equis × = "ride"
- Justo arriba de la línea 5, cabeza en equis × = "hihat_closed" (si tiene un círculo "o" encima = "hihat_open")
- Sobre línea adicional arriba del pentagrama, cabeza en equis × = "crash"

REGLAS RÍTMICAS (COMPÁS 4/4 EN 16 SEMICORCHEAS, ÍNDICES 0..15):
- Tiempo 1 = índices 0 (1), 1 (e), 2 (&), 3 (a)
- Tiempo 2 = índices 4 (2), 5 (e), 6 (&), 7 (a)
- Tiempo 3 = índices 8 (3), 9 (e), 10 (&), 11 (a)
- Tiempo 4 = índices 12 (4), 13 (e), 14 (&), 15 (a)
- BARRA SIMPLE (1 línea uniendo plicas) = CORCHEAS -> solo caen en índices PARES (ej. 0 y 2; 4 y 6; 8 y 10; 12 y 14). ¡NUNCA pongas corcheas en índices impares!
- BARRA DOBLE (2 líneas uniendo plicas) = SEMICORCHEAS -> caen en los 4 índices del tiempo (ej. 8, 9, 10, 11).
- NEGRA (sin barra) = solo en el primer índice del tiempo (0, 4, 8 o 12).
- Si hay letras R / L debajo (ej. paradiddle R L R R L R L L), úsalas para verificar cuántas notas exactas hay en esos tiempos.

INSTRUCCIÓN CRÍTICA:
1. Primero llena "beat_analysis" describiendo exactamente qué ves en cada uno de los 4 tiempos (qué tipo de barra tiene y qué piezas exactas suenan en cada subdivisión).
2. Luego traduce tu "beat_analysis" con 100% coherencia al objeto "steps" (arreglos de EXACTAMENTE 16 números: 0 = silencio, 1 = golpe normal/suave, 2 = golpe acentuado).
3. Si el ejercicio ${targetNum} NO existe en esta página, responde {"found": false}.

Devuelve ÚNICAMENTE un JSON válido:
{
  "found": true,
  "beat_analysis": {
    "beat1": "Corcheas (barra simple): 1 = crash + kick, & = hihat_closed",
    "beat2": "Corcheas (barra simple): 2 = hihat_closed + snare, & = hihat_closed + kick",
    "beat3": "Semicorcheas (barra doble, R L R R): 3=snare, e=snare, &=snare, a=snare",
    "beat4": "Semicorcheas (barra doble, L R L L): 4=ride, e=snare, &=ride, a=ride"
  },
  "number": ${targetNum},
  "page": ${targetPage},
  "title": "Pág. ${targetPage} · Ej. ${targetNum}",
  "bpm": 80,
  "steps": {
    "crash": [2,0,0,0, 0,0,0,0, 0,0,0,0, 0,0,0,0],
    "ride": [0,0,0,0, 0,0,0,0, 0,0,0,0, 1,0,1,1],
    "hihat_closed": [0,0,1,0, 1,0,1,0, 0,0,0,0, 0,0,0,0],
    "snare": [0,0,0,0, 2,0,0,0, 2,1,1,1, 0,2,0,0],
    "kick": [2,0,0,0, 0,0,2,0, 0,0,0,0, 0,0,0,0]
  },
  "sticking": ["","","","","","","","", "R","L","R","R","L","R","L","L"]
}`

    // Priorizar gemini-2.5-pro con razonamiento visual profundo (thinkingBudget), con fallback a 2.5-flash (también con thinking)
    const models = ["gemini-2.5-pro", "gemini-2.5-flash"]
    let lastError = ""

    for (const model of models) {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiApiKey}`
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Image } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: "application/json",
            thinkingConfig: {
              thinkingBudget: 4096,
            },
          },
        }),
      })

      if (!res.ok) {
        lastError = `${model} (${res.status}): ${(await res.text().catch(() => "")).slice(0, 140)}`
        continue
      }

      const json = await res.json()
      // En modelos con thinking, parts puede incluir un bloque thought=true; tomar el último part de texto real
      const parts = json?.candidates?.[0]?.content?.parts || []
      const textPart = [...parts].reverse().find((p: any) => !p.thought && typeof p.text === "string")
      const rawText = textPart?.text || parts[0]?.text || ""
      const cleaned = rawText.replace(/```json/gi, "").replace(/```/g, "").trim()
      const parsed = JSON.parse(cleaned)

      return new Response(JSON.stringify({ ...parsed, modelUsed: model }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      })
    }

    return new Response(
      JSON.stringify({ error: `No se pudo procesar con Gemini: ${lastError}` }),
      { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  } catch (err: any) {
    return new Response(
      JSON.stringify({ error: err?.message || "Error interno procesando ejercicio" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    )
  }
})
