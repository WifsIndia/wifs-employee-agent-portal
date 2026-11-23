CREATE EXTENSION IF NOT EXISTS pg_cron;

ALTER TABLE public.attendance ADD COLUMN IF NOT EXISTS auto_checked_out boolean NOT NULL DEFAULT false;
ALTER TABLE public.attendance DROP CONSTRAINT IF EXISTS attendance_employee_id_attendance_date_key;
CREATE INDEX IF NOT EXISTS attendance_emp_date_idx ON public.attendance(employee_id, attendance_date);

CREATE OR REPLACE FUNCTION public.compute_attendance_metrics()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare s public.organization_settings; _in timestamp; _out timestamp; _m int; _day int; _ot_other int;
begin
  select * into s from public.organization_settings limit 1;
  if s.id is null then return new; end if;
  if new.check_in_time is not null then
    if exists (select 1 from public.attendance a where a.employee_id=new.employee_id and a.attendance_date=new.attendance_date
               and a.id<>new.id and a.check_in_time < new.check_in_time) then
      new.late_minutes := 0;
    else
      _in := new.check_in_time at time zone s.timezone;
      _m := floor(extract(epoch from (_in - (new.attendance_date + s.office_start))) / 60);
      new.late_minutes := case when s.auto_mark_late and _m > s.grace_minutes then _m else 0 end;
    end if;
  end if;
  if new.check_in_time is not null and new.check_out_time is not null then
    _out := new.check_out_time at time zone s.timezone;
    _m := floor(extract(epoch from ((new.attendance_date + s.office_end) - _out)) / 60);
    new.early_departure_minutes := case when not new.auto_checked_out and s.auto_mark_early_departure and _m > s.early_departure_grace_minutes then _m else 0 end;
    new.worked_minutes := greatest(0, floor(extract(epoch from (new.check_out_time - new.check_in_time)) / 60));
    select coalesce(sum(worked_minutes),0), coalesce(sum(overtime_minutes),0) into _day, _ot_other
      from public.attendance a where a.employee_id=new.employee_id and a.attendance_date=new.attendance_date
      and a.id<>new.id and a.check_out_time is not null;
    _day := _day + new.worked_minutes;
    _m := _day - (s.full_day_hours * 60)::int;
    new.overtime_minutes := case when not new.auto_checked_out and s.overtime_enabled and _m >= s.overtime_after_minutes
      then greatest(0, _m - _ot_other) else 0 end;
    new.day_status := case when _day >= s.full_day_hours * 60 then 'full_day'
      when _day >= s.half_day_hours * 60 then 'half_day' else 'short' end;
  end if;
  return new;
end; $function$;

CREATE OR REPLACE FUNCTION public.sync_attendance_day()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
begin
  if pg_trigger_depth() > 1 or new.check_out_time is null then return null; end if;
  update public.attendance set day_status = new.day_status
    where employee_id=new.employee_id and attendance_date=new.attendance_date and id<>new.id
      and check_out_time is not null and day_status is distinct from new.day_status;
  return null;
end $$;
DROP TRIGGER IF EXISTS attendance_sync_day ON public.attendance;
CREATE TRIGGER attendance_sync_day AFTER INSERT OR UPDATE ON public.attendance FOR EACH ROW EXECUTE FUNCTION public.sync_attendance_day();

CREATE OR REPLACE FUNCTION public.auto_close_open_attendance(_uid uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare s public.organization_settings; _n int;
begin
  select * into s from public.organization_settings limit 1;
  update public.attendance a set
    check_out_time = greatest(a.check_in_time, (a.attendance_date + coalesce(s.office_end, time '18:00')) at time zone coalesce(s.timezone,'Asia/Kolkata')),
    status = 'checked_out', auto_checked_out = true
  where a.status = 'checked_in'
    and a.attendance_date < (now() at time zone coalesce(s.timezone,'Asia/Kolkata'))::date
    and (_uid is null or a.employee_id = _uid);
  get diagnostics _n = row_count;
  return _n;
end $$;
REVOKE ALL ON FUNCTION public.auto_close_open_attendance(uuid) FROM public, anon, authenticated;

CREATE UNIQUE INDEX IF NOT EXISTS attendance_one_open_session ON public.attendance(employee_id) WHERE status = 'checked_in';

CREATE OR REPLACE FUNCTION public.check_in(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare
  _uid uuid := auth.uid(); _office_id uuid; _dist double precision;
  _tz text := coalesce((select timezone from public.organization_settings limit 1), 'Asia/Kolkata');
  _today date := (now() at time zone _tz)::date;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  if not exists (select 1 from public.profiles where id = _uid and status = 'active') then raise exception 'INACTIVE_EMPLOYEE'; end if;
  begin
    select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon);
  exception when others then
    if sqlerrm = 'OUTSIDE_OFFICE' and _accuracy is not null and _accuracy > 200 then raise exception 'POOR_ACCURACY'; end if;
    raise;
  end;
  perform public.auto_close_open_attendance(_uid);
  if exists (select 1 from public.attendance where employee_id=_uid and status='checked_in') then
    raise exception 'ALREADY_CHECKED_IN';
  end if;
  insert into public.attendance (employee_id, attendance_date, check_in_time, check_in_latitude, check_in_longitude, check_in_accuracy, status, office_location_id)
  values (_uid,_today, now(), _lat,_lon,_accuracy,'checked_in',_office_id) returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_IN','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id, 'accuracy_m', _accuracy));
  return _row;
end; $function$;

CREATE OR REPLACE FUNCTION public.check_out(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
declare
  _uid uuid := auth.uid(); _office_id uuid; _dist double precision;
  _row public.attendance;
begin
  if _uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  begin
    select office_id, dist into _office_id, _dist from public.authorized_office_for(_uid, _lat, _lon);
  exception when others then
    if sqlerrm = 'OUTSIDE_OFFICE' and _accuracy is not null and _accuracy > 200 then raise exception 'POOR_ACCURACY'; end if;
    raise;
  end;
  perform public.auto_close_open_attendance(_uid);
  select * into _row from public.attendance where employee_id=_uid and status='checked_in' order by check_in_time desc limit 1;
  if _row.id is null then raise exception 'NOT_CHECKED_IN'; end if;
  update public.attendance set check_out_time = now(), check_out_latitude=_lat, check_out_longitude=_lon,
    check_out_accuracy=_accuracy, status='checked_out' where id=_row.id returning * into _row;
  insert into public.audit_logs (actor_id, action, entity, entity_id, details)
  values (_uid,'ATTENDANCE_CHECK_OUT','attendance',_row.id, jsonb_build_object('distance_m', round(_dist::numeric,1), 'location_id', _office_id, 'accuracy_m', _accuracy, 'attendance_date', _row.attendance_date));
  return _row;
end; $function$;

ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS expires_at timestamptz;
ALTER TABLE public.notifications ADD COLUMN IF NOT EXISTS reminder_key text;
CREATE UNIQUE INDEX IF NOT EXISTS notifications_reminder_key_idx ON public.notifications(reminder_key) WHERE reminder_key IS NOT NULL;

CREATE OR REPLACE FUNCTION public.send_overdue_task_reminders()
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
declare s public.organization_settings; _today date; _n int;
begin
  select * into s from public.organization_settings limit 1;
  _today := (now() at time zone coalesce(s.timezone,'Asia/Kolkata'))::date;
  if s.id is not null and not (extract(dow from _today)::int = any(s.working_days)) then return 0; end if;
  if exists (select 1 from public.holidays h where h.holiday_date=_today and h.active and h.mandatory and h.location_id is null) then return 0; end if;
  insert into public.notifications (user_id, title, body, link, expires_at, reminder_key)
  select t.assignee_id, 'Task overdue: ' || t.title,
         'This task was due on ' || to_char(t.due_date, 'DD Mon YYYY') || ' and is still open.',
         '/tasks', now() + interval '24 hours', 'task_overdue:' || t.id || ':' || t.due_date
  from public.tasks t
  where t.due_date < _today and t.status not in ('COMPLETED','CANCELLED')
  on conflict (reminder_key) where reminder_key is not null do nothing;
  get diagnostics _n = row_count;
  return _n;
end $$;
REVOKE ALL ON FUNCTION public.send_overdue_task_reminders() FROM public, anon, authenticated;

create or replace function public.guard_profile_username()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_super_admin(auth.uid()) then
    new.username := old.username;
    new.email := old.email;
  end if;
  if new.username is not null then new.username := lower(new.username); end if;
  return new;
end; $$;

DROP POLICY IF EXISTS "read projects" ON public.projects;
CREATE POLICY "read projects" ON public.projects FOR SELECT TO authenticated
USING (public.has_permission(auth.uid(), 'tasks', 'view'));

DROP POLICY IF EXISTS "read role permissions" ON public.role_permissions;
CREATE POLICY "read role permissions" ON public.role_permissions FOR SELECT TO authenticated
USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "read org settings" ON public.organization_settings;
CREATE POLICY "read org settings" ON public.organization_settings FOR SELECT TO authenticated
USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "read office locations" ON public.office_locations;
CREATE POLICY "read office locations" ON public.office_locations FOR SELECT TO authenticated
USING (
  public.has_permission(auth.uid(), 'locations', 'view')
  OR EXISTS (
    SELECT 1 FROM public.employee_locations el
    WHERE el.location_id = office_locations.id
      AND (el.user_id = auth.uid()
        OR (public.can_view_employee(auth.uid(), el.user_id) AND public.in_company_scope(auth.uid(), el.user_id)))
  )
);

DROP POLICY IF EXISTS "read roles" ON public.roles;
CREATE POLICY "read roles" ON public.roles FOR SELECT TO authenticated
USING (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "read leave policies" ON public.leave_policies;
CREATE POLICY "read leave policies" ON public.leave_policies FOR SELECT TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.has_permission(auth.uid(), 'leave', 'edit')
  OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.leave_policy_id IS NULL)
);

DROP POLICY IF EXISTS "read leave policy types" ON public.leave_policy_types;
CREATE POLICY "read leave policy types" ON public.leave_policy_types FOR SELECT TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.has_permission(auth.uid(), 'leave', 'edit')
  OR EXISTS (SELECT 1 FROM public.leave_policy_sets s WHERE s.id = policy_id)
);

DROP POLICY IF EXISTS "read announcements" ON public.announcements;
CREATE POLICY "read announcements" ON public.announcements FOR SELECT TO authenticated
USING (
  public.has_permission(auth.uid(), 'announcements', 'view')
  AND (active OR public.is_hr_or_admin(auth.uid()))
);

DROP POLICY IF EXISTS "read departments" ON public.departments;
CREATE POLICY "read departments" ON public.departments FOR SELECT TO authenticated
USING (
  public.has_permission(auth.uid(), 'employees', 'view')
  OR public.has_permission(auth.uid(), 'staff', 'view')
  OR id = (SELECT p.department_id FROM public.profiles p WHERE p.id = auth.uid())
);

DROP POLICY IF EXISTS "read leave policy sets" ON public.leave_policy_sets;
CREATE POLICY "read leave policy sets" ON public.leave_policy_sets FOR SELECT TO authenticated
USING (
  public.is_super_admin(auth.uid())
  OR public.has_permission(auth.uid(), 'leave', 'edit')
  OR EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.leave_policy_id = public.leave_policy_sets.id
      AND (p.id = auth.uid()
        OR (public.has_permission(auth.uid(), 'leave', 'view')
          AND public.can_view_employee(auth.uid(), p.id)
          AND public.in_company_scope(auth.uid(), p.id)))
  )
);

DROP POLICY IF EXISTS "documents files read" ON storage.objects;
CREATE POLICY "documents files read" ON storage.objects FOR SELECT TO authenticated
USING (
  bucket_id = 'documents'
  AND auth.uid() IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM public.documents d
    WHERE d.file_path = objects.name
      AND (
        (d.employee_id IS NULL
          AND public.has_permission(auth.uid(), 'documents', 'view')
          AND public.can_access_company(auth.uid(), d.company_id))
        OR d.employee_id = auth.uid()
        OR (d.employee_id IS NOT NULL
          AND public.has_permission(auth.uid(), 'documents', 'view')
          AND public.can_view_employee(auth.uid(), d.employee_id)
          AND public.in_company_scope(auth.uid(), d.employee_id))
      )
  )
);

CREATE OR REPLACE FUNCTION public.attendance_requires_gps()
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  RETURN COALESCE((SELECT require_gps FROM public.organization_settings LIMIT 1), true);
END;
$function$;
REVOKE ALL ON FUNCTION public.attendance_requires_gps() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.attendance_requires_gps() FROM anon;
GRANT EXECUTE ON FUNCTION public.attendance_requires_gps() TO authenticated;

CREATE TABLE public.customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_code text NOT NULL UNIQUE DEFAULT ('CUS-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  full_name text NOT NULL,
  primary_mobile text NOT NULL,
  primary_mobile_normalized text GENERATED ALWAYS AS (regexp_replace(primary_mobile, '[^0-9]', '', 'g')) STORED,
  alternate_mobile text,
  email text,
  city text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customers TO authenticated;
GRANT ALL ON public.customers TO service_role;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_code text NOT NULL UNIQUE DEFAULT ('LD-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  customer_id uuid NOT NULL REFERENCES public.customers(id) ON DELETE RESTRICT,
  product_interest text NOT NULL,
  status text NOT NULL DEFAULT 'NEW' CHECK (status IN ('NEW', 'IN_PROGRESS', 'CONVERTED', 'LOST')),
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  lead_source text,
  next_follow_up date,
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.leads TO authenticated;
GRANT ALL ON public.leads TO service_role;
ALTER TABLE public.leads ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.lead_activities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES public.leads(id) ON DELETE RESTRICT,
  interaction_type text NOT NULL DEFAULT 'NOTE' CHECK (interaction_type IN ('CALL', 'MEETING', 'EMAIL', 'NOTE')),
  summary text NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lead_activities TO authenticated;
GRANT ALL ON public.lead_activities TO service_role;
ALTER TABLE public.lead_activities ENABLE ROW LEVEL SECURITY;

CREATE INDEX customers_mobile_normalized_idx ON public.customers (primary_mobile_normalized);
CREATE INDEX customers_name_idx ON public.customers (lower(full_name));
CREATE INDEX leads_customer_id_idx ON public.leads (customer_id);
CREATE INDEX leads_owner_status_idx ON public.leads (owner_id, status);
CREATE INDEX leads_follow_up_idx ON public.leads (next_follow_up) WHERE next_follow_up IS NOT NULL;
CREATE INDEX lead_activities_lead_created_idx ON public.lead_activities (lead_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.can_access_customer(_viewer uuid, _customer uuid, _action text DEFAULT 'view')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL
    AND public.has_permission(_viewer, 'business_activity', _action)
    AND EXISTS (
      SELECT 1 FROM public.customers c
      WHERE c.id = _customer
        AND (
          public.is_super_admin(_viewer)
          OR c.created_by = _viewer
          OR (c.created_by IS NOT NULL
            AND public.can_view_employee(_viewer, c.created_by)
            AND public.in_company_scope(_viewer, c.created_by))
          OR EXISTS (
            SELECT 1 FROM public.leads l
            WHERE l.customer_id = c.id
              AND (l.owner_id = _viewer OR (
                public.can_view_employee(_viewer, l.owner_id)
                AND public.in_company_scope(_viewer, l.owner_id)))
          )
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.can_access_lead(_viewer uuid, _lead uuid, _action text DEFAULT 'view')
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT _viewer IS NOT NULL
    AND public.has_permission(_viewer, 'business_activity', _action)
    AND EXISTS (
      SELECT 1 FROM public.leads l
      WHERE l.id = _lead
        AND (
          public.is_super_admin(_viewer)
          OR l.owner_id = _viewer
          OR (public.can_view_employee(_viewer, l.owner_id)
            AND public.in_company_scope(_viewer, l.owner_id))
        )
    );
$function$;

CREATE OR REPLACE FUNCTION public.guard_customer_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  NEW.id := OLD.id; NEW.customer_code := OLD.customer_code; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_lead_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  NEW.id := OLD.id; NEW.lead_code := OLD.lead_code; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.guard_lead_activity_update()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
  NEW.id := OLD.id; NEW.lead_id := OLD.lead_id; NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.can_access_customer(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.can_access_lead(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_customer_update() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_lead_update() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.guard_lead_activity_update() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.can_access_customer(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_access_lead(uuid, uuid, text) TO authenticated;

CREATE TRIGGER customers_set_updated_at BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER customers_guard_update BEFORE UPDATE ON public.customers FOR EACH ROW EXECUTE FUNCTION public.guard_customer_update();
CREATE TRIGGER leads_set_updated_at BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER leads_guard_update BEFORE UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_lead_update();
CREATE TRIGGER lead_activities_guard_update BEFORE UPDATE ON public.lead_activities FOR EACH ROW EXECUTE FUNCTION public.guard_lead_activity_update();

CREATE POLICY customers_scoped_read ON public.customers FOR SELECT TO authenticated
  USING (public.can_access_customer(auth.uid(), id, 'view'));
CREATE POLICY customers_scoped_insert ON public.customers FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() AND public.has_permission(auth.uid(), 'business_activity', 'create'));
CREATE POLICY customers_scoped_update ON public.customers FOR UPDATE TO authenticated
  USING (public.can_access_customer(auth.uid(), id, 'edit'))
  WITH CHECK (public.can_access_customer(auth.uid(), id, 'edit'));
CREATE POLICY customers_scoped_delete ON public.customers FOR DELETE TO authenticated
  USING (public.can_access_customer(auth.uid(), id, 'delete'));

CREATE POLICY leads_scoped_read ON public.leads FOR SELECT TO authenticated
  USING (public.can_access_lead(auth.uid(), id, 'view'));
CREATE POLICY leads_scoped_insert ON public.leads FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_permission(auth.uid(), 'business_activity', 'create')
    AND public.can_access_customer(auth.uid(), customer_id, 'view')
    AND (owner_id = auth.uid()
      OR (public.can_view_employee(auth.uid(), owner_id) AND public.in_company_scope(auth.uid(), owner_id)))
  );
CREATE POLICY leads_scoped_update ON public.leads FOR UPDATE TO authenticated
  USING (public.can_access_lead(auth.uid(), id, 'edit'))
  WITH CHECK (
    public.has_permission(auth.uid(), 'business_activity', 'edit')
    AND public.can_access_customer(auth.uid(), customer_id, 'view')
    AND (owner_id = auth.uid()
      OR (public.is_super_admin(auth.uid())
        OR (public.can_view_employee(auth.uid(), owner_id) AND public.in_company_scope(auth.uid(), owner_id))))
  );
CREATE POLICY leads_scoped_delete ON public.leads FOR DELETE TO authenticated
  USING (public.can_access_lead(auth.uid(), id, 'delete'));

CREATE POLICY lead_activities_scoped_read ON public.lead_activities FOR SELECT TO authenticated
  USING (public.can_access_lead(auth.uid(), lead_id, 'view'));
CREATE POLICY lead_activities_scoped_insert ON public.lead_activities FOR INSERT TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.has_permission(auth.uid(), 'business_activity', 'create')
    AND public.can_access_lead(auth.uid(), lead_id, 'view')
  );
CREATE POLICY lead_activities_scoped_update ON public.lead_activities FOR UPDATE TO authenticated
  USING (public.can_access_lead(auth.uid(), lead_id, 'edit'))
  WITH CHECK (public.can_access_lead(auth.uid(), lead_id, 'edit'));
CREATE POLICY lead_activities_scoped_delete ON public.lead_activities FOR DELETE TO authenticated
  USING (public.can_access_lead(auth.uid(), lead_id, 'delete'));
