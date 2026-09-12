-- Trigger functions: fired by the database, never meant to be called by users
REVOKE EXECUTE ON FUNCTION public.fill_result_grade() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.log_result_change() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.sync_ca_total() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.on_result_published() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.on_result_published_after() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.notify_provosts_of_senate_item() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.notify_session_lifecycle() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.update_updated_at_column() FROM authenticated, anon;

-- Privileged routines the app only ever calls through the service role
REVOKE EXECUTE ON FUNCTION public.matriculate_application(uuid) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.next_transcript_serial(integer) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.admin_ensure_students(jsonb, boolean) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.svc_bulk_import_results(jsonb, boolean) FROM authenticated, anon;

-- Legacy / unused routines no client path should reach
REVOKE EXECUTE ON FUNCTION public.bulk_import_results(jsonb) FROM authenticated, anon;
REVOKE EXECUTE ON FUNCTION public.claim_pending_role_grants() FROM authenticated, anon;