-- Migración 071: access_scope en Purchase (FULL vs COURSE_ONLY para B2B/Upgrade)

ALTER TABLE public."Purchase"
  ADD COLUMN IF NOT EXISTS access_scope TEXT NOT NULL DEFAULT 'FULL'
    CHECK (access_scope IN ('FULL', 'COURSE_ONLY'));

COMMENT ON COLUMN public."Purchase".access_scope IS
  'FULL = curso + revisiones 1 a 1 y entregas; COURSE_ONLY = solo contenido grabado (ej. B2B tiendas) con botones 1:1 bloqueados para upgrade.';
