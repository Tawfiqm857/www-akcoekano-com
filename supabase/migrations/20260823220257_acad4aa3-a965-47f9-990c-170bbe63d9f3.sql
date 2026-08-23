DROP FUNCTION IF EXISTS public.log_import_event(text, uuid, jsonb, integer);

REVOKE INSERT ON public.import_logs FROM authenticated;
DROP POLICY IF EXISTS "Result staff can write import logs" ON public.import_logs;

CREATE OR REPLACE FUNCTION public.validate_result_scores()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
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
      INSERT INTO public.import_logs (source, result_id, actor_id, rows_read, rows_rejected, reasons)
      VALUES ('publish_guard', NEW.id, auth.uid(), 1, 1,
        jsonb_build_array(jsonb_build_object(
          'rule', 'total_max_100',
          'value', NEW.raw_total,
          'attempted_status', NEW.status::text)));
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
    INSERT INTO public.import_logs (source, result_id, actor_id, rows_read, rows_rejected, reasons)
    VALUES ('publish_guard', NEW.id, auth.uid(), 1, 1,
      v_reasons || jsonb_build_array(jsonb_build_object('attempted_status', NEW.status::text)));
    NEW.status := 'draft';
    NEW.published_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;