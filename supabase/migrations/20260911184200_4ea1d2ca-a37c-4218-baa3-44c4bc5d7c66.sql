REVOKE ALL ON FUNCTION public.next_receipt_serial(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.next_receipt_serial(integer) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.validate_result_scores() FROM PUBLIC, anon, authenticated;