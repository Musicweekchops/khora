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

    if (!base64Image) {
      return new Response(
        JSON.stringify({ error: "Falta la imagen de la página de partitura." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      )
    }

    const prompt = `Eres un baterista profesional y transcriptor musical de máxima precisión.
En esta imagen de partitura de batería (página ${targetPage}), ubica ÚNICAMENTE el EJERCICIO NÚMERO ${targetNum} e ignora todos los demás ejercicios de la hoja.

Reglas estrictas:
- Traduce el ejercicio ${targetNum} a 1 compás de 4/4 dividido en 16 semicorcheas (índices 0 al 15: 1 e & a, 2 e & a, 3 e & a, 4 e & a).
- Usa SOLO estas claves dentro de "steps": "crash", "ride", "hihat_open", "hihat_closed", "tom1", "tom2", "floor", "snare", "kick".
- Cada arreglo debe tener exactamente 16 enteros: 0 = silencio, 1 = golpe normal/suave, 2 = golpe acentuado.
- Incluye "sticking" (arreglo de 16 strings: "R", "L" o "") si hay digitación debajo.
- Si el ejercicio ${targetNum} NO existe en esta página, devuelve {"found": false}.
- Si existe, devuelve ÚNICAMENTE JSON válido:
{
  "found": true,
  "number": ${targetNum},
  "page": ${targetPage},
  "title": "Pág. ${targetPage} · Ej. ${targetNum}",
  "bpm": 80,
  "steps": { ... },
  "sticking": [...]
}`

    const models = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-flash-latest"]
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
          },
        }),
      })

      if (!res.ok) {
        lastError = `${model} (${res.status}): ${(await res.text().catch(() => "")).slice(0, 140)}`
        continue
      }

      const json = await res.json()
      const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || ""
      const cleaned = rawText.replace(/```json/gi, "").replace(/```/g, "").trim()
      const parsed = JSON.parse(cleaned)

      return new Response(JSON.stringify(parsed), {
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
