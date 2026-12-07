ALTER TABLE public.meeting_participants ADD COLUMN has_conflict boolean NOT NULL DEFAULT false;
ALTER TABLE public.meeting_participants ADD COLUMN responded_at timestamptz;
ALTER TABLE public.meetings ADD COLUMN schedule_version integer NOT NULL DEFAULT 1;

-- Existing creators become accepted participants of their own meetings.
INSERT INTO public.meeting_participants (meeting_id, employee_id, attendance_status, responded_at)
SELECT m.id, m.created_by, 'accepted', now() FROM public.meetings m
ON CONFLICT (meeting_id, employee_id) DO NOTHING;
UPDATE public.meeting_participants mp SET attendance_status = 'accepted', responded_at = coalesce(mp.responded_at, now())
FROM public.meetings m WHERE m.id = mp.meeting_id AND mp.employee_id = m.created_by AND mp.attendance_status = 'pending';

CREATE OR REPLACE FUNCTION public.meeting_busy_users(_date date, _start time, _end time, _users uuid[], _exclude uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[])
  FROM unnest(_users) AS u
  WHERE EXISTS (
    SELECT 1 FROM public.meetings m
    JOIN public.meeting_participants mp ON mp.meeting_id = m.id
    WHERE mp.employee_id = u AND mp.attendance_status <> 'declined'
      AND m.status = 'scheduled' AND m.meeting_date = _date
      AND m.start_time < _end AND m.end_time > _start
      AND (_exclude IS NULL OR m.id <> _exclude)
  );
$$;
REVOKE EXECUTE ON FUNCTION public.meeting_busy_users(date, time, time, uuid[], uuid) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.meeting_busy_users(date, time, time, uuid[], uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.meeting_availability(_date date, _start time, _end time, _users uuid[], _exclude uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, busy boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE v_busy uuid[];
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  IF NOT (public.has_permission(auth.uid(), 'meetings', 'create')
          OR (_exclude IS NOT NULL AND public.can_manage_meeting(_exclude, auth.uid()))) THEN
    RAISE EXCEPTION 'You do not have permission to schedule meetings.';
  END IF;
  IF _end <= _start OR coalesce(array_length(_users, 1), 0) > 500 THEN RETURN; END IF;
  v_busy := public.meeting_busy_users(_date, _start, _end, _users, _exclude);
  RETURN QUERY SELECT DISTINCT u, u = ANY(v_busy) FROM unnest(_users) AS u;
END; $$;
REVOKE EXECUTE ON FUNCTION public.meeting_availability(date, time, time, uuid[], uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.meeting_availability(date, time, time, uuid[], uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.meeting_lock_users(_users uuid[])
RETURNS void LANGUAGE plpgsql SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  FOR u IN SELECT x FROM unnest(_users) AS x ORDER BY x LOOP
    PERFORM pg_advisory_xact_lock(hashtextextended('meeting-user:' || u::text, 0));
  END LOOP;
END; $$;
REVOKE EXECUTE ON FUNCTION public.meeting_lock_users(uuid[]) FROM public, anon, authenticated;

-- Sends invitations (normal or conflict) to pending non-creator participants listed in _users.
CREATE OR REPLACE FUNCTION public.meeting_send_invites(_meeting uuid, _users uuid[], _kind text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE m public.meetings%ROWTYPE; v_creator text; v_schedule text;
BEGIN
  SELECT * INTO m FROM public.meetings WHERE id = _meeting;
  SELECT full_name INTO v_creator FROM public.profiles WHERE id = m.created_by;
  v_schedule := to_char(m.meeting_date, 'DD Mon YYYY') || ', ' || to_char(m.start_time, 'HH24:MI') || '–' || to_char(m.end_time, 'HH24:MI') || ' IST'
    || CASE WHEN m.meeting_type = 'offline' THEN ' · Offline at ' || m.meeting_location ELSE ' · Online' END;
  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT mp.employee_id,
    CASE WHEN mp.has_conflict THEN 'Conflicting meeting invitation: ' ELSE
      CASE WHEN _kind = 'rescheduled' THEN 'Meeting time changed: ' ELSE 'Meeting invitation: ' END END || m.title,
    coalesce(v_creator, 'A user') || ' invited you to "' || m.title || '" on ' || v_schedule || '.'
      || CASE WHEN mp.has_conflict THEN ' You already have another meeting at this time — accepting means accepting an overlapping meeting.' ELSE '' END
      || ' Please Accept or Decline.',
    '/meetings?meeting=' || m.id,
    'meeting:' || m.id || ':v' || m.schedule_version || ':invite:' || mp.employee_id
  FROM public.meeting_participants mp
  WHERE mp.meeting_id = _meeting AND mp.employee_id = ANY(_users) AND mp.employee_id <> m.created_by
  ON CONFLICT DO NOTHING;
END; $$;
REVOKE EXECUTE ON FUNCTION public.meeting_send_invites(uuid, uuid[], text) FROM public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.create_meeting(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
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
  v_override boolean := coalesce((_payload->>'allow_overlap')::boolean, false);
  v_participants uuid[];
  v_busy uuid[];
  v_count integer;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  IF NOT public.has_permission(v_actor, 'meetings', 'create') THEN
    RAISE EXCEPTION 'You do not have permission to schedule meetings.';
  END IF;
  IF v_type NOT IN ('online','offline') THEN RAISE EXCEPTION 'Choose Online or Offline as the meeting type.'; END IF;
  IF v_type = 'offline' THEN v_link := ''; ELSE v_location := NULL; END IF;
  IF v_end <= v_start THEN RAISE EXCEPTION 'Meeting end time must be later than start time.'; END IF;

  SELECT array_agg(DISTINCT x) INTO v_participants FROM (
    SELECT value::uuid AS x FROM jsonb_array_elements_text(coalesce(_payload->'participant_ids', '[]'::jsonb))
    UNION SELECT v_actor) s;
  SELECT count(*) INTO v_count FROM public.profiles p
  WHERE p.id = ANY(v_participants) AND p.status = 'active' AND p.deleted_at IS NULL;
  IF v_count <> array_length(v_participants, 1) THEN RAISE EXCEPTION 'Every participant must be an active user.'; END IF;

  PERFORM public.meeting_lock_users(v_participants);
  v_busy := public.meeting_busy_users(v_date, v_start, v_end, v_participants, NULL);
  IF v_actor = ANY(v_busy) AND NOT v_override THEN
    RAISE EXCEPTION 'You already have another meeting at this time. Confirm the overlap to schedule anyway.';
  END IF;

  INSERT INTO public.meetings
    (title, description, meeting_date, start_time, end_time, meeting_type, meeting_link, meeting_location, created_by, status)
  VALUES (v_title, v_description, v_date, v_start, v_end, v_type, v_link, v_location, v_actor, 'scheduled')
  RETURNING id INTO v_id;

  INSERT INTO public.meeting_participants (meeting_id, employee_id, attendance_status, has_conflict, responded_at)
  SELECT v_id, x, CASE WHEN x = v_actor THEN 'accepted' ELSE 'pending' END, x = ANY(v_busy),
         CASE WHEN x = v_actor THEN now() END
  FROM unnest(v_participants) AS x;

  PERFORM public.meeting_send_invites(v_id, v_participants, 'invited');
  RETURN v_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.update_meeting(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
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
  v_override boolean := coalesce((_payload->>'allow_overlap')::boolean, false);
  v_participants uuid[];
  v_old_participants uuid[];
  v_added uuid[];
  v_removed uuid[];
  v_retained uuid[];
  v_busy uuid[];
  v_reinvite uuid[];
  v_time_changed boolean;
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
  IF v_end <= v_start THEN RAISE EXCEPTION 'Meeting end time must be later than start time.'; END IF;

  SELECT array_agg(DISTINCT x) INTO v_participants FROM (
    SELECT value::uuid AS x FROM jsonb_array_elements_text(coalesce(_payload->'participant_ids', '[]'::jsonb))
    UNION SELECT v_old.created_by) s;
  SELECT count(*) INTO v_count FROM public.profiles p
  WHERE p.id = ANY(v_participants) AND p.status = 'active' AND p.deleted_at IS NULL;
  IF v_count <> array_length(v_participants, 1) THEN RAISE EXCEPTION 'Every participant must be an active user.'; END IF;

  v_time_changed := v_old.meeting_date IS DISTINCT FROM v_date OR v_old.start_time IS DISTINCT FROM v_start OR v_old.end_time IS DISTINCT FROM v_end;

  SELECT coalesce(array_agg(mp.employee_id), '{}'::uuid[]) INTO v_old_participants
  FROM public.meeting_participants mp WHERE mp.meeting_id = v_id;
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_added FROM unnest(v_participants) AS x WHERE NOT x = ANY(v_old_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_removed FROM unnest(v_old_participants) AS x WHERE NOT x = ANY(v_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_retained FROM unnest(v_participants) AS x WHERE x = ANY(v_old_participants);

  PERFORM public.meeting_lock_users(v_participants);
  v_busy := public.meeting_busy_users(v_date, v_start, v_end, v_participants, v_id);
  IF v_time_changed AND v_old.created_by = ANY(v_busy) AND NOT v_override THEN
    RAISE EXCEPTION 'The meeting creator already has another meeting at this time. Confirm the overlap to save anyway.';
  END IF;

  UPDATE public.meetings SET
    title = v_title, description = v_description, meeting_date = v_date,
    start_time = v_start, end_time = v_end, meeting_type = v_type, meeting_link = v_link,
    meeting_location = v_location, status = 'scheduled',
    schedule_version = schedule_version + CASE WHEN v_time_changed THEN 1 ELSE 0 END
  WHERE id = v_id;
  DELETE FROM public.meeting_participants WHERE meeting_id = v_id AND employee_id = ANY(v_removed);
  INSERT INTO public.meeting_participants (meeting_id, employee_id, attendance_status, has_conflict, responded_at)
  SELECT v_id, x, CASE WHEN x = v_old.created_by THEN 'accepted' ELSE 'pending' END, x = ANY(v_busy),
         CASE WHEN x = v_old.created_by THEN now() END
  FROM unnest(v_added) AS x;

  v_reinvite := v_added;
  IF v_time_changed THEN
    UPDATE public.meeting_participants SET attendance_status = 'pending', responded_at = NULL, has_conflict = employee_id = ANY(v_busy)
    WHERE meeting_id = v_id AND employee_id = ANY(v_retained) AND employee_id <> v_old.created_by;
    UPDATE public.meeting_participants SET has_conflict = employee_id = ANY(v_busy)
    WHERE meeting_id = v_id AND employee_id = v_old.created_by;
    v_reinvite := v_participants;
  END IF;

  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT x, 'Removed from meeting: ' || v_old.title,
    'You are no longer a participant in the meeting scheduled for ' || to_char(v_old.meeting_date, 'DD Mon YYYY') || '.',
    '/meetings', 'meeting:' || v_id || ':' || v_event || ':removed:' || x
  FROM unnest(v_removed) AS x WHERE x <> v_actor ON CONFLICT DO NOTHING;

  PERFORM public.meeting_send_invites(v_id, v_reinvite, CASE WHEN v_time_changed THEN 'rescheduled' ELSE 'invited' END);

  IF NOT v_time_changed AND (v_old.title IS DISTINCT FROM v_title OR v_old.description IS DISTINCT FROM v_description
     OR v_old.meeting_type IS DISTINCT FROM v_type
     OR v_old.meeting_link IS DISTINCT FROM v_link OR v_old.meeting_location IS DISTINCT FROM v_location) THEN
    v_schedule := to_char(v_date, 'DD Mon YYYY') || ', ' || to_char(v_start, 'HH24:MI') || '–' || to_char(v_end, 'HH24:MI') || ' IST'
      || CASE WHEN v_type = 'offline' THEN ' at ' || v_location ELSE ' (online)' END;
    INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
    SELECT x, 'Meeting updated: ' || v_title,
      'Current schedule: ' || v_schedule || '. Open the meeting for the latest agenda and details.',
      '/meetings?meeting=' || v_id, 'meeting:' || v_id || ':' || v_event || ':updated:' || x
    FROM unnest(v_retained) AS x WHERE x <> v_actor ON CONFLICT DO NOTHING;
  END IF;
  RETURN v_id;
END; $function$;

CREATE OR REPLACE FUNCTION public.respond_meeting(_meeting uuid, _response text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_actor uuid := auth.uid();
  m public.meetings%ROWTYPE;
  p public.meeting_participants%ROWTYPE;
  v_name text;
BEGIN
  IF v_actor IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  IF _response NOT IN ('accepted', 'declined') THEN RAISE EXCEPTION 'Choose Accept or Decline.'; END IF;
  SELECT * INTO m FROM public.meetings WHERE id = _meeting FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Meeting not found.'; END IF;
  SELECT * INTO p FROM public.meeting_participants WHERE meeting_id = _meeting AND employee_id = v_actor FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'You are not invited to this meeting.'; END IF;
  IF m.status = 'cancelled' THEN RAISE EXCEPTION 'This meeting was cancelled.'; END IF;
  IF (m.meeting_date + m.end_time) AT TIME ZONE 'Asia/Kolkata' <= now() THEN RAISE EXCEPTION 'This meeting has already ended.'; END IF;
  IF v_actor = m.created_by THEN RAISE EXCEPTION 'You organise this meeting.'; END IF;
  IF p.attendance_status = _response THEN RETURN; END IF;

  -- Recheck at response time; conflict flag reflects the schedule when accepting.
  IF _response = 'accepted' THEN
    PERFORM public.meeting_lock_users(ARRAY[v_actor]);
    p.has_conflict := v_actor = ANY(public.meeting_busy_users(m.meeting_date, m.start_time, m.end_time, ARRAY[v_actor], m.id));
  END IF;
  UPDATE public.meeting_participants SET attendance_status = _response, responded_at = now(), has_conflict = p.has_conflict
  WHERE id = p.id;

  SELECT full_name INTO v_name FROM public.profiles WHERE id = v_actor;
  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  VALUES (m.created_by,
    coalesce(v_name, 'A participant') || CASE WHEN _response = 'accepted' THEN ' accepted ' ELSE ' declined ' END || m.title,
    coalesce(v_name, 'A participant') ||
      CASE WHEN _response = 'accepted' AND p.has_conflict THEN ' accepted despite a scheduling conflict.'
           WHEN _response = 'accepted' THEN ' accepted the invitation.'
           WHEN p.has_conflict THEN ' declined because of a scheduling conflict.'
           ELSE ' declined the invitation.' END,
    '/meetings?meeting=' || m.id,
    'meeting:' || m.id || ':v' || m.schedule_version || ':response:' || v_actor || ':' || _response)
  ON CONFLICT DO NOTHING;
END; $$;
REVOKE EXECUTE ON FUNCTION public.respond_meeting(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.respond_meeting(uuid, text) TO authenticated, service_role;