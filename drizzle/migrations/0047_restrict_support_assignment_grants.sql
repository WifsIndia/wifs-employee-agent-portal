REVOKE ALL ON TABLE public.support_assignments FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.support_assignments TO authenticated;
GRANT ALL ON TABLE public.support_assignments TO service_role;