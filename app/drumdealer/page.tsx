"use client"

import PartnerBrandedRoadmap from "@/components/lms/PartnerBrandedRoadmap"

export default function DrumDealerKhoraPage() {
  return (
    <PartnerBrandedRoadmap
      partner={{
        slug: "drumdealer",
        name: "Drum Dealer",
        shortLabel: "DRUM DEALER®",
        url: "https://drumdealer.cl",
        promoText: "15% dcto en baquetas 5A, parches Evans y accesorios en tienda.",
        accentBgClass: "bg-[#1b4d2e]",
        accentLightBgClass: "bg-[#1b4d2e]/10",
        accentBorderClass: "border-[#1b4d2e]/25",
      }}
    />
  )
}
