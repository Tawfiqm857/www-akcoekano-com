CREATE OR REPLACE FUNCTION public.resolve_department_from_matric(_matric text, _fallback text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_seg text;
  v_code text;
  v_id uuid;
BEGIN
  FOREACH v_seg IN ARRAY string_to_array(upper(coalesce(_matric,'')), '/') LOOP
    v_code := CASE v_seg
      WHEN 'ARB' THEN 'ARA'
      WHEN 'ARA' THEN 'ARA'
      WHEN 'COMPT' THEN 'CSC'
      WHEN 'COM' THEN 'CSC'
      WHEN 'CSC' THEN 'CSC'
      WHEN 'ISS' THEN 'ISL'
      WHEN 'ISL' THEN 'ISL'
      WHEN 'SOC' THEN 'SOCI'
      WHEN 'SOCI' THEN 'SOCI'
      WHEN 'PHE' THEN 'KHE'
      WHEN 'KHE' THEN 'KHE'
      ELSE v_seg
    END;
    SELECT id INTO v_id FROM public.departments WHERE upper(code) = v_code LIMIT 1;
    IF v_id IS NOT NULL THEN RETURN v_id; END IF;
  END LOOP;

  IF _fallback IS NOT NULL THEN
    SELECT id INTO v_id FROM public.departments WHERE upper(code) = upper(_fallback) LIMIT 1;
  END IF;
  RETURN v_id;
END $$;

CREATE OR REPLACE FUNCTION public.admin_bulk_import_results(_payload jsonb, _dry_run boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid;
  v_session_name text;
  v_publish boolean;
  v_default_dept text;
  v_session_id uuid;
  v_row jsonb;
  v_idx int := 0;
  v_matric text;
  v_course_code text;
  v_course_title text;
  v_units int;
  v_category text;
  v_contact int;
  v_ca numeric;
  v_exam numeric;
  v_ca1 numeric; v_ca2 numeric; v_ca3 numeric; v_ca4 numeric;
  v_source text;
  v_status_code text;
  v_student_id uuid;
  v_dept_id uuid;
  v_level_id uuid;
  v_prog_id uuid;
  v_semester_id uuid;
  v_course_id uuid;
  v_offering_id uuid;
  v_registration_id uuid;
  v_result_id uuid;
  v_sem_created int := 0;
  v_courses_created int := 0;
  v_offerings_created int := 0;
  v_regs_created int := 0;
  v_results_created int := 0;
  v_results_updated int := 0;
  v_students_created int := 0;
  v_drafts int := 0;
  v_errors jsonb := '[]'::jsonb;
  v_flagged jsonb := '[]'::jsonb;
  v_students uuid[] := ARRAY[]::uuid[];
  v_sid uuid;
  v_start date;
  v_incomplete boolean;
  v_out_of_range boolean;
  v_pub boolean;
BEGIN
  IF NOT (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry']::public.app_role[])
          OR current_user IN ('postgres','service_role')) THEN
    RAISE EXCEPTION 'Not authorized to import results';
  END IF;

  v_actor := COALESCE(auth.uid(), (SELECT user_id FROM public.user_roles WHERE role = 'super_admin'::public.app_role ORDER BY created_at LIMIT 1));
  v_session_name := COALESCE(_payload->>'session_name', '');
  v_publish := COALESCE((_payload->>'publish')::boolean, true);
  v_default_dept := NULLIF(_payload->>'department_code','');

  IF v_session_name = '' THEN RAISE EXCEPTION 'session_name is required'; END IF;

  PERFORM set_config('app.import_mode', 'true', true);

  SELECT id INTO v_session_id FROM public.academic_sessions WHERE name = v_session_name LIMIT 1;
  IF v_session_id IS NULL THEN
    v_start := make_date(COALESCE(NULLIF(regexp_replace(v_session_name, '\D.*$', ''), '')::int, EXTRACT(YEAR FROM CURRENT_DATE)::int), 9, 1);
    IF _dry_run THEN
      v_session_id := gen_random_uuid();
    ELSE
      INSERT INTO public.academic_sessions (name, start_date, end_date, status)
      VALUES (v_session_name, v_start, v_start + INTERVAL '11 months', 'archived')
      RETURNING id INTO v_session_id;
    END IF;
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(COALESCE(_payload->'rows', '[]'::jsonb)) LOOP
    v_idx := v_idx + 1;
    v_matric := upper(btrim(COALESCE(v_row->>'matric_number','')));
    v_course_code := upper(btrim(COALESCE(v_row->>'course_code','')));
    v_course_title := NULLIF(btrim(COALESCE(v_row->>'course_title','')), '');
    v_units := COALESCE(NULLIF(v_row->>'credit_units','')::int, 2);
    v_category := COALESCE(NULLIF(v_row->>'category',''), 'subject_major');
    v_contact := COALESCE(NULLIF(v_row->>'contact_no','')::int, 1);
    v_status_code := upper(COALESCE(NULLIF(v_row->>'status_code',''), 'OK'));

    IF v_matric = '' OR v_course_code = '' THEN
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'reason', 'matric_number and course_code are required');
      CONTINUE;
    END IF;
    IF v_status_code NOT IN ('OK','ABS','INC','WH') THEN
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'matric_number', v_matric, 'reason', 'invalid status_code ' || v_status_code);
      CONTINUE;
    END IF;

    SELECT s.id, s.department_id, s.current_level_id
      INTO v_student_id, v_dept_id, v_level_id
    FROM public.students s WHERE upper(s.matric_number) = v_matric LIMIT 1;

    -- No profile yet: create one from the sheet so no result is ever orphaned.
    IF v_student_id IS NULL THEN
      v_dept_id := public.resolve_department_from_matric(v_matric, COALESCE(NULLIF(v_row->>'department_code',''), v_default_dept));
      IF v_dept_id IS NULL THEN
        v_errors := v_errors || jsonb_build_object('row', v_idx, 'matric_number', v_matric,
          'reason', 'cannot tell which department this matric number belongs to');
        CONTINUE;
      END IF;

      SELECT id INTO v_prog_id FROM public.programmes WHERE department_id = v_dept_id ORDER BY created_at LIMIT 1;
      IF v_prog_id IS NULL THEN
        v_errors := v_errors || jsonb_build_object('row', v_idx, 'matric_number', v_matric, 'reason', 'department has no programme');
        CONTINUE;
      END IF;

      SELECT id INTO v_level_id FROM public.levels
        WHERE upper(code) = upper(COALESCE(NULLIF(v_row->>'level_code',''), 'L' || (GREATEST(v_contact,1) * 100)::text)) LIMIT 1;
      IF v_level_id IS NULL THEN SELECT id INTO v_level_id FROM public.levels ORDER BY order_index LIMIT 1; END IF;

      IF _dry_run THEN
        v_student_id := gen_random_uuid();
      ELSE
        INSERT INTO public.students (matric_number, programme_id, department_id, current_level_id,
                                     entry_session_id, entry_year, full_name, is_active, default_password_changed)
        VALUES (v_matric, v_prog_id, v_dept_id, v_level_id, v_session_id,
                NULLIF(regexp_replace(v_session_name, '\D.*$', ''), '')::int,
                NULLIF(btrim(COALESCE(v_row->>'full_name','')), ''), true, false)
        RETURNING id INTO v_student_id;
      END IF;
      v_students_created := v_students_created + 1;
    ELSIF NULLIF(btrim(COALESCE(v_row->>'full_name','')), '') IS NOT NULL AND NOT _dry_run THEN
      UPDATE public.students SET full_name = COALESCE(full_name, btrim(v_row->>'full_name'))
        WHERE id = v_student_id;
    END IF;

    -- Scores are stored EXACTLY as supplied. Nothing is split, scaled or clamped.
    v_ca1 := NULLIF(v_row->>'ca1','')::numeric;
    v_ca2 := NULLIF(v_row->>'ca2','')::numeric;
    v_ca3 := NULLIF(v_row->>'ca3','')::numeric;
    v_ca4 := NULLIF(v_row->>'ca4','')::numeric;
    v_exam := NULLIF(v_row->>'exam','')::numeric;
    v_source := 'split';

    IF v_ca1 IS NOT NULL OR v_ca2 IS NOT NULL OR v_ca3 IS NOT NULL OR v_ca4 IS NOT NULL THEN
      v_ca := COALESCE(v_ca1,0) + COALESCE(v_ca2,0) + COALESCE(v_ca3,0) + COALESCE(v_ca4,0);
    ELSIF v_row ? 'ca' THEN
      v_ca := NULLIF(v_row->>'ca','')::numeric;
      v_ca1 := v_ca;
    ELSE
      -- Sheet supplied only a single figure: keep it whole as the TOTAL.
      v_ca := NULLIF(v_row->>'score','')::numeric;
      IF v_ca IS NOT NULL AND v_exam IS NULL THEN v_source := 'total_only'; END IF;
      v_ca1 := NULL;
    END IF;

    IF v_source = 'total_only' THEN
      v_ca1 := NULL; v_ca2 := NULL; v_ca3 := NULL; v_ca4 := NULL; v_exam := NULL;
    END IF;

    IF COALESCE(v_ca,0) < 0 OR COALESCE(v_ca,0) > 100
       OR COALESCE(v_exam,0) < 0 OR COALESCE(v_exam,0) > 100
       OR (COALESCE(v_ca,0) + COALESCE(v_exam,0)) > 100 THEN
      v_errors := v_errors || jsonb_build_object('row', v_idx, 'matric_number', v_matric,
        'reason', 'scores out of range: CA ' || COALESCE(v_ca,0) || ', Exam ' || COALESCE(v_exam,0));
      CONTINUE;
    END IF;

    -- Tolerant import. A row with no figure at all loads as a DRAFT flagged INC.
    -- A split row breaching the 40/60 rule also loads, as a DRAFT for correction.
    v_incomplete := (v_ca IS NULL AND v_exam IS NULL);
    v_out_of_range := (v_source = 'split' AND (COALESCE(v_ca,0) > 40 OR COALESCE(v_exam,0) > 60));
    IF v_incomplete AND v_status_code = 'OK' THEN v_status_code := 'INC'; END IF;
    v_pub := v_publish AND NOT v_incomplete AND NOT v_out_of_range;
    IF NOT v_pub THEN v_drafts := v_drafts + 1; END IF;
    IF v_out_of_range THEN
      v_flagged := v_flagged || jsonb_build_object('row', v_idx, 'matric_number', v_matric,
        'course_code', v_course_code, 'reason', 'CA ' || COALESCE(v_ca,0) || ' / Exam ' || COALESCE(v_exam,0)
        || ' breaches the 40/60 rule — loaded as draft for correction');
    ELSIF v_incomplete THEN
      v_flagged := v_flagged || jsonb_build_object('row', v_idx, 'matric_number', v_matric,
        'course_code', v_course_code, 'reason', 'no score supplied — loaded as draft (INC)');
    END IF;

    SELECT id INTO v_semester_id FROM public.semesters
      WHERE session_id = v_session_id AND contact_number = v_contact LIMIT 1;
    IF v_semester_id IS NULL THEN
      IF _dry_run THEN
        v_semester_id := gen_random_uuid();
      ELSE
        INSERT INTO public.semesters (session_id, type, start_date, end_date, is_current, label, contact_number, registration_open)
        SELECT v_session_id,
               (CASE WHEN v_contact % 2 = 1 THEN 'first' ELSE 'second' END)::semester_type,
               a.start_date, a.end_date, false, 'Contact ' || v_contact, v_contact, false
        FROM public.academic_sessions a WHERE a.id = v_session_id
        RETURNING id INTO v_semester_id;
        v_sem_created := v_sem_created + 1;
      END IF;
    END IF;

    SELECT id INTO v_course_id FROM public.courses
      WHERE department_id = v_dept_id AND upper(code) = v_course_code LIMIT 1;
    IF v_course_id IS NULL THEN
      SELECT id INTO v_course_id FROM public.courses
        WHERE upper(code) = v_course_code LIMIT 1;
    END IF;
    IF v_course_id IS NULL THEN
      IF _dry_run THEN
        v_course_id := gen_random_uuid();
        v_courses_created := v_courses_created + 1;
      ELSE
        INSERT INTO public.courses (department_id, code, title, credit_units, level_id, semester_type, category, is_active)
        VALUES (v_dept_id, v_course_code, COALESCE(v_course_title, v_course_code), v_units, v_level_id,
                (CASE WHEN v_contact % 2 = 1 THEN 'first' ELSE 'second' END)::semester_type, v_category, true)
        RETURNING id INTO v_course_id;
        v_courses_created := v_courses_created + 1;
      END IF;
    END IF;

    IF NOT _dry_run THEN
      SELECT id INTO v_offering_id FROM public.course_offerings
        WHERE course_id = v_course_id AND semester_id = v_semester_id LIMIT 1;
      IF v_offering_id IS NULL THEN
        INSERT INTO public.course_offerings (course_id, semester_id, max_students)
        VALUES (v_course_id, v_semester_id, 500) RETURNING id INTO v_offering_id;
        v_offerings_created := v_offerings_created + 1;
      END IF;

      SELECT id INTO v_registration_id FROM public.course_registrations
        WHERE student_id = v_student_id AND offering_id = v_offering_id LIMIT 1;
      IF v_registration_id IS NULL THEN
        INSERT INTO public.course_registrations (student_id, offering_id, status)
        VALUES (v_student_id, v_offering_id, 'approved') RETURNING id INTO v_registration_id;
        v_regs_created := v_regs_created + 1;
      END IF;

      SELECT id INTO v_result_id FROM public.results
        WHERE student_id = v_student_id AND offering_id = v_offering_id LIMIT 1;
      IF v_result_id IS NULL THEN
        INSERT INTO public.results (
          registration_id, student_id, offering_id, ca_score, exam_score,
          ca1, ca2, ca3, ca4, score_source,
          status, status_code, published_at, submitted_by, submitted_at,
          correction_requested, correction_reason,
          hod_approved_by, hod_approved_at, dean_approved_by, dean_approved_at,
          registry_approved_by, registry_approved_at
        ) VALUES (
          v_registration_id, v_student_id, v_offering_id, v_ca, v_exam,
          v_ca1, v_ca2, v_ca3, v_ca4, v_source,
          (CASE WHEN v_pub THEN 'published' ELSE 'draft' END)::result_status,
          v_status_code::result_status_code,
          (CASE WHEN v_pub THEN now() ELSE NULL END),
          v_actor, now(),
          v_out_of_range,
          (CASE WHEN v_out_of_range THEN 'Score outside the 40/60 rule on the source sheet.' END),
          (CASE WHEN v_pub THEN v_actor END), (CASE WHEN v_pub THEN now() END),
          (CASE WHEN v_pub THEN v_actor END), (CASE WHEN v_pub THEN now() END),
          (CASE WHEN v_pub THEN v_actor END), (CASE WHEN v_pub THEN now() END)
        );
        v_results_created := v_results_created + 1;
      ELSE
        UPDATE public.results
          SET ca_score = v_ca, exam_score = v_exam,
              ca1 = v_ca1, ca2 = v_ca2, ca3 = v_ca3, ca4 = v_ca4,
              score_source = v_source,
              status_code = v_status_code::result_status_code,
              correction_requested = v_out_of_range,
              correction_reason = (CASE WHEN v_out_of_range THEN 'Score outside the 40/60 rule on the source sheet.' ELSE correction_reason END),
              status = (CASE WHEN v_incomplete OR v_out_of_range THEN 'draft'::result_status ELSE status END),
              published_at = (CASE WHEN v_incomplete OR v_out_of_range THEN NULL ELSE published_at END)
          WHERE id = v_result_id;
        v_results_updated := v_results_updated + 1;
      END IF;

      v_students := array_append(v_students, v_student_id);
    ELSE
      v_results_created := v_results_created + 1;
    END IF;
  END LOOP;

  IF NOT _dry_run THEN
    FOREACH v_sid IN ARRAY (SELECT ARRAY(SELECT DISTINCT unnest(v_students))) LOOP
      PERFORM public.recompute_student_cgpa(v_sid);
    END LOOP;

    INSERT INTO public.audit_logs (actor_id, action, entity, entity_id, metadata)
    VALUES (v_actor, 'bulk_import', 'results', NULL,
            jsonb_build_object('session', v_session_name, 'rows', v_idx,
                               'results_created', v_results_created,
                               'results_updated', v_results_updated,
                               'students_created', v_students_created,
                               'drafts', v_drafts));
  END IF;

  RETURN jsonb_build_object(
    'dry_run', _dry_run,
    'session_name', v_session_name,
    'rows_read', v_idx,
    'semesters_created', v_sem_created,
    'courses_created', v_courses_created,
    'offerings_created', v_offerings_created,
    'registrations_created', v_regs_created,
    'students_created', v_students_created,
    'results_created', v_results_created,
    'results_updated', v_results_updated,
    'drafts', v_drafts,
    'flagged', v_flagged,
    'errors', v_errors
  );
END;
$function$;