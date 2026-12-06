-- =============================================================================
-- Migración 065: Gift Cards Khora con entrega programada por correo
-- =============================================================================

CREATE TABLE IF NOT EXISTS public."GiftCard" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  plan_type TEXT NOT NULL CHECK (plan_type IN ('TRIAL', 'MONTHLY', 'PACK_3M')),
  plan_title TEXT NOT NULL,
  modalidad TEXT NOT NULL DEFAULT 'presencial',
  amount INTEGER NOT NULL CHECK (amount > 0),
  buyer_name TEXT NOT NULL,
  buyer_email TEXT NOT NULL,
  buyer_phone TEXT,
  recipient_name TEXT NOT NULL,
  recipient_email TEXT NOT NULL,
  dedication TEXT,
  deliver_at TIMESTAMPTZ NOT NULL,
  delivered_at TIMESTAMPTZ,
  redeemed_at TIMESTAMPTZ,
  redeemed_by_user_id UUID,
  redeemed_student_id UUID REFERENCES public."StudentProfile"(id) ON DELETE SET NULL,
  mp_payment_id TEXT,
  mp_preference_id TEXT,
  payment_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (payment_status IN ('PENDING', 'PAID', 'CANCELLED')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_giftcard_teacher ON public."GiftCard"(teacher_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_giftcard_pending_delivery ON public."GiftCard"(payment_status, delivered_at, deliver_at);
CREATE INDEX IF NOT EXISTS idx_giftcard_code ON public."GiftCard"(upper(code));

ALTER TABLE public."GiftCard" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "teacher_manages_gift_cards" ON public."GiftCard";
CREATE POLICY "teacher_manages_gift_cards"
  ON public."GiftCard"
  FOR ALL
  USING (
    teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid())
  );

-- Cron automático cada 5 minutos para entregar Gift Cards programadas cuya fecha/hora ya llegó
SELECT cron.unschedule('deliver_gift_cards_job')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'deliver_gift_cards_job');

SELECT cron.schedule(
  'deliver_gift_cards_job',
  '*/5 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://ljazboprejtdrfsisfxu.supabase.co/functions/v1/deliver-gift-cards',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb
  );
  $$
);
