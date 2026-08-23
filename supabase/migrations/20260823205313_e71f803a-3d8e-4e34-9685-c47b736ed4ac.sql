-- 1. Dedicated column for sheets that supplied a single combined figure.
ALTER TABLE public.results
  ADD COLUMN IF NOT EXISTS raw_total numeric
  CONSTRAINT results_raw_total_check CHECK (raw_total IS NULL OR (raw_total >= 0 AND raw_total <= 100));

-- 2. Grade must come from the raw total when that is what the sheet gave us.
CREATE OR REPLACE FUNCTION public.fill_result_grade()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE g RECORD; total NUMERIC;
BEGIN
  IF NEW.status_code IS DISTINCT FROM 'OK' THEN
    NEW.grade := NEW.status_code::TEXT;
    NEW.grade_point := 0;
    RETURN NEW;
  END IF;
  total := COALESCE(NEW.raw_total, COALESCE(NEW.ca_score,0) + COALESCE(NEW.exam_score,0));
  SELECT * INTO g FROM public.compute_grade(total);
  NEW.grade := g.grade;
  NEW.grade_point := g.grade_point;
  RETURN NEW;
END; $function$;

DROP TRIGGER IF EXISTS trg_result_grade ON public.results;
CREATE TRIGGER trg_result_grade
  BEFORE INSERT OR UPDATE OF ca_score, exam_score, raw_total, status_code
  ON public.results FOR EACH ROW EXECUTE FUNCTION public.fill_result_grade();

-- 3. Validation: a total-only row keeps only raw_total.
CREATE OR REPLACE FUNCTION public.validate_result_scores()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public'
AS $function$
DECLARE v_ca numeric;
BEGIN
  IF NEW.score_source = 'total_only' THEN
    NEW.ca1 := NULL; NEW.ca2 := NULL; NEW.ca3 := NULL; NEW.ca4 := NULL;
    IF NEW.exam_score IS NOT NULL THEN
      RAISE EXCEPTION 'A total-only result cannot carry a separate exam score';
    END IF;
    -- The single sheet figure lives in raw_total, never in the CA column.
    IF NEW.raw_total IS NULL AND NEW.ca_score IS NOT NULL THEN
      NEW.raw_total := NEW.ca_score;
    END IF;
    NEW.ca_score := NULL;
    RETURN NEW;
  END IF;

  NEW.raw_total := NULL;

  -- Draft rows may hold figures that breach the 40/60 rule: that is exactly
  -- how an out-of-range sheet value is parked for correction.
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
END $function$;

-- 4. Park the published rows that breach the caps as drafts for correction.
UPDATE public.results
   SET status = 'draft',
       published_at = NULL,
       correction_requested = true,
       correction_reason = 'Score breaches the 40 CA / 60 exam rule on the source sheet — awaiting correction.'
 WHERE score_source = 'split'
   AND status <> 'draft'
   AND (ca_score > 40 OR exam_score > 60
        OR COALESCE(ca1,0) > 40 OR COALESCE(ca2,0) > 40 OR COALESCE(ca3,0) > 40 OR COALESCE(ca4,0) > 40);

-- 5. Move the combined figure out of the CA column for every total-only row.
UPDATE public.results
   SET raw_total = ca_score,
       ca_score = NULL
 WHERE score_source = 'total_only'
   AND ca_score IS NOT NULL;

-- 6. total_score now prefers the raw sheet total.
ALTER TABLE public.results DROP COLUMN total_score;
ALTER TABLE public.results
  ADD COLUMN total_score numeric
  GENERATED ALWAYS AS (COALESCE(raw_total, COALESCE(ca_score,0) + COALESCE(exam_score,0))) STORED;