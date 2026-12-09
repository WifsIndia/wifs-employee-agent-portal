-- ===== Companies: internal vs partner =====
ALTER TABLE public.companies ADD COLUMN kind text NOT NULL DEFAULT 'internal', ADD COLUMN partner_type text;
ALTER TABLE public.companies ADD CONSTRAINT companies_kind_check CHECK (kind IN ('internal','partner'));
ALTER TABLE public.companies ADD CONSTRAINT companies_partner_type_check CHECK (partner_type IS NULL OR partner_type IN ('INSURER','MUTUAL_FUND_HOUSE','BANK','NBFC'));
UPDATE public.companies SET kind='partner', partner_type='INSURER' WHERE name IN ('Bajaj Life','Care Health','ManipalCigna','IndusInd','LIC');
UPDATE public.companies SET kind='partner', partner_type='MUTUAL_FUND_HOUSE' WHERE name='NJ';
UPDATE public.companies SET name='IndusInd General' WHERE name='IndusInd';
UPDATE public.companies SET name='LIC of India' WHERE name='LIC';
UPDATE public.companies SET name='NJ Mutual Fund' WHERE name='NJ';
CREATE POLICY "partner companies readable" ON public.companies FOR SELECT TO authenticated USING (kind = 'partner');
CREATE POLICY "admins manage partner companies" ON public.companies FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()) AND kind = 'partner') WITH CHECK (public.is_admin(auth.uid()) AND kind = 'partner');

-- ===== Helper role checks =====
CREATE OR REPLACE FUNCTION public.wifs_is_cm(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT _u IS NOT NULL AND public.has_role(_u, 'company_manager') AND NOT public.is_admin(_u) $$;
CREATE OR REPLACE FUNCTION public.wifs_uses_hierarchy(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT NOT (public.has_role(_u,'ado') OR public.has_role(_u,'agent')) OR public.has_role(_u,'manager') OR public.has_role(_u,'hr') $$;

-- ===== Categories / products =====
CREATE TABLE public.product_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code ~ '^[A-Z][A-Z0-9_]{1,40}$'),
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 80),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.partner_company_categories (
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.product_categories(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, category_id)
);
CREATE INDEX partner_company_categories_category_idx ON public.partner_company_categories(category_id);
CREATE TABLE public.products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id uuid NOT NULL REFERENCES public.product_categories(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX products_unique_name ON public.products(company_id, category_id, lower(name));
CREATE INDEX products_category_idx ON public.products(category_id);
GRANT SELECT ON public.product_categories, public.partner_company_categories, public.products TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.product_categories, public.partner_company_categories, public.products TO authenticated;
GRANT ALL ON public.product_categories, public.partner_company_categories, public.products TO service_role;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_company_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read categories" ON public.product_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage categories" ON public.product_categories FOR ALL TO authenticated USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
CREATE POLICY "read partner categories" ON public.partner_company_categories FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage partner categories" ON public.partner_company_categories FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()) AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND c.kind = 'partner'));
CREATE POLICY "read products" ON public.products FOR SELECT TO authenticated USING (true);
CREATE POLICY "admins manage products" ON public.products FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()) AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND c.kind = 'partner'));
CREATE TRIGGER products_updated_at BEFORE UPDATE ON public.products FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.product_categories (code, name, sort_order) VALUES
  ('HEALTH_INSURANCE','Health Insurance',1), ('LIFE_INSURANCE','Life Insurance',2),
  ('GENERAL_INSURANCE','General Insurance',3), ('MUTUAL_FUNDS','Mutual Funds',4), ('LOANS','Loans',5);
INSERT INTO public.partner_company_categories (company_id, category_id)
SELECT c.id, pc.id FROM public.companies c JOIN public.product_categories pc ON
  (c.name IN ('Care Health','ManipalCigna') AND pc.code='HEALTH_INSURANCE') OR
  (c.name IN ('Bajaj Life','LIC of India') AND pc.code='LIFE_INSURANCE') OR
  (c.name = 'IndusInd General' AND pc.code='GENERAL_INSURANCE') OR
  (c.name = 'NJ Mutual Fund' AND pc.code='MUTUAL_FUNDS')
WHERE c.kind = 'partner';

-- ===== Company Manager links (separate from staff company links) =====
CREATE TABLE public.company_manager_companies (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
CREATE INDEX company_manager_companies_company_idx ON public.company_manager_companies(company_id);
GRANT SELECT, INSERT, DELETE ON public.company_manager_companies TO authenticated;
GRANT ALL ON public.company_manager_companies TO service_role;
ALTER TABLE public.company_manager_companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read cm links" ON public.company_manager_companies FOR SELECT TO authenticated USING (public.is_admin(auth.uid()) OR user_id = auth.uid());
CREATE POLICY "admins add cm links" ON public.company_manager_companies FOR INSERT TO authenticated
  WITH CHECK (public.is_admin(auth.uid()) AND EXISTS (SELECT 1 FROM public.companies c WHERE c.id = company_id AND c.kind = 'partner'));
CREATE POLICY "admins remove cm links" ON public.company_manager_companies FOR DELETE TO authenticated USING (public.is_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.wifs_cm_company(_u uuid, _company uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$ SELECT public.wifs_is_cm(_u) AND EXISTS (SELECT 1 FROM public.company_manager_companies m WHERE m.user_id = _u AND m.company_id = _company) $$;

-- ===== Partner codes =====
CREATE TABLE public.partner_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE RESTRICT,
  agent_code text NOT NULL CHECK (char_length(trim(agent_code)) BETWEEN 1 AND 60),
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','INACTIVE','PENDING')),
  ado_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ado_id IS NULL OR ado_id <> user_id),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX partner_codes_code_unique ON public.partner_codes(company_id, lower(trim(agent_code))) WHERE end_date IS NULL;
CREATE UNIQUE INDEX partner_codes_current_unique ON public.partner_codes(user_id, company_id) WHERE end_date IS NULL;
CREATE INDEX partner_codes_ado_idx ON public.partner_codes(ado_id);
CREATE INDEX partner_codes_company_idx ON public.partner_codes(company_id);
GRANT SELECT ON public.partner_codes TO authenticated;
GRANT ALL ON public.partner_codes TO service_role;
ALTER TABLE public.partner_codes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read partner codes" ON public.partner_codes FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()) OR user_id = auth.uid() OR ado_id = auth.uid() OR public.wifs_cm_company(auth.uid(), company_id));
CREATE TRIGGER partner_codes_updated_at BEFORE UPDATE ON public.partner_codes FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.wifs_save_partner_code(_payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _uid uuid := auth.uid(); _id uuid := nullif(_payload->>'id','')::uuid; _old public.partner_codes;
  _user uuid := nullif(_payload->>'user_id','')::uuid; _company uuid := nullif(_payload->>'company_id','')::uuid;
  _code text := trim(coalesce(_payload->>'agent_code','')); _status text := upper(coalesce(nullif(_payload->>'status',''),'ACTIVE'));
  _ado uuid := nullif(_payload->>'ado_id','')::uuid; _new uuid; _warning text := NULL;
BEGIN
  IF _uid IS NULL OR NOT public.is_admin(_uid) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _id IS NOT NULL THEN
    SELECT * INTO _old FROM public.partner_codes WHERE id = _id AND end_date IS NULL FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'CODE_NOT_FOUND'; END IF;
    _user := _old.user_id; _company := _old.company_id;
  END IF;
  IF _user IS NULL OR _company IS NULL OR _code = '' THEN RAISE EXCEPTION 'CODE_REQUIRED'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.companies WHERE id = _company AND kind = 'partner') THEN RAISE EXCEPTION 'NOT_PARTNER'; END IF;
  IF _status NOT IN ('ACTIVE','INACTIVE','PENDING') THEN RAISE EXCEPTION 'CODE_REQUIRED'; END IF;
  IF _ado IS NOT NULL THEN
    IF _ado = _user THEN RAISE EXCEPTION 'ADO_SELF'; END IF;
    IF NOT public.has_role(_ado, 'ado') THEN RAISE EXCEPTION 'ADO_ROLE_REQUIRED'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.partner_codes WHERE user_id = _ado AND company_id = _company AND end_date IS NULL AND status = 'ACTIVE') THEN
      _warning := 'ADO_HAS_NO_CODE';
    END IF;
  END IF;
  BEGIN
    IF _id IS NULL THEN
      IF EXISTS (SELECT 1 FROM public.partner_codes WHERE user_id = _user AND company_id = _company AND end_date IS NULL) THEN RAISE EXCEPTION 'CODE_EXISTS'; END IF;
      INSERT INTO public.partner_codes(user_id, company_id, agent_code, status, ado_id, created_by)
      VALUES (_user, _company, _code, _status, _ado, _uid) RETURNING id INTO _new;
    ELSIF _old.ado_id IS DISTINCT FROM _ado THEN
      -- ADO change: keep the old row as history with an end date.
      UPDATE public.partner_codes SET end_date = greatest(current_date, start_date) WHERE id = _id;
      INSERT INTO public.partner_codes(user_id, company_id, agent_code, status, ado_id, created_by, start_date)
      VALUES (_user, _company, _code, _status, _ado, _uid, greatest(current_date, _old.start_date)) RETURNING id INTO _new;
    ELSE
      UPDATE public.partner_codes SET agent_code = _code, status = _status WHERE id = _id;
      _new := _id;
    END IF;
  EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'DUPLICATE_AGENT_CODE';
  END;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id, details)
  VALUES (_uid, CASE WHEN _id IS NULL THEN 'partner_code.create' ELSE 'partner_code.update' END, 'partner_codes', _new,
    jsonb_build_object('user_id', _user, 'company_id', _company, 'agent_code', _code, 'status', _status, 'ado_id', _ado, 'previous_ado_id', _old.ado_id));
  RETURN jsonb_build_object('id', _new, 'warning', _warning);
END; $$;

CREATE OR REPLACE FUNCTION public.wifs_end_partner_code(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_admin(auth.uid()) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  UPDATE public.partner_codes SET end_date = greatest(current_date, start_date), status = 'INACTIVE' WHERE id = _id AND end_date IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'CODE_NOT_FOUND'; END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id) VALUES (auth.uid(), 'partner_code.end', 'partner_codes', _id);
END; $$;

-- ===== Leads: category / company / product =====
ALTER TABLE public.leads ADD COLUMN category_id uuid REFERENCES public.product_categories(id) ON DELETE RESTRICT,
  ADD COLUMN partner_company_id uuid REFERENCES public.companies(id) ON DELETE RESTRICT,
  ADD COLUMN product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT;
CREATE INDEX leads_category_idx ON public.leads(category_id);
CREATE INDEX leads_partner_company_idx ON public.leads(partner_company_id);
CREATE INDEX leads_product_idx ON public.leads(product_id);
UPDATE public.leads l SET category_id = pc.id FROM public.product_categories pc WHERE pc.code = l.product_interest AND l.category_id IS NULL;
ALTER TABLE public.leads DROP CONSTRAINT leads_product_interest_valid;
COMMENT ON COLUMN public.leads.product_interest IS 'DEPRECATED: replaced by category_id; kept in sync automatically from the category code';

CREATE OR REPLACE FUNCTION public.wifs_lead_product_sync() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _cat public.product_categories; _prod public.products;
BEGIN
  IF NEW.category_id IS NULL AND NEW.product_interest IS NOT NULL THEN
    SELECT id INTO NEW.category_id FROM public.product_categories WHERE code = NEW.product_interest;
  END IF;
  SELECT * INTO _cat FROM public.product_categories WHERE id = NEW.category_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'CATEGORY_REQUIRED'; END IF;
  IF NOT _cat.active AND (TG_OP = 'INSERT' OR NEW.category_id IS DISTINCT FROM OLD.category_id) THEN RAISE EXCEPTION 'INACTIVE_CHOICE'; END IF;
  NEW.product_interest := _cat.code;
  IF NEW.partner_company_id IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.partner_company_id IS DISTINCT FROM OLD.partner_company_id OR NEW.category_id IS DISTINCT FROM OLD.category_id) THEN
    IF NOT EXISTS (SELECT 1 FROM public.companies c JOIN public.partner_company_categories x ON x.company_id = c.id
                   WHERE c.id = NEW.partner_company_id AND c.kind = 'partner' AND c.active AND x.category_id = NEW.category_id) THEN
      RAISE EXCEPTION 'INVALID_PRODUCT_CHOICE';
    END IF;
  END IF;
  IF NEW.product_id IS NOT NULL THEN
    IF NEW.partner_company_id IS NULL THEN RAISE EXCEPTION 'INVALID_PRODUCT_CHOICE'; END IF;
    SELECT * INTO _prod FROM public.products WHERE id = NEW.product_id;
    IF _prod.category_id <> NEW.category_id OR _prod.company_id <> NEW.partner_company_id THEN RAISE EXCEPTION 'INVALID_PRODUCT_CHOICE'; END IF;
    IF NOT _prod.active AND (TG_OP = 'INSERT' OR NEW.product_id IS DISTINCT FROM OLD.product_id) THEN RAISE EXCEPTION 'INACTIVE_CHOICE'; END IF;
  END IF;
  RETURN NEW;
END; $$;
CREATE TRIGGER leads_product_sync BEFORE INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.wifs_lead_product_sync();

-- create lead: store category / company / product
CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _customer uuid := nullif(_payload->>'customer_id','')::uuid; _lead uuid := gen_random_uuid(); _assignees uuid[];
BEGIN
 IF auth.uid() IS NULL OR public.wifs_is_cm(auth.uid()) OR NOT public.has_permission(auth.uid(),'leads','view') OR NOT public.has_permission(auth.uid(),'leads','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF _customer IS NOT NULL AND _payload->'customer' IS NOT NULL AND _payload->'customer'<>'null'::jsonb THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 IF _customer IS NULL THEN IF _payload->'customer' IS NULL OR _payload->'customer'='null'::jsonb THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
 IF nullif(_payload->'customer'->>'id','') IS NOT NULL THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 _customer := public.wifs_save_customer(_payload->'customer'); END IF;
 INSERT INTO public.leads(id,customer_id,product_interest,category_id,partner_company_id,product_id,status,owner_id,referral_id,lead_source,next_follow_up,next_action,notes,created_by)
 VALUES(_lead,_customer,nullif(_payload->>'product_interest',''),nullif(_payload->>'category_id','')::uuid,nullif(_payload->>'partner_company_id','')::uuid,nullif(_payload->>'product_id','')::uuid,
   coalesce(_payload->>'status','NEW'),(_payload->>'owner_id')::uuid,nullif(_payload->>'referral_id','')::uuid,nullif(_payload->>'lead_source',''),nullif(_payload->>'next_follow_up','')::date,nullif(trim(coalesce(_payload->>'next_action','')),''),nullif(_payload->>'notes',''),auth.uid());
 SELECT coalesce(array_agg(x.value::uuid), '{}'::uuid[]) INTO _assignees FROM jsonb_array_elements_text(coalesce(_payload->'assignee_ids','[]'::jsonb)) x(value);
 IF cardinality(_assignees) > 0 THEN
   PERFORM public.wifs_set_lead_assignees(_lead, array_prepend((_payload->>'owner_id')::uuid, _assignees));
 END IF;
 RETURN _lead;
END; $function$;

-- ===== Visibility =====
CREATE OR REPLACE FUNCTION public.wifs_lead_visible(_viewer uuid, _lead uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL AND (
    public.is_admin(_viewer)
    OR (public.wifs_is_cm(_viewer) AND EXISTS (
      SELECT 1 FROM public.leads l JOIN public.company_manager_companies m ON m.company_id = l.partner_company_id AND m.user_id = _viewer
      WHERE l.id = _lead))
    OR (NOT public.wifs_is_cm(_viewer) AND EXISTS (
      SELECT 1 FROM (
        SELECT l.owner_id AS uid FROM public.leads l WHERE l.id = _lead
        UNION
        SELECT a.user_id FROM public.lead_assignees a WHERE a.lead_id = _lead
      ) x
      WHERE x.uid = _viewer
        OR (public.wifs_uses_hierarchy(_viewer) AND public.is_in_hierarchy(_viewer, x.uid))
        OR EXISTS (SELECT 1 FROM public.partner_codes pc JOIN public.leads l ON l.id = _lead
                   WHERE pc.user_id = x.uid AND pc.ado_id = _viewer AND pc.end_date IS NULL AND pc.status = 'ACTIVE'
                     AND (l.partner_company_id IS NULL OR pc.company_id = l.partner_company_id))
    ))
  );
$function$;

CREATE OR REPLACE FUNCTION public.wifs_customer_visible(_viewer uuid, _customer uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL AND NOT public.wifs_is_cm(_viewer) AND (
    public.is_admin(_viewer)
    OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = _customer
      AND (c.created_by = _viewer OR (c.created_by IS NOT NULL AND public.wifs_uses_hierarchy(_viewer) AND public.is_in_hierarchy(_viewer, c.created_by))))
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.customer_id = _customer AND public.wifs_lead_visible(_viewer, l.id))
  );
$function$;

-- Company Manager: only name, mobile, city of customers on their visible leads
CREATE OR REPLACE FUNCTION public.wifs_cm_customers()
 RETURNS TABLE(id uuid, customer_code text, full_name text, primary_mobile text, city text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT c.id, c.customer_code, c.full_name, c.primary_mobile, c.city FROM public.customers c
  WHERE public.wifs_is_cm(auth.uid()) AND public.has_permission(auth.uid(), 'leads', 'view')
    AND EXISTS (SELECT 1 FROM public.leads l WHERE l.customer_id = c.id AND public.wifs_lead_visible(auth.uid(), l.id));
$$;
REVOKE EXECUTE ON FUNCTION public.wifs_cm_customers() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_cm_customers() TO authenticated;

-- Company Managers never own leads and cannot assign
CREATE OR REPLACE FUNCTION public.wifs_can_own_lead(_actor uuid, _owner uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _actor IS NOT NULL AND NOT public.wifs_is_cm(_actor) AND NOT public.wifs_is_cm(_owner) AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = _owner AND p.status = 'active' AND p.deleted_at IS NULL
      AND public.has_permission(p.id, 'leads', 'view')
      AND (p.id = _actor OR public.is_super_admin(_actor)
        OR (public.can_view_employee(_actor, p.id) AND public.in_company_scope(_actor, p.id))));
$function$;

CREATE OR REPLACE FUNCTION public.wifs_business_people()
 RETURNS TABLE(id uuid, full_name text, status employee_status, assignable boolean, referrable boolean, employee_code text, designation text, department text, manager_name text, can_follow_up boolean)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.id, p.full_name, p.status,
    public.wifs_can_own_lead(auth.uid(), p.id),
    NOT public.wifs_is_cm(auth.uid()) AND public.wifs_can_refer(auth.uid(), p.id),
    CASE WHEN public.wifs_is_cm(auth.uid()) THEN NULL ELSE p.employee_code END,
    CASE WHEN public.wifs_is_cm(auth.uid()) THEN NULL ELSE p.designation END,
    CASE WHEN public.wifs_is_cm(auth.uid()) THEN NULL ELSE d.name END,
    CASE WHEN public.wifs_is_cm(auth.uid()) THEN NULL ELSE m.full_name END,
    public.has_permission(p.id, 'leads', 'create') AND public.has_permission(p.id, 'leads', 'edit')
  FROM public.profiles p
  LEFT JOIN public.departments d ON d.id = p.department_id
  LEFT JOIN public.profiles m ON m.id = p.manager_id
  WHERE auth.uid() IS NOT NULL
    AND public.has_permission(auth.uid(), 'leads', 'view')
    AND p.deleted_at IS NULL
    AND CASE WHEN public.wifs_is_cm(auth.uid()) THEN
      p.id = auth.uid()
      OR EXISTS (SELECT 1 FROM public.partner_codes pc WHERE (pc.user_id = p.id OR pc.ado_id = p.id) AND pc.end_date IS NULL AND public.wifs_cm_company(auth.uid(), pc.company_id))
      OR EXISTS (SELECT 1 FROM public.leads l WHERE l.owner_id = p.id AND public.wifs_lead_visible(auth.uid(), l.id))
      OR EXISTS (SELECT 1 FROM public.lead_assignees a WHERE a.user_id = p.id AND public.wifs_lead_visible(auth.uid(), a.lead_id))
    ELSE
      (p.id = auth.uid() OR public.is_super_admin(auth.uid())
        OR (public.can_view_employee(auth.uid(), p.id) AND public.in_company_scope(auth.uid(), p.id))
        OR public.wifs_can_refer(auth.uid(), p.id))
    END;
$function$;

-- Partner-code directory for Company Managers / ADOs / admins (no phone or email)
CREATE OR REPLACE FUNCTION public.wifs_partner_people()
 RETURNS TABLE(code_id uuid, user_id uuid, full_name text, company_id uuid, company_name text, agent_code text, status text, ado_id uuid, ado_name text, start_date date, end_date date)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
  SELECT pc.id, pc.user_id, p.full_name, pc.company_id, c.name, pc.agent_code, pc.status, pc.ado_id, a.full_name, pc.start_date, pc.end_date
  FROM public.partner_codes pc
  JOIN public.profiles p ON p.id = pc.user_id
  JOIN public.companies c ON c.id = pc.company_id
  LEFT JOIN public.profiles a ON a.id = pc.ado_id
  WHERE auth.uid() IS NOT NULL AND p.deleted_at IS NULL
    AND (public.is_admin(auth.uid()) OR pc.user_id = auth.uid() OR pc.ado_id = auth.uid() OR public.wifs_cm_company(auth.uid(), pc.company_id));
$$;
REVOKE EXECUTE ON FUNCTION public.wifs_partner_people() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_partner_people() TO authenticated;

-- Follow-up actions for Company Managers
CREATE OR REPLACE FUNCTION public.wifs_business_access()
 RETURNS TABLE(record_kind text, id uuid, can_edit boolean, can_delete boolean, can_assign boolean, can_follow_up boolean)
 LANGUAGE sql STABLE SET search_path TO 'public'
AS $function$
  SELECT 'customer'::text, c.id,
    public.can_access_customer(auth.uid(), c.id, 'edit'),
    public.can_access_customer(auth.uid(), c.id, 'delete'), false, false
  FROM public.customers c
  UNION ALL
  SELECT 'lead'::text, l.id,
    public.can_access_lead(auth.uid(), l.id, 'edit'),
    public.can_access_lead(auth.uid(), l.id, 'delete'),
    public.can_access_lead(auth.uid(), l.id, 'approve') AND public.can_access_lead(auth.uid(), l.id, 'edit'),
    (public.has_permission(auth.uid(), 'leads', 'create') AND public.can_access_lead(auth.uid(), l.id, 'edit'))
      OR (public.wifs_is_cm(auth.uid()) AND public.can_access_lead(auth.uid(), l.id, 'view'))
  FROM public.leads l;
$function$;

CREATE OR REPLACE FUNCTION public.wifs_cm_record_follow_up(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _lead_id uuid := nullif(_payload->>'lead_id','')::uuid; _lead public.leads; _id uuid;
  _type text := upper(coalesce(_payload->>'interaction_type',''));
  _outcome text := upper(coalesce(_payload->>'outcome',''));
  _at timestamptz := coalesce(nullif(_payload->>'interaction_at','')::timestamptz, now());
  _notes text := trim(coalesce(_payload->>'summary',''));
  _next_action text := nullif(trim(coalesce(_payload->>'next_action','')),'');
  _next date := nullif(_payload->>'next_follow_up','')::date;
BEGIN
  IF auth.uid() IS NULL OR _lead_id IS NULL OR NOT public.wifs_is_cm(auth.uid()) OR NOT public.can_access_lead(auth.uid(), _lead_id, 'view') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _outcome <> 'IN_PROGRESS' THEN RAISE EXCEPTION 'CM_OUTCOME_NOT_ALLOWED'; END IF;
  SELECT * INTO _lead FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _lead.status IN ('CONVERTED','LOST') THEN RAISE EXCEPTION 'LEAD_CLOSED'; END IF;
  IF _type NOT IN ('CALL','MEETING','WHATSAPP','EMAIL','OTHER') OR length(_notes) = 0 OR length(_notes) > 5000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  IF _at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'FUTURE_INTERACTION'; END IF;
  IF _next_action IS NULL OR _next IS NULL THEN RAISE EXCEPTION 'NEXT_FOLLOW_UP_REQUIRED'; END IF;
  IF _next < public.wifs_business_today() THEN RAISE EXCEPTION 'PAST_FOLLOW_UP'; END IF;
  PERFORM set_config('wifs.lead_event', 'FOLLOW_UP', true);
  INSERT INTO public.lead_activities(lead_id, interaction_type, summary, created_by, interaction_at, outcome, next_action, next_follow_up, closing_notes)
  VALUES (_lead_id, _type, _notes, auth.uid(), _at, 'IN_PROGRESS', _next_action, _next, NULL) RETURNING id INTO _id;
  PERFORM set_config('wifs.lead_activity', _id::text, true);
  UPDATE public.leads SET status = 'IN_PROGRESS', next_action = _next_action, next_follow_up = _next WHERE id = _lead_id;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_activity', '', true);
  RETURN _id;
END; $function$;
REVOKE EXECUTE ON FUNCTION public.wifs_cm_record_follow_up(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_cm_record_follow_up(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_record_follow_up(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _lead_id uuid := nullif(_payload->>'lead_id','')::uuid; _lead public.leads; _id uuid;
  _type text := upper(coalesce(_payload->>'interaction_type',''));
  _outcome text := upper(coalesce(_payload->>'outcome',''));
  _at timestamptz := coalesce(nullif(_payload->>'interaction_at','')::timestamptz, now());
  _notes text := trim(coalesce(_payload->>'summary',''));
  _next_action text := nullif(trim(coalesce(_payload->>'next_action','')),'');
  _next date := nullif(_payload->>'next_follow_up','')::date;
  _closing text := nullif(trim(coalesce(_payload->>'closing_notes','')),'');
BEGIN
  IF public.wifs_is_cm(auth.uid()) THEN RETURN public.wifs_cm_record_follow_up(_payload); END IF;
  IF auth.uid() IS NULL OR _lead_id IS NULL OR NOT public.has_permission(auth.uid(),'leads','create') OR NOT public.can_access_lead(auth.uid(), _lead_id, 'edit') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO _lead FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _lead.status IN ('CONVERTED','LOST') THEN RAISE EXCEPTION 'LEAD_CLOSED'; END IF;
  IF _type NOT IN ('CALL','MEETING','WHATSAPP','EMAIL','OTHER') OR _outcome NOT IN ('IN_PROGRESS','CONVERTED','LOST') OR length(_notes) = 0 OR length(_notes) > 5000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  IF _at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'FUTURE_INTERACTION'; END IF;
  IF _outcome = 'IN_PROGRESS' THEN
    IF _next_action IS NULL OR _next IS NULL THEN RAISE EXCEPTION 'NEXT_FOLLOW_UP_REQUIRED'; END IF;
    IF _next < public.wifs_business_today() THEN RAISE EXCEPTION 'PAST_FOLLOW_UP'; END IF;
    _closing := NULL;
  ELSE
    _next := NULL; _next_action := NULL;
  END IF;
  PERFORM set_config('wifs.lead_event', 'FOLLOW_UP', true);
  INSERT INTO public.lead_activities(lead_id, interaction_type, summary, created_by, interaction_at, outcome, next_action, next_follow_up, closing_notes)
  VALUES (_lead_id, _type, _notes, auth.uid(), _at, _outcome, _next_action, _next, _closing) RETURNING id INTO _id;
  PERFORM set_config('wifs.lead_activity', _id::text, true);
  UPDATE public.leads SET status = _outcome, next_action = _next_action, next_follow_up = _next WHERE id = _lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_activity', '', true);
  RETURN _id;
END; $function$;

-- ===== Keep Company Managers out of staff content =====
CREATE OR REPLACE FUNCTION public.wifs_audience_ok(_all_roles boolean, _roles app_role[], _all_companies boolean, _companies uuid[])
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select auth.uid() is not null and not public.wifs_is_cm(auth.uid()) and (public.is_super_admin(auth.uid()) or (
    (_all_roles or exists (select 1 from public.user_roles where user_id = auth.uid() and role = any(coalesce(_roles,'{}'))))
    and (_all_companies or exists (select 1 from public.user_companies where user_id = auth.uid() and company_id = any(coalesce(_companies,'{}'))))));
$function$;
CREATE OR REPLACE FUNCTION public.can_access_company(_actor uuid, _company uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select not public.wifs_is_cm(_actor) and (_company is null or public.is_hr_or_admin(_actor) or public.in_company(_actor, _company))
$function$;
CREATE OR REPLACE FUNCTION public.notify_announcement()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    insert into public.notifications (user_id, title, body, link)
    select p.id, 'New announcement', new.title, '/announcements' from public.profiles p
    where p.status = 'active' and p.deleted_at is null and not public.wifs_is_cm(p.id)
      and (public.is_super_admin(p.id) or (
        (new.all_roles or exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = any(new.target_roles)))
        and (new.all_companies or exists (select 1 from public.user_companies c where c.user_id = p.id and c.company_id = any(new.company_ids)))));
  end if;
  return new;
end; $function$;
CREATE OR REPLACE FUNCTION public.meeting_employee_directory()
 RETURNS TABLE(id uuid, full_name text, email text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.id, p.full_name, p.email FROM public.profiles p
  WHERE p.status = 'active' AND p.deleted_at IS NULL AND auth.uid() IS NOT NULL AND NOT public.wifs_is_cm(auth.uid())
  ORDER BY p.full_name, p.email;
$function$;

-- ===== Roles & permissions =====
INSERT INTO public.roles (name, description, base_role, is_system, active)
SELECT 'Company Manager', 'Partner company staff — sees only their company''s leads', 'company_manager', true, true
WHERE NOT EXISTS (SELECT 1 FROM public.roles WHERE base_role = 'company_manager');
INSERT INTO public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT r.id, m.module, true, false, false, false, false FROM public.roles r CROSS JOIN (VALUES ('dashboard'),('notifications'),('leads')) m(module)
WHERE r.base_role = 'company_manager' ON CONFLICT DO NOTHING;
UPDATE public.role_permissions rp SET can_view = true, can_create = true, can_edit = true
FROM public.roles r WHERE r.id = rp.role_id AND r.base_role IN ('agent','ado','manager','employee') AND rp.module IN ('leads','customers');
UPDATE public.role_permissions rp SET can_approve = true
FROM public.roles r WHERE r.id = rp.role_id AND r.base_role = 'manager' AND rp.module = 'leads';
UPDATE public.role_permissions rp SET can_view = true, can_create = true
FROM public.roles r WHERE r.id = rp.role_id AND r.base_role = 'employee' AND rp.module = 'leave';

REVOKE EXECUTE ON FUNCTION public.wifs_save_partner_code(jsonb), public.wifs_end_partner_code(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_save_partner_code(jsonb), public.wifs_end_partner_code(uuid) TO authenticated;