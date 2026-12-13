-- =============================================================================
-- Migración 067: Meta Conversions API (CAPI) multi-profesor + registro de eventos
-- Permite enviar Lead calificado, Schedule ($25k) y Purchase ($ CLP) directo a Meta
-- usando el Pixel existente del profesor.
-- =============================================================================

ALTER TABLE public."TeacherBillingConfig"
  ADD COLUMN IF NOT EXISTS meta_capi_token TEXT,
  ADD COLUMN IF NOT EXISTS meta_test_event_code TEXT;

CREATE TABLE IF NOT EXISTS public."MetaCapiEventLog" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  event_name TEXT NOT NULL, -- 'Lead', 'Schedule', 'Purchase'
  event_id TEXT,
  source TEXT NOT NULL DEFAULT 'khora', -- 'whatsapp_agent', 'mercadopago', 'crm_manual', 'test'
  value_clp NUMERIC(12,2) NOT NULL DEFAULT 0,
  lead_phone TEXT,
  lead_email TEXT,
  http_status INTEGER,
  ok BOOLEAN NOT NULL DEFAULT false,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_meta_capi_log_teacher_date
  ON public."MetaCapiEventLog"(teacher_id, created_at DESC);

ALTER TABLE public."MetaCapiEventLog" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "teacher_owns_meta_capi_log" ON public."MetaCapiEventLog";
CREATE POLICY "teacher_owns_meta_capi_log"
  ON public."MetaCapiEventLog"
  FOR ALL
  USING (
    teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid())
  );
