-- =============================================================================
-- Migración 068: Atribución de anuncios Meta (ad_id, ctwa_clid) + Perfil Conductual
-- Permite conectar cada anuncio Click-to-WhatsApp con el perfil del lead y su pago real.
-- =============================================================================

ALTER TABLE public."WhatsAppLead"
  ADD COLUMN IF NOT EXISTS behavior_profile TEXT,
  ADD COLUMN IF NOT EXISTS meta_ad_id TEXT,
  ADD COLUMN IF NOT EXISTS meta_ctwa_clid TEXT,
  ADD COLUMN IF NOT EXISTS meta_ad_title TEXT;

CREATE INDEX IF NOT EXISTS idx_wa_lead_meta_ad
  ON public."WhatsAppLead"(teacher_id, meta_ad_id)
  WHERE meta_ad_id IS NOT NULL;
Que arc