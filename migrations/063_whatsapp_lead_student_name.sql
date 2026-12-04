-- Migración 063: Separar nombre de contacto/apoderado y nombre de alumno final en WhatsAppLead
ALTER TABLE public."WhatsAppLead"
  ADD COLUMN IF NOT EXISTS student_name TEXT;
