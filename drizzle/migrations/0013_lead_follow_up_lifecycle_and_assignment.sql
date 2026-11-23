
ALTER TABLE public.leads
  ADD COLUMN next_action text,
  ADD COLUMN assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN assigned_at timestamptz,
  ADD COLUMN previous_owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
UPDATE public.leads SET assigned_at = created_at, assigned_by = created_by WHERE assigned_at IS NULL;
ALTER TABLE public.leads ADD CONSTRAINT leads_next_action_length CHECK (next_action IS NULL OR char_length(next_action) <= 500);
CREATE INDEX leads_owner_follow_up_idx ON public.leads(owner_id, next_follow_up) WHERE status NOT IN ('CONVERTED','LOST');

ALTER TABLE public.lead_activities
  ADD COLUMN interaction_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN outcome text,
  ADD COLUMN next_action text,
  ADD COLUMN next_follow_up date,
  ADD COLUMN closing_notes text;
UPDATE public.lead_activities SET interaction_at = created_at;
ALTER TABLE public.lead_activities DROP CONSTRAINT lead_activities_interaction_type_check;
ALTER TABLE public.lead_activities ADD CONSTRAINT lead_activities_interaction_type_check CHECK (interaction_type IN ('CALL','MEETING','WHATSAPP','EMAIL','OTHER','NOTE'));
ALTER TABLE public.lead_activities ADD CONSTRAINT lead_activities_outcome_check CHECK (outcome IS NULL OR outcome IN ('IN_PROGRESS','CONVERTED','LOST'));
ALTER TABLE public.lead_activities ADD CONSTRAINT lead_activities_in_progress_next CHECK (outcome IS DISTINCT FROM 'IN_PROGRESS' OR (next_follow_up IS NOT NULL AND nullif(trim(next_action),'') IS NOT NULL));
ALTER TABLE public.lead_activities ADD CONSTRAINT lead_activities_text_lengths CHECK (char_length(coalesce(next_action,'')) <= 500 AND char_length(coalesce(closing_notes,'')) <= 5000);
CREATE INDEX lead_activities_lead_interaction_idx ON public.lead_activities(lead_id, interaction_at DESC);

CREATE OR REPLACE FUNCTION public.guard_lead_activity_update() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  NEW.id := OLD.id; NEW.lead_id := OLD.lead_id; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  NEW.interaction_at := OLD.interaction_at; NEW.outcome := OLD.outcome; NEW.next_action := OLD.next_action; NEW.next_follow_up := OLD.next_follow_up;
  RETURN NEW;
END; $$;

CREATE TABLE public.lead_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  actor_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  event text NOT NULL CHECK (event IN ('CREATED','REASSIGNED','RESCHEDULED','FOLLOW_UP_RECORDED','STATUS_CHANGED','UPDATED')),
  from_owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  to_owner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  from_status text, to_status text,
  from_follow_up date, to_follow_up date,
  from_next_action text, to_next_action text,
  reason text,
  activity_id uuid REFERENCES public.lead_activities(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.lead_history TO authenticated;
GRANT ALL ON public.lead_history TO service_role;
ALTER TABLE public.lead_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY lead_history_scoped_read ON public.lead_history FOR SELECT TO authenticated USING (public.can_access_lead(auth.uid(), lead_id, 'view'));
CREATE INDEX lead_history_lead_idx ON public.lead_history(lead_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.wifs_business_today() RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (now() AT TIME ZONE coalesce((SELECT s.timezone FROM public.organization_settings s LIMIT 1), 'Asia/Kolkata'))::date;
$$;
REVOKE ALL ON FUNCTION public.wifs_business_today() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_business_today() TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_can_own_lead(_actor uuid, _owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _actor IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = _owner AND p.status = 'active' AND p.deleted_at IS NULL
      AND public.has_permission(p.id, 'business_activity', 'view')
      AND (p.id = _actor OR public.is_super_admin(_actor)
        OR (public.can_view_employee(_actor, p.id) AND public.in_company_scope(_actor, p.id))));
$$;
REVOKE ALL ON FUNCTION public.wifs_can_own_lead(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.guard_lead_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _owner_changed boolean; _referral_changed boolean; _uid uuid := auth.uid();
BEGIN
  IF TG_OP = 'INSERT' THEN
    _owner_changed := true; _referral_changed := true; NEW.previous_owner_id := NULL;
  ELSE
    _owner_changed := NEW.owner_id IS DISTINCT FROM OLD.owner_id;
    _referral_changed := NEW.referral_id IS DISTINCT FROM OLD.referral_id;
    NEW.assigned_by := OLD.assigned_by; NEW.assigned_at := OLD.assigned_at; NEW.previous_owner_id := OLD.previous_owner_id;
  END IF;
  IF _uid IS NOT NULL THEN
    IF _owner_changed AND NOT public.wifs_can_own_lead(_uid, NEW.owner_id) THEN RAISE EXCEPTION 'INVALID_LEAD_OWNER'; END IF;
    IF _owner_changed AND (TG_OP = 'UPDATE' OR NEW.owner_id <> _uid) AND NOT public.has_permission(_uid, 'business_activity', 'approve') THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
    IF _referral_changed AND NEW.referral_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = NEW.referral_id AND p.deleted_at IS NULL AND (p.id = _uid OR (public.can_view_employee(_uid, p.id) AND public.in_company_scope(_uid, p.id)))) THEN RAISE EXCEPTION 'INVALID_LEAD_REFERRAL'; END IF;
  END IF;
  IF _owner_changed THEN
    IF TG_OP = 'UPDATE' THEN NEW.previous_owner_id := OLD.owner_id; END IF;
    NEW.assigned_by := _uid; NEW.assigned_at := now();
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_lead_assignment() FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.log_lead_history() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _event text := nullif(current_setting('wifs.lead_event', true), '');
  _reason text := nullif(current_setting('wifs.lead_reason', true), '');
  _activity uuid := nullif(current_setting('wifs.lead_activity', true), '')::uuid;
  _changed boolean;
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.lead_history(lead_id, actor_id, event, to_owner_id, to_status, to_follow_up, to_next_action)
    VALUES (NEW.id, auth.uid(), 'CREATED', NEW.owner_id, NEW.status, NEW.next_follow_up, NEW.next_action);
    RETURN NEW;
  END IF;
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    INSERT INTO public.lead_history(lead_id, actor_id, event, from_owner_id, to_owner_id, reason)
    VALUES (NEW.id, auth.uid(), 'REASSIGNED', OLD.owner_id, NEW.owner_id, CASE WHEN _event = 'REASSIGN' THEN _reason END);
  END IF;
  _changed := NEW.status IS DISTINCT FROM OLD.status OR NEW.next_follow_up IS DISTINCT FROM OLD.next_follow_up OR NEW.next_action IS DISTINCT FROM OLD.next_action;
  IF _changed OR _event IN ('FOLLOW_UP', 'RESCHEDULE') THEN
    INSERT INTO public.lead_history(lead_id, actor_id, event, from_status, to_status, from_follow_up, to_follow_up, from_next_action, to_next_action, reason, activity_id)
    VALUES (NEW.id, auth.uid(),
      CASE WHEN _event = 'FOLLOW_UP' THEN 'FOLLOW_UP_RECORDED' WHEN _event = 'RESCHEDULE' THEN 'RESCHEDULED'
           WHEN NEW.status IS DISTINCT FROM OLD.status THEN 'STATUS_CHANGED' ELSE 'UPDATED' END,
      OLD.status, NEW.status, OLD.next_follow_up, NEW.next_follow_up, OLD.next_action, NEW.next_action,
      CASE WHEN _event = 'RESCHEDULE' THEN _reason END, CASE WHEN _event = 'FOLLOW_UP' THEN _activity END);
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.log_lead_history() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER leads_log_history AFTER INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.log_lead_history();

CREATE OR REPLACE FUNCTION public.notify_lead_assigned() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _customer text; _prev text;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN RETURN NEW; END IF;
  IF auth.uid() IS NOT NULL AND NEW.owner_id = auth.uid() THEN RETURN NEW; END IF;
  SELECT c.full_name INTO _customer FROM public.customers c WHERE c.id = NEW.customer_id;
  IF TG_OP = 'UPDATE' THEN SELECT p.full_name INTO _prev FROM public.profiles p WHERE p.id = OLD.owner_id; END IF;
  INSERT INTO public.notifications(user_id, title, body, link)
  VALUES (NEW.owner_id,
    CASE WHEN TG_OP = 'INSERT' THEN 'Lead assigned to you: ' ELSE 'Lead reassigned to you: ' END || NEW.lead_code,
    concat_ws(' · ', 'Customer: ' || coalesce(_customer, 'Unavailable'),
      'Product: ' || initcap(replace(lower(NEW.product_interest), '_', ' ')),
      CASE WHEN TG_OP = 'UPDATE' THEN 'Previous owner: ' || coalesce(_prev, 'Unavailable') END,
      'Next action: ' || coalesce(NEW.next_action, 'Not set'),
      'Next follow-up: ' || coalesce(to_char(NEW.next_follow_up, 'DD Mon YYYY'), 'Not scheduled')),
    '/leads/' || NEW.id);
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.notify_lead_assigned() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER leads_notify_assigned AFTER INSERT OR UPDATE OF owner_id ON public.leads FOR EACH ROW EXECUTE FUNCTION public.notify_lead_assigned();

CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _customer uuid := nullif(_payload->>'customer_id','')::uuid; _lead uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF _customer IS NOT NULL AND _payload->'customer' IS NOT NULL AND _payload->'customer'<>'null'::jsonb THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 IF _customer IS NULL THEN IF _payload->'customer' IS NULL OR _payload->'customer'='null'::jsonb THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
 IF nullif(_payload->'customer'->>'id','') IS NOT NULL THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 _customer := public.wifs_save_customer(_payload->'customer'); END IF;
 INSERT INTO public.leads(customer_id,product_interest,status,owner_id,referral_id,lead_source,next_follow_up,next_action,notes,created_by)
 VALUES(_customer,_payload->>'product_interest',coalesce(_payload->>'status','NEW'),(_payload->>'owner_id')::uuid,nullif(_payload->>'referral_id','')::uuid,nullif(_payload->>'lead_source',''),nullif(_payload->>'next_follow_up','')::date,nullif(trim(coalesce(_payload->>'next_action','')),''),nullif(_payload->>'notes',''),auth.uid()) RETURNING id INTO _lead;
 RETURN _lead;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_create_lead(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_create_lead(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_record_follow_up(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _lead_id uuid := nullif(_payload->>'lead_id','')::uuid; _lead public.leads; _id uuid;
  _type text := upper(coalesce(_payload->>'interaction_type',''));
  _outcome text := upper(coalesce(_payload->>'outcome',''));
  _at timestamptz := coalesce(nullif(_payload->>'interaction_at','')::timestamptz, now());
  _notes text := trim(coalesce(_payload->>'summary',''));
  _next_action text := nullif(trim(coalesce(_payload->>'next_action','')),'');
  _next date := nullif(_payload->>'next_follow_up','')::date;
  _closing text := nullif(trim(coalesce(_payload->>'closing_notes','')),'');
BEGIN
  IF auth.uid() IS NULL OR _lead_id IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','create') OR NOT public.can_access_lead(auth.uid(), _lead_id, 'edit') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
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
  INSERT INTO public.lead_activities(lead_id, interaction_type, summary, created_by, interaction_at, outcome, next_action, next_follow_up, closing_notes)
  VALUES (_lead_id, _type, _notes, auth.uid(), _at, _outcome, _next_action, _next, _closing) RETURNING id INTO _id;
  PERFORM set_config('wifs.lead_event', 'FOLLOW_UP', true);
  PERFORM set_config('wifs.lead_activity', _id::text, true);
  UPDATE public.leads SET status = _outcome, next_action = _next_action, next_follow_up = _next WHERE id = _lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_activity', '', true);
  RETURN _id;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_record_follow_up(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_record_follow_up(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_reschedule_follow_up(_lead uuid, _follow_up date, _next_action text, _reason text DEFAULT NULL) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _row public.leads; _action text := nullif(trim(coalesce(_next_action,'')),''); _why text := nullif(trim(coalesce(_reason,'')),'');
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_lead(auth.uid(), _lead, 'edit') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO _row FROM public.leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _row.status IN ('CONVERTED','LOST') THEN RAISE EXCEPTION 'LEAD_CLOSED'; END IF;
  IF _follow_up IS NULL OR _action IS NULL OR length(_action) > 500 OR length(coalesce(_why,'')) > 1000 THEN RAISE EXCEPTION 'NEXT_FOLLOW_UP_REQUIRED'; END IF;
  IF _follow_up < public.wifs_business_today() THEN RAISE EXCEPTION 'PAST_FOLLOW_UP'; END IF;
  IF _row.next_follow_up IS NOT DISTINCT FROM _follow_up AND _row.next_action IS NOT DISTINCT FROM _action THEN RAISE EXCEPTION 'NOTHING_CHANGED'; END IF;
  PERFORM set_config('wifs.lead_event', 'RESCHEDULE', true);
  PERFORM set_config('wifs.lead_reason', coalesce(_why, ''), true);
  UPDATE public.leads SET next_follow_up = _follow_up, next_action = _action WHERE id = _lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_reason', '', true);
  RETURN _lead;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_reschedule_follow_up(uuid, date, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_reschedule_follow_up(uuid, date, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.wifs_reassign_lead(_lead uuid, _owner uuid, _reason text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _row public.leads; _why text := nullif(trim(coalesce(_reason,'')),'');
BEGIN
  IF auth.uid() IS NULL OR NOT public.can_access_lead(auth.uid(), _lead, 'approve') OR NOT public.can_access_lead(auth.uid(), _lead, 'edit') THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  IF length(coalesce(_why,'')) > 1000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  SELECT * INTO _row FROM public.leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  IF _row.owner_id = _owner THEN RAISE EXCEPTION 'SAME_OWNER'; END IF;
  PERFORM set_config('wifs.lead_event', 'REASSIGN', true);
  PERFORM set_config('wifs.lead_reason', coalesce(_why, ''), true);
  UPDATE public.leads SET owner_id = _owner WHERE id = _lead;
  IF NOT FOUND THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_reason', '', true);
  RETURN jsonb_build_object('lead_id', _lead, 'notified', _owner <> auth.uid());
END; $$;
REVOKE ALL ON FUNCTION public.wifs_reassign_lead(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_reassign_lead(uuid, uuid, text) TO authenticated;

DROP FUNCTION public.wifs_business_people();
CREATE FUNCTION public.wifs_business_people()
RETURNS TABLE(id uuid, full_name text, status public.employee_status, assignable boolean, referrable boolean, employee_code text, designation text, department text, manager_name text, can_follow_up boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT p.id, p.full_name, p.status,
    public.wifs_can_own_lead(auth.uid(), p.id), true,
    p.employee_code, p.designation, d.name, m.full_name,
    public.has_permission(p.id, 'business_activity', 'create') AND public.has_permission(p.id, 'business_activity', 'edit')
  FROM public.profiles p
  LEFT JOIN public.departments d ON d.id = p.department_id
  LEFT JOIN public.profiles m ON m.id = p.manager_id
  WHERE auth.uid() IS NOT NULL
    AND public.has_permission(auth.uid(), 'business_activity', 'view')
    AND p.deleted_at IS NULL
    AND (p.id = auth.uid() OR public.is_super_admin(auth.uid()) OR (public.can_view_employee(auth.uid(), p.id) AND public.in_company_scope(auth.uid(), p.id)));
$$;
REVOKE ALL ON FUNCTION public.wifs_business_people() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_business_people() TO authenticated;

DROP FUNCTION public.wifs_business_access();
CREATE FUNCTION public.wifs_business_access()
RETURNS TABLE(record_kind text, id uuid, can_edit boolean, can_delete boolean, can_assign boolean, can_follow_up boolean)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT 'customer'::text, c.id,
    public.can_access_customer(auth.uid(), c.id, 'edit'),
    public.can_access_customer(auth.uid(), c.id, 'delete'), false, false
  FROM public.customers c
  UNION ALL
  SELECT 'lead'::text, l.id,
    public.can_access_lead(auth.uid(), l.id, 'edit'),
    public.can_access_lead(auth.uid(), l.id, 'delete'),
    public.can_access_lead(auth.uid(), l.id, 'approve') AND public.can_access_lead(auth.uid(), l.id, 'edit'),
    public.has_permission(auth.uid(), 'business_activity', 'create') AND public.can_access_lead(auth.uid(), l.id, 'edit')
  FROM public.leads l;
$$;
REVOKE ALL ON FUNCTION public.wifs_business_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_business_access() TO authenticated;

CREATE OR REPLACE FUNCTION public.send_lead_follow_up_reminders() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _today date := public.wifs_business_today(); _n int;
BEGIN
  INSERT INTO public.notifications(user_id, title, body, link, expires_at, reminder_key)
  SELECT l.owner_id,
    CASE WHEN l.next_follow_up < _today THEN 'Lead follow-up overdue: ' ELSE 'Lead follow-up due today: ' END || l.lead_code,
    concat_ws(' · ', 'Customer: ' || coalesce(c.full_name, 'Unavailable'), 'Next action: ' || coalesce(l.next_action, 'Not set'), 'Follow-up date: ' || to_char(l.next_follow_up, 'DD Mon YYYY')),
    '/leads/' || l.id, now() + interval '24 hours',
    'lead_follow_up:' || l.id || ':' || l.next_follow_up || ':' || l.owner_id
  FROM public.leads l LEFT JOIN public.customers c ON c.id = l.customer_id
  JOIN public.profiles p ON p.id = l.owner_id AND p.status = 'active' AND p.deleted_at IS NULL
  WHERE l.next_follow_up <= _today AND l.status NOT IN ('CONVERTED','LOST')
  ON CONFLICT (reminder_key) WHERE reminder_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $$;
REVOKE ALL ON FUNCTION public.send_lead_follow_up_reminders() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('wifs-lead-follow-up-reminders', '30 3 * * *', $cron$SELECT public.send_lead_follow_up_reminders();$cron$);
