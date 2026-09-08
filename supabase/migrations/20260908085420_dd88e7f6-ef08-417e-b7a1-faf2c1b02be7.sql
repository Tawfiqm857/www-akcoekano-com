DELETE FROM public.result_history WHERE result_id IN (
  SELECT r.id FROM public.results r JOIN public.course_offerings co ON co.id = r.offering_id
  JOIN public.semesters s ON s.id = co.semester_id WHERE s.session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297');
DELETE FROM public.results WHERE offering_id IN (
  SELECT co.id FROM public.course_offerings co JOIN public.semesters s ON s.id = co.semester_id
  WHERE s.session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297');
DELETE FROM public.course_registrations WHERE offering_id IN (
  SELECT co.id FROM public.course_offerings co JOIN public.semesters s ON s.id = co.semester_id
  WHERE s.session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297');
DELETE FROM public.gpa_records WHERE semester_id IN (
  SELECT id FROM public.semesters WHERE session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297');
DELETE FROM public.course_offerings WHERE semester_id IN (
  SELECT id FROM public.semesters WHERE session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297');
DELETE FROM public.semesters WHERE session_id = '8b3300f5-98ec-4c99-97ab-39ca1643e297';
DELETE FROM public.academic_sessions WHERE id = '8b3300f5-98ec-4c99-97ab-39ca1643e297';