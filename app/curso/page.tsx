import type { Metadata } from "next"
import CursoLandingClient from "./CursoLandingClient"

const PAGE_TITLE = "Curso de batería · Khora"
const PAGE_DESCRIPTION =
  "Aprende a tocar y disfrutar de la batería en 12 semanas. Clases a 3 cámaras con partitura sincronizada, guías en PDF y clase en vivo semanal."
const OG_IMAGE = "https://khora.cl/images/curso/hero-stage.jpg"

export const metadata: Metadata = {
  title: PAGE_TITLE,
  description: PAGE_DESCRIPTION,
  openGraph: {
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    url: "https://khora.cl/curso",
    type: "website",
    locale: "es_CL",
    siteName: "Khora",
    images: [
      {
        url: OG_IMAGE,
        width: 1400,
        height: 932,
        alt: "Curso de batería con Arnaldo Allende · Khora",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: PAGE_TITLE,
    description: PAGE_DESCRIPTION,
    images: [OG_IMAGE],
  },
}

export default function CursoPage() {
  return <CursoLandingClient />
}
