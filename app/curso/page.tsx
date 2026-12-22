import type { Metadata } from "next"
import CursoLandingClient from "./CursoLandingClient"

const PAGE_TITLE = "Curso de batería online para adultos · Khora"
const PAGE_DESCRIPTION =
  "Aprende batería en 12 semanas: 12 clases en video, partituras PDF y una clase grupal en vivo cada semana. Pago único, acceso inmediato."

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    type: "website",
    locale: "es_CL",
    siteName: "Khora Academia de Batería",
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
  },
}

export default function CursoPage() {
  return <CursoLandingClient />
}
