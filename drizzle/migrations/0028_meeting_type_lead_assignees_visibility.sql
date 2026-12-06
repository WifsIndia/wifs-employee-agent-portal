-- ===== Meetings: online / offline =====
ALTER TABLE public.meetings ADD COLUMN meeting_type text NOT NULL DEFAULT 'online';
ALTER TABLE public.meetings ADD COLUMN meeting_location text;
ALTER TABLE public.meetings ALTER COLUMN meeting_link SET DEFAULT '';
ALTER TABLE public.meetings ADD CONSTRAINT meetings_type_check CHECK (meeting_type IN ('online','offline'));

CREATE OR REPLACE FUNCTION public.validate_meeting()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF length(trim(NEW.title)) = 0 OR length(NEW.title) > 200 THEN
    RAISE EXCEPTION 'Meeting title is required and must be at most 200 characters.';
  END IF;
  IF NEW.description IS NOT NULL AND length(NEW.description) > 5000 THEN
    RAISE EXCEPTION 'Meeting description must be at most 5000 characters.';
  END IF;
  IF NEW.meeting_type = 'offline' THEN
    NEW.meeting_location := NULLIF(trim(coalesce(NEW.meeting_location, '')), '');
    IF NEW.meeting_location IS NULL OR length(NEW.meeting_location) > 500 THEN
      RAISE EXCEPTION 'Meeting location is required for offline meetings (at most 500 characters).';
    END IF;
    NEW.meeting_link := '';
  ELSE
    IF NEW.meeting_link !~ '^https?://[^[:space:]]+$' OR length(NEW.meeting_link) > 2048 THEN
      RAISE EXCEPTION 'Meeting link must be a valid http or https URL.';
    END IF;
    NEW.meeting_location := NULL;
  END IF;
  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'Meeting end time must be later than start time.';
  END IF;
  IF NEW.status = 'scheduled'
     AND (NEW.meeting_date + NEW.start_time) AT TIME ZONE 'Asia/Kolkata' <= now()
     AND (TG_OP = 'INSERT' OR NEW.meeting_date IS DISTINCT FROM OLD.meeting_date OR NEW.start_time IS DISTINCT FROM OLD.start_time OR OLD.status <> 'scheduled') THEN
    RAISE EXCEPTION 'Meetings cannot be scheduled in the past (IST).';
  END IF;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.create_meeting(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
  v_title text := trim(coalesce(_payload->>'title', ''));
  v_description text := NULLIF(trim(_payload->>'description'), '');
  v_date date := (_payload->>'meeting_date')::date;
  v_start time := (_payload->>'start_time')::time;
  v_end time := (_payload->>'end_time')::time;
  v_type text := coalesce(NULLIF(_payload->>'meeting_type', ''), 'online');
  v_link text := trim(coalesce(_payload->>'meeting_link', ''));
  v_location text := NULLIF(trim(coalesce(_payload->>'meeting_location', '')), '');
  v_participants uuid[] := '{}'::uuid[];
  v_employee uuid;
  v_count integer;
  v_schedule text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  IF NOT public.has_permission(v_actor, 'meetings', 'create') THEN
    RAISE EXCEPTION 'You do not have permission to schedule meetings.';
  END IF;
  IF v_type NOT IN ('online','offline') THEN RAISE EXCEPTION 'Choose Online or Offline as the meeting type.'; END IF;
  IF v_type = 'offline' THEN v_link := ''; ELSE v_location := NULL; END IF;

  SELECT coalesce(array_agg(DISTINCT x.value::uuid), '{}'::uuid[]) INTO v_participants
  FROM jsonb_array_elements_text(coalesce(_payload->'participant_ids', '[]'::jsonb)) AS x(value);
  IF coalesce(array_length(v_participants, 1), 0) = 0 THEN RAISE EXCEPTION 'Select at least one participant.'; END IF;
  SELECT count(*) INTO v_count FROM public.profiles p
  WHERE p.id = ANY(v_participants) AND p.status = 'active' AND p.deleted_at IS NULL;
  IF v_count <> array_length(v_participants, 1) THEN RAISE EXCEPTION 'Every participant must be an active user.'; END IF;

  v_schedule := to_char(v_date, 'DD Mon YYYY') || ', ' || to_char(v_start, 'HH24:MI') || '–' || to_char(v_end, 'HH24:MI') || ' IST'
    || CASE WHEN v_type = 'offline' THEN ' at ' || v_location ELSE ' (online)' END;

  INSERT INTO public.meetings
    (title, description, meeting_date, start_time, end_time, meeting_type, meeting_link, meeting_location, created_by, status)
  VALUES
    (v_title, v_description, v_date, v_start, v_end, v_type, v_link, v_location, v_actor, 'scheduled')
  RETURNING id INTO v_id;

  INSERT INTO public.meeting_participants (meeting_id, employee_id)
  SELECT v_id, x FROM unnest(v_participants) AS x;

  FOR v_employee IN SELECT x FROM unnest(v_participants) AS x WHERE x <> v_actor LOOP
    INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
    VALUES (v_employee, 'Meeting invitation: ' || v_title, 'You are invited on ' || v_schedule || '.',
      '/meetings?meeting=' || v_id, 'meeting:' || v_id || ':invited:' || v_employee)
    ON CONFLICT DO NOTHING;
  END LOOP;
  RETURN v_id;
END;
$function$;

CREATE OR REPLACE FUNCTION public.update_meeting(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid := (_payload->>'id')::uuid;
  v_old public.meetings%ROWTYPE;
  v_title text := trim(coalesce(_payload->>'title', ''));
  v_description text := NULLIF(trim(_payload->>'description'), '');
  v_date date := (_payload->>'meeting_date')::date;
  v_start time := (_payload->>'start_time')::time;
  v_end time := (_payload->>'end_time')::time;
  v_type text := coalesce(NULLIF(_payload->>'meeting_type', ''), 'online');
  v_link text := trim(coalesce(_payload->>'meeting_link', ''));
  v_location text := NULLIF(trim(coalesce(_payload->>'meeting_location', '')), '');
  v_participants uuid[] := '{}'::uuid[];
  v_old_participants uuid[] := '{}'::uuid[];
  v_added uuid[] := '{}'::uuid[];
  v_removed uuid[] := '{}'::uuid[];
  v_retained uuid[] := '{}'::uuid[];
  v_count integer;
  v_event uuid := gen_random_uuid();
  v_schedule text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  SELECT * INTO v_old FROM public.meetings WHERE id = v_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting not found.'; END IF;
  IF NOT public.can_manage_meeting(v_id, v_actor) THEN
    RAISE EXCEPTION 'Only the meeting creator or an administrator can edit this meeting.';
  END IF;
  IF v_old.status = 'cancelled' THEN RAISE EXCEPTION 'A cancelled meeting cannot be edited.'; END IF;
  IF v_type NOT IN ('online','offline') THEN RAISE EXCEPTION 'Choose Online or Offline as the meeting type.'; END IF;
  IF v_type = 'offline' THEN v_link := ''; ELSE v_location := NULL; END IF;

  SELECT coalesce(array_agg(DISTINCT x.value::uuid), '{}'::uuid[]) INTO v_participants
  FROM jsonb_array_elements_text(coalesce(_payload->'participant_ids', '[]'::jsonb)) AS x(value);
  IF coalesce(array_length(v_participants, 1), 0) = 0 THEN RAISE EXCEPTION 'Select at least one participant.'; END IF;
  SELECT count(*) INTO v_count FROM public.profiles p
  WHERE p.id = ANY(v_participants) AND p.status = 'active' AND p.deleted_at IS NULL;
  IF v_count <> array_length(v_participants, 1) THEN RAISE EXCEPTION 'Every participant must be an active user.'; END IF;

  SELECT coalesce(array_agg(mp.employee_id), '{}'::uuid[]) INTO v_old_participants
  FROM public.meeting_participants mp WHERE mp.meeting_id = v_id;
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_added FROM unnest(v_participants) AS x WHERE NOT x = ANY(v_old_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_removed FROM unnest(v_old_participants) AS x WHERE NOT x = ANY(v_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_retained FROM unnest(v_participants) AS x WHERE x = ANY(v_old_participants);

  v_schedule := to_char(v_date, 'DD Mon YYYY') || ', ' || to_char(v_start, 'HH24:MI') || '–' || to_char(v_end, 'HH24:MI') || ' IST'
    || CASE WHEN v_type = 'offline' THEN ' at ' || v_location ELSE ' (online)' END;

  UPDATE public.meetings SET
    title = v_title, description = v_description, meeting_date = v_date,
    start_time = v_start, end_time = v_end, meeting_type = v_type, meeting_link = v_link,
    meeting_location = v_location, status = 'scheduled'
  WHERE id = v_id;
  DELETE FROM public.meeting_participants WHERE meeting_id = v_id AND employee_id = ANY(v_removed);
  INSERT INTO public.meeting_participants (meeting_id, employee_id) SELECT v_id, x FROM unnest(v_added) AS x;

  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT x, 'Removed from meeting: ' || v_old.title,
    'You are no longer a participant in the meeting scheduled for ' || to_char(v_old.meeting_date, 'DD Mon YYYY') || '.',
    '/meetings', 'meeting:' || v_id || ':' || v_event || ':removed:' || x
  FROM unnest(v_removed) AS x WHERE x <> v_actor ON CONFLICT DO NOTHING;

  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT x, 'Meeting invitation: ' || v_title, 'You are invited on ' || v_schedule || '.',
    '/meetings?meeting=' || v_id, 'meeting:' || v_id || ':' || v_event || ':invited:' || x
  FROM unnest(v_added) AS x WHERE x <> v_actor ON CONFLICT DO NOTHING;

  IF v_old.title IS DISTINCT FROM v_title OR v_old.description IS DISTINCT FROM v_description
     OR v_old.meeting_date IS DISTINCT FROM v_date OR v_old.start_time IS DISTINCT FROM v_start
     OR v_old.end_time IS DISTINCT FROM v_end OR v_old.meeting_type IS DISTINCT FROM v_type
     OR v_old.meeting_link IS DISTINCT FROM v_link OR v_old.meeting_location IS DISTINCT FROM v_location THEN
    INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
    SELECT x, 'Meeting updated: ' || v_title,
      'Current schedule: ' || v_schedule || '. Open the meeting for the latest agenda and details.',
      '/meetings?meeting=' || v_id, 'meeting:' || v_id || ':' || v_event || ':updated:' || x
    FROM unnest(v_retained) AS x WHERE x <> v_actor ON CONFLICT DO NOTHING;
  END IF;
  RETURN v_id;
END;
$function$;

-- ===== Role directory for user pickers =====
CREATE OR REPLACE FUNCTION public.user_role_directory()
 RETURNS TABLE(id uuid, role public.app_role)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT p.id,
    (SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = p.id
     ORDER BY array_position(ARRAY['super_admin','admin','hr','manager','ado','agent','employee']::public.app_role[], ur.role)
     LIMIT 1)
  FROM public.profiles p
  WHERE auth.uid() IS NOT NULL AND p.deleted_at IS NULL;
$function$;
REVOKE EXECUTE ON FUNCTION public.user_role_directory() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.user_role_directory() TO authenticated, service_role;

-- ===== Lead assignees =====
CREATE TABLE public.lead_assignees (
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  assigned_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lead_id, user_id)
);
CREATE INDEX lead_assignees_user_idx ON public.lead_assignees(user_id);
CREATE INDEX lead_assignees_assigned_by_idx ON public.lead_assignees(assigned_by);
GRANT SELECT ON public.lead_assignees TO authenticated;
GRANT ALL ON public.lead_assignees TO service_role;
ALTER TABLE public.lead_assignees ENABLE ROW LEVEL SECURITY;

INSERT INTO public.lead_assignees (lead_id, user_id, assigned_by, created_at)
SELECT l.id, l.owner_id, l.assigned_by, coalesce(l.assigned_at, l.created_at) FROM public.leads l
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.wifs_lead_visible(_viewer uuid, _lead uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL AND (
    public.is_admin(_viewer)
    OR EXISTS (
      SELECT 1 FROM (
        SELECT l.owner_id AS uid FROM public.leads l WHERE l.id = _lead
        UNION
        SELECT a.user_id FROM public.lead_assignees a WHERE a.lead_id = _lead
      ) x
      WHERE x.uid = _viewer OR public.is_in_hierarchy(_viewer, x.uid)
    )
  );
$function$;

CREATE OR REPLACE FUNCTION public.wifs_customer_visible(_viewer uuid, _customer uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL AND (
    public.is_admin(_viewer)
    OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = _customer
      AND (c.created_by = _viewer OR (c.created_by IS NOT NULL AND public.is_in_hierarchy(_viewer, c.created_by))))
    OR EXISTS (SELECT 1 FROM public.leads l WHERE l.customer_id = _customer AND public.wifs_lead_visible(_viewer, l.id))
  );
$function$;
REVOKE EXECUTE ON FUNCTION public.wifs_lead_visible(uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.wifs_customer_visible(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_lead_visible(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.wifs_customer_visible(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.can_access_lead(_viewer uuid, _lead uuid, _action text DEFAULT 'view'::text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL
    AND public.has_permission(_viewer, 'business_activity', _action)
    AND EXISTS (SELECT 1 FROM public.leads l WHERE l.id = _lead)
    AND public.wifs_lead_visible(_viewer, _lead);
$function$;

CREATE OR REPLACE FUNCTION public.can_access_customer(_viewer uuid, _customer uuid, _action text DEFAULT 'view'::text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL
    AND public.has_permission(_viewer, 'business_activity', _action)
    AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id = _customer)
    AND public.wifs_customer_visible(_viewer, _customer);
$function$;

DROP POLICY IF EXISTS leads_scoped_read ON public.leads;
CREATE POLICY leads_scoped_read ON public.leads FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'business_activity', 'view') AND public.wifs_lead_visible(auth.uid(), id));
DROP POLICY IF EXISTS customers_scoped_read ON public.customers;
CREATE POLICY customers_scoped_read ON public.customers FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'business_activity', 'view') AND public.wifs_customer_visible(auth.uid(), id));
CREATE POLICY lead_assignees_scoped_read ON public.lead_assignees FOR SELECT TO authenticated
  USING (public.can_access_lead(auth.uid(), lead_id, 'view'));

-- Primary owner is always an assignee; a reassignment transfers responsibility from the old owner.
CREATE OR REPLACE FUNCTION public.sync_lead_primary_assignee()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.owner_id IS NOT DISTINCT FROM OLD.owner_id THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' THEN
    DELETE FROM public.lead_assignees WHERE lead_id = NEW.id AND user_id = OLD.owner_id;
  END IF;
  INSERT INTO public.lead_assignees (lead_id, user_id, assigned_by) VALUES (NEW.id, NEW.owner_id, auth.uid())
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $function$;
CREATE TRIGGER leads_sync_primary_assignee AFTER INSERT OR UPDATE OF owner_id ON public.leads
  FOR EACH ROW EXECUTE FUNCTION public.sync_lead_primary_assignee();

ALTER TABLE public.lead_history DROP CONSTRAINT lead_history_event_check;
ALTER TABLE public.lead_history ADD CONSTRAINT lead_history_event_check CHECK (event = ANY (ARRAY['CREATED','REASSIGNED','RESCHEDULED','FOLLOW_UP_RECORDED','STATUS_CHANGED','UPDATED','ASSIGNEE_ADDED','ASSIGNEE_REMOVED']::text[]));

CREATE OR REPLACE FUNCTION public.log_lead_assignee_history()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _owner uuid;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT owner_id INTO _owner FROM public.leads WHERE id = NEW.lead_id;
    IF _owner IS NOT NULL AND _owner <> NEW.user_id THEN
      INSERT INTO public.lead_history(lead_id, actor_id, event, to_owner_id) VALUES (NEW.lead_id, auth.uid(), 'ASSIGNEE_ADDED', NEW.user_id);
    END IF;
    RETURN NEW;
  END IF;
  SELECT owner_id INTO _owner FROM public.leads WHERE id = OLD.lead_id;
  IF FOUND AND _owner <> OLD.user_id AND NOT EXISTS (
    SELECT 1 FROM public.lead_history h WHERE h.lead_id = OLD.lead_id AND h.event = 'REASSIGNED' AND h.from_owner_id = OLD.user_id AND h.created_at = now()) THEN
    INSERT INTO public.lead_history(lead_id, actor_id, event, from_owner_id) VALUES (OLD.lead_id, auth.uid(), 'ASSIGNEE_REMOVED', OLD.user_id);
  END IF;
  RETURN OLD;
END; $function$;
CREATE TRIGGER lead_assignees_log_history AFTER INSERT OR DELETE ON public.lead_assignees
  FOR EACH ROW EXECUTE FUNCTION public.log_lead_assignee_history();

-- Set the full list of assigned users for a lead (add/remove), atomically.
CREATE OR REPLACE FUNCTION public.wifs_set_lead_assignees(_lead uuid, _users uuid[])
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _uid uuid := auth.uid(); _row public.leads; _old uuid[]; _new uuid[]; _added uuid[]; _removed uuid[];
  _u uuid; _is_new boolean; _first uuid; _customer text;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT coalesce(array_agg(DISTINCT x), '{}'::uuid[]) INTO _new FROM unnest(coalesce(_users, '{}'::uuid[])) x WHERE x IS NOT NULL;
  IF cardinality(_new) = 0 THEN RAISE EXCEPTION 'ASSIGNEE_REQUIRED'; END IF;
  IF cardinality(_new) > 50 THEN RAISE EXCEPTION 'TOO_MANY_ASSIGNEES'; END IF;
  SELECT * INTO _row FROM public.leads WHERE id = _lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT coalesce(array_agg(user_id), '{}'::uuid[]) INTO _old FROM public.lead_assignees WHERE lead_id = _lead;
  -- A lead created in this same transaction by the caller (wifs_create_lead).
  _is_new := _row.created_by = _uid AND _row.created_at = now() AND _old <@ ARRAY[_row.owner_id];
  IF NOT _is_new AND NOT (public.can_access_lead(_uid, _lead, 'edit') AND public.can_access_lead(_uid, _lead, 'approve')) THEN
    RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED';
  END IF;
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO _added FROM unnest(_new) x WHERE NOT x = ANY(_old);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO _removed FROM unnest(_old) x WHERE NOT x = ANY(_new);
  FOREACH _u IN ARRAY _added LOOP
    IF NOT public.wifs_can_own_lead(_uid, _u) THEN RAISE EXCEPTION 'INVALID_LEAD_OWNER'; END IF;
    IF _u <> _uid AND NOT public.has_permission(_uid, 'business_activity', 'approve') THEN RAISE EXCEPTION 'ASSIGN_NOT_ALLOWED'; END IF;
  END LOOP;

  IF NOT _row.owner_id = ANY(_new) THEN
    SELECT t.x INTO _first FROM unnest(_users) WITH ORDINALITY t(x, o) WHERE t.x = ANY(_new) ORDER BY t.o LIMIT 1;
    PERFORM set_config('wifs.lead_event', 'REASSIGN', true);
    UPDATE public.leads SET owner_id = _first WHERE id = _lead;
    PERFORM set_config('wifs.lead_event', '', true);
  ELSE
    _first := _row.owner_id;
  END IF;

  DELETE FROM public.lead_assignees WHERE lead_id = _lead AND user_id = ANY(_removed) AND user_id <> _first;
  INSERT INTO public.lead_assignees (lead_id, user_id, assigned_by)
  SELECT _lead, x, _uid FROM unnest(_added) x ON CONFLICT DO NOTHING;

  SELECT c.full_name INTO _customer FROM public.customers c WHERE c.id = _row.customer_id;
  INSERT INTO public.notifications(user_id, title, body, link)
  SELECT x, 'Lead assigned to you: ' || _row.lead_code,
    concat_ws(' · ', 'Customer: ' || coalesce(_customer, 'Unavailable'),
      'Product: ' || initcap(replace(lower(_row.product_interest), '_', ' ')),
      'Next action: ' || coalesce(_row.next_action, 'Not set'),
      'Next follow-up: ' || coalesce(to_char(_row.next_follow_up, 'DD Mon YYYY'), 'Not scheduled')),
    '/leads/' || _lead
  FROM unnest(_added) x WHERE x <> _uid AND x <> _first AND NOT _is_new OR (x <> _uid AND x <> _first AND _is_new);

  RETURN jsonb_build_object('lead_id', _lead, 'owner_id', _first, 'added', to_jsonb(_added), 'removed', to_jsonb(_removed));
END; $function$;
REVOKE EXECUTE ON FUNCTION public.wifs_set_lead_assignees(uuid, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_set_lead_assignees(uuid, uuid[]) TO authenticated, service_role;

-- Create lead without RETURNING (the creator may not be an assignee), then apply assignees.
CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _customer uuid := nullif(_payload->>'customer_id','')::uuid; _lead uuid := gen_random_uuid(); _assignees uuid[];
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF _customer IS NOT NULL AND _payload->'customer' IS NOT NULL AND _payload->'customer'<>'null'::jsonb THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 IF _customer IS NULL THEN IF _payload->'customer' IS NULL OR _payload->'customer'='null'::jsonb THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
 IF nullif(_payload->'customer'->>'id','') IS NOT NULL THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 _customer := public.wifs_save_customer(_payload->'customer'); END IF;
 INSERT INTO public.leads(id,customer_id,product_interest,status,owner_id,referral_id,lead_source,next_follow_up,next_action,notes,created_by)
 VALUES(_lead,_customer,_payload->>'product_interest',coalesce(_payload->>'status','NEW'),(_payload->>'owner_id')::uuid,nullif(_payload->>'referral_id','')::uuid,nullif(_payload->>'lead_source',''),nullif(_payload->>'next_follow_up','')::date,nullif(trim(coalesce(_payload->>'next_action','')),''),nullif(_payload->>'notes',''),auth.uid());
 SELECT coalesce(array_agg(x.value::uuid), '{}'::uuid[]) INTO _assignees FROM jsonb_array_elements_text(coalesce(_payload->'assignee_ids','[]'::jsonb)) x(value);
 IF cardinality(_assignees) > 0 THEN
   PERFORM public.wifs_set_lead_assignees(_lead, array_prepend((_payload->>'owner_id')::uuid, _assignees));
 END IF;
 RETURN _lead;
END; $function$;

-- Reminders go to every assigned user.
CREATE OR REPLACE FUNCTION public.send_lead_follow_up_reminders()
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _today date := public.wifs_business_today(); _n int;
BEGIN
  INSERT INTO public.notifications(user_id, title, body, link, expires_at, reminder_key)
  SELECT a.user_id,
    CASE WHEN l.next_follow_up < _today THEN 'Lead follow-up overdue: ' ELSE 'Lead follow-up due today: ' END || l.lead_code,
    concat_ws(' · ', 'Customer: ' || coalesce(c.full_name, 'Unavailable'), 'Next action: ' || coalesce(l.next_action, 'Not set'), 'Follow-up date: ' || to_char(l.next_follow_up, 'DD Mon YYYY')),
    '/leads/' || l.id, now() + interval '24 hours',
    'lead_follow_up:' || l.id || ':' || l.next_follow_up || ':' || a.user_id
  FROM public.leads l
  JOIN (SELECT lead_id, user_id FROM public.lead_assignees UNION SELECT id, owner_id FROM public.leads) a ON a.lead_id = l.id
  LEFT JOIN public.customers c ON c.id = l.customer_id
  JOIN public.profiles p ON p.id = a.user_id AND p.status = 'active' AND p.deleted_at IS NULL
  WHERE l.next_follow_up <= _today AND l.status NOT IN ('CONVERTED','LOST')
  ON CONFLICT (reminder_key) WHERE reminder_key IS NOT NULL DO NOTHING;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END; $function$;