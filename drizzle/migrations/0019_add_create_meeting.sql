CREATE OR REPLACE FUNCTION public.create_meeting(_payload jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_id uuid;
  v_title text := trim(coalesce(_payload->>'title', ''));
  v_description text := NULLIF(trim(_payload->>'description'), '');
  v_date date := (_payload->>'meeting_date')::date;
  v_start time := (_payload->>'start_time')::time;
  v_end time := (_payload->>'end_time')::time;
  v_link text := trim(coalesce(_payload->>'meeting_link', ''));
  v_participants uuid[] := '{}'::uuid[];
  v_employee uuid;
  v_count integer;
  v_schedule text;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in is required.';
  END IF;
  IF NOT public.has_permission(v_actor, 'meetings', 'create') THEN
    RAISE EXCEPTION 'You do not have permission to schedule meetings.';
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

  v_schedule := to_char(v_date, 'DD Mon YYYY') || ', ' ||
    to_char(v_start, 'HH24:MI') || '–' || to_char(v_end, 'HH24:MI') || ' IST';

  INSERT INTO public.meetings
    (title, description, meeting_date, start_time, end_time, meeting_link, created_by, status)
  VALUES
    (v_title, v_description, v_date, v_start, v_end, v_link, v_actor, 'scheduled')
  RETURNING id INTO v_id;

  INSERT INTO public.meeting_participants (meeting_id, employee_id)
  SELECT v_id, x FROM unnest(v_participants) AS x;

  FOR v_employee IN
    SELECT x FROM unnest(v_participants) AS x WHERE x <> v_actor
  LOOP
    INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
    VALUES (
      v_employee,
      'Meeting invitation: ' || v_title,
      'You are invited on ' || v_schedule || '.',
      '/meetings?meeting=' || v_id,
      'meeting:' || v_id || ':invited:' || v_employee
    ) ON CONFLICT DO NOTHING;
  END LOOP;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.create_meeting(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_meeting(jsonb) TO authenticated, service_role;
