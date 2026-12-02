-- =============================================================================
-- Migración 062: Tabla WhatsAppLead para CRM automatizado desde WhatsApp Business
-- Mantiene los leads calificados por IA separados de User/StudentProfile hasta que
-- se convierten en alumnos reales (no ensucia métricas ni auth.users).
-- =============================================================================

CREATE TABLE IF NOT EXISTS public."WhatsAppLead" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  wa_conv_id TEXT,
  name TEXT,
  temperature TEXT NOT NULL DEFAULT 'TIBIO' CHECK (temperature IN ('CALIENTE', 'TIBIO', 'FRIO')),
  profile_type TEXT,
  modalidad TEXT,
  summary TEXT,
  wa_label TEXT,
  status TEXT NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'CONTACTED', 'CONVERTED', 'DISCARDED')),
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_wa_lead_teacher_status
  ON public."WhatsAppLead"(teacher_id, status, last_message_at DESC);

ALTER TABLE public."WhatsAppLead" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "teacher_manages_whatsapp_leads" ON public."WhatsAppLead";
CREATE POLICY "teacher_manages_whatsapp_leads"
  ON public."WhatsAppLead"
  FOR ALL
  USING (
    teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid())
  );
