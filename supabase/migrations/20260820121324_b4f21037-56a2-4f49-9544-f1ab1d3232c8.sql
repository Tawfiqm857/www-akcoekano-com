CREATE OR REPLACE FUNCTION public.validate_result_scores()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE v_ca numeric;
BEGIN
  IF NEW.score_source = 'total_only' THEN
    NEW.ca1 := NULL; NEW.ca2 := NULL; NEW.ca3 := NULL; NEW.ca4 := NULL;
    IF NEW.exam_score IS NOT NULL THEN
      RAISE EXCEPTION 'A total-only result cannot carry a separate exam score';
    END IF;
    RETURN NEW;
  END IF;

  -- Draft rows may hold figures that breach the 40/60 rule: that is exactly
  -- how an out-of-range sheet value is parked for correction. The rule is
  -- enforced the moment the row moves out of draft.
  IF NEW.status = 'draft' THEN RETURN NEW; END IF;

  IF COALESCE(NEW.ca1,0) > 40 OR COALESCE(NEW.ca2,0) > 40
     OR COALESCE(NEW.ca3,0) > 40 OR COALESCE(NEW.ca4,0) > 40 THEN
    RAISE EXCEPTION 'Each CA component must be 40 or below';
  END IF;

  v_ca := COALESCE(NEW.ca_score, COALESCE(NEW.ca1,0)+COALESCE(NEW.ca2,0)+COALESCE(NEW.ca3,0)+COALESCE(NEW.ca4,0));
  IF v_ca > 40 THEN
    RAISE EXCEPTION 'Continuous assessment total must be 40 or below (got %)', v_ca;
  END IF;
  IF COALESCE(NEW.exam_score,0) > 60 THEN
    RAISE EXCEPTION 'Examination score must be 60 or below (got %)', NEW.exam_score;
  END IF;
  IF v_ca + COALESCE(NEW.exam_score,0) > 100 THEN
    RAISE EXCEPTION 'Total score must be 100 or below';
  END IF;
  RETURN NEW;
END $$;