-- Migración 070: Revisiones 1 a 1 (20 min) y materiales del Roadmap LMS

-- 1. Extender ExerciseSubmission para vincular entregas a cursos/lecciones y soportar archivos/audio
ALTER TABLE public."ExerciseSubmission"
  ADD COLUMN IF NOT EXISTS product_id UUID REFERENCES public."Product"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lesson_id UUID REFERENCES public."Lesson"(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attachment_url TEXT,
  ADD COLUMN IF NOT EXISTS submission_type TEXT NOT NULL DEFAULT 'VIDEO'
    CHECK (submission_type IN ('VIDEO', 'AUDIO', 'FILE'));

ALTER TABLE public."ExerciseSubmission"
  ALTER COLUMN video_url DROP NOT NULL;

CREATE INDEX IF NOT EXISTS idx_submissions_product ON public."ExerciseSubmission"(product_id);
CREATE INDEX IF NOT EXISTS idx_submissions_lesson ON public."ExerciseSubmission"(lesson_id);

-- 2. Crear tabla ReviewSession para sesiones de revisión 1 a 1 de 20 minutos
CREATE TABLE IF NOT EXISTS public."ReviewSession" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES public."StudentProfile"(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  product_id UUID REFERENCES public."Product"(id) ON DELETE SET NULL,
  lesson_id UUID REFERENCES public."Lesson"(id) ON DELETE SET NULL,
  submission_id UUID REFERENCES public."ExerciseSubmission"(id) ON DELETE SET NULL,

  date DATE NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL DEFAULT 20,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED', 'COMPLETED', 'CANCELLED')),

  meeting_url TEXT,
  student_notes TEXT,
  teacher_notes TEXT,

  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_review_session_teacher_date
  ON public."ReviewSession"(teacher_id, date, status);

CREATE INDEX IF NOT EXISTS idx_review_session_student_date
  ON public."ReviewSession"(student_id, date);

ALTER TABLE public."ReviewSession" ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_all_review_sessions" ON public."ReviewSession";
DROP POLICY IF EXISTS "teacher_manage_review_sessions" ON public."ReviewSession";
DROP POLICY IF EXISTS "student_read_review_sessions" ON public."ReviewSession";
DROP POLICY IF EXISTS "student_insert_review_sessions" ON public."ReviewSession";
DROP POLICY IF EXISTS "student_update_review_sessions" ON public."ReviewSession";

CREATE POLICY "admin_all_review_sessions" ON public."ReviewSession"
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public."User" WHERE id = auth.uid() AND is_admin = true)
  );

CREATE POLICY "teacher_manage_review_sessions" ON public."ReviewSession"
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public."TeacherProfile" tp
      WHERE tp.id = "ReviewSession".teacher_id AND tp.user_id = auth.uid()
    )
  );

CREATE POLICY "student_read_review_sessions" ON public."ReviewSession"
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public."StudentProfile" sp
      WHERE sp.id = "ReviewSession".student_id AND sp.user_id = auth.uid()
    )
  );

CREATE POLICY "student_insert_review_sessions" ON public."ReviewSession"
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM public."StudentProfile" sp
      WHERE sp.id = "ReviewSession".student_id AND sp.user_id = auth.uid()
    )
  );

CREATE POLICY "student_update_review_sessions" ON public."ReviewSession"
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public."StudentProfile" sp
      WHERE sp.id = "ReviewSession".student_id AND sp.user_id = auth.uid()
    )
  );

-- 3. RPC atómico en backend para agendar Revisión 1 a 1 de 20 min evitando choques de horario
CREATE OR REPLACE FUNCTION public.book_review_session(
  p_student_id UUID,
  p_teacher_id UUID,
  p_date DATE,
  p_start_time TEXT,
  p_end_time TEXT,
  p_product_id UUID DEFAULT NULL,
  p_lesson_id UUID DEFAULT NULL,
  p_submission_id UUID DEFAULT NULL,
  p_meeting_url TEXT DEFAULT NULL,
  p_student_notes TEXT DEFAULT NULL
)
RETURNS public."ReviewSession"
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_is_allowed BOOLEAN := false;
  v_conflict BOOLEAN := false;
  v_created public."ReviewSession";
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'No autenticado';
  END IF;

  SELECT (
    EXISTS (SELECT 1 FROM public."StudentProfile" WHERE id = p_student_id AND user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public."TeacherProfile" WHERE id = p_teacher_id AND user_id = v_uid)
    OR EXISTS (SELECT 1 FROM public."User" WHERE id = v_uid AND is_admin = true)
  ) INTO v_is_allowed;

  IF NOT v_is_allowed THEN
    RAISE EXCEPTION 'Sin permisos para agendar esta revisión';
  END IF;

  -- Verificar choque con Class, Booking o ReviewSession activos
  SELECT (
    EXISTS (
      SELECT 1 FROM public."Class"
      WHERE teacher_id = p_teacher_id
        AND date = p_date
        AND status <> 'CANCELLED'
        AND start_time < p_end_time
        AND end_time > p_start_time
    )
    OR EXISTS (
      SELECT 1 FROM public."Booking"
      WHERE teacher_id = p_teacher_id
        AND date = p_date
        AND status = 'PENDING'
        AND start_time < p_end_time
        AND end_time > p_start_time
    )
    OR EXISTS (
      SELECT 1 FROM public."ReviewSession"
      WHERE teacher_id = p_teacher_id
        AND date = p_date
        AND status <> 'CANCELLED'
        AND start_time < p_end_time
        AND end_time > p_start_time
    )
  ) INTO v_conflict;

  IF v_conflict THEN
    RAISE EXCEPTION 'El horario seleccionado ya no está disponible';
  END IF;

  INSERT INTO public."ReviewSession" (
    student_id,
    teacher_id,
    product_id,
    lesson_id,
    submission_id,
    date,
    start_time,
    end_time,
    duration_minutes,
    status,
    meeting_url,
    student_notes
  )
  VALUES (
    p_student_id,
    p_teacher_id,
    p_product_id,
    p_lesson_id,
    p_submission_id,
    p_date,
    p_start_time,
    p_end_time,
    20,
    'SCHEDULED',
    p_meeting_url,
    p_student_notes
  )
  RETURNING * INTO v_created;

  RETURN v_created;
END;
$$;

GRANT EXECUTE ON FUNCTION public.book_review_session(
  UUID, UUID, DATE, TEXT, TEXT, UUID, UUID, UUID, TEXT, TEXT
) TO authenticated;
