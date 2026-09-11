-- ============ documents ============
CREATE TYPE public.document_status AS ENUM ('pending','accepted','rejected');

CREATE TABLE public.documents (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  application_id uuid REFERENCES public.applications(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  file_name text NOT NULL,
  storage_path text NOT NULL UNIQUE,
  mime_type text,
  size_bytes integer,
  status public.document_status NOT NULL DEFAULT 'pending',
  review_notes text,
  reviewed_by uuid REFERENCES auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_owner_idx ON public.documents(owner_id);
CREATE INDEX documents_application_idx ON public.documents(application_id);
CREATE INDEX documents_student_idx ON public.documents(student_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT ALL ON public.documents TO service_role;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Owners read own documents" ON public.documents FOR SELECT TO authenticated
USING (owner_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','provost','bursary','dean','hod']::app_role[]));

CREATE POLICY "Owners upload own documents" ON public.documents FOR INSERT TO authenticated
WITH CHECK (owner_id = auth.uid() AND status = 'pending' AND reviewed_by IS NULL);

CREATE POLICY "Owners delete own pending documents" ON public.documents FOR DELETE TO authenticated
USING (owner_id = auth.uid() AND status <> 'accepted');

CREATE POLICY "Staff review documents" ON public.documents FOR UPDATE TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','provost','bursary']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','provost','bursary']::app_role[]));

CREATE POLICY "Staff delete documents" ON public.documents FOR DELETE TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry']::app_role[]));

CREATE TRIGGER documents_updated_at BEFORE UPDATE ON public.documents
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ fee items ============
CREATE TABLE public.fee_items (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.academic_sessions(id) ON DELETE CASCADE,
  audience text NOT NULL DEFAULT 'student',
  category text NOT NULL DEFAULT 'school_fees',
  title text NOT NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  level_id uuid REFERENCES public.levels(id),
  programme_id uuid REFERENCES public.programmes(id),
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fee_items_audience_chk CHECK (audience IN ('applicant','student')),
  CONSTRAINT fee_items_amount_chk CHECK (amount >= 0)
);
CREATE INDEX fee_items_session_idx ON public.fee_items(session_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.fee_items TO authenticated;
GRANT ALL ON public.fee_items TO service_role;
ALTER TABLE public.fee_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read fee items" ON public.fee_items FOR SELECT TO authenticated USING (true);
CREATE POLICY "Bursary manages fee items" ON public.fee_items FOR ALL TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]));

CREATE TRIGGER fee_items_updated_at BEFORE UPDATE ON public.fee_items
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ bank accounts ============
CREATE TABLE public.bank_accounts (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  bank_name text NOT NULL,
  account_name text NOT NULL,
  account_number text NOT NULL,
  instructions text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_accounts TO authenticated;
GRANT ALL ON public.bank_accounts TO service_role;
ALTER TABLE public.bank_accounts ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Signed-in users read bank accounts" ON public.bank_accounts FOR SELECT TO authenticated USING (is_active OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]));
CREATE POLICY "Bursary manages bank accounts" ON public.bank_accounts FOR ALL TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]));

CREATE TRIGGER bank_accounts_updated_at BEFORE UPDATE ON public.bank_accounts
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ payment proofs ============
CREATE TYPE public.proof_status AS ENUM ('pending','verified','rejected');

CREATE TABLE public.payment_proofs (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  student_id uuid REFERENCES public.students(id) ON DELETE SET NULL,
  application_id uuid REFERENCES public.applications(id) ON DELETE SET NULL,
  fee_item_id uuid REFERENCES public.fee_items(id) ON DELETE SET NULL,
  session_id uuid REFERENCES public.academic_sessions(id) ON DELETE SET NULL,
  purpose text NOT NULL,
  amount numeric(12,2) NOT NULL,
  bank_name text,
  teller_number text,
  paid_on date,
  document_id uuid REFERENCES public.documents(id) ON DELETE SET NULL,
  status public.proof_status NOT NULL DEFAULT 'pending',
  review_notes text,
  verified_by uuid REFERENCES auth.users(id),
  verified_at timestamptz,
  receipt_serial text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_proofs_amount_chk CHECK (amount > 0)
);
CREATE INDEX payment_proofs_user_idx ON public.payment_proofs(user_id);
CREATE INDEX payment_proofs_status_idx ON public.payment_proofs(status);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.payment_proofs TO authenticated;
GRANT ALL ON public.payment_proofs TO service_role;
ALTER TABLE public.payment_proofs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Payers read own proofs" ON public.payment_proofs FOR SELECT TO authenticated
USING (user_id = auth.uid() OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry','provost']::app_role[]));

CREATE POLICY "Payers submit own proofs" ON public.payment_proofs FOR INSERT TO authenticated
WITH CHECK (user_id = auth.uid() AND status = 'pending' AND verified_by IS NULL AND receipt_serial IS NULL);

CREATE POLICY "Payers edit own pending proofs" ON public.payment_proofs FOR UPDATE TO authenticated
USING (user_id = auth.uid() AND status = 'pending')
WITH CHECK (user_id = auth.uid() AND status = 'pending' AND verified_by IS NULL AND receipt_serial IS NULL);

CREATE POLICY "Payers delete own pending proofs" ON public.payment_proofs FOR DELETE TO authenticated
USING (user_id = auth.uid() AND status = 'pending');

CREATE POLICY "Bursary verifies proofs" ON public.payment_proofs FOR UPDATE TO authenticated
USING (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]))
WITH CHECK (public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','bursary','registry']::app_role[]));

CREATE TRIGGER payment_proofs_updated_at BEFORE UPDATE ON public.payment_proofs
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- receipt serial generator
CREATE OR REPLACE FUNCTION public.next_receipt_serial(_year integer)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_n integer;
BEGIN
  SELECT COUNT(*) + 1 INTO v_n FROM public.payment_proofs
  WHERE receipt_serial LIKE 'AKCOE/RCT/' || _year::text || '/%';
  RETURN 'AKCOE/RCT/' || _year::text || '/' || lpad(v_n::text, 5, '0');
END;
$$;

-- ============ storage policies for the private documents bucket ============
CREATE POLICY "Users manage own document files" ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Users read own document files" ON storage.objects FOR SELECT TO authenticated
USING (bucket_id = 'documents' AND ((storage.foldername(name))[1] = auth.uid()::text
  OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry','provost','bursary','dean','hod']::app_role[])));

CREATE POLICY "Users delete own document files" ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'documents' AND ((storage.foldername(name))[1] = auth.uid()::text
  OR public.has_any_role(auth.uid(), ARRAY['super_admin','ict_admin','registry']::app_role[])));
