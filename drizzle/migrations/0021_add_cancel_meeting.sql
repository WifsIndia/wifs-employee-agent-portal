CREATE OR REPLACE FUNCTION public.cancel_meeting(_meeting uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_meeting public.meetings%ROWTYPE;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Sign in is required.';
  END IF;
  SELECT * INTO v_meeting FROM public.meetings WHERE id = _meeting FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Meeting not found.';
  END IF;
  IF NOT public.can_manage_meeting(_meeting, v_actor) THEN
    RAISE EXCEPTION 'Only the meeting creator or an administrator can cancel this meeting.';
  END IF;
  IF v_meeting.status = 'cancelled' THEN
    RETURN;
  END IF;
  UPDATE public.meetings SET status = 'cancelled' WHERE id = _meeting;
  INSERT INTO public.notifications (user_id, title, body, link, reminder_key)
  SELECT mp.employee_id,
    'Meeting cancelled: ' || v_meeting.title,
    'The meeting on ' || to_char(v_meeting.meeting_date, 'DD Mon YYYY') || ', ' ||
      to_char(v_meeting.start_time, 'HH24:MI') || ' IST was cancelled.',
    '/meetings?meeting=' || _meeting,
    'meeting:' || _meeting || ':cancelled:' || mp.employee_id
  FROM public.meeting_participants mp
  WHERE mp.meeting_id = _meeting AND mp.employee_id <> v_actor
  ON CONFLICT DO NOTHING;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.cancel_meeting(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.cancel_meeting(uuid) TO authenticated, service_role;
