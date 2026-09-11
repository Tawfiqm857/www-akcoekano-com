-- 1. Collision-free receipt serials
CREATE TABLE IF NOT EXISTS public.receipt_counters (
  year integer PRIMARY KEY,
  last_value integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.receipt_counters TO authenticated;
GRANT ALL ON public.receipt_counters TO service_role;
ALTER TABLE public.receipt_counters ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Staff read receipt counters" ON public.receipt_counters
  FOR SELECT TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['bursary','registry','super_admin','ict_admin']::app_role[]));

CREATE OR REPLACE FUNCTION public.next_receipt_serial(_year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _n integer;
BEGIN
  IF NOT public.has_any_role(auth.uid(), ARRAY['bursary','registry','super_admin','ict_admin']::app_role[]) THEN
    RAISE EXCEPTION 'Not authorized to issue receipts';
  END IF;

  INSERT INTO public.receipt_counters (year, last_value)
  VALUES (_year, 1)
  ON CONFLICT (year) DO UPDATE
    SET last_value = public.receipt_counters.last_value + 1,
        updated_at = now()
  RETURNING last_value INTO _n;

  RETURN 'AKCOE/' || _year::text || '/' || lpad(_n::text, 5, '0');
END;
$$;
REVOKE ALL ON FUNCTION public.next_receipt_serial(integer) FROM anon;
GRANT EXECUTE ON FUNCTION public.next_receipt_serial(integer) TO authenticated;

-- Continue past any serials already issued this year
INSERT INTO public.receipt_counters (year, last_value)
SELECT EXTRACT(YEAR FROM now())::int, COUNT(*)
FROM public.payment_proofs WHERE receipt_serial IS NOT NULL
ON CONFLICT (year) DO NOTHING;

-- 2. Editable required-document list
CREATE TABLE IF NOT EXISTS public.document_requirements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  audience text NOT NULL CHECK (audience IN ('applicant','student')),
  doc_type text NOT NULL,
  label text NOT NULL,
  is_required boolean NOT NULL DEFAULT true,
  order_index integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (audience, doc_type)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_requirements TO authenticated;
GRANT ALL ON public.document_requirements TO service_role;
ALTER TABLE public.document_requirements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read document requirements" ON public.document_requirements
  FOR SELECT TO authenticated USING (true);
CREATE POLICY "Registry manages document requirements" ON public.document_requirements
  FOR ALL TO authenticated
  USING (public.has_any_role(auth.uid(), ARRAY['registry','super_admin','ict_admin']::app_role[]))
  WITH CHECK (public.has_any_role(auth.uid(), ARRAY['registry','super_admin','ict_admin']::app_role[]));

CREATE TRIGGER update_document_requirements_updated_at
  BEFORE UPDATE ON public.document_requirements
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.document_requirements (audience, doc_type, label, is_required, order_index) VALUES
  ('applicant','passport','Passport photograph',true,1),
  ('applicant','olevel','O''Level result (WAEC / NECO / NABTEB)',true,2),
  ('applicant','birth_certificate','Birth certificate or age declaration',true,3),
  ('applicant','indigene','Indigene / state of origin letter',true,4),
  ('applicant','previous_certificate','Previous certificate or transcript',false,5),
  ('applicant','payment_proof','Payment receipt or teller',false,6),
  ('student','passport','Passport photograph',true,1),
  ('student','olevel','O''Level result (WAEC / NECO / NABTEB)',true,2),
  ('student','birth_certificate','Birth certificate or age declaration',true,3),
  ('student','indigene','Indigene / state of origin letter',true,4),
  ('student','payment_proof','Payment receipt or teller',false,5)
ON CONFLICT (audience, doc_type) DO NOTHING;