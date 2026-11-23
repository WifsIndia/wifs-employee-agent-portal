CREATE OR REPLACE FUNCTION public.wifs_business_people()
RETURNS TABLE(id uuid, full_name text, status public.employee_status, assignable boolean, referrable boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.status, p.status = 'active', true
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL
    AND public.has_permission(auth.uid(), 'business_activity', 'view')
    AND p.deleted_at IS NULL
    AND (p.id = auth.uid() OR (public.can_view_employee(auth.uid(), p.id) AND public.in_company_scope(auth.uid(), p.id)));
$$;
REVOKE ALL ON FUNCTION public.wifs_business_people() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_business_people() TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_business_access()
RETURNS TABLE(record_kind text, id uuid, can_edit boolean, can_delete boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT 'customer'::text, c.id,
    public.can_access_customer(auth.uid(), c.id, 'edit'),
    public.can_access_customer(auth.uid(), c.id, 'delete')
  FROM public.customers c
  UNION ALL
  SELECT 'lead'::text, l.id,
    public.can_access_lead(auth.uid(), l.id, 'edit'),
    public.can_access_lead(auth.uid(), l.id, 'delete')
  FROM public.leads l;
$$;
REVOKE ALL ON FUNCTION public.wifs_business_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_business_access() TO authenticated;

ALTER FUNCTION public.guard_lead_assignment() SECURITY DEFINER;
