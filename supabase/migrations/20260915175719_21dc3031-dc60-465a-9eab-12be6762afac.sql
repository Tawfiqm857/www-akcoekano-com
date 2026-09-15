-- ============ 1. Student clearance ============
CREATE TABLE public.student_clearances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  documents_complete boolean NOT NULL DEFAULT false,
  registration_approved boolean NOT NULL DEFAULT false,
  records_verified boolean NOT NULL DEFAULT false,
  notes text,
  cleared_by uuid REFERENCES auth.users(id),
  cleared_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, session_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.student_clearances TO authenticated;
GRANT ALL ON public.student_clearances TO service_role;
ALTER TABLE public.student_clearances ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Students read own clearance" ON public.student_clearances
  FOR SELECT TO authenticated
  USING (student_id = public.current_student_id());

CREATE POLICY "Staff read clearances" ON public.student_clearances
  FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['registry','super_admin','ict_admin','bursary','dean','hod','examination_officer']::app_role[]));

CREATE POLICY "Registry manage clearances" ON public.student_clearances
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['registry','super_admin','ict_admin']::app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['registry','super_admin','ict_admin']::app_role[]));

CREATE TRIGGER update_student_clearances_updated_at
  BEFORE UPDATE ON public.student_clearances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE INDEX idx_student_clearances_session ON public.student_clearances(session_id);

-- ============ 2. Document layout templates ============
CREATE TABLE public.document_templates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('result_sheet','transcript')),
  name text NOT NULL,
  is_default boolean NOT NULL DEFAULT false,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  version integer NOT NULL DEFAULT 1,
  created_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, name)
);

CREATE UNIQUE INDEX idx_document_templates_one_default
  ON public.document_templates(kind) WHERE is_default;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_templates TO authenticated;
GRANT ALL ON public.document_templates TO service_role;
ALTER TABLE public.document_templates ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read templates" ON public.document_templates
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin manage templates" ON public.document_templates
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin']::app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin']::app_role[]));

CREATE TRIGGER update_document_templates_updated_at
  BEFORE UPDATE ON public.document_templates
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.document_template_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  template_id uuid NOT NULL REFERENCES public.document_templates(id) ON DELETE CASCADE,
  version integer NOT NULL,
  config jsonb NOT NULL,
  changed_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.document_template_versions TO authenticated;
GRANT ALL ON public.document_template_versions TO service_role;
ALTER TABLE public.document_template_versions ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Staff read template versions" ON public.document_template_versions
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "Super admin write template versions" ON public.document_template_versions
  FOR INSERT TO authenticated
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin']::app_role[]));

CREATE INDEX idx_document_template_versions_template ON public.document_template_versions(template_id, version DESC);

-- ============ 3. College-wide examination officer coverage ============
CREATE OR REPLACE FUNCTION public.eo_covers_offering(_user_id uuid, _offering_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.examination_officers eo
    WHERE eo.user_id = _user_id AND eo.scope_type = 'college'
  ) OR EXISTS (
    SELECT 1
    FROM public.course_offerings o
    JOIN public.courses c ON c.id = o.course_id
    LEFT JOIN public.departments d ON d.id = c.department_id
    JOIN public.examination_officers eo ON eo.user_id = _user_id
    WHERE o.id = _offering_id
      AND (
        (eo.scope_type = 'department' AND eo.scope_id = c.department_id)
        OR (eo.scope_type = 'faculty' AND eo.scope_id = d.faculty_id)
        OR (eo.scope_type = 'programme' AND EXISTS (
              SELECT 1 FROM public.programmes p
              WHERE p.id = eo.scope_id AND p.department_id = c.department_id))
      )
  )
$$;