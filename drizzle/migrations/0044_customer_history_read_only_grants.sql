REVOKE ALL ON TABLE public.customer_history FROM public, anon, authenticated;
GRANT SELECT ON public.customer_history TO authenticated;
GRANT ALL ON public.customer_history TO service_role;
CREATE INDEX customer_history_actor_idx ON public.customer_history(actor_id);
