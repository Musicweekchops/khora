-- Migración 064: Registro de seguimiento automático 24h en WhatsAppLead (máx. 1 por lead)
ALTER TABLE public."WhatsAppLead"
  ADD COLUMN IF NOT EXISTS followup_sent_at TIMESTAMPTZ;
