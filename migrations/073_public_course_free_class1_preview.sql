-- Migración 073: Liberar preview_video_url para las 2 primeras lecciones del Módulo 1
-- (Bienvenida / Introducción al curso + Clase 1) en la landing pública /curso,
-- manteniendo el resto de las clases bloqueadas (preview_video_url = NULL).

CREATE OR REPLACE FUNCTION public.get_public_course_syllabus(p_product_id UUID DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product RECORD;
  v_modules JSONB;
BEGIN
  IF p_product_id IS NOT NULL THEN
    SELECT id, teacher_id, title, description, price, is_active
    INTO v_product
    FROM public."Product"
    WHERE id = p_product_id AND type = 'COURSE' AND is_active = true
    LIMIT 1;
  ELSE
    SELECT id, teacher_id, title, description, price, is_active
    INTO v_product
    FROM public."Product" p
    WHERE p.type = 'COURSE' AND p.is_active = true
    ORDER BY EXISTS (SELECT 1 FROM public."Module" m WHERE m.product_id = p.id) DESC, p.created_at DESC
    LIMIT 1;
  END IF;

  IF v_product IS NULL THEN
    RETURN NULL;
  END IF;

  WITH ranked_modules AS (
    SELECT
      m.id,
      m.title,
      m.description,
      m.sort_order,
      ROW_NUMBER() OVER (ORDER BY m.sort_order ASC, m.id ASC) AS mod_rank
    FROM public."Module" m
    WHERE m.product_id = v_product.id
  )
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'title', m.title,
        'description', m.description,
        'sort_order', m.sort_order,
        'lessons', COALESCE(
          (
            WITH ranked_lessons AS (
              SELECT
                l.id,
                l.title,
                l.sort_order,
                l.video_url,
                to_jsonb(l)->>'pdf_url' AS pdf_url,
                ROW_NUMBER() OVER (ORDER BY l.sort_order ASC, l.id ASC) AS lesson_rank
              FROM public."Lesson" l
              WHERE l.module_id = m.id
            )
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', rl.id,
                'title', rl.title,
                'sort_order', rl.sort_order,
                'has_pdf', (COALESCE(rl.pdf_url, '') <> ''),
                'preview_pdf_url', CASE
                  WHEN m.mod_rank = 1 AND rl.lesson_rank <= 2 THEN rl.pdf_url
                  ELSE NULL
                END,
                'preview_video_url', CASE
                  WHEN m.mod_rank = 1 AND rl.lesson_rank <= 2 THEN rl.video_url
                  ELSE NULL
                END
              )
              ORDER BY rl.sort_order ASC, rl.id ASC
            )
            FROM ranked_lessons rl
          ),
          '[]'::jsonb
        )
      )
      ORDER BY m.sort_order ASC, m.id ASC
    ),
    '[]'::jsonb
  )
  INTO v_modules
  FROM ranked_modules m;

  RETURN jsonb_build_object(
    'product', jsonb_build_object(
      'id', v_product.id,
      'teacher_id', v_product.teacher_id,
      'title', v_product.title,
      'description', v_product.description,
      'price', v_product.price
    ),
    'modules', v_modules
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_public_course_syllabus(UUID) TO anon, authenticated;
