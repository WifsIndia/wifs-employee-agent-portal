-- Enforce duplicate-mobile checks even when the customers table is written directly.
-- The normal save RPC may explicitly confirm a visible match; direct table writes cannot.
CREATE OR REPLACE FUNCTION public.guard_customer_mobiles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _mobile text := regexp_replace(coalesce(NEW.primary_mobile, ''), '[^0-9]', '', 'g');
  _alternate text := regexp_replace(coalesce(NEW.alternate_mobile, ''), '[^0-9]', '', 'g');
  _number text;
  _duplicate uuid;
BEGIN
  IF TG_OP = 'UPDATE'
    AND _mobile = coalesce(OLD.primary_mobile_normalized, regexp_replace(OLD.primary_mobile, '[^0-9]', '', 'g'))
    AND _alternate = regexp_replace(coalesce(OLD.alternate_mobile, ''), '[^0-9]', '', 'g') THEN
    RETURN NEW;
  END IF;

  FOR _number IN
    SELECT DISTINCT n FROM unnest(ARRAY[_mobile, _alternate]) n WHERE n <> '' ORDER BY n
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(_number, 0));
  END LOOP;

  SELECT c.id INTO _duplicate
  FROM public.customers c
  WHERE (TG_OP = 'INSERT' OR c.id <> OLD.id)
    AND (c.primary_mobile_normalized IN (_mobile, nullif(_alternate, ''))
      OR nullif(regexp_replace(coalesce(c.alternate_mobile, ''), '[^0-9]', '', 'g'), '') IN (_mobile, nullif(_alternate, '')))
  LIMIT 1;

  IF _duplicate IS NOT NULL
    AND coalesce(current_setting('wifs.customer_duplicate_confirmed', true), '') <> 'true' THEN
    RAISE EXCEPTION 'DUPLICATE_MOBILE';
  END IF;
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.guard_customer_mobiles() FROM public, anon, authenticated;
CREATE TRIGGER customers_guard_mobiles
BEFORE INSERT OR UPDATE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.guard_customer_mobiles();

-- Read-only customer audit history, populated only by the trigger below.
CREATE TABLE public.customer_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL,
  customer_code text NOT NULL,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  actor_name text,
  action text NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'DELETE')),
  old_values jsonb,
  new_values jsonb,
  changed_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.customer_history TO authenticated;
GRANT ALL ON public.customer_history TO service_role;
ALTER TABLE public.customer_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY customer_history_scoped_read ON public.customer_history
FOR SELECT TO authenticated
USING (
  public.is_admin(auth.uid())
  OR (public.has_role(auth.uid(), 'manager') AND public.can_access_customer(auth.uid(), customer_id, 'view'))
);
CREATE INDEX customer_history_customer_idx ON public.customer_history(customer_id, changed_at DESC, id);

CREATE OR REPLACE FUNCTION public.log_customer_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _old_all jsonb;
  _new_all jsonb;
  _old_changes jsonb;
  _new_changes jsonb;
  _actor_name text;
BEGIN
  SELECT p.full_name INTO _actor_name FROM public.profiles p WHERE p.id = auth.uid();

  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.customer_history(customer_id, customer_code, actor_id, actor_name, action, old_values, new_values)
    VALUES (NEW.id, NEW.customer_code, auth.uid(), _actor_name, 'INSERT', NULL, to_jsonb(NEW) - 'updated_at');
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    INSERT INTO public.customer_history(customer_id, customer_code, actor_id, actor_name, action, old_values, new_values)
    VALUES (OLD.id, OLD.customer_code, auth.uid(), _actor_name, 'DELETE', to_jsonb(OLD) - 'updated_at', NULL);
    RETURN OLD;
  END IF;

  _old_all := to_jsonb(OLD) - 'updated_at';
  _new_all := to_jsonb(NEW) - 'updated_at';
  SELECT
    coalesce(jsonb_object_agg(o.key, o.value), '{}'::jsonb),
    coalesce(jsonb_object_agg(n.key, n.value), '{}'::jsonb)
  INTO _old_changes, _new_changes
  FROM jsonb_each(_old_all) o
  JOIN jsonb_each(_new_all) n ON n.key = o.key
  WHERE o.value IS DISTINCT FROM n.value;

  IF _old_changes = '{}'::jsonb AND _new_changes = '{}'::jsonb THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.customer_history(customer_id, customer_code, actor_id, actor_name, action, old_values, new_values)
  VALUES (NEW.id, NEW.customer_code, auth.uid(), _actor_name, 'UPDATE', _old_changes, _new_changes);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.log_customer_history() FROM public, anon, authenticated;
CREATE TRIGGER customers_log_history
AFTER INSERT OR UPDATE OR DELETE ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.log_customer_history();

-- Preserve the existing visible-match warning/confirmation while allowing the
-- trigger to distinguish that reviewed save from an unreviewed direct write.
CREATE OR REPLACE FUNCTION public.wifs_save_customer(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  _id uuid := nullif(_payload->>'id', '')::uuid;
  _mobile text := regexp_replace(coalesce(_payload->>'primary_mobile', ''), '[^0-9]', '', 'g');
  _alternate text := regexp_replace(coalesce(_payload->>'alternate_mobile', ''), '[^0-9]', '', 'g');
  _action text;
  _number text;
  _dup text;
  _changed boolean := true;
  _old public.customers;
BEGIN
  _action := CASE WHEN _id IS NULL THEN 'create' ELSE 'edit' END;
  IF auth.uid() IS NULL
    OR NOT public.has_permission(auth.uid(), 'customers', 'view')
    OR NOT public.has_permission(auth.uid(), 'customers', _action) THEN
    RAISE EXCEPTION 'NOT_ALLOWED';
  END IF;
  IF length(trim(coalesce(_payload->>'full_name', ''))) = 0
    OR length(_mobile) NOT BETWEEN 6 AND 20
    OR (_alternate <> '' AND length(_alternate) NOT BETWEEN 6 AND 20) THEN
    RAISE EXCEPTION 'INVALID_CUSTOMER';
  END IF;
  FOR _number IN
    SELECT DISTINCT n FROM unnest(ARRAY[_mobile, _alternate]) n WHERE n <> '' ORDER BY n
  LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended(_number, 0));
  END LOOP;
  IF _id IS NOT NULL THEN
    SELECT * INTO _old FROM public.customers WHERE id = _id;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
    _changed := coalesce(_old.primary_mobile_normalized, regexp_replace(_old.primary_mobile, '[^0-9]', '', 'g')) IS DISTINCT FROM _mobile
      OR regexp_replace(coalesce(_old.alternate_mobile, ''), '[^0-9]', '', 'g') IS DISTINCT FROM _alternate;
  END IF;
  IF _changed THEN
    _dup := public.wifs_mobile_duplicate_state(_mobile, _alternate, _id);
    IF _dup = 'restricted' THEN RAISE EXCEPTION 'DUPLICATE_MOBILE_RESTRICTED'; END IF;
    IF _dup = 'visible' AND NOT coalesce((_payload->>'allow_duplicate')::boolean, false) THEN
      RAISE EXCEPTION 'DUPLICATE_MOBILE';
    END IF;
    IF _dup = 'visible' AND coalesce((_payload->>'allow_duplicate')::boolean, false) THEN
      PERFORM set_config('wifs.customer_duplicate_confirmed', 'true', true);
    END IF;
  END IF;

  IF _id IS NULL THEN
    INSERT INTO public.customers(full_name, primary_mobile, alternate_mobile, email, city, created_by)
    VALUES (
      trim(_payload->>'full_name'), trim(_payload->>'primary_mobile'),
      nullif(trim(_payload->>'alternate_mobile'), ''), nullif(trim(_payload->>'email'), ''),
      nullif(trim(_payload->>'city'), ''), auth.uid()
    ) RETURNING id INTO _id;
  ELSE
    UPDATE public.customers
    SET full_name = trim(_payload->>'full_name'), primary_mobile = trim(_payload->>'primary_mobile'),
      alternate_mobile = nullif(trim(_payload->>'alternate_mobile'), ''),
      email = nullif(trim(_payload->>'email'), ''), city = nullif(trim(_payload->>'city'), '')
    WHERE id = _id;
    IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  END IF;
  PERFORM set_config('wifs.customer_duplicate_confirmed', '', true);
  RETURN _id;
END;
$function$;

-- This is the exact current-record form of the leads UPDATE policy's checks.
CREATE OR REPLACE FUNCTION public.wifs_can_edit_lead(_viewer uuid, _lead uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  SELECT _viewer IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.leads l
    WHERE l.id = _lead
      AND public.can_access_lead(_viewer, l.id, 'edit')
      AND public.can_access_customer(_viewer, l.customer_id, 'view')
      AND (
        l.owner_id = _viewer
        OR public.is_super_admin(_viewer)
        OR (public.can_view_employee(_viewer, l.owner_id) AND public.in_company_scope(_viewer, l.owner_id))
      )
  );
$function$;
REVOKE EXECUTE ON FUNCTION public.wifs_can_edit_lead(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_can_edit_lead(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.wifs_business_access()
RETURNS TABLE(record_kind text, id uuid, can_edit boolean, can_delete boolean, can_assign boolean, can_follow_up boolean)
LANGUAGE sql
STABLE
SET search_path = public
AS $function$
  SELECT 'customer'::text, c.id,
    public.can_access_customer(auth.uid(), c.id, 'edit'),
    public.can_access_customer(auth.uid(), c.id, 'delete'), false, false
  FROM public.customers c
  UNION ALL
  SELECT 'lead'::text, l.id,
    public.wifs_can_edit_lead(auth.uid(), l.id),
    public.can_access_lead(auth.uid(), l.id, 'delete'),
    public.can_access_lead(auth.uid(), l.id, 'approve') AND public.wifs_can_edit_lead(auth.uid(), l.id),
    (public.has_permission(auth.uid(), 'leads', 'create') AND public.can_access_lead(auth.uid(), l.id, 'edit'))
      OR (public.wifs_is_cm(auth.uid()) AND public.can_access_lead(auth.uid(), l.id, 'view'))
  FROM public.leads l;
$function$;

-- Owner changes require a reason supplied by the reassignment RPC, regardless
-- of whether the attempted update came from the app or the table API.
CREATE OR REPLACE FUNCTION public.guard_lead_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
    AND length(trim(coalesce(current_setting('wifs.lead_reason', true), ''))) = 0 THEN
    RAISE EXCEPTION 'REASSIGN_REASON_REQUIRED';
  END IF;
  NEW.id := OLD.id;
  NEW.lead_code := OLD.lead_code;
  NEW.created_by := OLD.created_by;
  NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.wifs_reassign_lead(_lead uuid, _owner uuid, _reason text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $function$
DECLARE
  _row public.leads;
  _why text := nullif(trim(coalesce(_reason, '')), '');
BEGIN
  IF auth.uid() IS NULL
    OR NOT public.can_access_lead(auth.uid(), _lead, 'approve')
    OR NOT public.wifs_can_edit_lead(auth.uid(), _lead) THEN
    RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED';
  END IF;
  IF _why IS NULL THEN RAISE EXCEPTION 'REASSIGN_REASON_REQUIRED'; END IF;
  IF length(_why) > 1000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  SELECT * INTO _row FROM public.leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  IF _row.owner_id = _owner THEN RAISE EXCEPTION 'SAME_OWNER'; END IF;
  PERFORM set_config('wifs.lead_event', 'REASSIGN', true);
  PERFORM set_config('wifs.lead_reason', _why, true);
  UPDATE public.leads SET owner_id = _owner WHERE id = _lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_reason', '', true);
  RETURN jsonb_build_object('lead_id', _lead, 'notified', _owner <> auth.uid());
END;
$function$;

-- Assigned-user edits preserve the owner. Ownership changes must use the
-- reassignment RPC above, which supplies the required reason and notification.
CREATE OR REPLACE FUNCTION public.wifs_set_lead_assignees(_lead uuid, _users uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  _uid uuid := auth.uid();
  _row public.leads;
  _old uuid[];
  _new uuid[];
  _added uuid[];
  _removed uuid[];
  _u uuid;
  _is_new boolean;
  _first uuid;
  _customer text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}'::uuid[]) INTO _new
  FROM unnest(coalesce(_users, '{}'::uuid[])) x WHERE x IS NOT NULL;
  IF cardinality(_new) = 0 THEN RAISE EXCEPTION 'ASSIGNEE_REQUIRED'; END IF;
  IF cardinality(_new) > 50 THEN RAISE EXCEPTION 'TOO_MANY_ASSIGNEES'; END IF;
  SELECT * INTO _row FROM public.leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT coalesce(array_agg(user_id), '{}'::uuid[]) INTO _old FROM public.lead_assignees WHERE lead_id = _lead;
  _is_new := _row.created_by = _uid AND _row.created_at = now() AND _old <@ ARRAY[_row.owner_id];
  IF NOT _is_new
    AND NOT (public.wifs_can_edit_lead(_uid, _lead) AND public.can_access_lead(_uid, _lead, 'approve')) THEN
    RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED';
  END IF;
  IF NOT _row.owner_id = ANY(_new) THEN RAISE EXCEPTION 'REASSIGN_REASON_REQUIRED'; END IF;
  _first := _row.owner_id;

  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO _added FROM unnest(_new) x WHERE NOT x = ANY(_old);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO _removed FROM unnest(_old) x WHERE NOT x = ANY(_new);
  FOREACH _u IN ARRAY _added LOOP
    IF NOT public.wifs_can_own_lead(_uid, _u) THEN RAISE EXCEPTION 'INVALID_LEAD_OWNER'; END IF;
    IF _u <> _uid AND NOT public.has_permission(_uid, 'business_activity', 'approve') THEN
      RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED';
    END IF;
  END LOOP;

  DELETE FROM public.lead_assignees WHERE lead_id = _lead AND user_id = ANY(_removed) AND user_id <> _first;
  INSERT INTO public.lead_assignees(lead_id, user_id, assigned_by)
  SELECT _lead, x, _uid FROM unnest(_added) x ON CONFLICT DO NOTHING;

  SELECT c.full_name INTO _customer FROM public.customers c WHERE c.id = _row.customer_id;
  INSERT INTO public.notifications(user_id, title, body, link)
  SELECT x, 'Lead assigned to you: ' || _row.lead_code,
    concat_ws(' · ', 'Customer: ' || coalesce(_customer, 'Unavailable'),
      'Product: ' || initcap(replace(lower(_row.product_interest), '_', ' ')),
      'Next action: ' || coalesce(_row.next_action, 'Not set'),
      'Next follow-up: ' || coalesce(to_char(_row.next_follow_up, 'DD Mon YYYY'), 'Not scheduled')),
    '/leads/' || _lead
  FROM unnest(_added) x
  WHERE x <> _uid AND x <> _first;

  RETURN jsonb_build_object('lead_id', _lead, 'owner_id', _first, 'added', to_jsonb(_added), 'removed', to_jsonb(_removed));
END;
$function$;
