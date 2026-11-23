CREATE OR REPLACE FUNCTION public.can_access_company(_actor uuid, _company uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select _company is null or public.is_hr_or_admin(_actor) or public.in_company(_actor, _company)
$$;

DROP POLICY IF EXISTS "view permitted tasks" ON public.tasks;
DROP POLICY IF EXISTS "managers create tasks" ON public.tasks;
DROP POLICY IF EXISTS "managers manage tasks" ON public.tasks;
DROP POLICY IF EXISTS "managers delete tasks" ON public.tasks;
CREATE POLICY "view permitted tasks" ON public.tasks FOR SELECT TO authenticated USING (
  public.is_super_admin(auth.uid()) or assignee_id = auth.uid() or created_by = auth.uid()
  or (public.has_permission(auth.uid(),'tasks','view') and public.can_view_employee(auth.uid(), assignee_id)
      and public.in_company_scope(auth.uid(), assignee_id)));
CREATE POLICY "managers create tasks" ON public.tasks FOR INSERT TO authenticated WITH CHECK (
  public.is_super_admin(auth.uid()) or (
    public.has_permission(auth.uid(),'tasks','create') and public.in_company_scope(auth.uid(), assignee_id)
    and (public.is_admin(auth.uid()) or (public.has_role(auth.uid(),'manager') and public.is_manager_of(auth.uid(), assignee_id)))));
CREATE POLICY "managers manage tasks" ON public.tasks FOR UPDATE TO authenticated
  USING (public.is_super_admin(auth.uid()) or (public.has_permission(auth.uid(),'tasks','edit')
    and public.in_company_scope(auth.uid(), assignee_id)
    and (public.is_admin(auth.uid()) or public.is_manager_of(auth.uid(), assignee_id))))
  WITH CHECK (public.is_super_admin(auth.uid()) or (public.has_permission(auth.uid(),'tasks','edit')
    and public.in_company_scope(auth.uid(), assignee_id)
    and (public.is_admin(auth.uid()) or public.is_manager_of(auth.uid(), assignee_id))));
CREATE POLICY "managers delete tasks" ON public.tasks FOR DELETE TO authenticated USING (
  public.is_super_admin(auth.uid()) or (public.has_permission(auth.uid(),'tasks','delete')
    and public.in_company_scope(auth.uid(), assignee_id)
    and (public.is_admin(auth.uid()) or public.is_manager_of(auth.uid(), assignee_id))));

DROP POLICY IF EXISTS "read task comments" ON public.task_comments;
DROP POLICY IF EXISTS "write task comments" ON public.task_comments;
CREATE POLICY "read task comments" ON public.task_comments FOR SELECT TO authenticated
  USING (exists (select 1 from public.tasks t where t.id = task_id));
CREATE POLICY "write task comments" ON public.task_comments FOR INSERT TO authenticated
  WITH CHECK (author_id = auth.uid() and exists (select 1 from public.tasks t where t.id = task_id));

CREATE TABLE public.task_history (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references public.tasks(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  change text not null,
  created_at timestamptz not null default now()
);
GRANT SELECT ON public.task_history TO authenticated;
GRANT ALL ON public.task_history TO service_role;
ALTER TABLE public.task_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "read task history" ON public.task_history FOR SELECT TO authenticated
  USING (exists (select 1 from public.tasks t where t.id = task_id));
CREATE INDEX task_history_task_idx ON public.task_history(task_id, created_at);

CREATE OR REPLACE FUNCTION public.log_task_history()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
declare _a uuid := auth.uid();
begin
  if tg_op = 'INSERT' then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Task created');
    return new;
  end if;
  if new.status is distinct from old.status then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Status: ' || replace(old.status::text,'_',' ') || ' → ' || replace(new.status::text,'_',' ')); end if;
  if new.progress is distinct from old.progress then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Progress: ' || old.progress || '% → ' || new.progress || '%'); end if;
  if new.assignee_id is distinct from old.assignee_id then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Reassigned to ' || coalesce((select full_name from public.profiles where id = new.assignee_id),'—')); end if;
  if new.priority is distinct from old.priority then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Priority: ' || old.priority || ' → ' || new.priority); end if;
  if new.due_date is distinct from old.due_date then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Due date: ' || coalesce(old.due_date::text,'none') || ' → ' || coalesce(new.due_date::text,'none')); end if;
  if new.title is distinct from old.title or new.description is distinct from old.description then
    insert into public.task_history(task_id, actor_id, change) values (new.id, _a, 'Details edited'); end if;
  return new;
end; $$;
CREATE TRIGGER tasks_history AFTER INSERT OR UPDATE ON public.tasks FOR EACH ROW EXECUTE FUNCTION public.log_task_history();

ALTER TABLE public.daily_work_logs ADD COLUMN task_id uuid references public.tasks(id) on delete set null;
ALTER TABLE public.daily_work_logs ADD COLUMN status text check (status in ('IN_PROGRESS','COMPLETED','BLOCKED'));
DROP POLICY IF EXISTS "view permitted work logs" ON public.daily_work_logs;
DROP POLICY IF EXISTS "own work logs write" ON public.daily_work_logs;
DROP POLICY IF EXISTS "own work logs update" ON public.daily_work_logs;
DROP POLICY IF EXISTS "own work logs delete" ON public.daily_work_logs;
CREATE POLICY "view permitted work logs" ON public.daily_work_logs FOR SELECT TO authenticated USING (
  employee_id = auth.uid() or public.is_super_admin(auth.uid())
  or (public.has_permission(auth.uid(),'work_logs','view') and public.can_view_employee(auth.uid(), employee_id)
      and public.in_company_scope(auth.uid(), employee_id)));
CREATE POLICY "own work logs write" ON public.daily_work_logs FOR INSERT TO authenticated WITH CHECK (
  employee_id = auth.uid() and public.has_permission(auth.uid(),'work_logs','create')
  and log_date <= (now() at time zone 'Asia/Kolkata')::date
  and (task_id is null or exists (select 1 from public.tasks t where t.id = task_id)));
CREATE POLICY "own work logs update" ON public.daily_work_logs FOR UPDATE TO authenticated
  USING (employee_id = auth.uid() and public.has_permission(auth.uid(),'work_logs','edit'))
  WITH CHECK (employee_id = auth.uid() and log_date <= (now() at time zone 'Asia/Kolkata')::date
    and (task_id is null or exists (select 1 from public.tasks t where t.id = task_id)));
CREATE POLICY "own work logs delete" ON public.daily_work_logs FOR DELETE TO authenticated
  USING (employee_id = auth.uid() and public.has_permission(auth.uid(),'work_logs','delete'));

CREATE TABLE public.document_folders (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  parent_id uuid references public.document_folders(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
CREATE TABLE public.documents (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.document_folders(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 255),
  file_path text not null unique,
  mime_type text,
  size_bytes bigint not null default 0,
  uploaded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.document_folders TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.documents TO authenticated;
GRANT ALL ON public.document_folders TO service_role;
GRANT ALL ON public.documents TO service_role;
ALTER TABLE public.document_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
CREATE TRIGGER document_folders_updated_at BEFORE UPDATE ON public.document_folders FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER documents_updated_at BEFORE UPDATE ON public.documents FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE INDEX documents_folder_idx ON public.documents(folder_id);

CREATE POLICY "folders view" ON public.document_folders FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(),'documents','view') and public.can_access_company(auth.uid(), company_id));
CREATE POLICY "folders create" ON public.document_folders FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid() and public.has_permission(auth.uid(),'documents','create') and public.can_access_company(auth.uid(), company_id));
CREATE POLICY "folders edit" ON public.document_folders FOR UPDATE TO authenticated
  USING (public.has_permission(auth.uid(),'documents','edit') and public.can_access_company(auth.uid(), company_id))
  WITH CHECK (public.has_permission(auth.uid(),'documents','edit') and public.can_access_company(auth.uid(), company_id));
CREATE POLICY "folders delete" ON public.document_folders FOR DELETE TO authenticated
  USING (public.has_permission(auth.uid(),'documents','delete') and public.can_access_company(auth.uid(), company_id));

CREATE POLICY "documents files read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' and exists (select 1 from public.documents d where d.file_path = storage.objects.name));
CREATE POLICY "documents files upload" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' and public.has_permission(auth.uid(),'documents','create'));
CREATE POLICY "documents files delete" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' and public.has_permission(auth.uid(),'documents','delete'));

CREATE OR REPLACE FUNCTION public.can_view_employee(_viewer uuid, _employee uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  select _viewer = _employee
      or public.is_hr_or_admin(_viewer)
      or ((public.is_manager_of(_viewer, _employee) or public.is_in_hierarchy(_viewer, _employee))
          and (not public.has_role(_viewer,'manager') or public.in_company_scope(_viewer, _employee)));
$$;

DROP POLICY IF EXISTS "review leave" ON public.leave_requests;
CREATE POLICY "review leave" ON public.leave_requests FOR UPDATE TO authenticated
  USING (public.is_hr_or_admin(auth.uid()) or (public.is_manager_of(auth.uid(), employee_id)
    and (not public.has_role(auth.uid(),'manager') or (public.has_permission(auth.uid(),'leave','approve') and public.in_company_scope(auth.uid(), employee_id)))));

alter table public.documents add column if not exists employee_id uuid references public.profiles(id) on delete cascade;
create index if not exists documents_employee_idx on public.documents(employee_id);

create or replace function public.can_manage_employee_docs(_actor uuid, _emp uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_super_admin(_actor) or (public.is_hr_or_admin(_actor)
    and public.can_view_employee(_actor,_emp) and public.in_company_scope(_actor,_emp))
$$;

create policy "documents view" on public.documents for select to authenticated using (
  case when employee_id is null
    then public.has_permission(auth.uid(),'documents','view') and public.can_access_company(auth.uid(), company_id)
    else employee_id = auth.uid() or (public.has_permission(auth.uid(),'documents','view')
      and public.can_view_employee(auth.uid(), employee_id) and public.in_company_scope(auth.uid(), employee_id))
  end);
create policy "documents create" on public.documents for insert to authenticated with check (
  uploaded_by = auth.uid() and public.has_permission(auth.uid(),'documents','create')
  and public.can_access_company(auth.uid(), company_id)
  and (employee_id is null or public.can_manage_employee_docs(auth.uid(), employee_id)));
create policy "documents edit" on public.documents for update to authenticated
using (public.has_permission(auth.uid(),'documents','edit') and public.can_access_company(auth.uid(), company_id)
  and (employee_id is null or public.can_manage_employee_docs(auth.uid(), employee_id)))
with check (public.has_permission(auth.uid(),'documents','edit') and public.can_access_company(auth.uid(), company_id)
  and (employee_id is null or public.can_manage_employee_docs(auth.uid(), employee_id)));
create policy "documents delete" on public.documents for delete to authenticated using (
  public.has_permission(auth.uid(),'documents','delete') and public.can_access_company(auth.uid(), company_id)
  and (employee_id is null or public.can_manage_employee_docs(auth.uid(), employee_id)));

alter table public.leave_policy_sets add column if not exists notify_user_ids uuid[] not null default '{}';

create or replace function public.leave_prevent_overlap()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.leave_requests l where l.employee_id = new.employee_id
      and l.status in ('PENDING','APPROVED') and l.start_date <= new.end_date and l.end_date >= new.start_date) then
    raise exception 'LEAVE_OVERLAP';
  end if;
  return new;
end; $$;
drop trigger if exists leave_overlap on public.leave_requests;
create trigger leave_overlap before insert on public.leave_requests for each row execute function public.leave_prevent_overlap();

create or replace function public.notify_leave_submitted()
returns trigger language plpgsql security definer set search_path = public as $$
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
    and (r.id = p.manager_id or r.id = any(coalesce(_extra, '{}')))
    and public.can_view_employee(r.id, new.employee_id);
  return new;
end; $$;
drop trigger if exists leave_notify_submitted on public.leave_requests;
create trigger leave_notify_submitted after insert on public.leave_requests for each row execute function public.notify_leave_submitted();

alter table public.role_permissions drop constraint role_permissions_module_check;
alter table public.role_permissions add constraint role_permissions_module_check check (module = any (array['dashboard','staff','attendance','leave','payroll','locations','reports','settings','roles','employees','tasks','work_logs','documents','announcements','notifications','companies','business_activity','audit_logs','useful_links']));

create table public.useful_links (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  description text,
  url text not null check (url ~* '^https?://'),
  roles public.app_role[] not null default '{}',
  active boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select, insert, update, delete on public.useful_links to authenticated;
grant all on public.useful_links to service_role;
alter table public.useful_links enable row level security;
create trigger useful_links_updated_at before update on public.useful_links for each row execute function public.set_updated_at();

create policy "useful links view" on public.useful_links for select to authenticated using (
  public.has_permission(auth.uid(),'useful_links','edit')
  or (active and public.has_permission(auth.uid(),'useful_links','view')
      and (public.is_super_admin(auth.uid()) or roles && array(select role from public.user_roles where user_id = auth.uid()))));
create policy "useful links create" on public.useful_links for insert to authenticated
  with check (public.has_permission(auth.uid(),'useful_links','create'));
create policy "useful links edit" on public.useful_links for update to authenticated
  using (public.has_permission(auth.uid(),'useful_links','edit'))
  with check (public.has_permission(auth.uid(),'useful_links','edit'));
create policy "useful links delete" on public.useful_links for delete to authenticated
  using (public.has_permission(auth.uid(),'useful_links','delete'));

insert into public.role_permissions (role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
select r.id, 'useful_links', true,
  r.base_role in ('super_admin','admin','hr','manager'), r.base_role in ('super_admin','admin','hr','manager'),
  r.base_role in ('super_admin','admin','hr','manager'), false
from public.roles r where r.base_role is not null
on conflict do nothing;

alter table public.profiles add column if not exists username text;
alter table public.profiles add constraint profiles_username_format check (username is null or username ~ '^[a-z0-9._-]{3,30}$');
create unique index if not exists profiles_username_unique on public.profiles (lower(username));

create or replace function public.guard_profile_username()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.username is distinct from old.username and auth.uid() is not null and not public.is_hr_or_admin(auth.uid()) then
    new.username := old.username;
  end if;
  if new.username is not null then new.username := lower(new.username); end if;
  return new;
end; $$;
drop trigger if exists profiles_username_guard on public.profiles;
create trigger profiles_username_guard before update on public.profiles for each row execute function public.guard_profile_username();

CREATE OR REPLACE FUNCTION public.can_assign_leave_policy(_actor uuid, _target uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  select public.is_super_admin(_actor) or (
    _actor <> _target and (public.has_role(_actor,'admin') or public.has_role(_actor,'hr'))
    and public.has_permission(_actor,'leave','edit')
    and (public.shares_company(_actor,_target) or not exists (select 1 from public.user_companies where user_id = _target))
  )
$function$;

CREATE OR REPLACE FUNCTION public.employee_working_day_count(_start date, _end date, _employee uuid)
 RETURNS numeric LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _wd int[]; _loc uuid; _pol uuid;
begin
  select location_id, leave_policy_id into _loc, _pol from public.profiles where id = _employee;
  if _pol is not null then
    select array(select unnest(working_days)::int) into _wd from public.leave_policy_sets where id = _pol;
  end if;
  if _wd is null then
    select array(select case when x = 0 then 7 else x end from unnest(working_days) x) into _wd from public.organization_settings limit 1;
  end if;
  _wd := coalesce(_wd, '{1,2,3,4,5,6}'::int[]);
  return (select count(*)::numeric from generate_series(_start, _end, interval '1 day') g(d)
    where extract(isodow from g.d)::int = any(_wd)
      and not exists (select 1 from public.holidays h where h.active and h.mandatory and h.holiday_date = g.d::date
        and (h.location_id is null or h.location_id = _loc)));
end; $function$;
GRANT EXECUTE ON FUNCTION public.employee_working_day_count(date, date, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.leave_balances(_employee uuid)
 RETURNS TABLE(leave_type leave_type, label text, entitled numeric, carried numeric, used numeric, pending numeric, available numeric)
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _y int := extract(year from (now() at time zone 'Asia/Kolkata'))::int; _pol uuid;
begin
  if auth.uid() is not null and not public.can_view_employee(auth.uid(), _employee) then return; end if;
  select leave_policy_id into _pol from public.profiles where id = _employee;
  return query
  with src as (
    (select distinct on (t.base_type) t.base_type as lt, t.name as lbl, t.days_per_year as dpy, t.carry_forward as cf, t.max_carry_forward as mcf
       from public.leave_policy_types t
       where _pol is not null and t.policy_id = _pol and t.active and t.base_type is not null
       order by t.base_type, t.created_at)
    union all
    select p.leave_type, p.label, p.days_per_year, p.carry_forward, p.max_carry_forward
      from public.leave_policies p where _pol is null and p.active
  )
  select x.lt, x.lbl, x.entitled, x.carried, x.used, x.pending, x.entitled + x.carried - x.used - x.pending
  from (
    select s.lt, s.lbl, s.dpy as entitled,
      case when s.cf then least(s.mcf, greatest(0, s.dpy - coalesce((
        select sum(coalesce(l.days,0)) from public.leave_requests l where l.employee_id=_employee and l.leave_type=s.lt
          and l.status='APPROVED' and extract(year from l.start_date)=_y-1),0))) else 0 end as carried,
      coalesce((select sum(coalesce(l.days,0)) from public.leave_requests l where l.employee_id=_employee and l.leave_type=s.lt
          and l.status='APPROVED' and extract(year from l.start_date)=_y),0) as used,
      coalesce((select sum(coalesce(l.days,0)) from public.leave_requests l where l.employee_id=_employee and l.leave_type=s.lt
          and l.status='PENDING' and extract(year from l.start_date)=_y),0) as pending
    from src s
  ) x;
end; $function$;

CREATE OR REPLACE FUNCTION public.leave_validate_insert()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare _pol uuid; _found boolean := false; _paid boolean; _dpy numeric; _half boolean; _notice int; _appr boolean;
  _tz text; _today date; _avail numeric;
begin
  select leave_policy_id into _pol from public.profiles where id = new.employee_id;
  if _pol is not null then
    select true, t.is_paid, t.days_per_year, t.allow_half_day, t.min_notice_days, t.requires_approval
      into _found, _paid, _dpy, _half, _notice, _appr
      from public.leave_policy_types t
      where t.policy_id = _pol and t.base_type = new.leave_type and t.active
      order by t.created_at limit 1;
  else
    select true, p.is_paid, p.days_per_year, p.allow_half_day, p.min_notice_days, p.requires_approval
      into _found, _paid, _dpy, _half, _notice, _appr
      from public.leave_policies p where p.leave_type = new.leave_type and p.active;
  end if;
  if not coalesce(_found,false) then raise exception 'LEAVE_TYPE_DISABLED'; end if;
  if new.end_date < new.start_date then raise exception 'INVALID_DATES'; end if;
  if new.half_day and (not _half or new.start_date <> new.end_date) then raise exception 'HALF_DAY_NOT_ALLOWED'; end if;
  select timezone into _tz from public.organization_settings limit 1;
  _today := (now() at time zone coalesce(_tz,'Asia/Kolkata'))::date;
  if new.start_date - _today < _notice then raise exception 'NOTICE_REQUIRED:%', _notice; end if;
  new.days := case when new.half_day then 0.5 else public.employee_working_day_count(new.start_date, new.end_date, new.employee_id) end;
  if new.days <= 0 then raise exception 'NO_WORKING_DAYS'; end if;
  if _paid and _dpy > 0 then
    select b.available into _avail from public.leave_balances(new.employee_id) b where b.leave_type = new.leave_type;
    if coalesce(_avail,0) < new.days then raise exception 'INSUFFICIENT_BALANCE'; end if;
  end if;
  new.status := case when _appr then 'PENDING'::public.leave_status else 'APPROVED'::public.leave_status end;
  new.reviewed_by := null; new.reviewed_at := null; new.review_note := null;
  return new;
end; $function$;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
COMMENT ON COLUMN public.profiles.deleted_at IS 'Soft delete: employee removed from the directory; records kept for attendance, payroll and audit history.';

CREATE OR REPLACE FUNCTION public.delete_employee(_emp uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _actor uuid := auth.uid();
BEGIN
  IF _actor IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  IF _emp = _actor THEN RAISE EXCEPTION 'You cannot delete your own account.'; END IF;
  IF public.is_super_admin(_emp) THEN RAISE EXCEPTION 'The Super Admin account cannot be deleted.'; END IF;
  IF NOT (public.is_super_admin(_actor) OR (
      public.has_permission(_actor,'employees','delete')
      AND public.can_view_employee(_actor,_emp)
      AND public.in_company_scope(_actor,_emp))) THEN
    RAISE EXCEPTION 'You do not have permission to delete this employee.';
  END IF;
  UPDATE public.profiles SET status = 'inactive', deleted_at = now() WHERE id = _emp AND deleted_at IS NULL;
  IF NOT FOUND THEN RAISE EXCEPTION 'Employee not found or already deleted.'; END IF;
  INSERT INTO public.audit_logs(actor_id, action, entity, entity_id) VALUES (_actor,'employee_deleted','profiles',_emp);
END $$;
REVOKE ALL ON FUNCTION public.delete_employee(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.delete_employee(uuid) TO authenticated;
