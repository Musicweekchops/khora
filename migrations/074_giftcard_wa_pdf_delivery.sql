-- =============================================================================
-- Migración 074: Respaldo PDF por WhatsApp para Gift Cards + RPC de vista imprimible
-- =============================================================================

ALTER TABLE public."GiftCard"
  ADD COLUMN IF NOT EXISTS wa_sent_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_giftcard_pending_wa
  ON public."GiftCard"(payment_status, wa_sent_at, created_at);

-- RPC público seguro para renderizar la tarjeta imprimible / PDF (/regalar/tarjeta?code=...)
-- No expone correo ni teléfono del comprador ni del destinatario.
CREATE OR REPLACE FUNCTION public.get_gift_card_preview_by_code(p_code TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gc RECORD;
  v_teacher_name TEXT;
BEGIN
  IF p_code IS NULL OR length(trim(p_code)) < 4 THEN
    RETURN NULL;
  END IF;

  SELECT
    gc.code,
    gc.plan_type,
    gc.plan_title,
    gc.modalidad,
    gc.buyer_name,
    gc.recipient_name,
    gc.dedication,
    gc.payment_status,
    gc.expires_at,
    gc.teacher_id
  INTO v_gc
  FROM public."GiftCard" gc
  WHERE upper(gc.code) = upper(trim(p_code))
    AND gc.payment_status = 'PAID'
  LIMIT 1;

  IF v_gc IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT u.name
  INTO v_teacher_name
  FROM public."TeacherProfile" tp
  JOIN public."User" u ON u.id = tp.user_id
  WHERE tp.id = v_gc.teacher_id
  LIMIT 1;

  RETURN jsonb_build_object(
    'code', v_gc.code,
    'plan_type', v_gc.plan_type,
    'plan_title', v_gc.plan_title,
    'modalidad', v_gc.modalidad,
    'buyer_name', v_gc.buyer_name,
    'recipient_name', v_gc.recipient_name,
    'dedication', v_gc.dedication,
    'expires_at', v_gc.expires_at,
    'teacher_name', COALESCE(v_teacher_name, 'Arnaldo Allende')
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_gift_card_preview_by_code(TEXT) TO anon, authenticated;
