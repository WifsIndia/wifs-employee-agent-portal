CREATE TABLE public.meetings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  description text,
  meeting_date date NOT NULL,
  start_time time without time zone NOT NULL,
  end_time time without time zone NOT NULL,
  meeting_link text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  status text NOT NULL DEFAULT 'scheduled',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT meetings_status_check CHECK (status IN ('scheduled', 'completed', 'cancelled')),
  CONSTRAINT meetings_time_check CHECK (end_time > start_time)
);

CREATE TABLE public.meeting_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  meeting_id uuid NOT NULL REFERENCES public.meetings(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  attendance_status text NOT NULL DEFAULT 'pending',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT meeting_participants_unique UNIQUE (meeting_id, employee_id),
  CONSTRAINT meeting_attendance_status_check CHECK (attendance_status IN ('pending', 'accepted', 'declined'))
);

GRANT SELECT ON public.meetings TO authenticated;
GRANT SELECT ON public.meeting_participants TO authenticated;
GRANT ALL ON public.meetings TO service_role;
GRANT ALL ON public.meeting_participants TO service_role;

ALTER TABLE public.meetings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.meeting_participants ENABLE ROW LEVEL SECURITY;

CREATE INDEX meetings_schedule_idx ON public.meetings (meeting_date, start_time);
CREATE INDEX meetings_creator_idx ON public.meetings (created_by);
CREATE INDEX meeting_participants_employee_idx ON public.meeting_participants (employee_id, meeting_id);

ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_module_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_module_check
CHECK (module = ANY (ARRAY['dashboard', 'staff', 'attendance', 'leave', 'payroll', 'locations', 'reports', 'settings', 'roles', 'employees', 'tasks', 'work_logs', 'documents', 'announcements', 'notifications', 'companies', 'business_activity', 'audit_logs', 'useful_links', 'tutorials', 'meetings']));

INSERT INTO public.role_permissions
  (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT r.id, 'meetings', true, true,
       r.base_role IN ('admin', 'super_admin'),
       r.base_role IN ('admin', 'super_admin'), false
FROM public.roles r
ON CONFLICT (role_id, module) DO NOTHING;
