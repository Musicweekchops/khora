-- =============================================================================
-- Migración 076: Control de acceso independiente por juego y por alumno
-- Permite habilitar/deshabilitar "Modo Historia" y "Drummerlingo" por separado.
-- Es idempotente: se puede volver a correr sin errores.
-- =============================================================================

ALTER TABLE public."StudentProfile"
  ADD COLUMN IF NOT EXISTS game_access_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS story_game_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS arcade_game_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_student_profile_game_access
  ON public."StudentProfile"(game_access_enabled)
  WHERE game_access_enabled = true;
ya 