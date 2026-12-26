-- =============================================================================
-- Migración 076: Control de acceso al Juego por alumno
-- Permite al admin/profesor habilitar o deshabilitar /dashboard/juego por alumno.
-- =============================================================================

ALTER TABLE public."StudentProfile"
  ADD COLUMN IF NOT EXISTS game_access_enabled BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_student_profile_game_access
  ON public."StudentProfile"(game_access_enabled)
  WHERE game_access_enabled = true;
