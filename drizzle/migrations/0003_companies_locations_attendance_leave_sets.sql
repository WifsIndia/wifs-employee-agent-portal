ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_module_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_module_check CHECK (module IN (
  'dashboard','staff','attendance','leave','payroll','locations','reports','settings','roles',
  'employees','tasks','work_logs','documents','announcements','notifications','companies','business_activity','audit_logs'));

CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  code text UNIQUE,
  description text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "companies super admin write" ON public.companies FOR ALL TO authenticated
  USING (public.is_super_admin(auth.uid())) WITH CHECK (public.is_super_admin(auth.uid()));

CREATE TABLE public.user_companies (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, company_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_companies TO authenticated;
GRANT ALL ON public.user_companies TO service_role;
ALTER TABLE public.user_companies ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_in_hierarchy(_supervisor uuid, _employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  with recursive chain(id, depth) as (
    select manager_id, 1 from public.profiles where id = _employee
    union all
    select p.manager_id, c.depth + 1 from public.profiles p join chain c on p.id = c.id
    where c.depth < 10 and c.id is not null
  )
  select exists (select 1 from chain where id = _supervisor);
$$;

CREATE OR REPLACE FUNCTION public.shares_company(_a uuid, _b uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (select 1 from public.user_companies x join public.user_companies y on x.company_id = y.company_id
    where x.user_id = _a and y.user_id = _b);
$$;

CREATE OR REPLACE FUNCTION public.in_company(_user uuid, _company uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select exists (select 1 from public.user_companies where user_id = _user and company_id = _company);
$$;

CREATE OR REPLACE FUNCTION public.has_permission(_user uuid, _module text, _action text DEFAULT 'view')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_super_admin(_user) or exists (
    select 1 from public.role_permissions rp join public.roles r on r.id = rp.role_id and r.active
    where rp.module = _module
      and (r.base_role in (select role from public.user_roles where user_id = _user)
           or r.id = (select custom_role_id from public.profiles where id = _user))
      and case _action when 'view' then rp.can_view when 'create' then rp.can_create when 'edit' then rp.can_edit
        when 'delete' then rp.can_delete when 'approve' then rp.can_approve else false end);
$$;

CREATE OR REPLACE FUNCTION public.can_view_employee(_viewer uuid, _employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select _viewer = _employee
      or public.is_hr_or_admin(_viewer)
      or public.is_manager_of(_viewer, _employee)
      or public.is_in_hierarchy(_viewer, _employee);
$$;

CREATE POLICY "user_companies read" ON public.user_companies FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_view_employee(auth.uid(), user_id));

INSERT INTO public.roles (name, description, base_role, is_system, active) VALUES
  ('ADO', 'Area Development Officer — supervises assigned agents', 'ado', true, true),
  ('Agent', 'Field agent assigned to an ADO', 'agent', true, true)
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT r.id, m.module,
  CASE WHEN r.base_role IN ('super_admin','admin') THEN true
       WHEN r.base_role = 'hr' THEN m.module NOT IN ('companies','audit_logs')
       ELSE m.module IN ('tasks','work_logs','announcements','notifications','documents','business_activity') END,
  r.base_role IN ('super_admin','admin') OR (r.base_role IN ('hr','manager','ado') AND m.module IN ('tasks','announcements')) OR m.module = 'work_logs',
  r.base_role IN ('super_admin','admin') OR (r.base_role IN ('hr','manager','ado') AND m.module = 'tasks') OR m.module = 'work_logs',
  r.base_role IN ('super_admin','admin') AND m.module <> 'audit_logs',
  r.base_role IN ('super_admin','admin')
FROM public.roles r
CROSS JOIN (VALUES ('employees'),('tasks'),('work_logs'),('documents'),('announcements'),('notifications'),('companies'),('business_activity'),('audit_logs')) m(module)
WHERE r.base_role IS NOT NULL
ON CONFLICT (role_id, module) DO NOTHING;

INSERT INTO public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT r.id, m.module, true, m.module IN ('attendance','leave'), false, false, false
FROM public.roles r CROSS JOIN (VALUES ('dashboard'),('attendance'),('leave')) m(module)
WHERE r.base_role IN ('ado','agent')
ON CONFLICT (role_id, module) DO NOTHING;

CREATE POLICY "companies read" ON public.companies FOR SELECT TO authenticated
  USING (public.is_hr_or_admin(auth.uid()) OR public.in_company(auth.uid(), id));
CREATE POLICY "user_companies admin write" ON public.user_companies FOR ALL TO authenticated
  USING (public.is_hr_or_admin(auth.uid()) AND user_id <> auth.uid() OR public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_hr_or_admin(auth.uid()) AND user_id <> auth.uid() OR public.is_super_admin(auth.uid()));

ALTER TABLE public.employee_compensation
  ADD COLUMN IF NOT EXISTS paid_leave_allowance numeric,
  ADD COLUMN IF NOT EXISTS bond text,
  ADD COLUMN IF NOT EXISTS employment_description text;

CREATE TABLE public.employee_locations (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  location_id uuid NOT NULL REFERENCES public.office_locations(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, location_id)
);
GRANT SELECT, INSERT, DELETE ON public.employee_locations TO authenticated;
GRANT ALL ON public.employee_locations TO service_role;
ALTER TABLE public.employee_locations ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_locations(_actor uuid, _target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_super_admin(_actor)
      or (_actor <> _target and public.has_role(_actor,'admin') and public.has_permission(_actor,'locations','edit'))
$$;

CREATE POLICY "View own or permitted employee locations" ON public.employee_locations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.can_view_employee(auth.uid(), user_id));
CREATE POLICY "Authorized admins add employee locations" ON public.employee_locations
  FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_locations(auth.uid(), user_id));
CREATE POLICY "Authorized admins remove employee locations" ON public.employee_locations
  FOR DELETE TO authenticated
  USING (public.can_manage_locations(auth.uid(), user_id));

ALTER TABLE public.organization_settings
  ADD COLUMN IF NOT EXISTS auto_mark_late boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS auto_mark_early_departure boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS require_gps boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.compute_attendance_metrics()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare s public.organization_settings; _in timestamp; _out timestamp; _m int;
begin
  select * into s from public.organization_settings limit 1;
  if s.id is null then return new; end if;
  if new.check_in_time is not null then
    _in := new.check_in_time at time zone s.timezone;
    _m := floor(extract(epoch from (_in - (new.attendance_date + s.office_start))) / 60);
    new.late_minutes := case when s.auto_mark_late and _m > s.grace_minutes then _m else 0 end;
  end if;
  if new.check_in_time is not null and new.check_out_time is not null then
    _out := new.check_out_time at time zone s.timezone;
    _m := floor(extract(epoch from ((new.attendance_date + s.office_end) - _out)) / 60);
    new.early_departure_minutes := case when s.auto_mark_early_departure and _m > s.early_departure_grace_minutes then _m else 0 end;
    new.worked_minutes := floor(extract(epoch from (new.check_out_time - new.check_in_time)) / 60);
    _m := new.worked_minutes - (s.full_day_hours * 60)::int;
    new.overtime_minutes := case when s.overtime_enabled and _m >= s.overtime_after_minutes then _m else 0 end;
    new.day_status := case when new.worked_minutes >= s.full_day_hours * 60 then 'full_day'
      when new.worked_minutes >= s.half_day_hours * 60 then 'half_day' else 'short' end;
  end if;
  return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.authorized_office_for(_uid uuid, _lat double precision, _lon double precision)
RETURNS TABLE(office_id uuid, dist double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
declare _gps boolean := coalesce((select require_gps from public.organization_settings limit 1), true);
begin
  if not exists (select 1 from public.employee_locations el join public.office_locations o on o.id = el.location_id
                 where el.user_id = _uid and o.active) then
    raise exception 'NO_AUTHORIZED_LOCATION';
  end if;
  if _lat is null or _lon is null then
    if _gps then raise exception 'LOCATION_REQUIRED'; end if;
    return query select el.location_id, null::double precision
      from public.employee_locations el join public.office_locations o on o.id = el.location_id
      where el.user_id = _uid and o.active order by o.created_at limit 1;
    return;
  end if;
  if not exists (select 1 from public.employee_locations el join public.office_locations o on o.id = el.location_id
                 where el.user_id = _uid and o.active and o.latitude is not null and o.longitude is not null) then
    raise exception 'OFFICE_NOT_CONFIGURED';
  end if;
  return query
    select o.id, public.distance_meters(_lat,_lon,o.latitude,o.longitude) d
    from public.employee_locations el join public.office_locations o on o.id = el.location_id
    where el.user_id = _uid and o.active and o.latitude is not null and o.longitude is not null
      and public.distance_meters(_lat,_lon,o.latitude,o.longitude) <= o.radius_meters
    order by d limit 1;
  if not found then raise exception 'OUTSIDE_OFFICE'; end if;
end; $$;
REVOKE EXECUTE ON FUNCTION public.authorized_office_for(uuid, double precision, double precision) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.check_in(_lat double precision, _lon double precision, _accuracy double precision)
 RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  _uid uuid := auth.uid();
  _office_id uuid;
  _dist double precision;
  _today date := (now() at time zone 'Asia/Kolkata')::date;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles where id = _uid and status = 'active') then
    raise exception 'INACTIVE_EMPLOYEE';
  end if;
  if _lat is not null and _accuracy is not null and _accuracy > 200 then raise exception 'POOR_ACCURACY'; end if;
  select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon);
  if exists (select 1 from public.attendance where employee_id=_uid and attendance_date=_today) then
    raise exception 'ALREADY_CHECKED_IN';
  end if;
  insert into public.attendance (employee_id, attendance_date, check_in_time, check_in_latitude, check_in_longitude, check_in_accuracy, status, office_location_id)
  values (_uid,_today, now(), _lat,_lon,_accuracy,'checked_in',_office_id)
  returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_IN','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id));
  return _row;
end; $function$;

CREATE OR REPLACE FUNCTION public.check_out(_lat double precision, _lon double precision, _accuracy double precision)
 RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  _uid uuid := auth.uid();
  _office_id uuid;
  _dist double precision;
  _today date := (now() at time zone 'Asia/Kolkata')::date;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if _lat is not null and _accuracy is not null and _accuracy > 200 then raise exception 'POOR_ACCURACY'; end if;
  select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon);
  select * into _row from public.attendance where employee_id=_uid and attendance_date=_today;
  if _row.id is null then raise exception 'NOT_CHECKED_IN'; end if;
  if _row.status = 'checked_out' then raise exception 'ALREADY_CHECKED_OUT'; end if;
  update public.attendance set check_out_time = now(), check_out_latitude=_lat, check_out_longitude=_lon,
    check_out_accuracy=_accuracy, status='checked_out' where id=_row.id returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_OUT','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id));
  return _row;
end; $function$;

CREATE TABLE public.leave_policy_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  working_days smallint[] NOT NULL DEFAULT '{1,2,3,4,5,6}',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.leave_policy_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  policy_id uuid NOT NULL REFERENCES public.leave_policy_sets(id) ON DELETE CASCADE,
  name text NOT NULL,
  base_type leave_type,
  days_per_year numeric NOT NULL DEFAULT 0,
  is_paid boolean NOT NULL DEFAULT true,
  allow_half_day boolean NOT NULL DEFAULT true,
  min_notice_days integer NOT NULL DEFAULT 0,
  carry_forward boolean NOT NULL DEFAULT false,
  max_carry_forward numeric NOT NULL DEFAULT 0,
  requires_approval boolean NOT NULL DEFAULT true,
  approver text NOT NULL DEFAULT 'manager',
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (policy_id, name)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leave_policy_sets TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leave_policy_types TO authenticated;
GRANT ALL ON public.leave_policy_sets TO service_role;
GRANT ALL ON public.leave_policy_types TO service_role;
ALTER TABLE public.leave_policy_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_policy_types ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.can_manage_leave_policies(_actor uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_super_admin(_actor) or (public.has_role(_actor,'admin') and public.has_permission(_actor,'leave','edit'))
$$;
CREATE OR REPLACE FUNCTION public.can_assign_leave_policy(_actor uuid, _target uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select public.is_super_admin(_actor) or (
    _actor <> _target and public.has_role(_actor,'admin') and public.has_permission(_actor,'leave','edit')
    and (public.shares_company(_actor,_target) or not exists (select 1 from public.user_companies where user_id = _target))
  )
$$;

CREATE POLICY "read leave policy sets" ON public.leave_policy_sets FOR SELECT TO authenticated USING (true);
CREATE POLICY "manage leave policy sets" ON public.leave_policy_sets FOR ALL TO authenticated
  USING (public.can_manage_leave_policies(auth.uid())) WITH CHECK (public.can_manage_leave_policies(auth.uid()));
CREATE POLICY "read leave policy types" ON public.leave_policy_types FOR SELECT TO authenticated USING (true);
CREATE POLICY "manage leave policy types" ON public.leave_policy_types FOR ALL TO authenticated
  USING (public.can_manage_leave_policies(auth.uid())) WITH CHECK (public.can_manage_leave_policies(auth.uid()));
CREATE TRIGGER leave_policy_sets_updated BEFORE UPDATE ON public.leave_policy_sets FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS leave_policy_id uuid REFERENCES public.leave_policy_sets(id) ON DELETE SET NULL;

INSERT INTO public.leave_policy_sets (name, description, working_days)
SELECT 'Default Policy', 'Migrated from the original leave settings',
  coalesce((select array(select unnest(working_days)::smallint) from public.organization_settings limit 1), '{1,2,3,4,5,6}');
INSERT INTO public.leave_policy_types (policy_id, name, base_type, days_per_year, is_paid, allow_half_day, min_notice_days, carry_forward, max_carry_forward, requires_approval, approver, active)
SELECT s.id, lp.label, lp.leave_type, lp.days_per_year, lp.is_paid, lp.allow_half_day, lp.min_notice_days, lp.carry_forward, lp.max_carry_forward, lp.requires_approval, lp.approver, lp.active
FROM public.leave_policies lp CROSS JOIN public.leave_policy_sets s WHERE s.name = 'Default Policy';
COMMENT ON TABLE public.leave_policies IS 'LEGACY: still read by current leave request validation; per-employee rules now live in leave_policy_sets/leave_policy_types.';

CREATE OR REPLACE FUNCTION public.guard_profile_update()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
begin
  if not public.is_hr_or_admin(auth.uid()) then
    new.status := old.status; new.manager_id := old.manager_id; new.department_id := old.department_id;
    new.designation := old.designation; new.employee_code := old.employee_code; new.joining_date := old.joining_date;
    new.location_id := old.location_id; new.employment_type := old.employment_type; new.custom_role_id := old.custom_role_id;
  elsif not public.is_super_admin(auth.uid()) then
    new.custom_role_id := old.custom_role_id;
  end if;
  if new.leave_policy_id is distinct from old.leave_policy_id and auth.uid() is not null
     and not public.can_assign_leave_policy(auth.uid(), new.id) then
    raise exception 'NOT_ALLOWED_LEAVE_POLICY';
  end if;
  return new;
end; $function$;
