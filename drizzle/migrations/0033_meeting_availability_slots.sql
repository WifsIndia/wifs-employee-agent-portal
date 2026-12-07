CREATE OR REPLACE FUNCTION public.meeting_busy_users(_date date, _start time, _end time, _users uuid[], _exclude uuid)
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(DISTINCT u), '{}'::uuid[])
  FROM unnest(_users) AS u
  WHERE EXISTS (
    SELECT 1 FROM public.meetings m
    JOIN public.meeting_participants mp ON mp.meeting_id = m.id
    WHERE mp.employee_id = u AND mp.attendance_status = 'accepted'
      AND m.status = 'scheduled' AND m.meeting_date = _date
      AND m.start_time < _end AND m.end_time > _start
      AND (_exclude IS NULL OR m.id <> _exclude)
  );
$$;

DROP FUNCTION public.meeting_availability(date, time, time, uuid[], uuid);
CREATE FUNCTION public.meeting_availability(_date date, _start time, _end time, _users uuid[], _exclude uuid DEFAULT NULL)
RETURNS TABLE(user_id uuid, availability text, free_slots jsonb)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_day_start time; v_day_end time; u uuid; v_cursor time; r record;
  v_slots jsonb; v_busy boolean; v_pending boolean;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in is required.'; END IF;
  IF NOT (public.has_permission(auth.uid(), 'meetings', 'create')
          OR (_exclude IS NOT NULL AND public.can_manage_meeting(_exclude, auth.uid()))) THEN
    RAISE EXCEPTION 'You do not have permission to schedule meetings.';
  END IF;
  IF coalesce(array_length(_users, 1), 0) > 500 THEN RETURN; END IF;
  SELECT office_start, office_end INTO v_day_start, v_day_end FROM public.organization_settings LIMIT 1;

  FOR u IN SELECT DISTINCT x FROM unnest(_users) AS x LOOP
    v_slots := '[]'::jsonb;
    IF v_day_start IS NOT NULL AND v_day_end > v_day_start THEN
      v_cursor := v_day_start;
      FOR r IN
        SELECT m.start_time AS s, m.end_time AS e FROM public.meetings m
        JOIN public.meeting_participants mp ON mp.meeting_id = m.id
        WHERE mp.employee_id = u AND mp.attendance_status = 'accepted' AND m.status = 'scheduled'
          AND m.meeting_date = _date AND (_exclude IS NULL OR m.id <> _exclude)
          AND m.end_time > v_day_start AND m.start_time < v_day_end
        ORDER BY m.start_time
      LOOP
        IF r.s > v_cursor THEN
          v_slots := v_slots || jsonb_build_object('start', to_char(v_cursor, 'HH24:MI'), 'end', to_char(r.s, 'HH24:MI'));
        END IF;
        IF r.e > v_cursor THEN v_cursor := r.e; END IF;
      END LOOP;
      IF v_cursor < v_day_end THEN
        v_slots := v_slots || jsonb_build_object('start', to_char(v_cursor, 'HH24:MI'), 'end', to_char(v_day_end, 'HH24:MI'));
      END IF;
    END IF;
    v_busy := _end > _start AND u = ANY(public.meeting_busy_users(_date, _start, _end, ARRAY[u], _exclude));
    v_pending := NOT v_busy AND _end > _start AND EXISTS (
      SELECT 1 FROM public.meetings m JOIN public.meeting_participants mp ON mp.meeting_id = m.id
      WHERE mp.employee_id = u AND mp.attendance_status = 'pending' AND m.status = 'scheduled'
        AND m.meeting_date = _date AND m.start_time < _end AND m.end_time > _start
        AND (_exclude IS NULL OR m.id <> _exclude));
    user_id := u;
    availability := CASE WHEN v_busy THEN 'busy' WHEN v_pending THEN 'pending' ELSE 'available' END;
    free_slots := v_slots;
    RETURN NEXT;
  END LOOP;
END; $$;
REVOKE EXECUTE ON FUNCTION public.meeting_availability(date, time, time, uuid[], uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.meeting_availability(date, time, time, uuid[], uuid) TO authenticated, service_role;