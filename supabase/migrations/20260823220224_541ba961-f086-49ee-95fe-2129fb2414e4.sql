-- 1. Import log table
CREATE TABLE public.import_logs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  batch_id uuid NOT NULL DEFAULT gen_random_uuid(),
  source text NOT NULL DEFAULT 'bulk_import',
  file_name text,
  session_name text,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  result_id uuid,
  rows_read integer NOT NULL DEFAULT 0,
  rows_imported integer NOT NULL DEFAULT 0,
  rows_drafted integer NOT NULL DEFAULT 0,
  rows_rejected integer NOT NULL DEFAULT 0,
  reasons jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now()
);

CREATE INDEX import_logs_batch_idx ON public.import_logs (batch_id);
CREATE INDEX import_logs_created_idx ON public.import_logs (created_at DESC);
CREATE INDEX import_logs_result_idx ON public.import_logs (result_id);

GRANT SELECT, INSERT ON public.import_logs TO authenticated;
GRANT ALL ON public.import_logs TO service_role;

ALTER TABLE public.import_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Result staff can read import logs"
ON public.import_logs FOR SELECT TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer']::app_role[]));

CREATE POLICY "Result staff can write import logs"
ON public.import_logs FOR INSERT TO authenticated
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod','lecturer']::app_role[]));

-- 2. Security-definer logger so triggers can always record a reason
CREATE OR REPLACE FUNCTION public.log_import_event(
  _source text,
  _result_id uuid,
  _reasons jsonb,
  _rows_rejected integer DEFAULT 1
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.import_logs (source, result_id, actor_id, rows_read, rows_rejected, reasons)
  VALUES (_source, _result_id, auth.uid(), 1, COALESCE(_rows_rejected, 1), COALESCE(_reasons, '[]'::jsonb));
END;
$$;

REVOKE ALL ON FUNCTION public.log_import_event(text, uuid, jsonb, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.log_import_event(text, uuid, jsonb, integer) TO authenticated, service_role;

-- 3. Publish guard: out-of-range rows are parked as drafts and logged
CREATE OR REPLACE FUNCTION public.validate_result_scores()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ca numeric;
  v_reasons jsonb := '[]'::jsonb;
BEGIN
  IF NEW.score_source = 'total_only' THEN
    NEW.ca1 := NULL; NEW.ca2 := NULL; NEW.ca3 := NULL; NEW.ca4 := NULL;
    IF NEW.exam_score IS NOT NULL THEN
      RAISE EXCEPTION 'A total-only result cannot carry a separate exam score';
    END IF;
    IF NEW.raw_total IS NULL AND NEW.ca_score IS NOT NULL THEN
      NEW.raw_total := NEW.ca_score;
    END IF;
    NEW.ca_score := NULL;

    IF NEW.status <> 'draft' AND COALESCE(NEW.raw_total, 0) > 100 THEN
      PERFORM public.log_import_event(
        'publish_guard', NEW.id,
        jsonb_build_array(jsonb_build_object(
          'rule', 'total_max_100',
          'value', NEW.raw_total,
          'attempted_status', NEW.status::text
        )), 1);
      NEW.status := 'draft';
    END IF;
    RETURN NEW;
  END IF;

  NEW.raw_total := NULL;

  -- Draft rows may hold figures that breach the 40/60 rule: that is exactly
  -- how an out-of-range sheet value is parked for correction.
  IF NEW.status = 'draft' THEN RETURN NEW; END IF;

  IF COALESCE(NEW.ca1,0) > 40 OR COALESCE(NEW.ca2,0) > 40
     OR COALESCE(NEW.ca3,0) > 40 OR COALESCE(NEW.ca4,0) > 40 THEN
    v_reasons := v_reasons || jsonb_build_array(jsonb_build_object(
      'rule', 'ca_component_max_40',
      'value', jsonb_build_array(NEW.ca1, NEW.ca2, NEW.ca3, NEW.ca4)));
  END IF;

  v_ca := COALESCE(NEW.ca_score, COALESCE(NEW.ca1,0)+COALESCE(NEW.ca2,0)+COALESCE(NEW.ca3,0)+COALESCE(NEW.ca4,0));

  IF v_ca > 40 THEN
    v_reasons := v_reasons || jsonb_build_array(jsonb_build_object('rule', 'ca_total_max_40', 'value', v_ca));
  END IF;
  IF COALESCE(NEW.exam_score,0) > 60 THEN
    v_reasons := v_reasons || jsonb_build_array(jsonb_build_object('rule', 'exam_max_60', 'value', NEW.exam_score));
  END IF;
  IF v_ca + COALESCE(NEW.exam_score,0) > 100 THEN
    v_reasons := v_reasons || jsonb_build_array(jsonb_build_object('rule', 'total_max_100', 'value', v_ca + COALESCE(NEW.exam_score,0)));
  END IF;

  IF jsonb_array_length(v_reasons) > 0 THEN
    PERFORM public.log_import_event(
      'publish_guard', NEW.id,
      v_reasons || jsonb_build_array(jsonb_build_object('attempted_status', NEW.status::text)),
      1);
    NEW.status := 'draft';
    NEW.published_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;