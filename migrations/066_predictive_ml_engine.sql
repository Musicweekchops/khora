-- =============================================================================
-- Migración 066: Motor Predictivo de Flujo de Alumnos (Fase 1)
-- Tablas: PredictiveModelWeights, StudentMonthlySnapshot, StudentRiskScore,
--         RetentionAction, MonthlyForecast
-- Funciones SQL + pg_cron (0 Edge Functions consumidas) con auto-calibración mensual.
-- =============================================================================

-- 1. Pesos adaptativos por profesor + índices estacionales mensuales (Chile)
CREATE TABLE IF NOT EXISTS public."PredictiveModelWeights" (
  teacher_id UUID PRIMARY KEY REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  w_zero_tasks NUMERIC(5,2) NOT NULL DEFAULT 32,
  w_low_tasks NUMERIC(5,2) NOT NULL DEFAULT 14,
  w_two_cancels NUMERIC(5,2) NOT NULL DEFAULT 26,
  w_one_cancel NUMERIC(5,2) NOT NULL DEFAULT 14,
  w_single_class_month NUMERIC(5,2) NOT NULL DEFAULT 18,
  w_early_tenure NUMERIC(5,2) NOT NULL DEFAULT 12,
  w_unpaid_month NUMERIC(5,2) NOT NULL DEFAULT 12,
  w_no_autopay NUMERIC(5,2) NOT NULL DEFAULT 6,
  w_presencial NUMERIC(5,2) NOT NULL DEFAULT 4,
  seasonal_indices JSONB NOT NULL DEFAULT '{
    "01": 0.88, "02": 0.84, "03": 1.12, "04": 1.02,
    "05": 1.00, "06": 1.00, "07": 0.94, "08": 1.02,
    "09": 0.96, "10": 1.04, "11": 0.96, "12": 0.95
  }'::jsonb,
  calibration_count INTEGER NOT NULL DEFAULT 0,
  last_backtest_recall NUMERIC(5,2),
  last_calibrated_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Foto mensual por alumno (memoria histórica del modelo)
CREATE TABLE IF NOT EXISTS public."StudentMonthlySnapshot" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public."StudentProfile"(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL, -- 'YYYY-MM'
  classes_scheduled INTEGER NOT NULL DEFAULT 0,
  classes_completed INTEGER NOT NULL DEFAULT 0,
  cancellations INTEGER NOT NULL DEFAULT 0,
  tasks_created INTEGER NOT NULL DEFAULT 0,
  tasks_completed INTEGER NOT NULL DEFAULT 0,
  paid_in_month BOOLEAN NOT NULL DEFAULT false,
  paid_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  payment_method TEXT,
  tenure_months NUMERIC(5,1) NOT NULL DEFAULT 1,
  modalidad TEXT,
  monthly_fee NUMERIC(12,2) NOT NULL DEFAULT 90000,
  status_at_close TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, student_id, month_key)
);

-- 3. Puntaje diario de riesgo por alumno activo (0–100)
CREATE TABLE IF NOT EXISTS public."StudentRiskScore" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public."StudentProfile"(id) ON DELETE CASCADE,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  risk_level TEXT NOT NULL CHECK (risk_level IN ('BAJO', 'MEDIO', 'ALTO')),
  reasons TEXT[] NOT NULL DEFAULT '{}',
  suggested_action TEXT,
  in_grace_period BOOLEAN NOT NULL DEFAULT false,
  computed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, student_id)
);

-- 4. Registro de acciones de retención y resultado a 30 días (ciclo de aprendizaje)
CREATE TABLE IF NOT EXISTS public."RetentionAction" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES public."StudentProfile"(id) ON DELETE CASCADE,
  risk_score_at_action INTEGER,
  risk_level_at_action TEXT,
  action_type TEXT NOT NULL, -- 'TAREA_CORTA', 'CAMBIO_HORARIO', 'PLAN_QUINCENAL', 'TOQUE_PERSONAL', 'RECORDATORIO_PAGO', 'OTRO'
  notes TEXT,
  action_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  outcome TEXT NOT NULL DEFAULT 'PENDING' CHECK (outcome IN ('PENDING', 'SE_QUEDO', 'PAUSO', 'SE_FUE')),
  outcome_evaluated_at TIMESTAMPTZ
);

-- 5. Pronóstico mensual de ingresos y flujo (3 escenarios + cierre real para medir error)
CREATE TABLE IF NOT EXISTS public."MonthlyForecast" (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id UUID NOT NULL REFERENCES public."TeacherProfile"(id) ON DELETE CASCADE,
  month_key TEXT NOT NULL, -- 'YYYY-MM'
  seasonal_index NUMERIC(5,3) NOT NULL DEFAULT 1.000,
  retained_mrr NUMERIC(12,2) NOT NULL DEFAULT 0,
  new_inflow_mrr NUMERIC(12,2) NOT NULL DEFAULT 0,
  conservative_mrr NUMERIC(12,2) NOT NULL DEFAULT 0,
  base_mrr NUMERIC(12,2) NOT NULL DEFAULT 0,
  optimistic_mrr NUMERIC(12,2) NOT NULL DEFAULT 0,
  active_students_est INTEGER NOT NULL DEFAULT 0,
  actual_revenue NUMERIC(12,2),
  forecast_error_pct NUMERIC(6,2),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (teacher_id, month_key)
);

CREATE INDEX IF NOT EXISTS idx_snapshot_teacher_month ON public."StudentMonthlySnapshot"(teacher_id, month_key DESC);
CREATE INDEX IF NOT EXISTS idx_risk_teacher_score ON public."StudentRiskScore"(teacher_id, score DESC);
CREATE INDEX IF NOT EXISTS idx_retention_pending ON public."RetentionAction"(teacher_id, outcome, action_at);
CREATE INDEX IF NOT EXISTS idx_forecast_teacher_month ON public."MonthlyForecast"(teacher_id, month_key);

-- RLS para las 5 tablas (solo el profesor dueño accede a sus datos)
ALTER TABLE public."PredictiveModelWeights" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StudentMonthlySnapshot" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."StudentRiskScore" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."RetentionAction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE public."MonthlyForecast" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'PredictiveModelWeights',
    'StudentMonthlySnapshot',
    'StudentRiskScore',
    'RetentionAction',
    'MonthlyForecast'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "teacher_owns_%s" ON public.%I;', lower(tbl), tbl);
    EXECUTE format(
      'CREATE POLICY "teacher_owns_%s" ON public.%I FOR ALL USING (teacher_id IN (SELECT id FROM public."TeacherProfile" WHERE user_id = auth.uid()));',
      lower(tbl), tbl
    );
  END LOOP;
END $$;

-- =============================================================================
-- Función 1: Recálculo diario de StudentRiskScore (con período de gracia 14 días)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.recompute_student_risk_scores(p_teacher_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  w RECORD;
  s RECORD;
  v_today DATE := (now() AT TIME ZONE 'America/Santiago')::date;
  v_month_key TEXT := to_char(v_today, 'YYYY-MM');
  v_completed_tasks INTEGER;
  v_total_tasks INTEGER;
  v_recent_cancels INTEGER;
  v_classes_last_month INTEGER;
  v_last_month_key TEXT;
  v_tenure_days NUMERIC;
  v_paid_this_month BOOLEAN;
  v_has_autopay BOOLEAN;
  v_score NUMERIC;
  v_level TEXT;
  v_reasons TEXT[];
  v_action TEXT;
  v_grace BOOLEAN;
  v_count INTEGER := 0;
BEGIN
  INSERT INTO public."PredictiveModelWeights"(teacher_id)
  VALUES (p_teacher_id)
  ON CONFLICT (teacher_id) DO NOTHING;

  SELECT * INTO w FROM public."PredictiveModelWeights" WHERE teacher_id = p_teacher_id;

  -- Limpiar puntajes de alumnos que ya no están ACTIVE
  DELETE FROM public."StudentRiskScore" r
  WHERE r.teacher_id = p_teacher_id
    AND NOT EXISTS (
      SELECT 1 FROM public."StudentProfile" sp
      WHERE sp.id = r.student_id AND sp.status = 'ACTIVE'
    );

  FOR s IN
    SELECT id, modalidad, COALESCE(monthly_fee, 90000) AS monthly_fee,
           mp_subscription_status, created_at
    FROM public."StudentProfile"
    WHERE teacher_id = p_teacher_id AND status = 'ACTIVE'
  LOOP
    v_score := 0;
    v_reasons := ARRAY[]::TEXT[];
    v_tenure_days := EXTRACT(EPOCH FROM (now() - COALESCE(s.created_at, now()))) / 86400.0;
    v_grace := (v_tenure_days < 14);

    SELECT COUNT(*) FILTER (WHERE completed), COUNT(*)
    INTO v_completed_tasks, v_total_tasks
    FROM public."Task"
    WHERE student_id = s.id;

    SELECT COUNT(*) FILTER (WHERE status ILIKE '%CANCEL%')
    INTO v_recent_cancels
    FROM (
      SELECT status FROM public."Class"
      WHERE student_id = s.id AND date <= v_today
      ORDER BY date DESC, start_time DESC
      LIMIT 3
    ) last3;

    SELECT to_char(MAX(date), 'YYYY-MM') INTO v_last_month_key
    FROM public."Class"
    WHERE student_id = s.id AND date <= v_today;

    IF v_last_month_key IS NOT NULL THEN
      SELECT COUNT(*) INTO v_classes_last_month
      FROM public."Class"
      WHERE student_id = s.id
        AND to_char(date, 'YYYY-MM') = v_last_month_key
        AND status NOT ILIKE '%CANCEL%';
    ELSE
      v_classes_last_month := 0;
    END IF;

    SELECT EXISTS (
      SELECT 1 FROM public."Payment"
      WHERE student_id = s.id
        AND (billing_month = v_month_key OR to_char(COALESCE(date, created_at::date), 'YYYY-MM') = v_month_key)
    ) INTO v_paid_this_month;

    v_has_autopay := (s.mp_subscription_status = 'authorized');

    IF v_grace THEN
      v_score := 15;
      v_reasons := array_append(v_reasons, 'alumno recién ingresado (<14 días)');
    ELSE
      IF v_completed_tasks = 0 THEN
        v_score := v_score + w.w_zero_tasks;
        v_reasons := array_append(v_reasons, CASE WHEN v_total_tasks > 0 THEN format('0/%s tareas hechas', v_total_tasks) ELSE '0 tareas registradas' END);
      ELSIF v_completed_tasks <= 2 THEN
        v_score := v_score + w.w_low_tasks;
        v_reasons := array_append(v_reasons, format('pocas tareas (%s)', v_completed_tasks));
      END IF;

      IF v_recent_cancels >= 2 THEN
        v_score := v_score + w.w_two_cancels;
        v_reasons := array_append(v_reasons, format('canceló %s de sus últimas 3 clases', v_recent_cancels));
      ELSIF v_recent_cancels = 1 THEN
        v_score := v_score + w.w_one_cancel;
        v_reasons := array_append(v_reasons, 'canceló 1 de sus últimas 3 clases');
      END IF;

      IF v_last_month_key IS NOT NULL AND v_classes_last_month <= 1 THEN
        v_score := v_score + w.w_single_class_month;
        v_reasons := array_append(v_reasons, 'solo 1 clase en su último mes');
      END IF;

      IF v_tenure_days <= 66 THEN
        v_score := v_score + w.w_early_tenure;
        v_reasons := array_append(v_reasons, 'mes 1–2 (etapa crítica)');
      END IF;

      IF NOT v_has_autopay THEN
        v_score := v_score + w.w_no_autopay;
      END IF;

      IF NOT v_paid_this_month AND NOT v_has_autopay AND EXTRACT(DAY FROM v_today) >= 8 THEN
        v_score := v_score + w.w_unpaid_month;
        v_reasons := array_append(v_reasons, 'sin pago del mes aún');
      END IF;

      IF lower(COALESCE(s.modalidad, '')) = 'presencial' THEN
        v_score := v_score + w.w_presencial;
      END IF;
    END IF;

    v_score := LEAST(100, GREATEST(0, ROUND(v_score)));
    v_level := CASE WHEN v_score >= 60 THEN 'ALTO' WHEN v_score >= 35 THEN 'MEDIO' ELSE 'BAJO' END;

    v_action := CASE
      WHEN v_grace THEN 'Acompañar onboarding de primeras clases'
      WHEN NOT v_paid_this_month AND NOT v_has_autopay AND v_score >= 50 THEN 'Recordatorio suave de continuidad / ofrecer formato quincenal ($50k)'
      WHEN v_recent_cancels >= 1 THEN 'Proponer horario alternativo antes que pierda el ritmo'
      WHEN v_completed_tasks = 0 THEN 'Mandar 1 tarea corta + pedir video de 30s esta semana'
      WHEN v_tenure_days <= 66 THEN 'Toque personal tuyo para validar cómo se siente'
      ELSE 'Seguimiento normal'
    END;

    INSERT INTO public."StudentRiskScore"(
      teacher_id, student_id, score, risk_level, reasons, suggested_action, in_grace_period, computed_at
    )
    VALUES (
      p_teacher_id, s.id, v_score::int, v_level, v_reasons[1:3], v_action, v_grace, now()
    )
    ON CONFLICT (teacher_id, student_id) DO UPDATE SET
      score = EXCLUDED.score,
      risk_level = EXCLUDED.risk_level,
      reasons = EXCLUDED.reasons,
      suggested_action = EXCLUDED.suggested_action,
      in_grace_period = EXCLUDED.in_grace_period,
      computed_at = now();

    v_count := v_count + 1;
  END LOOP;

  RETURN v_count;
END;
$$;

-- =============================================================================
-- Función 2: Snapshot mensual + evaluación de RetentionAction + auto-calibración + Forecast 3m
-- =============================================================================
CREATE OR REPLACE FUNCTION public.snapshot_and_recalibrate_monthly(p_teacher_id UUID, p_target_month TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_today DATE := (now() AT TIME ZONE 'America/Santiago')::date;
  v_close_month TEXT := COALESCE(p_target_month, to_char(v_today - INTERVAL '1 month', 'YYYY-MM'));
  v_close_mm TEXT := right(v_close_month, 2);
  v_actual_rev NUMERIC := 0;
  v_prev_forecast NUMERIC;
  v_old_idx NUMERIC;
  v_new_idx NUMERIC;
  w RECORD;
  v_full_mrr NUMERIC := 0;
  v_risk_mrr NUMERIC := 0;
  v_active_cnt INTEGER := 0;
  v_wa_inflow NUMERIC := 180000;
  v_i INTEGER;
  v_fm_date DATE;
  v_fm_key TEXT;
  v_fm_mm TEXT;
  v_sidx NUMERIC;
  v_retained NUMERIC;
  v_new_in NUMERIC;
  v_cons NUMERIC;
  v_base NUMERIC;
  v_opt NUMERIC;
BEGIN
  INSERT INTO public."PredictiveModelWeights"(teacher_id)
  VALUES (p_teacher_id)
  ON CONFLICT (teacher_id) DO NOTHING;

  -- 1. Guardar snapshot mensual por alumno para v_close_month
  INSERT INTO public."StudentMonthlySnapshot"(
    teacher_id, student_id, month_key,
    classes_scheduled, classes_completed, cancellations,
    tasks_created, tasks_completed,
    paid_in_month, paid_amount, payment_method,
    tenure_months, modalidad, monthly_fee, status_at_close
  )
  SELECT
    sp.teacher_id,
    sp.id,
    v_close_month,
    COALESCE((SELECT COUNT(*) FROM public."Class" c WHERE c.student_id = sp.id AND to_char(c.date, 'YYYY-MM') = v_close_month), 0),
    COALESCE((SELECT COUNT(*) FROM public."Class" c WHERE c.student_id = sp.id AND to_char(c.date, 'YYYY-MM') = v_close_month AND c.status = 'COMPLETED'), 0),
    COALESCE((SELECT COUNT(*) FROM public."Class" c WHERE c.student_id = sp.id AND to_char(c.date, 'YYYY-MM') = v_close_month AND c.status ILIKE '%CANCEL%'), 0),
    COALESCE((SELECT COUNT(*) FROM public."Task" t WHERE t.student_id = sp.id AND to_char(t.created_at, 'YYYY-MM') = v_close_month), 0),
    COALESCE((SELECT COUNT(*) FROM public."Task" t WHERE t.student_id = sp.id AND t.completed = true AND to_char(t.created_at, 'YYYY-MM') <= v_close_month), 0),
    EXISTS (SELECT 1 FROM public."Payment" p WHERE p.student_id = sp.id AND (p.billing_month = v_close_month OR to_char(COALESCE(p.date, p.created_at::date), 'YYYY-MM') = v_close_month)),
    COALESCE((SELECT SUM(p.amount) FROM public."Payment" p WHERE p.student_id = sp.id AND (p.billing_month = v_close_month OR to_char(COALESCE(p.date, p.created_at::date), 'YYYY-MM') = v_close_month)), 0),
    (SELECT p.method FROM public."Payment" p WHERE p.student_id = sp.id AND (p.billing_month = v_close_month OR to_char(COALESCE(p.date, p.created_at::date), 'YYYY-MM') = v_close_month) ORDER BY p.created_at DESC LIMIT 1),
    GREATEST(0.5, ROUND((EXTRACT(EPOCH FROM (now() - COALESCE(sp.created_at, now()))) / (30 * 86400.0))::numeric, 1)),
    sp.modalidad,
    COALESCE(sp.monthly_fee, 90000),
    sp.status
  FROM public."StudentProfile" sp
  WHERE sp.teacher_id = p_teacher_id
    AND sp.status IN ('ACTIVE', 'TRIAL', 'PAUSED', 'INACTIVE')
  ON CONFLICT (teacher_id, student_id, month_key) DO UPDATE SET
    classes_scheduled = EXCLUDED.classes_scheduled,
    classes_completed = EXCLUDED.classes_completed,
    cancellations = EXCLUDED.cancellations,
    tasks_created = EXCLUDED.tasks_created,
    tasks_completed = EXCLUDED.tasks_completed,
    paid_in_month = EXCLUDED.paid_in_month,
    paid_amount = EXCLUDED.paid_amount,
    payment_method = EXCLUDED.payment_method,
    status_at_close = EXCLUDED.status_at_close;

  -- 2. Evaluar automáticamente RetentionAction de hace >=30 días
  UPDATE public."RetentionAction" ra
  SET
    outcome = CASE
      WHEN sp.status = 'ACTIVE' THEN 'SE_QUEDO'
      WHEN sp.status = 'PAUSED' THEN 'PAUSO'
      ELSE 'SE_FUE'
    END,
    outcome_evaluated_at = now()
  FROM public."StudentProfile" sp
  WHERE ra.student_id = sp.id
    AND ra.teacher_id = p_teacher_id
    AND ra.outcome = 'PENDING'
    AND ra.action_at <= now() - INTERVAL '30 days';

  -- 3. Comparar pronóstico vs ingreso real del mes cerrado y auto-calibrar índice estacional (EMA alpha=0.20)
  SELECT COALESCE(SUM(amount), 0) INTO v_actual_rev
  FROM public."Payment"
  WHERE teacher_id = p_teacher_id
    AND to_char(COALESCE(date, created_at::date), 'YYYY-MM') = v_close_month;

  SELECT base_mrr INTO v_prev_forecast
  FROM public."MonthlyForecast"
  WHERE teacher_id = p_teacher_id AND month_key = v_close_month;

  IF v_prev_forecast IS NOT NULL AND v_prev_forecast > 0 AND v_actual_rev > 0 THEN
    UPDATE public."MonthlyForecast"
    SET
      actual_revenue = v_actual_rev,
      forecast_error_pct = ROUND(((v_actual_rev - v_prev_forecast) / v_prev_forecast) * 100, 2),
      updated_at = now()
    WHERE teacher_id = p_teacher_id AND month_key = v_close_month;

    SELECT * INTO w FROM public."PredictiveModelWeights" WHERE teacher_id = p_teacher_id;
    v_old_idx := COALESCE((w.seasonal_indices ->> v_close_mm)::numeric, 1.0);
    v_new_idx := LEAST(1.30, GREATEST(0.65, ROUND(v_old_idx * (0.80 + 0.20 * (v_actual_rev / v_prev_forecast)), 3)));

    UPDATE public."PredictiveModelWeights"
    SET
      seasonal_indices = jsonb_set(seasonal_indices, ARRAY[v_close_mm], to_jsonb(v_new_idx)),
      calibration_count = calibration_count + 1,
      last_calibrated_at = now(),
      updated_at = now()
    WHERE teacher_id = p_teacher_id;
  END IF;

  -- 4. Recalcular puntajes actuales y pronóstico de los próximos 3 meses
  PERFORM public.recompute_student_risk_scores(p_teacher_id);

  SELECT * INTO w FROM public."PredictiveModelWeights" WHERE teacher_id = p_teacher_id;

  SELECT COUNT(*), COALESCE(SUM(COALESCE(monthly_fee, 90000)), 0)
  INTO v_active_cnt, v_full_mrr
  FROM public."StudentProfile"
  WHERE teacher_id = p_teacher_id AND status = 'ACTIVE';

  SELECT COALESCE(SUM(COALESCE(sp.monthly_fee, 90000)), 0)
  INTO v_risk_mrr
  FROM public."StudentRiskScore" r
  JOIN public."StudentProfile" sp ON sp.id = r.student_id
  WHERE r.teacher_id = p_teacher_id AND r.risk_level = 'ALTO' AND NOT r.in_grace_period;

  FOR v_i IN 1..3 LOOP
    v_fm_date := (date_trunc('month', v_today) + (v_i || ' months')::interval)::date;
    v_fm_key := to_char(v_fm_date, 'YYYY-MM');
    v_fm_mm := right(v_fm_key, 2);
    v_sidx := COALESCE((w.seasonal_indices ->> v_fm_mm)::numeric, 1.0);

    v_retained := ROUND(((v_full_mrr - v_risk_mrr) + v_risk_mrr * 0.45) * v_sidx);
    v_new_in := ROUND(v_wa_inflow * v_sidx);
    v_base := v_retained + v_new_in;
    v_cons := ROUND(((v_full_mrr - v_risk_mrr) * (v_sidx - 0.06)) + v_wa_inflow * 0.45);
    v_opt := v_base + ROUND((v_risk_mrr * 0.55 + 100000) * v_sidx);

    INSERT INTO public."MonthlyForecast"(
      teacher_id, month_key, seasonal_index,
      retained_mrr, new_inflow_mrr,
      conservative_mrr, base_mrr, optimistic_mrr,
      active_students_est, updated_at
    )
    VALUES (
      p_teacher_id, v_fm_key, v_sidx,
      v_retained, v_new_in,
      v_cons, v_base, v_opt,
      GREATEST(1, ROUND(v_active_cnt * v_sidx)), now()
    )
    ON CONFLICT (teacher_id, month_key) DO UPDATE SET
      seasonal_index = EXCLUDED.seasonal_index,
      retained_mrr = EXCLUDED.retained_mrr,
      new_inflow_mrr = EXCLUDED.new_inflow_mrr,
      conservative_mrr = EXCLUDED.conservative_mrr,
      base_mrr = EXCLUDED.base_mrr,
      optimistic_mrr = EXCLUDED.optimistic_mrr,
      active_students_est = EXCLUDED.active_students_est,
      updated_at = now();
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'closed_month', v_close_month,
    'actual_revenue', v_actual_rev,
    'active_count', v_active_cnt,
    'full_mrr', v_full_mrr,
    'risk_mrr', v_risk_mrr
  );
END;
$$;

-- =============================================================================
-- Programación automática con pg_cron (sin consumir Edge Functions)
-- =============================================================================
SELECT cron.unschedule('khora_daily_risk_scores_job')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'khora_daily_risk_scores_job');

SELECT cron.schedule(
  'khora_daily_risk_scores_job',
  '0 6 * * *',
  $$
  SELECT public.recompute_student_risk_scores(id) FROM public."TeacherProfile";
  $$
);

SELECT cron.unschedule('khora_monthly_recalibrate_job')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'khora_monthly_recalibrate_job');

SELECT cron.schedule(
  'khora_monthly_recalibrate_job',
  '30 6 1 * *',
  $$
  SELECT public.snapshot_and_recalibrate_monthly(id) FROM public."TeacherProfile";
  $$
);

-- =============================================================================
-- Backfill inicial abr–nov 2026 + puntajes de hoy + pronóstico Q1 2027
-- =============================================================================
DO $$
DECLARE
  v_tid UUID := 'c11c7098-758d-45e2-84cf-f6552af6c5db';
  m TEXT;
BEGIN
  IF EXISTS (SELECT 1 FROM public."TeacherProfile" WHERE id = v_tid) THEN
    FOREACH m IN ARRAY ARRAY['2026-04','2026-05','2026-06','2026-07','2026-08','2026-09','2026-10','2026-11']
    LOOP
      PERFORM public.snapshot_and_recalibrate_monthly(v_tid, m);
    END LOOP;
    PERFORM public.recompute_student_risk_scores(v_tid);
  END IF;
END $$;
