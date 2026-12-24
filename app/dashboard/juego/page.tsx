"use client"

import React, { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useAuth } from "@/lib/context/AuthContext"
import {
  AVAILABLE_KITS,
  RHYTHM_WORLDS,
  STICK_TIERS,
  TROPHIES,
  getDefaultProgress,
  getPlayerRank,
  getTotalStars,
  isStageUnlocked,
  loadPlayerProgress,
  playArcadeSfx,
  savePlayerProgress,
  type GameMode,
  type PlayerProgress,
  type StageDefinition,
  type TrophyDefinition,
} from "@/lib/rhythmGameData"
import {
  RhythmTapStage,
  type TapStageResult,
} from "@/components/rhythm-game/RhythmTapStage"
import { VoxelEchoDuelStage } from "@/components/rhythm-game/VoxelEchoDuelStage"
import {
  PixelEmerald,
  PixelStar,
  SenseiArnaldoPixelAvatar,
  VoxelEnemySprite,
  VoxelHeroSprite,
} from "@/components/rhythm-game/VoxelPixelArt"
import { toast } from "sonner"

const MAX_STARS_TOTAL = RHYTHM_WORLDS.reduce(
  (acc, w) => acc + w.stages.length * 3,
  0
)

function getModeLabel(stage: StageDefinition) {
  if (stage.mode === "ECHO_DUEL") return "🦜 Duelo Eco"
  const lanes = stage.actionConfig?.threePads
    ? "3 Carriles"
    : stage.actionConfig?.twoPads
      ? "2 Carriles"
      : "1 Carril"
  if (stage.isBoss) return `👑 Jefe · ${lanes}`
  return `🎸 Guitar Hero · ${lanes}`
}

interface StageOutcome {
  passed: boolean
  starsEarned: 0 | 1 | 2 | 3
  accuracyPct: number
  score: number
  maxCombo: number
  coinsAwarded: number
  xpAwarded: number
  newTrophies: TrophyDefinition[]
}

export default function RhythmQuestPage() {
  const { profile } = useAuth()
  const userId = profile?.id

  const [progress, setProgress] = useState<PlayerProgress>(getDefaultProgress)
  const [selectedWorldId, setSelectedWorldId] = useState<number>(1)
  const [selectedStageId, setSelectedStageId] = useState<string>("1-1")
  const [playingStage, setPlayingStage] = useState<StageDefinition | null>(null)

  const [outcome, setOutcome] = useState<StageOutcome | null>(null)
  const [showInventory, setShowInventory] = useState(false)
  const [showCalibration, setShowCalibration] = useState(false)

  useEffect(() => {
    const loaded = loadPlayerProgress(userId)
    const today = new Date().toISOString().slice(0, 10)
    if (loaded.lastPlayedDate && loaded.lastPlayedDate !== today) {
      const prev = new Date(loaded.lastPlayedDate + "T00:00:00")
      const curr = new Date(today + "T00:00:00")
      const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000)
      if (diffDays === 1) loaded.streakDays = (loaded.streakDays || 1) + 1
      else if (diffDays > 1) loaded.streakDays = 1
    }
    setProgress(loaded)

    // Posicionar automáticamente al jugador en su próxima etapa disponible
    for (const w of RHYTHM_WORLDS) {
      for (const st of w.stages) {
        if (isStageUnlocked(st, loaded) && !(loaded.stageStars[st.id] >= 1)) {
          setSelectedWorldId(w.id)
          setSelectedStageId(st.id)
          return
        }
      }
    }
  }, [userId])

  const totalStars = useMemo(() => getTotalStars(progress), [progress])
  const rank = useMemo(() => getPlayerRank(progress.xp), [progress.xp])

  const currentWorld = useMemo(
    () =>
      RHYTHM_WORLDS.find((w) => w.id === selectedWorldId) || RHYTHM_WORLDS[0],
    [selectedWorldId]
  )

  const selectedStage = useMemo(
    () =>
      currentWorld.stages.find((s) => s.id === selectedStageId) ||
      currentWorld.stages[0],
    [currentWorld, selectedStageId]
  )

  const selectedKit = useMemo(
    () =>
      AVAILABLE_KITS.find((k) => k.id === progress.selectedKitId) ||
      AVAILABLE_KITS[0],
    [progress.selectedKitId]
  )

  function persistProgress(updater: (prev: PlayerProgress) => PlayerProgress) {
    setProgress((prev) => {
      const next = updater(prev)
      savePlayerProgress(next, userId)
      return next
    })
  }

  function handleSelectWorldTab(worldId: number) {
    const w = RHYTHM_WORLDS.find((x) => x.id === worldId)
    if (!w) return
    playArcadeSfx("step")
    setSelectedWorldId(worldId)
    setSelectedStageId(w.stages[0].id)
  }

  function handleMapNodeClick(stage: StageDefinition) {
    const unlocked = isStageUnlocked(stage, progress)
    if (!unlocked) {
      playArcadeSfx("wrong")
      toast.info("Completa la etapa anterior para cruzar este camino.")
      return
    }
    if (selectedStageId === stage.id) {
      // Segundo clic sobre la plataforma donde ya está parado el héroe -> entra directo
      setOutcome(null)
      setPlayingStage(stage)
      return
    }
    playArcadeSfx("step")
    setSelectedStageId(stage.id)
  }

  function handleStageFinish(res: TapStageResult) {
    if (!playingStage) return
    const stage = playingStage

    if (!res.passed) {
      setOutcome({
        passed: false,
        starsEarned: 0,
        accuracyPct: res.accuracyPct,
        score: res.score,
        maxCombo: res.maxCombo,
        coinsAwarded: 0,
        xpAwarded: 15,
        newTrophies: [],
      })
      persistProgress((prev) => ({
        ...prev,
        xp: prev.xp + 15,
        lastPlayedDate: new Date().toISOString().slice(0, 10),
      }))
      return
    }

    const prevStars = progress.stageStars[stage.id] || 0
    const isFirstClear = prevStars === 0
    const factor =
      res.starsEarned === 3 ? 1.25 : res.starsEarned === 2 ? 1 : 0.8
    const coinsAwarded = isFirstClear
      ? Math.round(stage.rewardCoins * factor)
      : Math.round(stage.rewardCoins * 0.25)
    const xpAwarded = isFirstClear
      ? Math.round(stage.rewardXp * factor)
      : Math.round(stage.rewardXp * 0.35)

    const unlockedTrophies: TrophyDefinition[] = []
    const nextTrophyIds = new Set(progress.trophies)
    let autoEquipStick: PlayerProgress["selectedStickTier"] | null = null

    if (stage.unlocksTrophyId && !nextTrophyIds.has(stage.unlocksTrophyId)) {
      nextTrophyIds.add(stage.unlocksTrophyId)
      const def = TROPHIES.find((t) => t.id === stage.unlocksTrophyId)
      if (def) {
        unlockedTrophies.push(def)
        if (def.stickTierUnlock) autoEquipStick = def.stickTierUnlock
      }
    }

    if (res.starsEarned === 3 && !nextTrophyIds.has("trophy-perfect-star")) {
      nextTrophyIds.add("trophy-perfect-star")
      const def = TROPHIES.find((t) => t.id === "trophy-perfect-star")
      if (def) unlockedTrophies.push(def)
    }

    const today = new Date().toISOString().slice(0, 10)
    persistProgress((prev) => ({
      ...prev,
      xp: prev.xp + xpAwarded,
      coins: prev.coins + coinsAwarded,
      lastPlayedDate: today,
      selectedStickTier: autoEquipStick || prev.selectedStickTier,
      stageStars: {
        ...prev.stageStars,
        [stage.id]: Math.max(prev.stageStars[stage.id] || 0, res.starsEarned),
      },
      stageBestScore: {
        ...prev.stageBestScore,
        [stage.id]: Math.max(prev.stageBestScore[stage.id] || 0, res.score),
      },
      trophies: Array.from(nextTrophyIds),
    }))

    window.setTimeout(() => playArcadeSfx("coin"), 380)

    setOutcome({
      passed: true,
      starsEarned: res.starsEarned,
      accuracyPct: res.accuracyPct,
      score: res.score,
      maxCombo: res.maxCombo,
      coinsAwarded,
      xpAwarded,
      newTrophies: unlockedTrophies,
    })
  }

  function getNextStageAfter(stage: StageDefinition): StageDefinition | null {
    const all = RHYTHM_WORLDS.flatMap((w) => w.stages)
    const idx = all.findIndex((s) => s.id === stage.id)
    return idx >= 0 && idx + 1 < all.length ? all[idx + 1] : null
  }

  // ==========================================================================
  // PANTALLA DE COMBATE / MINA / DUELO DE ECO EN VIVO
  // ==========================================================================
  if (playingStage) {
    const stageWorld =
      RHYTHM_WORLDS.find((w) => w.id === playingStage.worldId) ||
      RHYTHM_WORLDS[0]
    const nextCandidate = getNextStageAfter(playingStage)

    return (
      <div className="max-w-3xl mx-auto px-3 sm:px-6 pt-3 pb-28 space-y-4 font-mono">
        {/* Barra superior retro estilo Minecraft */}
        <div className="bg-[#27272a] border-4 border-black shadow-[inset_2px_2px_0_#52525b,inset_-2px_-2px_0_#09090b] px-3.5 py-2.5 text-white flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setPlayingStage(null)
              setOutcome(null)
            }}
            className="px-3 py-1.5 bg-[#3f3f46] hover:bg-[#52525b] border-2 border-black text-xs font-black uppercase cursor-pointer"
          >
            ◀ Mapa
          </button>

          <div className="text-right min-w-0">
            <div className="text-[10px] font-black uppercase text-amber-300">
              {stageWorld.shortName} · Etapa {playingStage.code}
            </div>
            <h1 className="text-xs sm:text-sm font-black truncate">
              {playingStage.title}
            </h1>
          </div>
        </div>

        {/* COFRE DE VICTORIA / FIN DE PARTIDA */}
        {outcome ? (
          <div className="bg-[#18181b] border-4 border-black shadow-[inset_3px_3px_0_#3f3f46,inset_-3px_-3px_0_#09090b,0_6px_0_#000] p-6 text-white text-center space-y-5">
            <div className="flex items-center justify-center gap-3">
              {[1, 2, 3].map((n) => (
                <PixelStar
                  key={n}
                  filled={outcome.starsEarned >= n}
                  size={44}
                />
              ))}
            </div>

            <div className="space-y-1">
              <h2 className="text-xl sm:text-2xl font-black uppercase text-amber-300">
                {outcome.passed
                  ? outcome.starsEarned === 3
                    ? "¡VICTORIA LEGENDARIA!"
                    : "¡ETAPA CONQUISTADA!"
                  : "¡CAÍSTE EN COMBATE!"}
              </h2>
              <p className="text-xs text-zinc-300">
                {outcome.passed
                  ? `Precisión: ${outcome.accuracyPct}% · Puntaje: ${outcome.score} · Combo máx: x${outcome.maxCombo}`
                  : "Respira con la cuenta 1-2-3-4 y vuelve a la carga."}
              </p>
            </div>

            {/* Botín ganado */}
            <div className="grid grid-cols-2 gap-3 max-w-sm mx-auto">
              <div className="bg-[#27272a] border-2 border-black p-3">
                <div className="text-[10px] font-black text-emerald-400 uppercase">
                  Esmeraldas
                </div>
                <div className="text-lg font-black flex items-center justify-center gap-1.5 mt-0.5">
                  <PixelEmerald size={18} />
                  <span>+{outcome.coinsAwarded}</span>
                </div>
              </div>
              <div className="bg-[#27272a] border-2 border-black p-3">
                <div className="text-[10px] font-black text-lime-400 uppercase">
                  Orbes XP
                </div>
                <div className="text-lg font-black text-lime-300 mt-0.5">
                  +{outcome.xpAwarded} XP
                </div>
              </div>
            </div>

            {/* Nuevo Botín / Baquetas Desbloqueadas */}
            {outcome.newTrophies.length > 0 && (
              <div className="bg-[#422006] border-4 border-amber-400 p-4 max-w-md mx-auto text-left flex items-center gap-3.5">
                <VoxelHeroSprite
                  state="fever"
                  stickTier={progress.selectedStickTier}
                  scale={3}
                />
                <div className="min-w-0 space-y-0.5">
                  <span className="text-[10px] font-black uppercase text-amber-300">
                    ¡COFRE DE JEFE ABIERTO!
                  </span>
                  <p className="text-sm font-black text-white">
                    {outcome.newTrophies[0].title}
                  </p>
                  <p className="text-xs text-amber-100">
                    {outcome.newTrophies[0].description}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setOutcome(null)}
                className="w-full sm:w-auto min-h-12 px-5 py-2.5 bg-[#3f3f46] hover:bg-[#52525b] border-2 border-black text-xs font-black uppercase cursor-pointer"
              >
                ↻ Jugar de nuevo
              </button>

              {outcome.passed &&
              nextCandidate &&
              isStageUnlocked(nextCandidate, progress) ? (
                <button
                  type="button"
                  onClick={() => {
                    setOutcome(null)
                    setSelectedWorldId(nextCandidate.worldId)
                    setSelectedStageId(nextCandidate.id)
                    setPlayingStage(nextCandidate)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-2.5 bg-[#22c55e] hover:bg-[#16a34a] text-black border-2 border-black shadow-[inset_2px_2px_0_#86efac] text-xs font-black uppercase cursor-pointer"
                >
                  Siguiente Etapa ({nextCandidate.code}) ▶
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setPlayingStage(null)
                    setOutcome(null)
                  }}
                  className="w-full sm:w-auto min-h-12 px-6 py-2.5 bg-amber-400 hover:bg-amber-300 text-black border-2 border-black text-xs font-black uppercase cursor-pointer"
                >
                  Volver al Mapa
                </button>
              )}
            </div>
          </div>
        ) : playingStage.mode === "ECHO_DUEL" && playingStage.echoConfig ? (
          <VoxelEchoDuelStage
            arenaImage={stageWorld.arenaImage}
            config={playingStage.echoConfig}
            rightPiece={selectedKit.rightPiece}
            stickTier={progress.selectedStickTier}
            latencyOffsetMs={progress.latencyOffsetMs}
            onFinish={handleStageFinish}
          />
        ) : playingStage.actionConfig ? (
          <RhythmTapStage
            mode={playingStage.mode}
            isBoss={playingStage.isBoss}
            arenaImage={stageWorld.arenaImage}
            config={playingStage.actionConfig}
            rightPiece={selectedKit.rightPiece}
            leftPiece={selectedKit.leftPiece}
            stickTier={progress.selectedStickTier}
            latencyOffsetMs={progress.latencyOffsetMs}
            onFinish={handleStageFinish}
          />
        ) : null}
      </div>
    )
  }

  // ==========================================================================
  // OVERWORLD MAP VOXEL ESTILO MINECRAFT DUNGEONS / 8-BIT
  // ==========================================================================
  const worldUnlocked = totalStars >= currentWorld.requiredStars
  const stageUnlocked = isStageUnlocked(selectedStage, progress)

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 pt-3 sm:pt-5 pb-28 space-y-4 font-mono">
      {/* Barra superior: Switch Drum Studio <-> KhoraCraft + Inventario + Audio */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="inline-flex items-center bg-[#18181b] border-2 border-black p-1 text-xs font-black">
          <Link
            href="/dashboard/practica"
            className="px-3 py-1.5 text-zinc-400 hover:text-white transition-colors"
          >
            🎛️ Drum Studio
          </Link>
          <span className="px-3 py-1.5 bg-[#22c55e] text-black border border-black">
            ⛏️ KhoraCraft Rítmico
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowInventory(true)}
            className="min-h-10 px-3.5 py-1.5 bg-[#854d0e] hover:bg-[#a16207] text-amber-100 border-2 border-black shadow-[inset_2px_2px_0_#ca8a04] text-xs font-black uppercase cursor-pointer"
          >
            🎒 Inventario ({progress.trophies.length}/{TROPHIES.length})
          </button>
          <button
            type="button"
            onClick={() => setShowCalibration(true)}
            aria-label="Calibrar audio Bluetooth"
            className="min-h-10 px-3 py-1.5 bg-[#27272a] hover:bg-[#3f3f46] text-zinc-200 border-2 border-black text-xs font-black uppercase cursor-pointer"
          >
            ⚙️ Audio
          </button>
        </div>
      </div>

      {/* HOTBAR HUD ESTILO MINECRAFT (Nivel + Barra XP Verde + Estrellas + Esmeraldas + Racha) */}
      <section className="bg-[#18181b] border-4 border-black shadow-[inset_3px_3px_0_#3f3f46,inset_-3px_-3px_0_#09090b,0_5px_0_#000] p-4 text-white space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="bg-[#27272a] border-2 border-black p-1.5 flex-shrink-0">
              <VoxelHeroSprite
                state="idle"
                stickTier={progress.selectedStickTier}
                scale={2.6}
              />
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 bg-lime-400 text-black border border-black text-[11px] font-black">
                  LV.{rank.level}
                </span>
                <span className="text-sm sm:text-base font-black uppercase tracking-tight truncate">
                  {rank.title}
                </span>
              </div>
              {/* Barra XP Verde Encantada estilo Minecraft */}
              <div className="w-52 sm:w-64 h-3 bg-black border-2 border-zinc-600 p-0.5">
                <div
                  className="h-full bg-lime-400 transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((rank.currentLevelXp / rank.nextLevelXp) * 100)
                    )}%`,
                  }}
                />
              </div>
              <div className="text-[10px] text-zinc-400 font-bold">
                XP {rank.currentLevelXp}/{rank.nextLevelXp} · Equipo:{" "}
                {
                  STICK_TIERS.find((s) => s.id === progress.selectedStickTier)
                    ?.label
                }
              </div>
            </div>
          </div>

          {/* Slots de Hotbar (Estrellas, Esmeraldas, Racha) */}
          <div className="grid grid-cols-3 gap-2">
            <div className="bg-[#27272a] border-2 border-black shadow-[inset_2px_2px_0_#52525b] px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-amber-300">
                <PixelStar filled size={16} />
                <span>
                  {totalStars}/{MAX_STARS_TOTAL}
                </span>
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Estrellas
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-black shadow-[inset_2px_2px_0_#52525b] px-3 py-2 text-center">
              <div className="flex items-center justify-center gap-1 text-sm sm:text-base font-black text-emerald-400">
                <PixelEmerald size={16} />
                <span>{progress.coins}</span>
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Esmeraldas
              </div>
            </div>

            <div className="bg-[#27272a] border-2 border-black shadow-[inset_2px_2px_0_#52525b] px-3 py-2 text-center">
              <div className="text-sm sm:text-base font-black text-orange-400">
                🔥 {progress.streakDays}D
              </div>
              <div className="text-[10px] text-zinc-400 uppercase font-bold">
                Racha
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SELECTOR DE LOS 4 MUNDOS VOXEL (Biomas) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {RHYTHM_WORLDS.map((w) => {
          const unlocked = totalStars >= w.requiredStars
          const active = w.id === currentWorld.id
          const wStars = w.stages.reduce(
            (acc, s) => acc + (progress.stageStars[s.id] || 0),
            0
          )
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => handleSelectWorldTab(w.id)}
              className={`min-h-12 px-3 py-2 border-4 border-black text-left transition-transform cursor-pointer ${
                active
                  ? "bg-amber-400 text-black -translate-y-0.5 shadow-[inset_2px_2px_0_#fef08a,0_4px_0_#000]"
                  : unlocked
                    ? "bg-[#27272a] hover:bg-[#3f3f46] text-white shadow-[inset_2px_2px_0_#52525b]"
                    : "bg-[#18181b] text-zinc-500"
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-xs font-black uppercase">
                <span className="truncate">{w.shortName}</span>
                <span>{unlocked ? `${wStars}/12⭐` : `🔒${w.requiredStars}⭐`}</span>
              </div>
            </button>
          )
        })}
      </div>

      {/* MAPA VOXEL ISOMÉTRICO INTERACTIVO 16:9 CON PERSONAJE CAMINANDO */}
      <section className="bg-[#18181b] border-4 border-black shadow-[0_7px_0_#000] overflow-hidden">
        {/* Título del Mundo */}
        <div className="px-4 py-2.5 bg-[#09090b] border-b-4 border-black flex flex-wrap items-center justify-between gap-2 text-white">
          <div>
            <h2 className="text-sm sm:text-base font-black uppercase tracking-wide text-amber-300">
              {currentWorld.name}
            </h2>
            <p className="text-xs text-zinc-400">{currentWorld.subtitle}</p>
          </div>
          {!worldUnlocked && (
            <span className="px-2.5 py-1 bg-rose-950 border-2 border-rose-500 text-rose-200 text-xs font-black">
              🔒 Consigue {currentWorld.requiredStars} ⭐ para desbloquear este mundo
            </span>
          )}
        </div>

        {/* Lienzo 16:9 del Mapa Voxel con Nodos de Piedra, Jefe en el Castillo y Héroe Animado */}
        <div
          className="relative w-full aspect-[16/10] sm:aspect-video bg-zinc-950 overflow-hidden select-none"
          style={{
            backgroundImage: `url(${currentWorld.mapImage})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            imageRendering: "pixelated",
          }}
        >
          {!worldUnlocked && (
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[1px] z-10 pointer-events-none" />
          )}

          {/* Nodos de Etapa colocados exactamente sobre las 4 plataformas del mapa voxel */}
          {currentWorld.stages.map((st) => {
            const unlocked = isStageUnlocked(st, progress)
            const stars = progress.stageStars[st.id] || 0
            const isSelected = selectedStage.id === st.id

            return (
              <button
                key={st.id}
                type="button"
                onClick={() => handleMapNodeClick(st)}
                style={{
                  left: `${st.mapPos.xPct}%`,
                  top: `${st.mapPos.yPct}%`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 z-20 flex flex-col items-center group cursor-pointer transition-transform ${
                  isSelected ? "scale-110 z-30" : "hover:scale-105"
                }`}
              >
                {/* Jefe Pixel custodiando la entrada de la fortaleza en la etapa X-4 */}
                {st.isBoss && (
                  <div className="mb-1 pointer-events-none animate-bounce">
                    <VoxelEnemySprite kind={currentWorld.bossKind} scale={2.5} />
                  </div>
                )}

                {/* Placa de bloque estilo Minecraft */}
                <div
                  className={`min-w-[54px] min-h-[44px] px-2.5 py-1 border-3 border-black flex flex-col items-center justify-center font-black shadow-[0_4px_0_#000] ${
                    !unlocked
                      ? "bg-zinc-800/95 text-zinc-400"
                      : st.isBoss
                        ? "bg-rose-600 text-white shadow-[inset_2px_2px_0_#fda4af,0_4px_0_#000]"
                        : isSelected
                          ? "bg-amber-400 text-black shadow-[inset_2px_2px_0_#fef9c3,0_4px_0_#000]"
                          : stars > 0
                            ? "bg-emerald-600 text-white shadow-[inset_2px_2px_0_#86efac,0_4px_0_#000]"
                            : "bg-violet-600 text-white"
                  }`}
                >
                  <span className="text-xs leading-none">
                    {!unlocked ? "🔒" : st.isBoss ? `👑 ${st.code}` : st.code}
                  </span>
                  <div className="flex items-center gap-0.5 mt-1">
                    {[1, 2, 3].map((n) => (
                      <span
                        key={n}
                        className={`text-[10px] leading-none ${
                          stars >= n ? "text-yellow-300" : "text-black/40"
                        }`}
                      >
                        ★
                      </span>
                    ))}
                  </div>
                </div>
              </button>
            )
          })}

          {/* AVATAR DEL HÉROE VOXEL CAMINANDO FÍSICAMENTE ENTRE PLATAFORMAS */}
          {worldUnlocked && (
            <div
              className="absolute z-30 pointer-events-none transition-all duration-500 ease-out"
              style={{
                left: `${selectedStage.mapPos.xPct}%`,
                top: `${Math.max(14, selectedStage.mapPos.yPct - 13)}%`,
                transform: "translate(-50%, -50%)",
              }}
            >
              <div className="animate-bounce">
                <VoxelHeroSprite
                  state="idle"
                  stickTier={progress.selectedStickTier}
                  scale={3.1}
                />
              </div>
            </div>
          )}
        </div>

        {/* PANEL INFERIOR DE MISIÓN SELECCIONADA + BOTÓN "¡JUGAR ETAPA!" */}
        <div className="p-4 bg-[#27272a] border-t-4 border-black text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="bg-[#18181b] border-2 border-amber-400 p-1 flex-shrink-0 hidden sm:block">
              <SenseiArnaldoPixelAvatar size={46} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 bg-black border border-zinc-600 text-[11px] font-black text-amber-300 uppercase">
                  Etapa {selectedStage.code}
                </span>
                <span className="px-2 py-0.5 bg-violet-950 border border-violet-500 text-[11px] font-black text-violet-200 uppercase">
                  {getModeLabel(selectedStage)}
                </span>
                <span className="text-[11px] font-black text-emerald-400">
                  +{selectedStage.rewardCoins} 💎
                </span>
              </div>
              <h3 className="text-base font-black text-white">
                {selectedStage.title}
              </h3>
              <p className="text-xs text-zinc-300 text-pretty">
                {selectedStage.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={!stageUnlocked}
            onClick={() => {
              if (!stageUnlocked) return
              setOutcome(null)
              setPlayingStage(selectedStage)
            }}
            className={`w-full sm:w-auto min-h-14 px-6 py-3 border-4 border-black font-black text-sm uppercase whitespace-nowrap transition-transform ${
              stageUnlocked
                ? "bg-[#22c55e] hover:bg-[#16a34a] active:translate-y-0.5 text-black shadow-[inset_3px_3px_0_#86efac,inset_-3px_-3px_0_#14532d,0_4px_0_#000] cursor-pointer"
                : "bg-zinc-800 text-zinc-500 cursor-not-allowed"
            }`}
          >
            {stageUnlocked ? "▶ ¡Entrar a Jugar!" : "🔒 Bloqueada"}
          </button>
        </div>
      </section>

      {/* MODAL INVENTARIO MINECRAFT: BAQUETAS VOXEL, KITS GRETSCH Y TROFEOS */}
      {showInventory && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowInventory(false)}
        >
          <div
            className="w-full max-w-xl bg-[#27272a] border-4 border-black shadow-[0_10px_0_#000] text-white max-h-[86vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-[#18181b] border-b-4 border-black flex items-center justify-between">
              <h2 className="text-sm sm:text-base font-black uppercase text-amber-300">
                🎒 Cofre de Inventario y Premios
              </h2>
              <button
                type="button"
                onClick={() => setShowInventory(false)}
                aria-label="Cerrar inventario"
                className="px-2.5 py-1 bg-rose-600 border-2 border-black text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-6">
              {/* Baquetas equipables que cambian el sprite del jugador */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  1. Baquetas de tu Personaje
                </h3>
                <div className="grid grid-cols-2 gap-2.5">
                  {STICK_TIERS.map((st) => {
                    const unlocked =
                      !st.requiredTrophy ||
                      progress.trophies.includes(st.requiredTrophy)
                    const active = progress.selectedStickTier === st.id
                    return (
                      <button
                        key={st.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return
                          persistProgress((prev) => ({
                            ...prev,
                            selectedStickTier: st.id,
                          }))
                          playArcadeSfx("coin")
                          toast.success(`Equipado: ${st.label}`)
                        }}
                        className={`p-3 border-2 border-black text-left flex items-center justify-between gap-2 ${
                          !unlocked
                            ? "bg-zinc-900 text-zinc-600 cursor-not-allowed"
                            : active
                              ? "bg-amber-400 text-black cursor-pointer"
                              : "bg-[#18181b] hover:bg-zinc-800 text-white cursor-pointer"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-black">{st.label}</div>
                          <div className="text-[10px] opacity-80">
                            {!unlocked
                              ? "🔒 Derrota al Jefe"
                              : active
                                ? "Equipado"
                                : "Equipar"}
                          </div>
                        </div>
                        <span
                          className="w-4 h-4 border border-black inline-block flex-shrink-0"
                          style={{ backgroundColor: st.colorHex }}
                        />
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Kits de Batería Real Gretsch */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  2. Sonidos de Batería Gretsch
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {AVAILABLE_KITS.map((kit) => {
                    const unlocked =
                      !kit.requiredTrophy ||
                      progress.trophies.includes(kit.requiredTrophy)
                    const active = selectedKit.id === kit.id
                    return (
                      <button
                        key={kit.id}
                        type="button"
                        disabled={!unlocked}
                        onClick={() => {
                          if (!unlocked) return
                          persistProgress((prev) => ({
                            ...prev,
                            selectedKitId: kit.id,
                          }))
                          playArcadeSfx("coin")
                          toast.success(`Sonido activo: ${kit.label}`)
                        }}
                        className={`p-3 border-2 border-black text-left ${
                          !unlocked
                            ? "bg-zinc-900 text-zinc-600 cursor-not-allowed"
                            : active
                              ? "bg-emerald-400 text-black cursor-pointer"
                              : "bg-[#18181b] hover:bg-zinc-800 text-white cursor-pointer"
                        }`}
                      >
                        <div className="text-xs font-black">{kit.label}</div>
                        <div className="text-[10px] opacity-80">
                          {!unlocked
                            ? "🔒 Recompensa de Jefe"
                            : active
                              ? "Activo ahora"
                              : "Usar este kit"}
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Trofeos de Jefes */}
              <div className="space-y-2">
                <h3 className="text-xs font-black uppercase text-zinc-400">
                  3. Reliquias y Trofeos ({progress.trophies.length}/
                  {TROPHIES.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {TROPHIES.map((tr) => {
                    const owned = progress.trophies.includes(tr.id)
                    return (
                      <div
                        key={tr.id}
                        className={`p-3 border-2 border-black ${
                          owned
                            ? "bg-[#18181b] text-white"
                            : "bg-zinc-900/70 text-zinc-500"
                        }`}
                      >
                        <div className="text-xs font-black text-amber-300">
                          {owned ? "🏆 " : "🔒 "}
                          {tr.title}
                        </div>
                        <div className="text-[11px] mt-0.5 leading-snug">
                          {tr.description}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL CALIBRACIÓN BLUETOOTH */}
      {showCalibration && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setShowCalibration(false)}
        >
          <div
            className="w-full max-w-md bg-[#27272a] border-4 border-black shadow-[0_10px_0_#000] p-5 text-white space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-black uppercase text-amber-300">
                ⚙️ Calibración Bluetooth
              </h2>
              <button
                type="button"
                onClick={() => setShowCalibration(false)}
                aria-label="Cerrar calibración"
                className="px-2.5 py-1 bg-rose-600 border-2 border-black text-xs font-black cursor-pointer"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-zinc-300 leading-relaxed">
              Con parlante del celular o audífonos con cable déjalo en{" "}
              <strong>0 ms</strong>. Si usas AirPods / Bluetooth, súbelo a{" "}
              <strong>+80 ms</strong> para compensar el retardo inalámbrico.
            </p>

            <div className="space-y-2">
              <div className="flex justify-between text-xs font-black">
                <span>Compensación</span>
                <span className="text-lime-400">
                  {progress.latencyOffsetMs > 0
                    ? `+${progress.latencyOffsetMs}`
                    : progress.latencyOffsetMs}{" "}
                  ms
                </span>
              </div>
              <input
                type="range"
                min={-80}
                max={180}
                step={10}
                value={progress.latencyOffsetMs}
                onChange={(e) =>
                  persistProgress((prev) => ({
                    ...prev,
                    latencyOffsetMs: Number(e.target.value),
                  }))
                }
                className="w-full accent-lime-400 cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-black text-zinc-400">
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 0 }))
                  }
                  className="hover:text-white cursor-pointer"
                >
                  [ 0 ms Cable / Parlante ]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    persistProgress((prev) => ({ ...prev, latencyOffsetMs: 85 }))
                  }
                  className="hover:text-lime-300 cursor-pointer"
                >
                  [ +85 ms Bluetooth ]
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
