ALTER TABLE public.leads ADD COLUMN IF NOT EXISTS converted_owner_id uuid REFERENCES public.profiles(id);
UPDATE public.leads SET converted_owner_id = owner_id WHERE status = 'CONVERTED' AND converted_owner_id IS NULL;

CREATE OR REPLACE FUNCTION public.set_lead_converted_owner() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'CONVERTED' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'CONVERTED') THEN
    NEW.converted_owner_id := NEW.owner_id;
  ELSIF TG_OP = 'UPDATE' THEN
    NEW.converted_owner_id := CASE WHEN NEW.status = 'CONVERTED' THEN OLD.converted_owner_id ELSE NULL END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER zz_leads_converted_owner BEFORE INSERT OR UPDATE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.set_lead_converted_owner();

ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_module_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_module_check CHECK (module = ANY (ARRAY['dashboard','staff','attendance','leave','payroll','locations','reports','settings','roles','employees','tasks','work_logs','documents','announcements','notifications','companies','business_activity','customers','leads','audit_logs','useful_links','tutorials','meetings','targets']));
INSERT INTO public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT id, 'targets', true, base_role::text IN ('super_admin','admin','manager','ado'), base_role::text IN ('super_admin','admin','manager','ado'), false, false
FROM public.roles WHERE base_role IS NOT NULL AND base_role::text <> 'company_manager'
ON CONFLICT DO NOTHING;

CREATE TABLE public.sales_targets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id),
  period_type text NOT NULL CHECK (period_type IN ('MONTHLY','QUARTERLY','HALF_YEARLY','YEARLY')),
  start_date date NOT NULL,
  end_date date NOT NULL,
  target_conversions integer CHECK (target_conversions IS NULL OR target_conversions >= 0),
  target_amount numeric CHECK (target_amount IS NULL OR target_amount >= 0),
  partner_company_id uuid REFERENCES public.companies(id),
  category_id uuid REFERENCES public.product_categories(id),
  include_team boolean NOT NULL DEFAULT false,
  set_by uuid REFERENCES public.profiles(id),
  notes text,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','CLOSED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date >= start_date),
  CHECK (coalesce(target_conversions,0) > 0 OR coalesce(target_amount,0) > 0)
);
CREATE INDEX sales_targets_employee_idx ON public.sales_targets(employee_id, status);
CREATE TABLE public.sales_target_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target_id uuid NOT NULL REFERENCES public.sales_targets(id),
  actor_id uuid REFERENCES public.profiles(id),
  event text NOT NULL,
  before jsonb,
  after jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sales_target_history_target_idx ON public.sales_target_history(target_id);
GRANT SELECT, INSERT, UPDATE ON public.sales_targets TO authenticated;
GRANT ALL ON public.sales_targets TO service_role;
GRANT SELECT ON public.sales_target_history TO authenticated;
GRANT ALL ON public.sales_target_history TO service_role;
ALTER TABLE public.sales_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_target_history ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.wifs_is_ado_of(_ado uuid, _agent uuid, _company uuid DEFAULT NULL) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.partner_codes pc WHERE pc.ado_id = _ado AND pc.user_id = _agent
    AND pc.status = 'ACTIVE' AND pc.end_date IS NULL AND (_company IS NULL OR pc.company_id = _company));
$$;

CREATE OR REPLACE FUNCTION public.wifs_can_set_target(_actor uuid, _emp uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _actor IS NOT NULL
    AND NOT public.has_role(_actor, 'company_manager')
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _emp AND role::text IN ('agent','ado','employee','manager'))
    AND (public.is_admin(_actor) OR public.is_super_admin(_actor)
      OR (public.has_role(_actor, 'manager') AND _actor <> _emp AND public.is_in_hierarchy(_actor, _emp))
      OR (public.has_role(_actor, 'ado') AND _actor <> _emp AND public.has_role(_emp, 'agent') AND public.wifs_is_ado_of(_actor, _emp)));
$$;

CREATE OR REPLACE FUNCTION public.wifs_target_visible(_actor uuid, _emp uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _actor IS NOT NULL AND NOT public.has_role(_actor, 'company_manager')
    AND (_actor = _emp OR public.wifs_can_set_target(_actor, _emp));
$$;
REVOKE EXECUTE ON FUNCTION public.wifs_is_ado_of(uuid, uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.wifs_can_set_target(uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.wifs_target_visible(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_is_ado_of(uuid, uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wifs_can_set_target(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wifs_target_visible(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "Targets visible to owner and setters" ON public.sales_targets FOR SELECT TO authenticated
  USING (public.wifs_target_visible(auth.uid(), employee_id));
CREATE POLICY "Targets created by allowed setters" ON public.sales_targets FOR INSERT TO authenticated
  WITH CHECK (public.wifs_can_set_target(auth.uid(), employee_id) AND public.has_permission(auth.uid(), 'targets', 'create'));
CREATE POLICY "Targets edited by allowed setters" ON public.sales_targets FOR UPDATE TO authenticated
  USING (public.wifs_can_set_target(auth.uid(), employee_id))
  WITH CHECK (public.wifs_can_set_target(auth.uid(), employee_id) AND public.has_permission(auth.uid(), 'targets', 'edit'));
CREATE POLICY "Target history follows target" ON public.sales_target_history FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.sales_targets t WHERE t.id = target_id AND public.wifs_target_visible(auth.uid(), t.employee_id)));

CREATE OR REPLACE FUNCTION public.guard_sales_target() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.set_by := coalesce(auth.uid(), NEW.set_by);
    NEW.created_at := now();
  ELSE
    NEW.set_by := OLD.set_by; NEW.created_at := OLD.created_at;
  END IF;
  NEW.updated_at := now();
  IF NEW.include_team AND NOT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = NEW.employee_id AND role::text IN ('ado','manager')) THEN
    NEW.include_team := false;
  END IF;
  IF NEW.partner_company_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.companies WHERE id = NEW.partner_company_id AND kind = 'partner') THEN
    RAISE EXCEPTION 'Choose a partner company';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER sales_targets_guard BEFORE INSERT OR UPDATE ON public.sales_targets FOR EACH ROW EXECUTE FUNCTION public.guard_sales_target();

CREATE OR REPLACE FUNCTION public.log_sales_target_history() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  INSERT INTO public.sales_target_history(target_id, actor_id, event, before, after)
  VALUES (NEW.id, auth.uid(),
    CASE WHEN TG_OP = 'INSERT' THEN 'CREATED'
         WHEN OLD.status <> NEW.status AND NEW.status = 'CLOSED' THEN 'CLOSED'
         WHEN OLD.status <> NEW.status THEN 'REOPENED' ELSE 'EDITED' END,
    CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NEW;
END $$;
CREATE TRIGGER sales_targets_history AFTER INSERT OR UPDATE ON public.sales_targets FOR EACH ROW EXECUTE FUNCTION public.log_sales_target_history();

CREATE OR REPLACE FUNCTION public.wifs_target_progress()
RETURNS TABLE(target_id uuid, achieved_conversions integer, achieved_amount numeric)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid();
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF public.has_role(_uid, 'company_manager') THEN RETURN; END IF;
  RETURN QUERY
  SELECT t.id,
    count(l.id)::integer,
    coalesce(sum(l.converted_amount), 0)::numeric
  FROM public.sales_targets t
  LEFT JOIN public.leads l
    ON l.status = 'CONVERTED'
   AND l.converted_date BETWEEN t.start_date AND t.end_date
   AND (t.partner_company_id IS NULL OR l.partner_company_id = t.partner_company_id)
   AND (t.category_id IS NULL OR l.category_id = t.category_id)
   AND (
     coalesce(l.converted_owner_id, l.owner_id) = t.employee_id
     OR (t.include_team AND (
       (public.has_role(t.employee_id, 'manager') AND public.is_in_hierarchy(t.employee_id, coalesce(l.converted_owner_id, l.owner_id)))
       OR (public.has_role(t.employee_id, 'ado') AND public.wifs_is_ado_of(t.employee_id, coalesce(l.converted_owner_id, l.owner_id), l.partner_company_id))
     ))
   )
  WHERE public.wifs_target_visible(_uid, t.employee_id)
  GROUP BY t.id;
END $$;
REVOKE EXECUTE ON FUNCTION public.wifs_target_progress() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_target_progress() TO authenticated, service_role;