-- Placeholder zeros: whole-column zeros and whole-student zeros.
CREATE TEMP TABLE _placeholder_rows AS
WITH per_offering AS (
  SELECT offering_id
  FROM public.results
  GROUP BY offering_id
  HAVING COUNT(*) = COUNT(*) FILTER (
    WHERE COALESCE(ca_score,0) = 0 AND COALESCE(exam_score,0) = 0 AND COALESCE(raw_total,0) = 0
  )
), per_student AS (
  SELECT student_id
  FROM public.results
  GROUP BY student_id
  HAVING COUNT(*) = COUNT(*) FILTER (
    WHERE COALESCE(ca_score,0) = 0 AND COALESCE(exam_score,0) = 0 AND COALESCE(raw_total,0) = 0
  )
)
SELECT r.id, r.student_id, o.semester_id
FROM public.results r
JOIN public.course_offerings o ON o.id = r.offering_id
WHERE COALESCE(r.ca_score,0) = 0
  AND COALESCE(r.exam_score,0) = 0
  AND COALESCE(r.raw_total,0) = 0
  AND (r.offering_id IN (SELECT offering_id FROM per_offering)
       OR r.student_id IN (SELECT student_id FROM per_student));

UPDATE public.results r
   SET ca_score = NULL, exam_score = NULL, raw_total = NULL,
       ca1 = NULL, ca2 = NULL, ca3 = NULL, ca4 = NULL,
       status_code = 'INC'::public.result_status_code,
       status = 'draft'::public.result_status,
       published_at = NULL,
       correction_reason = 'Source sheet cell was blank / placeholder zero — no score recorded.'
  FROM _placeholder_rows p
 WHERE r.id = p.id;

DO $$
DECLARE v RECORD;
BEGIN
  FOR v IN SELECT DISTINCT student_id, semester_id FROM _placeholder_rows LOOP
    PERFORM public.recompute_semester_gpa(v.student_id, v.semester_id);
  END LOOP;
  FOR v IN SELECT DISTINCT student_id FROM _placeholder_rows LOOP
    PERFORM public.recompute_student_cgpa(v.student_id);
  END LOOP;
END $$;

DROP TABLE _placeholder_rows;