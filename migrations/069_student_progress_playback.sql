-- =============================================================================
-- Migración 069: Tracking de segundo exacto y reanudación estilo Netflix en LMS
-- =============================================================================

ALTER TABLE public."StudentProgress"
  ADD COLUMN IF NOT EXISTS progress_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS duration_seconds INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_watched_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_student_progress_last_watched
  ON public."StudentProgress"(student_id, last_watched_at DESC NULLS LAST);
