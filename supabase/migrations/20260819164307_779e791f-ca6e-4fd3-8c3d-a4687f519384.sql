DROP FUNCTION IF EXISTS public.admin_bulk_import_results_authz_note();

-- Server-side (service-role) entry point for the result importer.
CREATE OR REPLACE FUNCTION public.svc_bulk_import_results(_payload jsonb, _dry_run boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_out jsonb;
BEGIN
  IF current_user NOT IN ('postgres','service_role') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  SELECT public.admin_bulk_import_results(_payload, _dry_run) INTO v_out;
  RETURN v_out;
END $$;

REVOKE ALL ON FUNCTION public.svc_bulk_import_results(jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.svc_bulk_import_results(jsonb, boolean) TO service_role;
REVOKE ALL ON FUNCTION public.admin_ensure_students(jsonb, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_ensure_students(jsonb, boolean) TO service_role;