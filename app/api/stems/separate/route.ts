import { NextRequest, NextResponse } from "next/server"

const MAX_FILE_BYTES = 15 * 1024 * 1024 // 15 MB

export async function POST(req: NextRequest) {
  const endpoint = process.env.STEM_API_URL?.trim()
  if (!endpoint) {
    return NextResponse.json(
      {
        error:
          "El motor Modal (HTDemucs) aún no está conectado. Configura STEM_API_URL en tus variables de entorno (ver scripts/stem_separator_modal/README.md) o usa el modo 'Cargar pistas locales' para probar el reproductor ahora mismo.",
        code: "MODAL_NOT_CONFIGURED",
      },
      { status: 503 }
    )
  }

  let formData: FormData
  try {
    formData = await req.formData()
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 })
  }

  const file = formData.get("file")
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Debes adjuntar un archivo de audio." }, { status: 400 })
  }

  if (file.size === 0) {
    return NextResponse.json({ error: "El archivo está vacío." }, { status: 400 })
  }

  if (file.size > MAX_FILE_BYTES) {
    return NextResponse.json(
      { error: "El archivo supera el máximo permitido de 15 MB." },
      { status: 413 }
    )
  }

  const mode = String(formData.get("mode") || "2stems")
  const forwardForm = new FormData()
  forwardForm.append("file", file, file.name)
  forwardForm.append("mode", mode === "4stems" ? "4stems" : "2stems")

  const headers: Record<string, string> = {}
  const apiKey = process.env.STEM_API_KEY?.trim()
  if (apiKey) headers["x-khora-key"] = apiKey

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers,
      body: forwardForm,
    })

    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return NextResponse.json(
        { error: data?.error || "Error en el servidor de separación de audio." },
        { status: res.status }
      )
    }

    return NextResponse.json(data)
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "No se pudo conectar con Modal (HTDemucs)." },
      { status: 502 }
    )
  }
}
