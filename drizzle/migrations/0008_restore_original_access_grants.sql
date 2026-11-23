REVOKE ALL ON TABLE public.announcements, public.attendance, public.audit_logs, public.companies, public.customers, public.daily_work_logs, public.departments, public.document_folders, public.documents, public.employee_compensation, public.employee_locations, public.holidays, public.lead_activities, public.leads, public.leave_policies, public.leave_policy_sets, public.leave_policy_types, public.leave_requests, public.notifications, public.office_locations, public.organization_settings, public.payroll_records, public.profiles, public.projects, public.role_permissions, public.roles, public.task_comments, public.task_history, public.tasks, public.useful_links, public.user_companies, public.user_roles FROM anon, authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.announcements, public.companies, public.customers, public.daily_work_logs, public.departments, public.document_folders, public.documents, public.employee_compensation, public.holidays, public.lead_activities, public.leads, public.leave_policies, public.leave_policy_sets, public.leave_policy_types, public.office_locations, public.profiles, public.projects, public.role_permissions, public.roles, public.tasks, public.useful_links, public.user_companies TO authenticated;
GRANT SELECT,UPDATE ON TABLE public.attendance, public.organization_settings TO authenticated;
GRANT SELECT,INSERT ON TABLE public.audit_logs TO authenticated;
GRANT SELECT,INSERT,DELETE ON TABLE public.employee_locations, public.task_comments TO authenticated;
GRANT SELECT,INSERT,UPDATE ON TABLE public.leave_requests, public.notifications TO authenticated;
GRANT SELECT ON TABLE public.payroll_records, public.task_history TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON TABLE public.user_roles TO authenticated;
DO $permissions$
DECLARE f record;
BEGIN
 FOR f IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.classid='pg_proc'::regclass AND d.objid=p.oid AND d.deptype='e') LOOP
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon',f.signature);
 END LOOP;
END;
$permissions$;
ALTER FUNCTION public.set_updated_at() SET search_path = public;
ALTER FUNCTION public.distance_meters(double precision,double precision,double precision,double precision) SET search_path = public;