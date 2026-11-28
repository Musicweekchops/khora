-- =============================================================================
-- Migración 061: Cuentas Asociadas de Hijos + Portal de Apoderados (GUARDIAN)
-- 100% aditiva y retrocompatible con TEACHER, STUDENT y ACADEMY existentes.
-- =============================================================================

-- 1. Ampliar constraint de rol en public."User" para incluir 'GUARDIAN'
ALTER TABLE public."User"
  DROP CONSTRAINT IF EXISTS "User_role_check";

ALTER TABLE public."User"
  ADD CONSTRAINT "User_role_check"
  CHECK (role = ANY (ARRAY['TEACHER'::text, 'STUDENT'::text, 'ACADEMY'::text, 'GUARDIAN'::text]));

-- 2. Columnas en StudentProfile para cuentas dependientes (hijos sin vista de pagos)
-- Nota: guardian_user_id se guarda sin FK directa hacia "User" para no generar ambigüedad PGRST201
-- en los embeds PostgREST entre "User" y "StudentProfile"; la integridad referencial vive en GuardianStudentLink.
ALTER TABLE public."StudentProfile"
  ADD COLUMN IF NOT EXISTS is_dependent BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS child_username TEXT,
  ADD COLUMN IF NOT EXISTS guardian_user_id UUID;

ALTER TABLE public."StudentProfile"
  DROP CONSTRAINT IF EXISTS "StudentProfile_guardian_user_id_fkey";

CREATE UNIQUE INDEX IF NOT EXISTS idx_student_child_username_unique
  ON public."StudentProfile" (lower(child_username))
  WHERE child_username IS NOT NULL AND trim(child_username) <> '';

CREATE INDEX IF NOT EXISTS idx_student_guardian_user_id
  ON public."StudentProfile"(guardian_user_id);

-- 3. Tabla N:M GuardianStudentLink (permite que 1 apoderado gestione 1 o varios hermanos)
CREATE TABLE IF NOT EXISTS public."GuardianStudentLink" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  guardian_user_id UUID NOT NULL REFERENCES public."User"(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public."StudentProfile"(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  relationship TEXT NOT NULL DEFAULT 'Apoderado',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (guardian_user_id, student_id)
);

CREATE INDEX IF NOT EXISTS idx_guardian_link_guardian
  ON public."GuardianStudentLink"(guardian_user_id);

CREATE INDEX IF NOT EXISTS idx_guardian_link_student
  ON public."GuardianStudentLink"(student_id);

CREATE INDEX IF NOT EXISTS idx_guardian_link_teacher
  ON public."GuardianStudentLink"(teacher_id);

-- 4. RLS para GuardianStudentLink
ALTER TABLE public."GuardianStudentLink" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "guardian_reads_own_links" ON public."GuardianStudentLink";
CREATE POLICY "guardian_reads_own_links"
  ON public."GuardianStudentLink"
  FOR SELECT
  USING (guardian_user_id = auth.uid());

DROP POLICY IF EXISTS "teacher_manages_guardian_links" ON public."GuardianStudentLink";
CREATE POLICY "teacher_manages_guardian_links"
  ON public."GuardianStudentLink"
  FOR ALL
  USING (
    teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid())
  );

-- 5. Políticas RLS aditivas para que GUARDIAN pueda leer (y registrar comprobantes de) sus hijos vinculados
-- (No modifica ni elimina ninguna política existente de TEACHER, STUDENT o ACADEMY)

DROP POLICY IF EXISTS "guardian_reads_linked_students" ON public."StudentProfile";
CREATE POLICY "guardian_reads_linked_students"
  ON public."StudentProfile"
  FOR SELECT
  USING (
    id IN (
      SELECT student_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_reads_linked_student_users" ON public."User";
CREATE POLICY "guardian_reads_linked_student_users"
  ON public."User"
  FOR SELECT
  USING (
    id IN (
      SELECT sp.user_id
      FROM public."StudentProfile" sp
      JOIN public."GuardianStudentLink" gsl ON gsl.student_id = sp.id
      WHERE gsl.guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_reads_linked_classes" ON public."Class";
CREATE POLICY "guardian_reads_linked_classes"
  ON public."Class"
  FOR SELECT
  USING (
    student_id IN (
      SELECT student_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_reads_linked_payments" ON public."Payment";
CREATE POLICY "guardian_reads_linked_payments"
  ON public."Payment"
  FOR SELECT
  USING (
    student_id IN (
      SELECT student_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_inserts_linked_payments" ON public."Payment";
CREATE POLICY "guardian_inserts_linked_payments"
  ON public."Payment"
  FOR INSERT
  WITH CHECK (
    student_id IN (
      SELECT student_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_reads_linked_tasks" ON public."Task";
CREATE POLICY "guardian_reads_linked_tasks"
  ON public."Task"
  FOR SELECT
  USING (
    student_id IN (
      SELECT student_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "guardian_reads_teacher_billing_config" ON public."TeacherBillingConfig";
CREATE POLICY "guardian_reads_teacher_billing_config"
  ON public."TeacherBillingConfig"
  FOR SELECT
  USING (
    teacher_id IN (
      SELECT teacher_id FROM public."GuardianStudentLink"
      WHERE guardian_user_id = auth.uid()
    )
  );

-- 6. Ampliar get_email_by_name para resolver también child_username (login sin email para niños)
CREATE OR REPLACE FUNCTION public.get_email_by_name(p_name text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
AS $function$
DECLARE
  v_email TEXT;
  v_clean TEXT := trim(coalesce(p_name, ''));
BEGIN
  IF v_clean = '' THEN
    RETURN NULL;
  END IF;

  -- 1. Coincidencia por usuario simple de alumno dependiente (ej: mateo.garcia)
  SELECT u.email INTO v_email
  FROM public."StudentProfile" sp
  JOIN public."User" u ON u.id = sp.user_id
  WHERE lower(sp.child_username) = lower(v_clean)
  LIMIT 1;

  IF v_email IS NOT NULL THEN
    RETURN v_email;
  END IF;

  -- 2. Comportamiento original: coincidencia exacta por nombre (sin acentos)
  SELECT u.email INTO v_email
  FROM public."User" u
  LEFT JOIN public."StudentProfile" sp ON sp.user_id = u.id
  WHERE lower(public.unaccent(u.name)) = lower(public.unaccent(v_clean))
  ORDER BY
    CASE WHEN sp.status = 'ACTIVE' THEN 1 ELSE 2 END,
    u.created_at DESC
  LIMIT 1;

  RETURN v_email;
END;
$function$;
