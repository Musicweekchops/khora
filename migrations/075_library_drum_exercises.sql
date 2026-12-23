-- =============================================================================
-- Migración 075: Ejercicios rítmicos interactivos on-demand con caché en LibraryContent
-- =============================================================================

ALTER TABLE public."LibraryContent"
  ADD COLUMN IF NOT EXISTS drum_exercises JSONB NOT NULL DEFAULT '[]'::jsonb;

-- RPC segura para guardar en caché un ejercicio individual recién consultado por un alumno o profesor,
-- evitando volver a llamar a la IA si otro alumno pregunta por la misma página y ejercicio.
CREATE OR REPLACE FUNCTION public.cache_library_drum_exercise(
  p_content_id UUID,
  p_exercise JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing JSONB;
  v_page INTEGER;
  v_num INTEGER;
  v_filtered JSONB;
  v_next JSONB;
BEGIN
  IF p_content_id IS NULL OR p_exercise IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  v_page := COALESCE((p_exercise->>'page')::INTEGER, 1);
  v_num := COALESCE((p_exercise->>'number')::INTEGER, 1);

  SELECT COALESCE(drum_exercises, '[]'::jsonb)
  INTO v_existing
  FROM public."LibraryContent"
  WHERE id = p_content_id;

  IF v_existing IS NULL THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT COALESCE(jsonb_agg(elem), '[]'::jsonb)
  INTO v_filtered
  FROM jsonb_array_elements(v_existing) AS elem
  WHERE NOT (
    COALESCE((elem->>'page')::INTEGER, 1) = v_page
    AND COALESCE((elem->>'number')::INTEGER, 1) = v_num
  );

  v_next := v_filtered || jsonb_build_array(p_exercise);

  UPDATE public."LibraryContent"
  SET drum_exercises = v_next
  WHERE id = p_content_id;

  RETURN v_next;
END;
$$;

GRANT EXECUTE ON FUNCTION public.cache_library_drum_exercise(UUID, JSONB) TO authenticated;
