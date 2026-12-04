CREATE OR REPLACE FUNCTION public.can_view_meeting(_meeting uuid, _user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = _meeting
      AND (m.created_by = _user OR public.is_admin(_user) OR EXISTS (
        SELECT 1 FROM public.meeting_participants mp
        WHERE mp.meeting_id = m.id AND mp.employee_id = _user
      ))
  );
$$;

CREATE OR REPLACE FUNCTION public.can_manage_meeting(_meeting uuid, _user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.meetings m
    WHERE m.id = _meeting AND (m.created_by = _user OR public.is_admin(_user))
  );
$$;

REVOKE EXECUTE ON FUNCTION public.can_view_meeting(uuid, uuid) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.can_manage_meeting(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.can_view_meeting(uuid, uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_manage_meeting(uuid, uuid) TO authenticated, service_role;

CREATE POLICY "view own meetings"
ON public.meetings FOR SELECT TO authenticated
USING (public.can_view_meeting(id, auth.uid()));

CREATE POLICY "view own meeting participants"
ON public.meeting_participants FOR SELECT TO authenticated
USING (public.can_view_meeting(meeting_id, auth.uid()));
