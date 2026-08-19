ALTER TABLE public._import_staging ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._import_staging FROM anon, authenticated;
GRANT ALL ON public._import_staging TO service_role;
CREATE POLICY "_import_staging admin read" ON public._import_staging FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'super_admin') OR public.has_role(auth.uid(), 'ict_admin') OR public.has_role(auth.uid(), 'registry'));