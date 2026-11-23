-- =============================================================================
-- Migración 060: Seguimiento de Suscripciones Automáticas de Mercado Pago
-- (Estados: authorized, paused, cancelled, payment_failed + vinculación 1 clic)
-- =============================================================================

-- 1. Añadir columnas de suscripción MP en StudentProfile
ALTER TABLE public."StudentProfile"
  ADD COLUMN IF NOT EXISTS mp_preapproval_id TEXT,
  ADD COLUMN IF NOT EXISTS mp_subscription_status TEXT,
  ADD COLUMN IF NOT EXISTS mp_subscription_amount NUMERIC,
  ADD COLUMN IF NOT EXISTS mp_subscription_payer_email TEXT,
  ADD COLUMN IF NOT EXISTS mp_subscription_updated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mp_subscription_cancelled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_student_mp_preapproval
  ON public."StudentProfile"(mp_preapproval_id);

-- 2. Tabla de eventos de suscripción MP (auditoría + cola de vinculación si el correo difiere)
CREATE TABLE IF NOT EXISTS public."MpSubscriptionEvent" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  student_id UUID REFERENCES public."StudentProfile"(id) ON DELETE SET NULL,
  mp_preapproval_id TEXT NOT NULL,
  payer_email TEXT,
  status TEXT NOT NULL,
  amount NUMERIC,
  reason TEXT,
  raw_payload JSONB DEFAULT '{}'::jsonb,
  resolved BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_mp_sub_event_teacher_unresolved
  ON public."MpSubscriptionEvent"(teacher_id, resolved, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_mp_sub_event_preapproval
  ON public."MpSubscriptionEvent"(mp_preapproval_id);

-- 3. RLS para MpSubscriptionEvent
ALTER TABLE public."MpSubscriptionEvent" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "teacher_manages_mp_sub_events" ON public."MpSubscriptionEvent";
CREATE POLICY "teacher_manages_mp_sub_events"
  ON public."MpSubscriptionEvent"
  FOR ALL
  USING (
    teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid())
  );
