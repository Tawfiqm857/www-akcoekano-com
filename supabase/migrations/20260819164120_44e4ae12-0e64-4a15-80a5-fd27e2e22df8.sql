-- 1. Educational Guidance and Counselling department + programme, and move its students there.
DO $$
DECLARE v_fac uuid; v_dept uuid; v_prog uuid;
BEGIN
  SELECT faculty_id INTO v_fac FROM public.departments WHERE code = 'PSY' LIMIT 1;
  IF v_fac IS NULL THEN SELECT id INTO v_fac FROM public.faculties ORDER BY name LIMIT 1; END IF;

  SELECT id INTO v_dept FROM public.departments WHERE code = 'EGC' LIMIT 1;
  IF v_dept IS NULL THEN
    INSERT INTO public.departments (faculty_id, name, code)
    VALUES (v_fac, 'Educational Guidance and Counselling', 'EGC')
    RETURNING id INTO v_dept;
  END IF;

  SELECT id INTO v_prog FROM public.programmes WHERE code = 'BED-EGC' LIMIT 1;
  IF v_prog IS NULL THEN
    INSERT INTO public.programmes (department_id, name, code, duration_years, award_type, affiliated_institution)
    VALUES (v_dept, 'B.Ed. Educational Guidance and Counselling', 'BED-EGC', 4, 'degree', 'Federal University Dutsin-Ma')
    RETURNING id INTO v_prog;
  END IF;

  UPDATE public.students
     SET department_id = v_dept, programme_id = v_prog
   WHERE upper(matric_number) LIKE '%/EGC/%'
     AND department_id <> v_dept;
END $$;

-- 2. Saved column layouts per sheet (department + level + semester).
CREATE TABLE IF NOT EXISTS public.sheet_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid NOT NULL REFERENCES public.departments(id) ON DELETE CASCADE,
  level_id uuid NOT NULL REFERENCES public.levels(id) ON DELETE CASCADE,
  semester_id uuid NOT NULL REFERENCES public.semesters(id) ON DELETE CASCADE,
  visible_columns text[] NOT NULL DEFAULT ARRAY['total','grade']::text[],
  course_order text[] NOT NULL DEFAULT ARRAY[]::text[],
  updated_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department_id, level_id, semester_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.sheet_layouts TO authenticated;
GRANT ALL ON public.sheet_layouts TO service_role;
ALTER TABLE public.sheet_layouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read sheet layouts" ON public.sheet_layouts;
CREATE POLICY "Staff read sheet layouts" ON public.sheet_layouts
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Result staff manage sheet layouts" ON public.sheet_layouts;
CREATE POLICY "Result staff manage sheet layouts" ON public.sheet_layouts
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod']::public.app_role[]));

CREATE TRIGGER sheet_layouts_updated_at BEFORE UPDATE ON public.sheet_layouts
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- 3. Structural / score change requests that must travel the approval chain.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sheet_change_kind') THEN
    CREATE TYPE public.sheet_change_kind AS ENUM ('add_course','remove_course','edit_score','remove_result');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'sheet_change_stage') THEN
    CREATE TYPE public.sheet_change_stage AS ENUM ('pending_hod','pending_dean','pending_registry','applied','rejected');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.sheet_change_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind public.sheet_change_kind NOT NULL,
  department_id uuid REFERENCES public.departments(id) ON DELETE SET NULL,
  semester_id uuid REFERENCES public.semesters(id) ON DELETE SET NULL,
  level_id uuid REFERENCES public.levels(id) ON DELETE SET NULL,
  offering_id uuid REFERENCES public.course_offerings(id) ON DELETE SET NULL,
  result_id uuid REFERENCES public.results(id) ON DELETE SET NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  reason text,
  stage public.sheet_change_stage NOT NULL DEFAULT 'pending_hod',
  requested_by uuid NOT NULL REFERENCES auth.users(id),
  hod_approved_by uuid REFERENCES auth.users(id),
  hod_approved_at timestamptz,
  dean_approved_by uuid REFERENCES auth.users(id),
  dean_approved_at timestamptz,
  registry_approved_by uuid REFERENCES auth.users(id),
  registry_approved_at timestamptz,
  rejected_by uuid REFERENCES auth.users(id),
  rejected_at timestamptz,
  rejection_reason text,
  applied_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.sheet_change_requests TO authenticated;
GRANT ALL ON public.sheet_change_requests TO service_role;
ALTER TABLE public.sheet_change_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff read change requests" ON public.sheet_change_requests;
CREATE POLICY "Staff read change requests" ON public.sheet_change_requests
  FOR SELECT TO authenticated
  USING (
    requested_by = auth.uid()
    OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod']::public.app_role[])
  );

DROP POLICY IF EXISTS "Result staff raise change requests" ON public.sheet_change_requests;
CREATE POLICY "Result staff raise change requests" ON public.sheet_change_requests
  FOR INSERT TO authenticated
  WITH CHECK (
    requested_by = auth.uid()
    AND public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod','lecturer']::public.app_role[])
  );

DROP POLICY IF EXISTS "Approvers move change requests" ON public.sheet_change_requests;
CREATE POLICY "Approvers move change requests" ON public.sheet_change_requests
  FOR UPDATE TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod']::public.app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','examination_officer','dean','hod']::public.app_role[]));

CREATE TRIGGER sheet_change_requests_updated_at BEFORE UPDATE ON public.sheet_change_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX IF NOT EXISTS sheet_change_requests_stage_idx ON public.sheet_change_requests (stage, created_at DESC);