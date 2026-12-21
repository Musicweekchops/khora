-- Migración 072: Asegurar columna pdf_url en Lesson + RPCs públicos para /curso y /drumdealer

ALTER TABLE public."Lesson"
  ADD COLUMN IF NOT EXISTS pdf_url TEXT;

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

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'title', m.title,
        'description', m.description,
        'sort_order', m.sort_order,
        'lessons', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', l.id,
                'title', l.title,
                'sort_order', l.sort_order,
                'has_pdf', (COALESCE(to_jsonb(l)->>'pdf_url', '') <> ''),
                'preview_video_url', CASE WHEN m.sort_order <= 1 AND l.sort_order <= 1 THEN l.video_url ELSE NULL END
              )
              ORDER BY l.sort_order ASC
            )
            FROM public."Lesson" l
            WHERE l.module_id = m.id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY m.sort_order ASC
    ),
    '[]'::jsonb
  )
  INTO v_modules
  FROM public."Module" m
  WHERE m.product_id = v_product.id;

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

-- RPC funcional para la muestra interactiva de tiendas aliadas (ej. /drumdealer)
CREATE OR REPLACE FUNCTION public.get_partner_demo_course()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_product RECORD;
  v_modules JSONB;
BEGIN
  SELECT id, teacher_id, title, description, price
  INTO v_product
  FROM public."Product" p
  WHERE p.type = 'COURSE' AND p.is_active = true
  ORDER BY EXISTS (SELECT 1 FROM public."Module" m WHERE m.product_id = p.id) DESC, p.created_at DESC
  LIMIT 1;

  IF v_product IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'title', m.title,
        'description', m.description,
        'sort_order', m.sort_order,
        'lessons', COALESCE(
          (
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', l.id,
                'module_id', l.module_id,
                'title', l.title,
                'description', l.description,
                'video_url', l.video_url,
                'pdf_url', to_jsonb(l)->>'pdf_url',
                'sort_order', l.sort_order
              )
              ORDER BY l.sort_order ASC
            )
            FROM public."Lesson" l
            WHERE l.module_id = m.id
          ),
          '[]'::jsonb
        )
      )
      ORDER BY m.sort_order ASC
    ),
    '[]'::jsonb
  )
  INTO v_modules
  FROM public."Module" m
  WHERE m.product_id = v_product.id;

  RETURN jsonb_build_object(
    'product', jsonb_build_object(
      'id', v_product.id,
      'title', v_product.title,
      'description', v_product.description,
      'price', v_product.price
    ),
    'modules', v_modules
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_partner_demo_course() TO anon, authenticated;
