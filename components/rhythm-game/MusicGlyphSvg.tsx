"use client"

import React from "react"

export type MusicGlyphKind =
  | "whole"
  | "half"
  | "dotted_half"
  | "dotted_quarter"
  | "quarter"
  | "eighth"
  | "eighth_pair"
  | "sixteenth_quad"
  | "thirtysecond"
  | "rest_whole"
  | "rest_half"
  | "rest_quarter"
  | "rest_eighth"

interface MusicGlyphSvgProps {
  kind: MusicGlyphKind
  className?: string
  color?: string
}

/**
 * Figuras musicales reales en SVG vectorial (cero dependencia de fuentes Unicode).
 * Se ven nítidas e idénticas en iPhone, Android, Mac y Windows.
 */
export function MusicGlyphSvg({
  kind,
  className = "w-8 h-8",
  color = "currentColor",
}: MusicGlyphSvgProps) {
  switch (kind) {
    case "whole":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Redonda">
          <ellipse cx="24" cy="27" rx="11" ry="7.5" stroke={color} strokeWidth="3.2" />
          <ellipse cx="24" cy="27" rx="6" ry="5.2" stroke={color} strokeWidth="1.2" opacity="0.25" />
        </svg>
      )

    case "half":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Blanca">
          <ellipse
            cx="20"
            cy="33"
            rx="8.5"
            ry="6"
            transform="rotate(-18 20 33)"
            stroke={color}
            strokeWidth="3"
          />
          <line x1="27.5" y1="31" x2="27.5" y2="7" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      )

    case "dotted_half":
      return (
        <svg viewBox="0 0 56 48" className={className} fill="none" aria-label="Blanca con punto">
          <ellipse
            cx="20"
            cy="33"
            rx="8.5"
            ry="6"
            transform="rotate(-18 20 33)"
            stroke={color}
            strokeWidth="3"
          />
          <line x1="27.5" y1="31" x2="27.5" y2="7" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="38" cy="31" r="3.4" fill={color} />
        </svg>
      )

    case "dotted_quarter":
      return (
        <svg viewBox="0 0 56 48" className={className} fill="none" aria-label="Negra con punto">
          <ellipse cx="20" cy="33" rx="8.5" ry="6.2" transform="rotate(-18 20 33)" fill={color} />
          <line x1="27.5" y1="31" x2="27.5" y2="7" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
          <circle cx="38" cy="31" r="3.4" fill={color} />
        </svg>
      )

    case "eighth":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Corchea">
          <ellipse cx="18" cy="34" rx="8" ry="5.8" transform="rotate(-18 18 34)" fill={color} />
          <line x1="25" y1="32.5" x2="25" y2="7" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
          <path d="M25 8 C35 11, 37 19, 30 25" stroke={color} strokeWidth="3.2" fill="none" strokeLinecap="round" />
        </svg>
      )

    case "quarter":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Negra">
          <ellipse
            cx="20"
            cy="33"
            rx="8.5"
            ry="6.2"
            transform="rotate(-18 20 33)"
            fill={color}
          />
          <line x1="27.5" y1="31" x2="27.5" y2="7" stroke={color} strokeWidth="2.8" strokeLinecap="round" />
        </svg>
      )

    case "eighth_pair":
      return (
        <svg viewBox="0 0 56 48" className={className} fill="none" aria-label="Dos corcheas">
          <ellipse cx="15" cy="35" rx="6.8" ry="5" transform="rotate(-18 15 35)" fill={color} />
          <ellipse cx="37" cy="35" rx="6.8" ry="5" transform="rotate(-18 37 35)" fill={color} />
          <line x1="21" y1="33.5" x2="21" y2="10" stroke={color} strokeWidth="2.5" />
          <line x1="43" y1="33.5" x2="43" y2="10" stroke={color} strokeWidth="2.5" />
          <rect x="20" y="9" width="24.2" height="5" fill={color} />
        </svg>
      )

    case "sixteenth_quad":
      return (
        <svg viewBox="0 0 68 48" className={className} fill="none" aria-label="Cuatro semicorcheas">
          {[10, 25, 40, 55].map((cx) => (
            <g key={cx}>
              <ellipse cx={cx} cy="36" rx="5.2" ry="3.9" transform={`rotate(-18 ${cx} 36)`} fill={color} />
              <line x1={cx + 4.4} y1="35" x2={cx + 4.4} y2="10" stroke={color} strokeWidth="2.1" />
            </g>
          ))}
          <rect x="13.4" y="8.5" width="47" height="3.8" fill={color} />
          <rect x="13.4" y="15" width="47" height="3.8" fill={color} />
        </svg>
      )

    case "thirtysecond":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Fusa">
          <ellipse cx="17" cy="36" rx="7" ry="5.2" transform="rotate(-18 17 36)" fill={color} />
          <line x1="23" y1="34.5" x2="23" y2="6" stroke={color} strokeWidth="2.6" strokeLinecap="round" />
          <path d="M23 7 C33 10, 35 16, 29 21" stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M23 13 C33 16, 35 22, 29 27" stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" />
          <path d="M23 19 C33 22, 35 28, 29 33" stroke={color} strokeWidth="2.8" fill="none" strokeLinecap="round" />
        </svg>
      )

    case "rest_whole":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Silencio de redonda">
          <line x1="6" y1="19" x2="42" y2="19" stroke={color} strokeWidth="2" opacity="0.55" />
          <rect x="14" y="19" width="20" height="8.5" rx="1" fill={color} />
        </svg>
      )

    case "rest_half":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Silencio de blanca">
          <line x1="6" y1="29" x2="42" y2="29" stroke={color} strokeWidth="2" opacity="0.55" />
          <rect x="14" y="20.5" width="20" height="8.5" rx="1" fill={color} />
        </svg>
      )

    case "rest_eighth":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Silencio de corchea">
          <circle cx="20" cy="18" r="4" fill={color} />
          <path d="M22 20 Q28 21 30 15 L23 39" stroke={color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )

    case "rest_quarter":
      return (
        <svg viewBox="0 0 48 48" className={className} fill="none" aria-label="Silencio de negra">
          <path
            d="M21 8 L29 18 L20 26 L28 35 C23 35 19 37 20 41 C21 44 26 44 27 42"
            stroke={color}
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )
  }
}

/** Mapea un evento (nota/silencio + duración en pulsos) a su figura musical real en SVG */
export function resolveGlyphKind(type: "note" | "rest", duration: number): MusicGlyphKind {
  if (type === "rest") {
    if (duration >= 4) return "rest_whole"
    if (duration >= 2) return "rest_half"
    if (duration >= 1) return "rest_quarter"
    return "rest_eighth"
  }
  if (duration >= 4) return "whole"
  if (duration >= 3) return "dotted_half"
  if (duration >= 2) return "half"
  if (duration >= 1.5) return "dotted_quarter"
  if (duration >= 1) return "quarter"
  if (duration >= 0.5) return "eighth"
  if (duration >= 0.25) return "sixteenth_quad"
  return "thirtysecond"
}
