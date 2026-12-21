"use client"

import PartnerBrandedRoadmap from "@/components/lms/PartnerBrandedRoadmap"

export default function AndesMusicaKhoraPage() {
  return (
    <PartnerBrandedRoadmap
      partner={{
        slug: "andesmusica",
        name: "Andes Música",
        shortLabel: "ANDES MÚSICA",
        url: "https://andesmusica.cl",
        logoSrc: "/partners/andes-musica.png",
        promoText: "15% dcto en baquetas, parches y accesorios para alumnos.",
        accentBgClass: "bg-neutral-900",
        accentLightBgClass: "bg-neutral-100",
        accentBorderClass: "border-neutral-300",
      }}
    />
  )
}
