CREATE OR REPLACE FUNCTION public.wifs_support_add_helper(
  _subject uuid,
  _helper uuid,
  _reason text,
  _is_primary boolean DEFAULT false
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
DECLARE
  _actor uuid := auth.uid();
  _why text := nullif(btrim(coalesce(_reason, '')), '');
  _old_primary uuid;
  _new_id uuid;
BEGIN
  IF _actor IS NULL OR NOT public.is_admin(_actor) THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_CHANGE_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF _subject IS NULL OR _helper IS NULL THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_USER_REQUIRED'; END IF;
  IF _why IS NULL THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_REASON_REQUIRED'; END IF;
  IF length(_why) > 1000 THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_REASON_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('support_assignments:' || _subject::text, 0));
  PERFORM 1 FROM public.profiles p WHERE p.id = _subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_SUBJECT_NOT_FOUND'; END IF;
  IF EXISTS (SELECT 1 FROM public.support_assignments sa WHERE sa.subject_id = _subject AND sa.helper_id = _helper AND sa.end_date IS NULL) THEN
    RAISE EXCEPTION 'SUPPORT_HELPER_ALREADY_ACTIVE';
  END IF;
  IF coalesce(_is_primary, false) THEN
    UPDATE public.support_assignments sa
      SET end_date = current_date, end_reason = _why, ended_by = _actor
      WHERE sa.subject_id = _subject AND sa.end_date IS NULL AND sa.is_primary
      RETURNING sa.helper_id INTO _old_primary;
  END IF;
  INSERT INTO public.support_assignments(subject_id, helper_id, is_primary, created_by, reason)
    VALUES (_subject, _helper, coalesce(_is_primary, false), _actor, _why)
    RETURNING id INTO _new_id;
  IF coalesce(_is_primary, false) AND _old_primary IS NOT NULL THEN
    INSERT INTO public.support_assignments(subject_id, helper_id, is_primary, created_by, reason)
      VALUES (_subject, _old_primary, false, _actor, _why);
  END IF;
  RETURN _new_id;
END;
$$;
CREATE OR REPLACE FUNCTION public.wifs_support_change_primary(
  _subject uuid,
  _helper uuid,
  _reason text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path TO 'public'
AS $$
DECLARE
  _actor uuid := auth.uid();
  _why text := nullif(btrim(coalesce(_reason, '')), '');
  _assignment public.support_assignments%ROWTYPE;
  _old_primary public.support_assignments%ROWTYPE;
  _new_id uuid;
BEGIN
  IF _actor IS NULL OR NOT public.is_admin(_actor) THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_CHANGE_NOT_ALLOWED' USING ERRCODE = '42501'; END IF;
  IF _subject IS NULL OR _helper IS NULL THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_USER_REQUIRED'; END IF;
  IF _why IS NULL THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_REASON_REQUIRED'; END IF;
  IF length(_why) > 1000 THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_REASON_INVALID'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('support_assignments:' || _subject::text, 0));
  PERFORM 1 FROM public.profiles p WHERE p.id = _subject FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPORT_ASSIGNMENT_SUBJECT_NOT_FOUND'; END IF;
  SELECT sa.* INTO _assignment FROM public.support_assignments sa
    WHERE sa.subject_id = _subject AND sa.helper_id = _helper AND sa.end_date IS NULL FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'SUPPORT_HELPER_NOT_ACTIVE'; END IF;
  IF _assignment.is_primary THEN RETURN _assignment.id; END IF;
  SELECT sa.* INTO _old_primary FROM public.support_assignments sa
    WHERE sa.subject_id = _subject AND sa.end_date IS NULL AND sa.is_primary FOR UPDATE;
  IF FOUND THEN
    UPDATE public.support_assignments
      SET end_date = current_date, end_reason = _why, ended_by = _actor
      WHERE id = _old_primary.id;
    INSERT INTO public.support_assignments(subject_id, helper_id, is_primary, created_by, reason)
      VALUES (_subject, _old_primary.helper_id, false, _actor, _why);
  END IF;
  UPDATE public.support_assignments
    SET end_date = current_date, end_reason = _why, ended_by = _actor
    WHERE id = _assignment.id;
  INSERT INTO public.support_assignments(subject_id, helper_id, is_primary, created_by, reason)
    VALUES (_subject, _helper, true, _actor, _why)
    RETURNING id INTO _new_id;
  RETURN _new_id;
END;
$$;
DO $support_primary_test$
DECLARE
  _actor uuid;
  _subject uuid;
  _helper_one uuid;
  _helper_two uuid;
  _row_count integer;
  _primary_count integer;
BEGIN
  SELECT p.id INTO _actor FROM public.profiles p JOIN public.user_roles ur ON ur.user_id=p.id
    WHERE ur.role IN ('super_admin','admin') ORDER BY CASE ur.role WHEN 'super_admin' THEN 1 ELSE 2 END, p.id LIMIT 1;
  SELECT p.id INTO _subject FROM public.profiles p JOIN public.user_roles ur ON ur.user_id=p.id
    WHERE ur.role IN ('ado','agent','company_manager') AND p.id IS DISTINCT FROM _actor
      AND NOT EXISTS (SELECT 1 FROM public.support_assignments sa WHERE sa.subject_id=p.id)
    ORDER BY ur.role::text,p.id LIMIT 1;
  SELECT p.id INTO _helper_one FROM public.profiles p JOIN public.user_roles ur ON ur.user_id=p.id
    WHERE ur.role='employee' AND p.id IS DISTINCT FROM _actor AND p.id IS DISTINCT FROM _subject ORDER BY p.id LIMIT 1;
  SELECT p.id INTO _helper_two FROM public.profiles p JOIN public.user_roles ur ON ur.user_id=p.id
    WHERE ur.role='manager' AND p.id IS DISTINCT FROM _actor AND p.id IS DISTINCT FROM _subject AND p.id IS DISTINCT FROM _helper_one ORDER BY p.id LIMIT 1;
  IF _actor IS NULL OR _subject IS NULL OR _helper_one IS NULL OR _helper_two IS NULL THEN
    RAISE NOTICE 'Primary-helper smoke test skipped: representative existing role profiles are unavailable.';
    RETURN;
  END IF;
  BEGIN
    PERFORM set_config('request.jwt.claim.sub', _actor::text, true);
    PERFORM public.wifs_support_add_helper(_subject, _helper_one, 'Smoke test: original primary', true);
    PERFORM public.wifs_support_add_helper(_subject, _helper_two, 'Smoke test: second helper', false);
    PERFORM public.wifs_support_change_primary(_subject, _helper_two, 'Smoke test: switch primary');
    SELECT count(*) INTO _row_count FROM public.support_assignments sa WHERE sa.subject_id=_subject AND sa.end_date IS NULL;
    IF _row_count <> 2 THEN RAISE EXCEPTION 'SUPPORT_PRIMARY_TEST_DROPPED_HELPER'; END IF;
    SELECT count(*) INTO _primary_count FROM public.support_assignments sa
      WHERE sa.subject_id=_subject AND sa.end_date IS NULL AND sa.is_primary AND sa.helper_id=_helper_two;
    IF _primary_count <> 1 THEN RAISE EXCEPTION 'SUPPORT_PRIMARY_TEST_NEW_PRIMARY_MISSING'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.support_assignments sa
      WHERE sa.subject_id=_subject AND sa.end_date IS NULL AND NOT sa.is_primary AND sa.helper_id=_helper_one) THEN
      RAISE EXCEPTION 'SUPPORT_PRIMARY_TEST_OLD_PRIMARY_NOT_RETAINED';
    END IF;
    RAISE EXCEPTION '__SUPPORT_PRIMARY_TEST_ROLLBACK__' USING ERRCODE='P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> '__SUPPORT_PRIMARY_TEST_ROLLBACK__' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'Primary-helper transition passed; all temporary assignment rows were rolled back.';
END;
$support_primary_test$;