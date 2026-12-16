DO $support_assignment_test$
DECLARE
  _actor uuid;
  _subject uuid;
  _helper_one uuid;
  _helper_two uuid;
  _assignment_id uuid;
  _row_count integer;
  _primary_count integer;
BEGIN
  SELECT p.id INTO _actor
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE ur.role IN ('super_admin', 'admin')
  ORDER BY CASE ur.role WHEN 'super_admin' THEN 1 ELSE 2 END, p.id
  LIMIT 1;

  SELECT p.id INTO _subject
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE ur.role IN ('ado', 'agent', 'company_manager')
    AND p.id IS DISTINCT FROM _actor
    AND NOT EXISTS (SELECT 1 FROM public.support_assignments sa WHERE sa.subject_id = p.id)
  ORDER BY ur.role::text, p.id
  LIMIT 1;

  SELECT p.id INTO _helper_one
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE ur.role = 'employee'
    AND p.id IS DISTINCT FROM _actor
    AND p.id IS DISTINCT FROM _subject
  ORDER BY p.id
  LIMIT 1;

  SELECT p.id INTO _helper_two
  FROM public.profiles p
  JOIN public.user_roles ur ON ur.user_id = p.id
  WHERE ur.role = 'manager'
    AND p.id IS DISTINCT FROM _actor
    AND p.id IS DISTINCT FROM _subject
    AND p.id IS DISTINCT FROM _helper_one
  ORDER BY p.id
  LIMIT 1;

  IF _actor IS NULL OR _subject IS NULL OR _helper_one IS NULL OR _helper_two IS NULL THEN
    RAISE NOTICE 'Support assignment RPC smoke test skipped: representative existing role profiles are unavailable.';
    RETURN;
  END IF;

  BEGIN
    PERFORM set_config('request.jwt.claim.sub', _actor::text, true);
    IF auth.uid() IS DISTINCT FROM _actor OR NOT public.is_admin(auth.uid()) THEN
      RAISE EXCEPTION 'SMOKE_TEST_ADMIN_CONTEXT_FAILED';
    END IF;

    BEGIN
      PERFORM public.wifs_support_add_helper(_subject, _helper_one, ' ');
      RAISE EXCEPTION 'SMOKE_TEST_MISSING_REASON_WAS_ACCEPTED';
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM <> 'SUPPORT_ASSIGNMENT_REASON_REQUIRED' THEN RAISE; END IF;
    END;

    SELECT public.wifs_support_add_helper(_subject, _helper_one, 'Smoke test: initial helper') INTO _assignment_id;
    SELECT count(*) INTO _row_count FROM public.wifs_support_active_helpers(_subject);
    IF _row_count <> 1 THEN RAISE EXCEPTION 'SMOKE_TEST_ACTIVE_HELPERS_FAILED'; END IF;
    SELECT count(*) INTO _row_count FROM public.wifs_support_active_subjects(_helper_one);
    IF _row_count <> 1 THEN RAISE EXCEPTION 'SMOKE_TEST_ACTIVE_SUBJECTS_FAILED'; END IF;

    SELECT public.wifs_support_add_helper(_subject, _helper_two, 'Smoke test: primary helper', true) INTO _assignment_id;
    SELECT count(*) INTO _primary_count FROM public.support_assignments sa
      WHERE sa.subject_id = _subject AND sa.end_date IS NULL AND sa.is_primary AND sa.helper_id = _helper_two;
    IF _primary_count <> 1 THEN RAISE EXCEPTION 'SMOKE_TEST_PRIMARY_ADD_FAILED'; END IF;

    SELECT public.wifs_support_change_primary(_subject, _helper_one, 'Smoke test: change primary') INTO _assignment_id;
    SELECT count(*) INTO _primary_count FROM public.support_assignments sa
      WHERE sa.subject_id = _subject AND sa.end_date IS NULL AND sa.is_primary AND sa.helper_id = _helper_one;
    IF _primary_count <> 1 THEN RAISE EXCEPTION 'SMOKE_TEST_PRIMARY_CHANGE_FAILED'; END IF;

    SELECT public.wifs_support_transfer_helper(_subject, _helper_one, _helper_two, 'Smoke test: transfer helper') INTO _assignment_id;
    SELECT count(*) INTO _primary_count FROM public.support_assignments sa
      WHERE sa.subject_id = _subject AND sa.end_date IS NULL AND sa.is_primary AND sa.helper_id = _helper_two;
    IF _primary_count <> 1 THEN RAISE EXCEPTION 'SMOKE_TEST_TRANSFER_FAILED'; END IF;

    PERFORM public.wifs_support_remove_helper(_subject, _helper_two, 'Smoke test: remove helper');
    SELECT count(*) INTO _row_count FROM public.wifs_support_active_helpers(_subject);
    IF _row_count <> 0 THEN RAISE EXCEPTION 'SMOKE_TEST_REMOVE_FAILED'; END IF;
    SELECT count(*) INTO _row_count FROM public.wifs_support_assignment_history(_subject, NULL, 50, 0);
    IF _row_count <> 4 THEN RAISE EXCEPTION 'SMOKE_TEST_HISTORY_COUNT_FAILED'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.support_assignments sa
      WHERE sa.subject_id = _subject
        AND (sa.end_date IS NULL OR sa.ended_by IS DISTINCT FROM _actor OR sa.end_reason IS NULL OR sa.reason IS NULL)
    ) THEN
      RAISE EXCEPTION 'SMOKE_TEST_HISTORY_METADATA_FAILED';
    END IF;

    RAISE EXCEPTION '__SUPPORT_ASSIGNMENT_TEST_ROLLBACK__' USING ERRCODE = 'P0001';
  EXCEPTION WHEN SQLSTATE 'P0001' THEN
    IF SQLERRM <> '__SUPPORT_ASSIGNMENT_TEST_ROLLBACK__' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'Support assignment RPC smoke test passed; all temporary assignment rows were rolled back.';
END;
$support_assignment_test$;