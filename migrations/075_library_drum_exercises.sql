-- =============================================================================
-- Migración 075: Ejercicios rítmicos interactivos (audio + grilla) en LibraryContent
-- =============================================================================

ALTER TABLE public."LibraryContent"
  ADD COLUMN IF NOT EXISTS drum_exercises JSONB NOT NULL DEFAULT '[]'::jsonb;
