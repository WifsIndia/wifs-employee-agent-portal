
-- ========== Multiple reporting managers ==========
CREATE TABLE public.employee_managers (
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  manager_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (employee_id, manager_id),
  CHECK (employee_id <> manager_id)
);
CREATE INDEX employee_managers_manager_idx ON public.employee_managers(manager_id);
GRANT SELECT, INSERT, DELETE ON public.employee_managers TO authenticated;
GRANT ALL ON public.employee_managers TO service_role;
ALTER TABLE public.employee_managers ENABLE ROW LEVEL SECURITY;
INSERT INTO public.employee_managers(employee_id, manager_id)
  SELECT id, manager_id FROM public.profiles WHERE manager_id IS NOT NULL AND manager_id <> id ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_manager_of(_manager uuid, _employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists (select 1 from public.employee_managers m where m.employee_id = _employee and m.manager_id = _manager)
      or exists (select 1 from public.profiles p where p.id = _employee and p.manager_id = _manager);
$$;

CREATE OR REPLACE FUNCTION public.is_in_hierarchy(_supervisor uuid, _employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  with recursive chain(id, depth) as (
    select x.mid, 1 from (
      select m.manager_id mid from public.employee_managers m where m.employee_id = _employee
      union
      select p.manager_id from public.profiles p where p.id = _employee and p.manager_id is not null
    ) x
    union
    select m.manager_id, c.depth + 1 from public.employee_managers m join chain c on m.employee_id = c.id
    where c.depth < 10
  )
  select exists (select 1 from chain where id = _supervisor);
$$;

CREATE POLICY "view permitted manager links" ON public.employee_managers FOR SELECT TO authenticated
  USING (employee_id = auth.uid() OR manager_id = auth.uid() OR public.can_view_employee(auth.uid(), employee_id));
CREATE POLICY "admins add manager links" ON public.employee_managers FOR INSERT TO authenticated
  WITH CHECK ((public.is_hr_or_admin(auth.uid()) AND employee_id <> auth.uid()) OR public.is_super_admin(auth.uid()));
CREATE POLICY "admins remove manager links" ON public.employee_managers FOR DELETE TO authenticated
  USING ((public.is_hr_or_admin(auth.uid()) AND employee_id <> auth.uid()) OR public.is_super_admin(auth.uid()));

CREATE OR REPLACE FUNCTION public.sync_profile_assignments()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if new.manager_id is not null and new.manager_id <> new.id
     and (tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id) then
    insert into public.employee_managers(employee_id, manager_id) values (new.id, new.manager_id) on conflict do nothing;
  end if;
  if new.location_id is not null and (tg_op = 'INSERT' or new.location_id is distinct from old.location_id) then
    insert into public.employee_locations(user_id, location_id) values (new.id, new.location_id) on conflict do nothing;
  end if;
  return new;
end $$;
CREATE TRIGGER profiles_sync_assignments AFTER INSERT OR UPDATE OF manager_id, location_id ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.sync_profile_assignments();

INSERT INTO public.employee_locations(user_id, location_id)
  SELECT id, location_id FROM public.profiles WHERE location_id IS NOT NULL ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.notify_leave_submitted()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare p public.profiles; _extra uuid[];
begin
  select * into p from public.profiles where id = new.employee_id;
  select notify_user_ids into _extra from public.leave_policy_sets where id = p.leave_policy_id and active;
  insert into public.notifications (user_id, title, body, link)
  select distinct r.id, 'Leave request: ' || p.full_name,
    new.start_date::text || case when new.end_date <> new.start_date then ' to ' || new.end_date::text else '' end
      || case when new.half_day then ' (half day)' else '' end || ' · ' || lower(new.status::text), '/leave'
  from public.profiles r
  where r.status = 'active' and r.id <> new.employee_id
    and (public.is_manager_of(r.id, new.employee_id) or r.id = any(coalesce(_extra, '{}')))
    and public.can_view_employee(r.id, new.employee_id);
  return new;
end; $$;

INSERT INTO public.role_permissions(role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
  SELECT id, 'staff', true, false, false, false, false FROM public.roles WHERE base_role = 'ado'
  ON CONFLICT DO NOTHING;

-- ========== Attendance ==========
CREATE OR REPLACE FUNCTION public.authorized_office_for(_uid uuid, _lat double precision, _lon double precision, _accuracy double precision)
RETURNS TABLE(office_id uuid, dist double precision) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
declare _gps boolean := coalesce((select require_gps from public.organization_settings limit 1), true);
  _slack double precision := least(greatest(coalesce(_accuracy, 0), 0), 30);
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
  if _accuracy is not null and _accuracy > 150 then raise exception 'POOR_ACCURACY'; end if;
  return query
    select o.id, public.distance_meters(_lat,_lon,o.latitude,o.longitude) d
    from public.employee_locations el join public.office_locations o on o.id = el.location_id
    where el.user_id = _uid and o.active and o.latitude is not null and o.longitude is not null
      and public.distance_meters(_lat,_lon,o.latitude,o.longitude) <= o.radius_meters + _slack
    order by d limit 1;
  if not found then raise exception 'OUTSIDE_OFFICE'; end if;
end; $$;

CREATE OR REPLACE FUNCTION public.authorized_office_for(_uid uuid, _lat double precision, _lon double precision)
RETURNS TABLE(office_id uuid, dist double precision) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select * from public.authorized_office_for(_uid, _lat, _lon, null::double precision);
$$;

CREATE OR REPLACE FUNCTION public.auto_close_open_attendance(_uid uuid DEFAULT NULL::uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare s public.organization_settings; _n int; _tz text; _end time;
begin
  select * into s from public.organization_settings limit 1;
  _tz := coalesce(s.timezone, 'Asia/Kolkata'); _end := coalesce(s.office_end, time '18:00');
  update public.attendance a set
    check_out_time = case
      when a.check_in_time < ((a.attendance_date + _end) at time zone _tz) then (a.attendance_date + _end) at time zone _tz
      else greatest(a.check_in_time, ((a.attendance_date + 1)::timestamp - interval '1 second') at time zone _tz) end,
    status = 'checked_out', auto_checked_out = true
  where a.status = 'checked_in' and a.check_out_time is null
    and (_uid is null or a.employee_id = _uid)
    and ((a.check_in_time < ((a.attendance_date + _end) at time zone _tz) and now() >= ((a.attendance_date + _end) at time zone _tz))
      or now() >= ((a.attendance_date + 1)::timestamp at time zone _tz));
  get diagnostics _n = row_count;
  return _n;
end $$;

CREATE OR REPLACE FUNCTION public.check_in(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare
  _uid uuid := auth.uid(); _office_id uuid; _dist double precision;
  _tz text := coalesce((select timezone from public.organization_settings limit 1), 'Asia/Kolkata');
  _today date := (now() at time zone _tz)::date;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles where id = _uid and status = 'active') then raise exception 'INACTIVE_EMPLOYEE'; end if;
  select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon, _accuracy);
  perform public.auto_close_open_attendance(_uid);
  if exists (select 1 from public.attendance where employee_id=_uid and status='checked_in' and attendance_date = _today) then
    raise exception 'ALREADY_CHECKED_IN';
  end if;
  insert into public.attendance (employee_id, attendance_date, check_in_time, check_in_latitude, check_in_longitude, check_in_accuracy, status, office_location_id)
  values (_uid,_today, now(), _lat,_lon,_accuracy,'checked_in',_office_id) returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_IN','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id, 'accuracy_m', _accuracy));
  return _row;
end; $$;

CREATE OR REPLACE FUNCTION public.check_out(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare
  _uid uuid := auth.uid(); _office_id uuid; _dist double precision;
  _tz text := coalesce((select timezone from public.organization_settings limit 1), 'Asia/Kolkata');
  _today date := (now() at time zone _tz)::date;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon, _accuracy);
  perform public.auto_close_open_attendance(_uid);
  select * into _row from public.attendance where employee_id=_uid and status='checked_in' and attendance_date = _today
    order by check_in_time desc limit 1;
  if _row.id is null then raise exception 'NOT_CHECKED_IN'; end if;
  update public.attendance set check_out_time = now(), check_out_latitude=_lat, check_out_longitude=_lon,
    check_out_accuracy=_accuracy, status='checked_out' where id=_row.id and status='checked_in' returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_OUT','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id, 'accuracy_m', _accuracy, 'attendance_date', _row.attendance_date));
  return _row;
end; $$;

-- ========== Lead referrals ==========
CREATE OR REPLACE FUNCTION public.wifs_can_refer(_actor uuid, _ref uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select _actor is not null and exists (
    select 1 from public.profiles p
    where p.id = _ref and p.deleted_at is null and p.status = 'active'
      and (p.id = _actor or public.is_hr_or_admin(_actor) or public.is_super_admin(_actor)
        or not exists (select 1 from public.user_companies where user_id = _actor)
        or public.in_company_scope(_actor, p.id)));
$$;
REVOKE EXECUTE ON FUNCTION public.wifs_can_refer(uuid, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_can_refer(uuid, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.guard_lead_assignment()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
    IF _referral_changed AND NEW.referral_id IS NOT NULL AND NOT public.wifs_can_refer(_uid, NEW.referral_id) THEN RAISE EXCEPTION 'INVALID_LEAD_REFERRAL'; END IF;
  END IF;
  IF _owner_changed THEN
    IF TG_OP = 'UPDATE' THEN NEW.previous_owner_id := OLD.owner_id; END IF;
    NEW.assigned_by := _uid; NEW.assigned_at := now();
  END IF;
  RETURN NEW;
END; $$;

CREATE OR REPLACE FUNCTION public.wifs_business_people()
RETURNS TABLE(id uuid, full_name text, status employee_status, assignable boolean, referrable boolean, employee_code text, designation text, department text, manager_name text, can_follow_up boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT p.id, p.full_name, p.status,
    public.wifs_can_own_lead(auth.uid(), p.id), public.wifs_can_refer(auth.uid(), p.id),
    p.employee_code, p.designation, d.name, m.full_name,
    public.has_permission(p.id, 'business_activity', 'create') AND public.has_permission(p.id, 'business_activity', 'edit')
  FROM public.profiles p
  LEFT JOIN public.departments d ON d.id = p.department_id
  LEFT JOIN public.profiles m ON m.id = p.manager_id
  WHERE auth.uid() IS NOT NULL
    AND public.has_permission(auth.uid(), 'business_activity', 'view')
    AND p.deleted_at IS NULL
    AND (p.id = auth.uid() OR public.is_super_admin(auth.uid())
      OR (public.can_view_employee(auth.uid(), p.id) AND public.in_company_scope(auth.uid(), p.id))
      OR public.wifs_can_refer(auth.uid(), p.id));
$$;

-- ========== Tasks ==========
ALTER TABLE public.tasks ADD COLUMN task_type text, ADD COLUMN task_type_other text,
  ADD COLUMN company_id uuid REFERENCES public.companies(id) ON DELETE SET NULL, ADD COLUMN company_other text;
ALTER TABLE public.tasks ADD CONSTRAINT tasks_task_type_check CHECK (task_type IS NULL OR task_type IN ('NEW_BUSINESS','SERVICING','OPERATION','RENEWAL','OTHER'));
ALTER TABLE public.tasks ADD CONSTRAINT tasks_other_text_len CHECK (coalesce(length(task_type_other),0) <= 120 AND coalesce(length(company_other),0) <= 120);

CREATE TABLE public.task_assignees (
  task_id uuid NOT NULL REFERENCES public.tasks(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX task_assignees_user_idx ON public.task_assignees(user_id);
GRANT SELECT, INSERT, DELETE ON public.task_assignees TO authenticated;
GRANT ALL ON public.task_assignees TO service_role;
ALTER TABLE public.task_assignees ENABLE ROW LEVEL SECURITY;
INSERT INTO public.task_assignees(task_id, user_id) SELECT id, assignee_id FROM public.tasks ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.is_task_assignee(_task uuid, _user uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists (select 1 from public.task_assignees where task_id = _task and user_id = _user);
$$;
CREATE OR REPLACE FUNCTION public.can_manage_task(_task uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select exists (select 1 from public.tasks t where t.id = _task and (public.is_super_admin(auth.uid())
    or ((public.has_permission(auth.uid(),'tasks','edit') or public.has_permission(auth.uid(),'tasks','create'))
        and (public.is_admin(auth.uid()) or public.is_manager_of(auth.uid(), t.assignee_id) or t.created_by = auth.uid()))));
$$;

CREATE POLICY "view task assignees" ON public.task_assignees FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.tasks t WHERE t.id = task_id));
CREATE POLICY "managers add task assignees" ON public.task_assignees FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_task(task_id) AND (public.is_super_admin(auth.uid()) OR public.in_company_scope(auth.uid(), user_id)));
CREATE POLICY "managers remove task assignees" ON public.task_assignees FOR DELETE TO authenticated
  USING (public.can_manage_task(task_id));

DROP POLICY "view permitted tasks" ON public.tasks;
CREATE POLICY "view permitted tasks" ON public.tasks FOR SELECT TO authenticated
  USING (is_super_admin(auth.uid()) OR assignee_id = auth.uid() OR created_by = auth.uid() OR public.is_task_assignee(id, auth.uid())
    OR (has_permission(auth.uid(), 'tasks', 'view') AND can_view_employee(auth.uid(), assignee_id) AND in_company_scope(auth.uid(), assignee_id)));
DROP POLICY "assignee updates own task" ON public.tasks;
CREATE POLICY "assignee updates own task" ON public.tasks FOR UPDATE TO authenticated
  USING (assignee_id = auth.uid() OR public.is_task_assignee(id, auth.uid()))
  WITH CHECK (assignee_id = auth.uid() OR public.is_task_assignee(id, auth.uid()));

CREATE OR REPLACE FUNCTION public.sync_task_primary_assignee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  insert into public.task_assignees(task_id, user_id) values (new.id, new.assignee_id) on conflict do nothing;
  return new;
end $$;
CREATE TRIGGER tasks_sync_primary_assignee AFTER INSERT OR UPDATE OF assignee_id ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.sync_task_primary_assignee();

CREATE OR REPLACE FUNCTION public.guard_task_company()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if new.company_id is not null and auth.uid() is not null
     and (tg_op = 'INSERT' or new.company_id is distinct from old.company_id)
     and not (public.is_hr_or_admin(auth.uid()) or public.in_company(auth.uid(), new.company_id)) then
    raise exception 'COMPANY_NOT_ALLOWED';
  end if;
  if new.company_id is not null then new.company_other := null; end if;
  if new.task_type is distinct from 'OTHER' then new.task_type_other := null; end if;
  return new;
end $$;
CREATE TRIGGER tasks_guard_company BEFORE INSERT OR UPDATE ON public.tasks
  FOR EACH ROW EXECUTE FUNCTION public.guard_task_company();

CREATE OR REPLACE FUNCTION public.notify_task_coassignee()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare t public.tasks;
begin
  select * into t from public.tasks where id = new.task_id;
  if t.id is not null and new.user_id <> t.assignee_id and new.user_id is distinct from auth.uid() then
    insert into public.notifications (user_id, title, body, link) values (new.user_id, 'New task assigned', t.title, '/tasks');
  end if;
  return new;
end $$;
CREATE TRIGGER task_assignees_notify AFTER INSERT ON public.task_assignees
  FOR EACH ROW EXECUTE FUNCTION public.notify_task_coassignee();

CREATE OR REPLACE FUNCTION public.notify_task_updated()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if (new.status is distinct from old.status or new.progress is distinct from old.progress) then
    insert into public.notifications (user_id, title, body, link)
    select x.u, 'Task updated',
      case when x.u = new.created_by then new.title || ' — ' || replace(new.status::text,'_',' ') || ' (' || new.progress || '%)' else new.title end, '/tasks'
    from (select new.created_by u union select new.assignee_id union select user_id from public.task_assignees where task_id = new.id) x
    where x.u is not null and x.u <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  end if;
  return new;
end; $$;

-- ========== Daily work logs ==========
ALTER TABLE public.daily_work_logs DROP CONSTRAINT daily_work_logs_employee_id_log_date_key;
ALTER TABLE public.daily_work_logs ADD COLUMN start_time time, ADD COLUMN end_time time;
ALTER TABLE public.daily_work_logs ADD CONSTRAINT daily_work_logs_time_check CHECK (start_time IS NULL OR end_time IS NULL OR start_time <> end_time);
CREATE INDEX daily_work_logs_emp_date_idx ON public.daily_work_logs(employee_id, log_date);

-- ========== Audience targeting ==========
CREATE OR REPLACE FUNCTION public.wifs_audience_ok(_all_roles boolean, _roles app_role[], _all_companies boolean, _companies uuid[])
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select auth.uid() is not null and (public.is_super_admin(auth.uid()) or (
    (_all_roles or exists (select 1 from public.user_roles where user_id = auth.uid() and role = any(coalesce(_roles,'{}'))))
    and (_all_companies or exists (select 1 from public.user_companies where user_id = auth.uid() and company_id = any(coalesce(_companies,'{}'))))));
$$;
REVOKE EXECUTE ON FUNCTION public.wifs_audience_ok(boolean, app_role[], boolean, uuid[]) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_audience_ok(boolean, app_role[], boolean, uuid[]) TO authenticated, service_role;

ALTER TABLE public.announcements ADD COLUMN all_roles boolean NOT NULL DEFAULT true,
  ADD COLUMN target_roles app_role[] NOT NULL DEFAULT '{}',
  ADD COLUMN all_companies boolean NOT NULL DEFAULT true,
  ADD COLUMN company_ids uuid[] NOT NULL DEFAULT '{}';
ALTER TABLE public.announcements ADD CONSTRAINT announcements_audience_check CHECK ((all_roles OR cardinality(target_roles) > 0) AND (all_companies OR cardinality(company_ids) > 0));
DROP POLICY "read announcements" ON public.announcements;
CREATE POLICY "read announcements" ON public.announcements FOR SELECT TO authenticated
  USING (has_permission(auth.uid(), 'announcements', 'view') AND (is_hr_or_admin(auth.uid())
    OR (active AND public.wifs_audience_ok(all_roles, target_roles, all_companies, company_ids))));

CREATE OR REPLACE FUNCTION public.notify_announcement()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if new.active and (tg_op = 'INSERT' or not old.active) then
    insert into public.notifications (user_id, title, body, link)
    select p.id, 'New announcement', new.title, '/announcements' from public.profiles p
    where p.status = 'active' and p.deleted_at is null
      and (public.is_super_admin(p.id) or (
        (new.all_roles or exists (select 1 from public.user_roles r where r.user_id = p.id and r.role = any(new.target_roles)))
        and (new.all_companies or exists (select 1 from public.user_companies c where c.user_id = p.id and c.company_id = any(new.company_ids)))));
  end if;
  return new;
end; $$;

ALTER TABLE public.useful_links ADD COLUMN all_roles boolean NOT NULL DEFAULT false,
  ADD COLUMN all_companies boolean NOT NULL DEFAULT true,
  ADD COLUMN company_ids uuid[] NOT NULL DEFAULT '{}';
DROP POLICY "useful links view" ON public.useful_links;
CREATE POLICY "useful links view" ON public.useful_links FOR SELECT TO authenticated
  USING (has_permission(auth.uid(), 'useful_links', 'edit') OR (active AND has_permission(auth.uid(), 'useful_links', 'view')
    AND public.wifs_audience_ok(all_roles, roles, all_companies, company_ids)));

-- ========== Tutorial videos ==========
ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_module_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_module_check CHECK (module = ANY (ARRAY['dashboard','staff','attendance','leave','payroll','locations','reports','settings','roles','employees','tasks','work_logs','documents','announcements','notifications','companies','business_activity','audit_logs','useful_links','tutorials']));

CREATE TABLE public.tutorial_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 150),
  description text CHECK (description IS NULL OR length(description) <= 1000),
  video_url text NOT NULL CHECK (video_url ~* '^https://' AND length(video_url) <= 500),
  category text NOT NULL DEFAULT 'General' CHECK (length(trim(category)) BETWEEN 1 AND 60),
  display_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  all_roles boolean NOT NULL DEFAULT true,
  target_roles app_role[] NOT NULL DEFAULT '{}',
  all_companies boolean NOT NULL DEFAULT true,
  company_ids uuid[] NOT NULL DEFAULT '{}',
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((all_roles OR cardinality(target_roles) > 0) AND (all_companies OR cardinality(company_ids) > 0))
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.tutorial_videos TO authenticated;
GRANT ALL ON public.tutorial_videos TO service_role;
ALTER TABLE public.tutorial_videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "tutorials view" ON public.tutorial_videos FOR SELECT TO authenticated
  USING (has_permission(auth.uid(), 'tutorials', 'edit') OR (active AND has_permission(auth.uid(), 'tutorials', 'view')
    AND public.wifs_audience_ok(all_roles, target_roles, all_companies, company_ids)));
CREATE POLICY "tutorials create" ON public.tutorial_videos FOR INSERT TO authenticated
  WITH CHECK (has_permission(auth.uid(), 'tutorials', 'create'));
CREATE POLICY "tutorials edit" ON public.tutorial_videos FOR UPDATE TO authenticated
  USING (has_permission(auth.uid(), 'tutorials', 'edit')) WITH CHECK (has_permission(auth.uid(), 'tutorials', 'edit'));
CREATE POLICY "tutorials delete" ON public.tutorial_videos FOR DELETE TO authenticated
  USING (has_permission(auth.uid(), 'tutorials', 'delete'));
CREATE TRIGGER tutorial_videos_updated_at BEFORE UPDATE ON public.tutorial_videos FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.role_permissions(role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
  SELECT id, 'tutorials', true, base_role IN ('super_admin','admin'), base_role IN ('super_admin','admin'), base_role IN ('super_admin','admin'), false
  FROM public.roles ON CONFLICT DO NOTHING;
