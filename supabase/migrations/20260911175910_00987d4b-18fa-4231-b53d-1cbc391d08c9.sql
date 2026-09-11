CREATE OR REPLACE FUNCTION public.next_receipt_serial(_year integer)
RETURNS text
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
  SELECT 'AKCOE/RCT/' || _year::text || '/' || lpad((
    SELECT COUNT(*) + 1 FROM public.payment_proofs
    WHERE receipt_serial LIKE 'AKCOE/RCT/' || _year::text || '/%'
  )::text, 5, '0');
$$;

REVOKE ALL ON FUNCTION public.next_receipt_serial(integer) FROM anon;
