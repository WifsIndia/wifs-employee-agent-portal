CREATE OR REPLACE FUNCTION public.wifs_target_people()
RETURNS TABLE(id uuid, full_name text, role text, can_set boolean)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF public.has_role(_uid, 'company_manager') THEN RETURN; END IF;
  RETURN QUERY
  SELECT p.id, p.full_name,
    (SELECT ur.role::text FROM public.user_roles ur WHERE ur.user_id = p.id AND ur.role::text IN ('manager','ado','agent','employee')
      ORDER BY array_position(ARRAY['manager','ado','agent','employee'], ur.role::text) LIMIT 1),
    public.wifs_can_set_target(_uid, p.id)
  FROM public.profiles p
  WHERE p.deleted_at IS NULL AND (p.id = _uid OR public.wifs_can_set_target(_uid, p.id))
  ORDER BY p.full_name;
END $$;
REVOKE EXECUTE ON FUNCTION public.wifs_target_people() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_target_people() TO authenticated, service_role;