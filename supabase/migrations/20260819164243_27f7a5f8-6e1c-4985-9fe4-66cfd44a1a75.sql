-- Allow the server-side service role to run the result importer (server-only key).
CREATE OR REPLACE FUNCTION public.admin_bulk_import_results_authz_note() RETURNS void
LANGUAGE sql IMMUTABLE SET search_path = public, pg_temp AS $$ SELECT NULL::void $$;

-- Register students that appear on an official score sheet but have no record yet.
CREATE OR REPLACE FUNCTION public.admin_ensure_students(_payload jsonb, _dry_run boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
  v_matric text;
  v_dept uuid;
  v_prog uuid;
  v_level uuid;
  v_created int := 0;
  v_existing int := 0;
  v_skipped jsonb := '[]'::jsonb;
  v_idx int := 0;
BEGIN
  IF NOT (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry']::public.app_role[])
          OR current_user IN ('postgres','service_role')) THEN
    RAISE EXCEPTION 'Not authorized to register students';
  END IF;

  FOR v_row IN SELECT value FROM jsonb_array_elements(COALESCE(_payload->'students', '[]'::jsonb)) LOOP
    v_idx := v_idx + 1;
    v_matric := upper(btrim(COALESCE(v_row->>'matric_number','')));
    IF v_matric = '' THEN
      v_skipped := v_skipped || jsonb_build_object('row', v_idx, 'reason', 'missing matric number');
      CONTINUE;
    END IF;

    IF EXISTS (SELECT 1 FROM public.students WHERE upper(matric_number) = v_matric) THEN
      v_existing := v_existing + 1;
      CONTINUE;
    END IF;

    SELECT id INTO v_dept FROM public.departments WHERE upper(code) = upper(COALESCE(v_row->>'department_code','')) LIMIT 1;
    IF v_dept IS NULL THEN
      v_skipped := v_skipped || jsonb_build_object('row', v_idx, 'matric_number', v_matric, 'reason', 'unknown department code ' || COALESCE(v_row->>'department_code','')); 
      CONTINUE;
    END IF;

    SELECT id INTO v_prog FROM public.programmes WHERE department_id = v_dept ORDER BY created_at LIMIT 1;
    IF v_prog IS NULL THEN
      v_skipped := v_skipped || jsonb_build_object('row', v_idx, 'matric_number', v_matric, 'reason', 'department has no programme');
      CONTINUE;
    END IF;

    SELECT id INTO v_level FROM public.levels WHERE upper(code) = upper(COALESCE(v_row->>'level_code','L100')) LIMIT 1;
    IF v_level IS NULL THEN SELECT id INTO v_level FROM public.levels ORDER BY order_index LIMIT 1; END IF;

    IF NOT _dry_run THEN
      INSERT INTO public.students (matric_number, programme_id, department_id, current_level_id, entry_year, full_name, is_active)
      VALUES (v_matric, v_prog, v_dept, v_level,
              NULLIF(v_row->>'entry_year','')::int,
              NULLIF(btrim(COALESCE(v_row->>'full_name','')), ''),
              true);
    END IF;
    v_created := v_created + 1;
  END LOOP;

  RETURN jsonb_build_object('created', v_created, 'already_present', v_existing, 'skipped', v_skipped, 'dry_run', _dry_run);
END $$;

REVOKE ALL ON FUNCTION public.admin_ensure_students(jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_ensure_students(jsonb, boolean) TO service_role;

-- Staging table used by the importer holds student score data: lock it down.
ALTER TABLE public.uploaded_csv_files ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.uploaded_csv_files FROM anon, authenticated;
GRANT ALL ON public.uploaded_csv_files TO service_role;
DROP POLICY IF EXISTS "Import staff read uploaded sheets" ON public.uploaded_csv_files;
CREATE POLICY "Import staff read uploaded sheets" ON public.uploaded_csv_files
  FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry']::public.app_role[]));