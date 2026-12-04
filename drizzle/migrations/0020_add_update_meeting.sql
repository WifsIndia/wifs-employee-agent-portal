CREATE OR REPLACE FUNCTION public.update_meeting(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid := (_payload->>'id')::uuid;
  v_old public.meetings%ROWTYPE;
  v_title text := trim(coalesce(_payload->>'title', ''));
  v_description text := NULLIF(trim(_payload->>'description'), '');
  v_date date := (_payload->>'meeting_date')::date;
  v_start time := (_payload->>'start_time')::time;
  v_end time := (_payload->>'end_time')::time;
  v_link text := trim(coalesce(_payload->>'meeting_link', ''));
  v_participants uuid[] := '{}'::uuid[];
  v_old_participants uuid[] := '{}'::uuid[];
  v_added uuid[] := '{}'::uuid[];
  v_removed uuid[] := '{}'::uuid[];
  v_retained uuid[] := '{}'::uuid[];
  v_count integer;
  v_event uuid := gen_random_uuid();
  v_schedule text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in is required.';
  END IF;

  SELECT * INTO v_old FROM public.meetings WHERE id = v_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Meeting not found.';
  END IF;
  IF NOT public.can_manage_meeting(v_id, v_actor) THEN
    RAISE EXCEPTION 'Only the meeting creator or an administrator can edit this meeting.';
  END IF;
  IF v_old.status = 'cancelled' THEN
    RAISE EXCEPTION 'A cancelled meeting cannot be edited.';
  END IF;

  SELECT coalesce(array_agg(DISTINCT x.value::uuid), '{}'::uuid[])
  INTO v_participants
  FROM jsonb_array_elements_text(coalesce(_payload->'participant_ids', '[]'::jsonb)) AS x(value);
  IF coalesce(array_length(v_participants, 1), 0) = 0 THEN
    RAISE EXCEPTION 'Select at least one participant.';
  END IF;

  SELECT count(*) INTO v_count
  FROM public.profiles p
  WHERE p.id = ANY(v_participants) AND p.status = 'active' AND p.deleted_at IS NULL;
  IF v_count <> array_length(v_participants, 1) THEN
    RAISE EXCEPTION 'Every participant must be an active user.';
  END IF;

  SELECT coalesce(array_agg(mp.employee_id), '{}'::uuid[])
  INTO v_old_participants
  FROM public.meeting_participants mp WHERE mp.meeting_id = v_id;

  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_added
  FROM unnest(v_participants) AS x WHERE NOT x = ANY(v_old_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_removed
  FROM unnest(v_old_participants) AS x WHERE NOT x = ANY(v_participants);
  SELECT coalesce(array_agg(x), '{}'::uuid[]) INTO v_retained
  FROM unnest(v_participants) AS x WHERE x = ANY(v_old_participants);

  v_schedule := to_char(v_date, 'DD Mon YYYY') || ', ' ||
    to_char(v_start, 'HH24:MI') || '–' || to_char(v_end, 'HH24:MI') || ' IST';

  UPDATE public.meetings
  SET title = v_title,
      description = v_description,
      meeting_date = v_date,
      start_time = v_start,
      end_time = v_end,
      meeting_link = v_link,
      status = 'scheduled'
  WHERE id = v_id;

  DELETE FROM public.meeting_participants
  WHERE meeting_id = v_id AND employee_id = ANY(v_removed);
  INSERT INTO public.meeting_participants (meeting_id, employee_id)
  SELECT v_id圆弧, x FROM unnest(v_added) AS x;

  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT x,
    'Removed from meeting: ' || v_old.title,
    'You are no longer a participant in the meeting scheduled for ' || to_char(v_old.meeting_date, 'DD Mon YYYY') || '.',
    '/meetings',
    'meeting:' || v_id || ':' || v_event || ':removed:' || x
  FROM unnest(v_removed) AS x WHERE x <> v_actor
  ON CONFLICT DO NOTHING;

  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT x,
    'Meeting invitation: ' || v_title,
    'You are invited on ' || v_schedule || '.',
    '/meetings?meeting=' || v_id,
    'meeting:' || v_id || ':' || v_event || ':invited:' || x
  FROM unnest(v_added) AS x WHERE x <> v_actor
  ON CONFLICT DO NOTHING;

  IF v_old.title IS DISTINCT FROM v_title
     OR v_old.description IS DISTINCT FROM v_description
     OR v_old.meeting_date IS DISTINCT FROM v_date
     OR v_old.start_time IS DISTINCT FROM v_start
     OR v_old.end_time IS DISTINCT FROM v_end
     OR v_old.meeting_link IS DISTINCT FROM v_link THEN
    INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
    SELECT x,
      'Meeting updated: ' || v_title,
      'Current schedule: ' || v_schedule || '. Open the meeting for the latest agenda and link.',
      '/meetings?meeting=' || v_id,
      'meeting:' || v_id || ':' || v_event || ':updated:' || x
    FROM unnest(v_retained) AS x WHERE x <> v_actor
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.update_meeting(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.update_meeting(jsonb) TO authenticated, service_role;
