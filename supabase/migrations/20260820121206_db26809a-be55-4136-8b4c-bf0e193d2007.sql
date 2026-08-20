ALTER TABLE public.results
  ADD COLUMN IF NOT EXISTS score_source text NOT NULL DEFAULT 'split';

ALTER TABLE public.results
  DROP CONSTRAINT IF EXISTS results_score_source_check;
ALTER TABLE public.results
  ADD CONSTRAINT results_score_source_check CHECK (score_source IN ('split','total_only'));

CREATE OR REPLACE FUNCTION public.validate_result_scores()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $$
DECLARE v_ca numeric;
BEGIN
  IF NEW.score_source = 'total_only' THEN
    -- The sheet supplied a single figure. It is stored whole in ca_score and
    -- surfaced as the TOTAL; CA components stay empty so nothing is invented.
    NEW.ca1 := NULL; NEW.ca2 := NULL; NEW.ca3 := NULL; NEW.ca4 := NULL;
    IF COALESCE(NEW.ca_score,0) < 0 OR COALESCE(NEW.ca_score,0) > 100 THEN
      RAISE EXCEPTION 'Total score must be between 0 and 100 (got %)', NEW.ca_score;
    END IF;
    IF NEW.exam_score IS NOT NULL THEN
      RAISE EXCEPTION 'A total-only result cannot carry a separate exam score';
    END IF;
    RETURN NEW;
  END IF;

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

DROP TRIGGER IF EXISTS trg_validate_result_scores ON public.results;
CREATE TRIGGER trg_validate_result_scores
  BEFORE INSERT OR UPDATE ON public.results
  FOR EACH ROW EXECUTE FUNCTION public.validate_result_scores();
