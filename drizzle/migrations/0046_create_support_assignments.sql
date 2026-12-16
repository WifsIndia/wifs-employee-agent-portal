CREATE TABLE public.support_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  helper_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  is_primary boolean NOT NULL DEFAULT false,
  start_date date NOT NULL DEFAULT current_date,
  end_date date,
  created_by uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_assignments_not_self CHECK (subject_id <> helper_id),
  CONSTRAINT support_assignments_reason_not_blank CHECK (length(btrim(reason)) > 0),
  CONSTRAINT support_assignments_dates_valid CHECK (end_date IS NULL OR end_date >= start_date)
);
GRANT SELECT, INSERT, UPDATE ON TABLE public.support_assignments TO authenticated;
GRANT ALL ON TABLE public.support_assignments TO service_role;
ALTER TABLE public.support_assignments ENABLE ROW LEVEL SECURITY;
CREATE POLICY support_assignments_scoped_read ON public.support_assignments
  FOR SELECT TO authenticated
  USING (
    (select public.is_admin((select auth.uid())))
    OR subject_id = (select auth.uid())
    OR helper_id = (select auth.uid())
    OR (select public.can_view_employee((select auth.uid()), subject_id))
    OR (select public.can_view_employee((select auth.uid()), helper_id))
    OR EXISTS (
      SELECT 1 FROM public.partner_codes pc
      WHERE pc.ado_id = (select auth.uid())
        AND pc.user_id = support_assignments.subject_id
        AND pc.status = 'ACTIVE'
        AND (pc.end_date IS NULL OR pc.end_date >= current_date)
    )
    OR (
      (select public.wifs_is_cm((select auth.uid())))
      AND EXISTS (
        SELECT 1
        FROM public.company_manager_companies cmc
        JOIN public.partner_codes pc ON pc.company_id = cmc.company_id
        WHERE cmc.user_id = (select auth.uid())
          AND (pc.user_id = support_assignments.subject_id OR pc.ado_id = support_assignments.subject_id)
          AND pc.status = 'ACTIVE'
          AND (pc.end_date IS NULL OR pc.end_date >= current_date)
      )
    )
  );
CREATE POLICY support_assignments_admin_insert ON public.support_assignments
  FOR INSERT TO authenticated
  WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE POLICY support_assignments_admin_update ON public.support_assignments
  FOR UPDATE TO authenticated
  USING ((select public.is_admin((select auth.uid()))))
  WITH CHECK ((select public.is_admin((select auth.uid()))));
CREATE INDEX support_assignments_subject_history_idx ON public.support_assignments(subject_id, start_date DESC, created_at DESC);
CREATE INDEX support_assignments_helper_history_idx ON public.support_assignments(helper_id, start_date DESC, created_at DESC);
CREATE INDEX support_assignments_created_by_idx ON public.support_assignments(created_by);
CREATE UNIQUE INDEX support_assignments_one_active_pair_idx
  ON public.support_assignments(subject_id, helper_id)
  WHERE end_date IS NULL;
CREATE UNIQUE INDEX support_assignments_one_active_primary_idx
  ON public.support_assignments(subject_id)
  WHERE end_date IS NULL AND is_primary;
CREATE OR REPLACE FUNCTION public.wifs_guard_support_assignment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF NOT public.is_admin((select auth.uid())) THEN
    RAISE EXCEPTION 'Only Admin or Super Admin may manage support assignments.' USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Support assignments are history records and cannot be deleted.' USING ERRCODE = '42501';
  ELSIF TG_OP = 'INSERT' THEN
    IF NEW.created_by IS DISTINCT FROM (select auth.uid()) THEN
      RAISE EXCEPTION 'The assignment creator must be the signed-in Admin.' USING ERRCODE = '42501';
    END IF;
    IF NEW.subject_id = NEW.helper_id THEN
      RAISE EXCEPTION 'A user cannot be assigned as their own helper.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = NEW.subject_id
        AND ur.role IN ('ado', 'agent', 'company_manager')
    ) THEN
      RAISE EXCEPTION 'The assignment subject must be an ADO, Agent, or Company Manager.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.user_roles ur
      WHERE ur.user_id = NEW.helper_id
        AND ur.role IN ('employee', 'manager', 'company_manager')
    ) THEN
      RAISE EXCEPTION 'The assignment helper must be an Employee, WIFS Manager, or Company Manager.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD.end_date IS NOT NULL OR NEW.end_date IS NULL THEN
      RAISE EXCEPTION 'An active assignment may only be closed once; closed history cannot be reopened.' USING ERRCODE = '42501';
    END IF;
    IF (to_jsonb(NEW) - 'end_date') IS DISTINCT FROM (to_jsonb(OLD) - 'end_date') THEN
      RAISE EXCEPTION 'Assignment history is immutable except for setting its end date.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Unsupported support assignment operation.' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION public.wifs_guard_support_assignment() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER support_assignments_guard_write
  BEFORE INSERT OR UPDATE OR DELETE ON public.support_assignments
  FOR EACH ROW EXECUTE FUNCTION public.wifs_guard_support_assignment();