CREATE TABLE public.reporting_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  manager_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT reporting_history_reason_not_blank CHECK (length(btrim(reason)) > 0),
  CONSTRAINT reporting_history_dates_valid CHECK (end_date IS NULL OR end_date >= start_date)
);
REVOKE ALL ON TABLE public.reporting_history FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.reporting_history TO authenticated;
GRANT ALL ON TABLE public.reporting_history TO service_role;
ALTER TABLE public.reporting_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY reporting_history_scoped_read ON public.reporting_history
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin((select auth.uid())))
    OR (select public.can_view_employee((select auth.uid()), employee_id))
  );
CREATE INDEX reporting_history_employee_start_idx ON public.reporting_history(employee_id, start_date DESC, created_at DESC);
CREATE INDEX reporting_history_manager_idx ON public.reporting_history(manager_id);
CREATE INDEX reporting_history_actor_idx ON public.reporting_history(created_by);
INSERT INTO public.reporting_history(employee_id, manager_id, is_primary, start_date, created_by, reason)
SELECT source.employee_id, source.manager_id, source.is_primary, source.start_date, NULL,
       'Backfilled from existing reporting relationship'
FROM (
  SELECT em.employee_id, em.manager_id,
         coalesce(p.manager_id = em.manager_id, false) AS is_primary,
         coalesce(em.created_at::date, p.created_at::date, current_date) AS start_date
  FROM public.employee_managers em
  JOIN public.profiles p ON p.id = em.employee_id
  WHERE em.employee_id <> em.manager_id
  UNION ALL
  SELECT p.id, p.manager_id, true, coalesce(p.created_at::date, current_date)
  FROM public.profiles p
  WHERE p.manager_id IS NOT NULL AND p.id <> p.manager_id
    AND NOT EXISTS (SELECT 1 FROM public.employee_managers em WHERE em.employee_id = p.id AND em.manager_id = p.manager_id)
) source;
CREATE UNIQUE INDEX reporting_history_one_active_link_idx
  ON public.reporting_history(employee_id, manager_id) WHERE end_date IS NULL;

CREATE OR REPLACE FUNCTION public.wifs_reporting_role(_user uuid)
RETURNS public.app_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT ur.role FROM public.user_roles ur WHERE ur.user_id = _user
  ORDER BY CASE ur.role
    WHEN 'super_admin' THEN 1 WHEN 'admin' THEN 2 WHEN 'hr' THEN 3 WHEN 'manager' THEN 4
    WHEN 'ado' THEN 5 WHEN 'agent' THEN 6 WHEN 'employee' THEN 7 WHEN 'company_manager' THEN 8
  END
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.wifs_reporting_role(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wifs_reporting_role_allowed(_employee_role public.app_role, _manager_role public.app_role)
RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT coalesce(CASE _employee_role
    WHEN 'admin' THEN _manager_role = 'super_admin'
    WHEN 'manager' THEN _manager_role IN ('admin', 'super_admin')
    WHEN 'company_manager' THEN _manager_role IN ('admin', 'super_admin')
    WHEN 'ado' THEN _manager_role IN ('admin', 'super_admin')
    WHEN 'agent' THEN _manager_role = 'ado'
    WHEN 'hr' THEN _manager_role IN ('admin', 'super_admin')
    WHEN 'employee' THEN _manager_role IN ('manager', 'admin')
    ELSE false
  END, false);
$$;
REVOKE ALL ON FUNCTION public.wifs_reporting_role_allowed(public.app_role, public.app_role) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wifs_reporting_would_cycle(_employee uuid, _manager uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH RECURSIVE ancestors(id) AS (
    SELECT _manager
    UNION
    SELECT links.manager_id
    FROM ancestors a
    JOIN (
      SELECT em.employee_id, em.manager_id FROM public.employee_managers em
      UNION
      SELECT p.id, p.manager_id FROM public.profiles p WHERE p.manager_id IS NOT NULL
    ) links ON links.employee_id = a.id
    WHERE links.employee_id <> _employee
  )
  SELECT _employee IS NOT NULL AND _manager IS NOT NULL
    AND EXISTS (SELECT 1 FROM ancestors WHERE id = _employee);
$$;
REVOKE ALL ON FUNCTION public.wifs_reporting_would_cycle(uuid, uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wifs_reporting_role_after_change(_user uuid, _remove_role public.app_role, _add_role public.app_role)
RETURNS public.app_role
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT candidates.role FROM (
    SELECT ur.role FROM public.user_roles ur
    WHERE ur.user_id = _user AND (_remove_role IS NULL OR ur.role IS DISTINCT FROM _remove_role)
    UNION ALL SELECT _add_role WHERE _add_role IS NOT NULL
  ) candidates
  ORDER BY CASE candidates.role
    WHEN 'super_admin' THEN 1 WHEN 'admin' THEN 2 WHEN 'hr' THEN 3 WHEN 'manager' THEN 4
    WHEN 'ado' THEN 5 WHEN 'agent' THEN 6 WHEN 'employee' THEN 7 WHEN 'company_manager' THEN 8
  END
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.wifs_reporting_role_after_change(uuid, public.app_role, public.app_role) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.wifs_guard_reporting_role_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _user uuid;
  _remove public.app_role;
  _add public.app_role;
  _new_role public.app_role;
BEGIN
  IF coalesce(current_setting('wifs.reporting_role_change', true), '') = 'true'
     AND auth.uid() IS NOT NULL AND public.is_admin(auth.uid()) THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  _user := CASE WHEN TG_OP = 'DELETE' THEN OLD.user_id ELSE NEW.user_id END;
  IF TG_OP IN ('UPDATE', 'DELETE') THEN _remove := OLD.role; END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') THEN _add := NEW.role; END IF;
  _new_role := public.wifs_reporting_role_after_change(_user, _remove, _add);

  IF EXISTS (
    SELECT 1 FROM (
      SELECT em.manager_id FROM public.employee_managers em WHERE em.employee_id = _user
      UNION SELECT p.manager_id FROM public.profiles p WHERE p.id = _user AND p.manager_id IS NOT NULL
    ) links
    WHERE NOT public.wifs_reporting_role_allowed(_new_role, public.wifs_reporting_role(links.manager_id))
  ) OR EXISTS (
    SELECT 1 FROM (
      SELECT em.employee_id FROM public.employee_managers em WHERE em.manager_id = _user
      UNION SELECT p.id FROM public.profiles p WHERE p.manager_id = _user
    ) reports
    WHERE NOT public.wifs_reporting_role_allowed(public.wifs_reporting_role(reports.employee_id), _new_role)
  ) THEN
    RAISE EXCEPTION 'REPORTING_ROLE_CHANGE_CONFLICT';
  END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.wifs_guard_reporting_role_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER user_roles_guard_reporting BEFORE INSERT OR UPDATE OR DELETE ON public.user_roles
  FOR EACH ROW EXECUTE FUNCTION public.wifs_guard_reporting_role_change();

CREATE OR REPLACE FUNCTION public.wifs_guard_reporting_profile_manager()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _actor uuid := auth.uid();
  _reason text := nullif(btrim(coalesce(current_setting('wifs.reporting_change_reason', true), '')), '');
  _employee_role public.app_role;
  _manager_role public.app_role;
BEGIN
  IF NEW.manager_id IS NOT DISTINCT FROM OLD.manager_id THEN RETURN NEW; END IF;
  IF _reason IS NULL THEN RAISE EXCEPTION 'REPORTING_REASON_REQUIRED'; END IF;
  IF _actor IS NOT NULL AND (NOT public.is_admin(_actor) OR (NEW.id = _actor AND NOT public.is_super_admin(_actor))) THEN
    RAISE EXCEPTION 'REPORTING_CHANGE_NOT_ALLOWED';
  END IF;
  IF NEW.manager_id IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM public.employee_managers em WHERE em.employee_id = NEW.id AND em.manager_id = NEW.manager_id) THEN
    _employee_role := public.wifs_reporting_role(NEW.id);
    _manager_role := public.wifs_reporting_role(NEW.manager_id);
    IF _employee_role IS NULL OR _manager_role IS NULL
       OR NOT public.wifs_reporting_role_allowed(_employee_role, _manager_role) THEN
      RAISE EXCEPTION 'INVALID_REPORTING_MANAGER';
    END IF;
    IF public.wifs_reporting_would_cycle(NEW.id, NEW.manager_id) THEN RAISE EXCEPTION 'REPORTING_CYCLE'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.wifs_guard_reporting_profile_manager() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER profiles_guard_reporting_manager BEFORE UPDATE OF manager_id ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.wifs_guard_reporting_profile_manager();

CREATE OR REPLACE FUNCTION public.wifs_guard_reporting_link_change()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _actor uuid := auth.uid();
  _reason text := nullif(btrim(coalesce(current_setting('wifs.reporting_change_reason', true), '')), '');
  _employee_role public.app_role;
  _manager_role public.app_role;
BEGIN
  IF _reason IS NULL THEN RAISE EXCEPTION 'REPORTING_REASON_REQUIRED'; END IF;
  IF _actor IS NOT NULL AND (NOT public.is_admin(_actor) OR ((TG_OP = 'INSERT' AND NEW.employee_id = _actor) AND NOT public.is_super_admin(_actor))) THEN
    RAISE EXCEPTION 'REPORTING_CHANGE_NOT_ALLOWED';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.employee_id = NEW.manager_id THEN RAISE EXCEPTION 'REPORTING_SELF_NOT_ALLOWED'; END IF;
    _employee_role := public.wifs_reporting_role(NEW.employee_id);
    _manager_role := public.wifs_reporting_role(NEW.manager_id);
    IF _employee_role IS NULL OR _manager_role IS NULL
       OR NOT public.wifs_reporting_role_allowed(_employee_role, _manager_role) THEN
      RAISE EXCEPTION 'INVALID_REPORTING_MANAGER';
    END IF;
    IF public.wifs_reporting_would_cycle(NEW.employee_id, NEW.manager_id) THEN RAISE EXCEPTION 'REPORTING_CYCLE'; END IF;
    RETURN NEW;
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION public.wifs_guard_reporting_link_change() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER employee_managers_guard_reporting BEFORE INSERT OR DELETE ON public.employee_managers
  FOR EACH ROW EXECUTE FUNCTION public.wifs_guard_reporting_link_change();

DROP POLICY IF EXISTS "admins add manager links" ON public.employee_managers;
DROP POLICY IF EXISTS "admins remove manager links" ON public.employee_managers;
REVOKE ALL ON TABLE public.employee_managers FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.employee_managers TO authenticated;
GRANT ALL ON TABLE public.employee_managers TO service_role;

CREATE OR REPLACE FUNCTION public.wifs_update_user_reporting(
  _employee uuid,
  _manager_ids uuid[],
  _reason text,
  _new_role public.app_role DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE
  _actor uuid := auth.uid();
  _why text := nullif(btrim(coalesce(_reason, '')), '');
  _current_role public.app_role;
  _effective_role public.app_role;
  _old_primary uuid;
  _new_primary uuid;
  _old_ids uuid[];
  _new_ids uuid[] := coalesce(_manager_ids, '{}'::uuid[]);
  _old_sorted uuid[];
  _new_sorted uuid[];
  _reporting_changed boolean;
  _role_changed boolean := false;
  _manager uuid;
BEGIN
  IF _actor IS NULL OR NOT public.is_admin(_actor) THEN RAISE EXCEPTION 'REPORTING_CHANGE_NOT_ALLOWED'; END IF;
  IF _employee = _actor AND NOT public.is_super_admin(_actor) THEN RAISE EXCEPTION 'REPORTING_CHANGE_NOT_ALLOWED'; END IF;
  IF cardinality(_new_ids) > 500 OR EXISTS (SELECT 1 FROM unnest(_new_ids) ids WHERE ids IS NULL)
     OR cardinality(_new_ids) <> (SELECT count(DISTINCT ids) FROM unnest(_new_ids) ids) THEN
    RAISE EXCEPTION 'INVALID_REPORTING_MANAGER';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('wifs_reporting_graph', 0));
  SELECT p.manager_id INTO _old_primary FROM public.profiles p WHERE p.id = _employee FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'USER_NOT_FOUND'; END IF;
  _current_role := public.wifs_reporting_role(_employee);
  _effective_role := coalesce(_new_role, _current_role);
  IF _effective_role IS NULL THEN RAISE EXCEPTION 'USER_ROLE_REQUIRED'; END IF;
  IF _new_role IS NOT NULL AND _new_role IS DISTINCT FROM _current_role THEN
    IF _current_role = 'super_admin' AND _new_role <> 'super_admin' THEN RAISE EXCEPTION 'SUPER_ADMIN_PROTECTED'; END IF;
    IF _new_role = 'super_admin' AND NOT public.is_super_admin(_actor) THEN RAISE EXCEPTION 'ONLY_SUPER_ADMIN'; END IF;
    _role_changed := true;
  END IF;
  _new_primary := _new_ids[1];
  SELECT coalesce(array_agg(manager_id ORDER BY manager_id), '{}'::uuid[]) INTO _old_ids
  FROM (
    SELECT em.manager_id FROM public.employee_managers em WHERE em.employee_id = _employee
    UNION SELECT _old_primary WHERE _old_primary IS NOT NULL
  ) existing_links;
  SELECT coalesce(array_agg(id ORDER BY id), '{}'::uuid[]) INTO _old_sorted FROM unnest(_old_ids) id;
  SELECT coalesce(array_agg(id ORDER BY id), '{}'::uuid[]) INTO _new_sorted FROM unnest(_new_ids) id;
  _reporting_changed := _old_sorted IS DISTINCT FROM _new_sorted OR _old_primary IS DISTINCT FROM _new_primary;
  IF _reporting_changed AND _why IS NULL THEN RAISE EXCEPTION 'REPORTING_REASON_REQUIRED'; END IF;
  IF _why IS NOT NULL AND length(_why) > 1000 THEN RAISE EXCEPTION 'INVALID_REPORTING_REASON'; END IF;

  IF _role_changed AND EXISTS (
    SELECT 1 FROM (
      SELECT em.employee_id FROM public.employee_managers em WHERE em.manager_id = _employee
      UNION SELECT p.id FROM public.profiles p WHERE p.manager_id = _employee
    ) reports
    WHERE NOT public.wifs_reporting_role_allowed(public.wifs_reporting_role(reports.employee_id), _effective_role)
  ) THEN RAISE EXCEPTION 'REPORTING_ROLE_CHANGE_CONFLICT'; END IF;

  FOREACH _manager IN ARRAY _new_ids LOOP
    IF _manager = _employee THEN RAISE EXCEPTION 'REPORTING_SELF_NOT_ALLOWED'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = _manager) THEN RAISE EXCEPTION 'INVALID_REPORTING_MANAGER'; END IF;
    IF _role_changed OR NOT (_manager = ANY(_old_ids)) THEN
      IF NOT public.wifs_reporting_role_allowed(_effective_role, public.wifs_reporting_role(_manager)) THEN
        RAISE EXCEPTION 'INVALID_REPORTING_MANAGER';
      END IF;
      IF NOT (_manager = ANY(_old_ids)) AND public.wifs_reporting_would_cycle(_employee, _manager) THEN
        RAISE EXCEPTION 'REPORTING_CYCLE';
      END IF;
    END IF;
  END LOOP;

  IF NOT _reporting_changed AND NOT _role_changed THEN
    RETURN jsonb_build_object('changed', false, 'reporting_changed', false, 'role_changed', false);
  END IF;
  IF _reporting_changed THEN PERFORM set_config('wifs.reporting_change_reason', _why, true); END IF;
  IF _role_changed THEN
    PERFORM set_config('wifs.reporting_role_change', 'true', true);
    DELETE FROM public.user_roles WHERE user_id = _employee AND role <> 'super_admin';
    INSERT INTO public.user_roles(user_id, role) VALUES (_employee, _new_role) ON CONFLICT DO NOTHING;
    PERFORM set_config('wifs.reporting_role_change', '', true);
  END IF;

  IF _reporting_changed THEN
    UPDATE public.reporting_history rh SET end_date = current_date
    WHERE rh.employee_id = _employee AND rh.end_date IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM unnest(_new_ids) WITH ORDINALITY desired(manager_id, ord)
        WHERE desired.manager_id = rh.manager_id AND (desired.ord = 1) = rh.is_primary
      );
    UPDATE public.profiles SET manager_id = _new_primary WHERE id = _employee;
    DELETE FROM public.employee_managers em
    WHERE em.employee_id = _employee AND NOT (em.manager_id = ANY(_new_ids));
    INSERT INTO public.employee_managers(employee_id, manager_id)
    SELECT _employee, desired.manager_id FROM unnest(_new_ids) WITH ORDINALITY desired(manager_id, ord)
    ON CONFLICT (employee_id, manager_id) DO NOTHING;
    INSERT INTO public.reporting_history(employee_id, manager_id, is_primary, start_date, created_by, reason)
    SELECT _employee, desired.manager_id, desired.ord = 1, current_date, _actor, _why
    FROM unnest(_new_ids) WITH ORDINALITY desired(manager_id, ord)
    WHERE NOT EXISTS (
      SELECT 1 FROM public.reporting_history rh
      WHERE rh.employee_id = _employee AND rh.manager_id = desired.manager_id AND rh.end_date IS NULL
        AND rh.is_primary = (desired.ord = 1)
    );
    PERFORM set_config('wifs.reporting_change_reason', '', true);
  END IF;
  RETURN jsonb_build_object('changed', true, 'reporting_changed', _reporting_changed, 'role_changed', _role_changed);
END;
$$;
REVOKE ALL ON FUNCTION public.wifs_update_user_reporting(uuid, uuid[], text, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_update_user_reporting(uuid, uuid[], text, public.app_role) TO authenticated;