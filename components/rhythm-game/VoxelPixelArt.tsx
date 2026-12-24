"use client"

import React from "react"

/**
 * Renderizador de matrices Pixel-Art reales (shapeRendering="crispEdges")
 * Cada caracter en las filas de `grid` mapea a un color hexadecimal en `palette`.
 * '.' o ' ' es transparente.
 */
function PixelMatrix({
  grid,
  palette,
  className = "",
  pixelSize = 4,
}: {
  grid: string[]
  palette: Record<string, string>
  className?: string
  pixelSize?: number
}) {
  const h = grid.length
  const w = Math.max(...grid.map((r) => r.length))
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      width={w * pixelSize}
      height={h * pixelSize}
      shapeRendering="crispEdges"
      className={`select-none ${className}`}
      style={{ imageRendering: "pixelated" }}
      aria-hidden="true"
    >
      {grid.map((row, y) =>
        Array.from(row).map((ch, x) => {
          const fill = palette[ch]
          if (!fill) return null
          return <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill={fill} />
        })
      )}
    </svg>
  )
}

/** Corazón Pixel-Art estilo Minecraft / 8-bit */
export function PixelHeart({ filled, size = 22 }: { filled: boolean; size?: number }) {
  const grid = [
    ".KK..KK.",
    "KWRKKRWK",
    "KRRRRRRK",
    "KRRRRRRK",
    ".KRRRRK.",
    "..KRRK..",
    "...KK...",
  ]
  const palette = filled
    ? { K: "#18181b", R: "#ef4444", W: "#fecaca" }
    : { K: "#27272a", R: "#3f3f46", W: "#52525b" }
  return <PixelMatrix grid={grid} palette={palette} pixelSize={size / 8} />
}

/** Estrella Dorada Pixel-Art */
export function PixelStar({ filled, size = 22 }: { filled: boolean; size?: number }) {
  const grid = [
    "....KK....",
    "...KYYK...",
    "...KYYK...",
    "KKKYYYYKKK",
    "KWYYYYYYYK",
    ".KYYYYYYK.",
    "..KYYYYK..",
    ".KYYKKYYK.",
    ".KYK..KYK.",
    "..K....K..",
  ]
  const palette = filled
    ? { K: "#422006", Y: "#facc15", W: "#fef9c3" }
    : { K: "#27272a", Y: "#3f3f46", W: "#52525b" }
  return <PixelMatrix grid={grid} palette={palette} pixelSize={size / 10} />
}

/** Esmeralda / Gema Pixel-Art estilo Minecraft */
export function PixelEmerald({ size = 20 }: { size?: number }) {
  const grid = [
    "..KKKK..",
    ".KWGGGK.",
    "KWGGGGDK",
    "KGGGGGDK",
    "KGGGGDDK",
    ".KGGDDK.",
    "..KKKK..",
  ]
  return (
    <PixelMatrix
      grid={grid}
      palette={{ K: "#052e16", W: "#bbf7d0", G: "#22c55e", D: "#15803d" }}
      pixelSize={size / 8}
    />
  )
}

/** Retrato Pixel-Art 16x16 del Sensei Arnaldo (lentes negros, barba, camisa b&n, baqueta) */
export function SenseiArnaldoPixelAvatar({ size = 56 }: { size?: number }) {
  const grid = [
    "....HH..HH..H...",
    "...HHHHHHHHHHH..",
    "..HHHHHHHHHHHHH.",
    "..HSSSSSSSSSSSH.",
    "..HGGGGGSGGGGSH.",
    "..HGKWKGSGKWKGH.",
    "..HGGGGGSGGGGSH.",
    "..HSSSSSSSSSSSH.",
    "..HSBBBBBBBBBS..",
    "...HBBSSSSSBB...",
    "....BBBBBBBBB..Y",
    "..WWKWWKWWKWW.Y.",
    ".WKWWKKWWKKWWY..",
    ".WWKKWWKKWWKY...",
    ".KWWKWWKKWWKK...",
    ".KKKKKKKKKKKK...",
  ]
  const palette: Record<string, string> = {
    H: "#18181b", // pelo oscuro
    S: "#f3c69f", // piel
    G: "#09090b", // marco lentes
    W: "#fafafa", // blanco camisa / ojos
    K: "#171717", // pupila / patrón camisa
    B: "#27272a", // barba
    Y: "#facc15", // baqueta dorada
  }
  return <PixelMatrix grid={grid} palette={palette} pixelSize={size / 16} />
}

/**
 * Héroe Jugador Voxel (Estilo Steve / Baterista Minecraft con audífonos, baquetas equipables y caja Gretsch de bloques)
 */
export function VoxelHeroSprite({
  state = "idle",
  stickTier = "wood",
  scale = 4,
}: {
  state?: "idle" | "hit" | "hurt" | "fever"
  stickTier?: "wood" | "iron" | "diamond" | "netherite"
  scale?: number
}) {
  const stickColors: Record<string, string> = {
    wood: "#facc15",
    iron: "#e2e8f0",
    diamond: "#22d3ee",
    netherite: "#f43f5e",
  }
  const stickHex = stickColors[stickTier] || "#facc15"

  // 18x18 pixel sprite con tambor voxel a la derecha
  const gridIdle = [
    "...AAAAAA.........",
    "..AHHHHHHA........",
    ".AHHHHHHHHA.......",
    ".EFSSSSSSFE...YY..",
    ".EFKWSSWKFE..Y..Y.",
    ".EFSSSSSSFE.Y....Y",
    "..SSSSSSSS.Y......",
    "..PPPPPPPPY.......",
    ".SPPVVVVPPS.......",
    ".SPPVVVVPPS.KKKKKK",
    "..PPPPPPPP..KWWWWK",
    "..DDDDDDDD..KGGGGK",
    "..DDD..DDD..KOOOO.",
    "..KKK..KKK..KKKKKK",
  ]

  const gridHit = [
    "...AAAAAA.........",
    "..AHHHHHHA........",
    ".AHHHHHHHHA.......",
    ".EFSSSSSSFE.......",
    ".EFKWSSWKFE.......",
    ".EFSSSSSSFE.......",
    "..SSSSSSSS........",
    "..PPPPPPPP...W.W..",
    ".SPPVVVVPPSYYYYYY.",
    ".SPPVVVVPPS.KKKKKK",
    "..PPPPPPPP..KWWWWK",
    "..DDDDDDDD..KGGGGK",
    "..DDD..DDD..KOOOO.",
    "..KKK..KKK..KKKKKK",
  ]

  const palette: Record<string, string> = {
    A: state === "fever" ? "#facc15" : "#27272a", // arco audífonos
    E: "#f59e0b", // copa audífonos dorados
    F: "#78350f",
    H: "#18181b", // pelo
    S: state === "hurt" ? "#fca5a5" : "#f3c69f", // piel
    K: "#09090b", // bordes
    W: "#ffffff", // ojos / parche caja
    P: state === "hurt" ? "#ef4444" : "#7c3aed", // polerón morado Khora
    V: "#a78bfa", // detalle polerón
    D: "#1e3a8a", // jeans voxel
    Y: stickHex, // baquetas según nivel desbloqueado
    G: "#f8fafc", // casco blanco Gretsch
    O: "#d97706", // aros dorados Gretsch
  }

  return (
    <div
      className={`inline-block transition-transform duration-100 ${
        state === "hit"
          ? "translate-x-1 -translate-y-0.5"
          : state === "hurt"
            ? "-translate-x-1.5 opacity-85"
            : ""
      }`}
    >
      <PixelMatrix
        grid={state === "hit" ? gridHit : gridIdle}
        palette={palette}
        pixelSize={scale}
      />
    </div>
  )
}

export type VoxelEnemyKind =
  | "slime"
  | "golem"
  | "drowned"
  | "guardian"
  | "magma"
  | "blaze"
  | "enderman"
  | "dragon"

/** Enemigos y Jefes Voxel Pixel-Art (1 por bioma + jefes gigantes) */
export function VoxelEnemySprite({
  kind,
  hurt = false,
  scale = 4.5,
}: {
  kind: VoxelEnemyKind
  hurt?: boolean
  scale?: number
}) {
  if (kind === "slime" || kind === "magma") {
    const isLava = kind === "magma"
    const grid = [
      "..KKKKKKKKKK..",
      ".KLLLLLLLLLLK.",
      "KLGGGGGGGGGGGK",
      "KLGKKGGGGKKGGK",
      "KLGKKGGGGKKGGK",
      "KLGGGGGGGGGGGK",
      "KLGGGKKKKGGGGK",
      "KDDDDDDDDDDDDK",
      ".KKKKKKKKKKKK.",
    ]
    const palette = hurt
      ? { K: "#7f1d1d", L: "#fecaca", G: "#ef4444", D: "#b91c1c" }
      : isLava
        ? { K: "#1c1917", L: "#fb923c", G: "#44403c", D: "#ea580c" }
        : { K: "#052e16", L: "#86efac", G: "#22c55e", D: "#15803d" }
    return <PixelMatrix grid={grid} palette={palette} pixelSize={scale} />
  }

  if (kind === "golem") {
    // Jefe Mundo 1: Golem de Redstone
    const grid = [
      "....KKKKKKKK....",
      "...KIIIIIIIIK...",
      "...KIRRKKRRIK...",
      "...KIIIIIIIIK...",
      ".KKKKKKKKKKKKKK.",
      "KIIIIMMMMMIIIIK",
      "KIIIIRRRRRRIIIIK",
      "KIIIIRWRWRRIIIIK",
      "KIIIIRRRRRRIIIIK",
      "KII.KIIIIIIK.IIK",
      "KK..KII..IIK..KK",
      "....KKK..KKK....",
    ]
    const palette = hurt
      ? { K: "#450a0a", I: "#fca5a5", M: "#ef4444", R: "#ffffff", W: "#fef08a" }
      : {
          K: "#18181b",
          I: "#cbd5e1",
          M: "#22c55e", // musgo voxel
          R: "#ef4444", // núcleo redstone
          W: "#fef08a",
        }
    return <PixelMatrix grid={grid} palette={palette} pixelSize={scale} />
  }

  if (kind === "guardian" || kind === "drowned") {
    // Mundo 2: Guardián Abisal de Prismarina
    const grid = [
      "..OO...KK...OO..",
      "...OOKKKKKKOO...",
      "..KCCCCCCCCCCK..",
      ".KCCWWWWWWWWCCK.",
      "KCCWWWRRRRWWWCCK",
      "KCCWWWRKKRWWWCCK",
      ".KCCWWWWWWWWCCK.",
      "..KCCCCCCCCCCK..",
      "..OO.KCCCCK.OO..",
      ".OO...KKKK...OO.",
    ]
    const palette = hurt
      ? { K: "#450a0a", C: "#fca5a5", O: "#ef4444", W: "#ffffff", R: "#ef4444" }
      : {
          K: "#083344",
          C: "#14b8a6",
          O: "#f97316", // espinas coral naranja
          W: "#ecfeff",
          R: "#7c3aed", // ojo láser
        }
    return <PixelMatrix grid={grid} palette={palette} pixelSize={scale} />
  }

  if (kind === "blaze") {
    // Jefe Mundo 3: Rey Blaze Volcánico
    const grid = [
      "Y..KKKKKKKK..Y",
      "Y.KOOOOOOOOOKY",
      "..KOYYYYYYYOK.",
      "Y.KOYKWKYKWKOK",
      "Y.KOYYYYYYYOKY",
      "..KOOOOOOOOOK.",
      "Y...KKKKKK...Y",
      "Y.YY..YY..YY.Y",
      "..YY..YY..YY..",
    ]
    const palette = hurt
      ? { K: "#450a0a", O: "#fca5a5", Y: "#ffffff", W: "#ef4444" }
      : { K: "#431407", O: "#ea580c", Y: "#facc15", W: "#ffffff" }
    return <PixelMatrix grid={grid} palette={palette} pixelSize={scale} />
  }

  // Mundo 4: Enderman / Dragón Ender del Groove
  const grid = [
    ".PP..........PP.",
    "..PP.KKKKKK.PP..",
    "...KKKKKKKKKK...",
    "..KKKKKKKKKKKK..",
    ".KKKKMMMMMMKKKK.",
    ".KKKMWWKKWWMKKK.",
    ".KKKKKKKKKKKKKK.",
    "..KKKPPPPPPKKK..",
    "...KKKKKKKKKK...",
    "....KK....KK....",
  ]
  const palette = hurt
    ? { K: "#450a0a", P: "#fca5a5", M: "#ffffff", W: "#fef08a" }
    : { K: "#09090b", P: "#a855f7", M: "#d946ef", W: "#fae8ff" }
  return <PixelMatrix grid={grid} palette={palette} pixelSize={scale} />
}

/**
 * Bloque Voxel de Nota Musical o Bloque TNT de Silencio (para el carril de juego estilo Minecraft)
 */
export function VoxelTrackBlock({
  variant,
  symbol,
  subLabel,
}: {
  variant: "snare" | "kick" | "tnt_rest" | "decoy"
  symbol: string
  subLabel?: string
}) {
  const styles = {
    snare:
      "bg-[#854d0e] border-2 border-black shadow-[inset_2px_2px_0_#ca8a04,inset_-2px_-2px_0_#422006] text-amber-200",
    kick:
      "bg-[#0369a1] border-2 border-black shadow-[inset_2px_2px_0_#38bdf8,inset_-2px_-2px_0_#082f49] text-sky-100",
    tnt_rest:
      "bg-[#dc2626] border-2 border-black shadow-[inset_2px_2px_0_#f87171,inset_-2px_-2px_0_#7f1d1d] text-white",
    decoy:
      "bg-[#3f3f46] border-2 border-black shadow-[inset_2px_2px_0_#71717a,inset_-2px_-2px_0_#18181b] text-zinc-300",
  }

  return (
    <div
      className={`w-12 h-12 flex flex-col items-center justify-center font-mono select-none ${styles[variant]}`}
    >
      {variant === "tnt_rest" ? (
        <>
          <span className="px-1 bg-white text-black text-[9px] font-black leading-tight tracking-tighter">
            TNT
          </span>
          <span className="text-[10px] font-black leading-none mt-0.5">𝄽 NO</span>
        </>
      ) : (
        <>
          <span className="text-base font-black leading-none">{symbol}</span>
          {subLabel && (
            <span className="text-[10px] font-black leading-none mt-0.5 opacity-95">
              {subLabel}
            </span>
          )}
        </>
      )}
    </div>
  )
}
