REVOKE INSERT, UPDATE, DELETE ON public.attendance FROM authenticated, anon;
DROP POLICY IF EXISTS "admin correct attendance" ON public.attendance;
CREATE POLICY "admins read all attendance" ON public.attendance FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
CREATE POLICY "manual attendance audit only through secured action" ON public.audit_logs AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK (action NOT IN ('ATTENDANCE_ADMIN_CREATED','ATTENDANCE_ADMIN_UPDATED'));

-- Only maintenance inside the secured correction can bypass incremental metric updates.
DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.compute_attendance_metrics()'::regprocedure) INTO d;
  IF position(E'begin\n  select * into s' IN d)=0 THEN RAISE EXCEPTION 'Unexpected attendance metrics definition'; END IF;
  EXECUTE replace(d,E'begin\n  select * into s',E'begin\n  if current_setting(''wifs.attendance_recalculating'',true) = ''on'' then return new; end if;\n  select * into s');
  SELECT pg_get_functiondef('public.sync_attendance_day()'::regprocedure) INTO d;
  IF position('if pg_trigger_depth() > 1' IN d)=0 THEN RAISE EXCEPTION 'Unexpected day sync definition'; END IF;
  EXECUTE replace(d,'if pg_trigger_depth() > 1','if current_setting(''wifs.attendance_recalculating'',true) = ''on'' or pg_trigger_depth() > 1');
END $$;

CREATE OR REPLACE FUNCTION public.recalculate_attendance_day(_employee uuid,_date date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE s public.organization_settings; r public.attendance; _first uuid; _total integer; _cumulative integer:=0; _ot integer:=0; _worked integer; _eligible integer; _day text; _late integer; _early integer; _previous_setting text;
BEGIN
  SELECT * INTO s FROM public.organization_settings LIMIT 1;
  IF s.id IS NULL THEN RAISE EXCEPTION 'Organization attendance settings are missing.'; END IF;
  SELECT id INTO _first FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date ORDER BY check_in_time,id LIMIT 1;
  SELECT coalesce(sum(greatest(0,floor(extract(epoch FROM (check_out_time-check_in_time))/60))),0)::integer INTO _total FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date AND check_out_time IS NOT NULL;
  _day := CASE WHEN _total >= s.full_day_hours*60 THEN 'full_day' WHEN _total >= s.half_day_hours*60 THEN 'half_day' ELSE 'short' END;
  _previous_setting:=coalesce(current_setting('wifs.attendance_recalculating',true),'');
  PERFORM set_config('wifs.attendance_recalculating','on',true);
  FOR r IN SELECT * FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date ORDER BY check_in_time,id LOOP
    _worked:=CASE WHEN r.check_out_time IS NULL THEN NULL ELSE greatest(0,floor(extract(epoch FROM (r.check_out_time-r.check_in_time))/60))::integer END;
    _late:=greatest(0,floor(extract(epoch FROM ((r.check_in_time AT TIME ZONE s.timezone)-(_date+s.office_start)))/60))::integer;
    _early:=CASE WHEN r.check_out_time IS NULL THEN 0 ELSE greatest(0,floor(extract(epoch FROM ((_date+s.office_end)-(r.check_out_time AT TIME ZONE s.timezone)))/60))::integer END;
    _cumulative:=_cumulative+coalesce(_worked,0);
    _eligible:=greatest(0,_cumulative-(s.full_day_hours*60)::integer);
    UPDATE public.attendance SET worked_minutes=_worked,
      late_minutes=CASE WHEN r.id=_first AND s.auto_mark_late AND _late>s.grace_minutes THEN _late ELSE 0 END,
      early_departure_minutes=CASE WHEN NOT r.auto_checked_out AND s.auto_mark_early_departure AND _early>s.early_departure_grace_minutes THEN _early ELSE 0 END,
      overtime_minutes=CASE WHEN r.check_out_time IS NOT NULL AND NOT r.auto_checked_out AND s.overtime_enabled AND _eligible>=s.overtime_after_minutes THEN greatest(0,_eligible-_ot) ELSE 0 END,
      day_status=CASE WHEN r.check_out_time IS NULL THEN NULL ELSE _day END WHERE id=r.id;
    SELECT _ot+coalesce(overtime_minutes,0) INTO _ot FROM public.attendance WHERE id=r.id;
  END LOOP;
  PERFORM set_config('wifs.attendance_recalculating',_previous_setting,true);
END; $$;
REVOKE ALL ON FUNCTION public.recalculate_attendance_day(uuid,date) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.recalculate_attendance_day(uuid,date) TO service_role;

CREATE OR REPLACE FUNCTION public.admin_save_attendance(_payload jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _actor uuid:=auth.uid(); _employee uuid; _date date; _checkout_date date; _in_time time; _out_time time; _in timestamptz; _out timestamptz; _tz text; _reason text; _id uuid; _count integer; _before public.attendance; _after public.attendance; _expected timestamptz; _month date; p public.payroll_records; b jsonb; _review jsonb:='[]'::jsonb;
BEGIN
  IF _actor IS NULL OR NOT public.is_admin(_actor) THEN RAISE EXCEPTION 'Only Admin and Super Admin can manage attendance.'; END IF;
  _employee:=(_payload->>'employee_id')::uuid; _date:=(_payload->>'attendance_date')::date;
  _id:=nullif(_payload->>'record_id','')::uuid; _expected:=nullif(_payload->>'expected_updated_at','')::timestamptz;
  _reason:=trim(coalesce(_payload->>'reason',''));
  IF length(_reason)=0 THEN RAISE EXCEPTION 'A reason is required for every attendance correction.'; END IF;
  IF length(_reason)>2000 THEN RAISE EXCEPTION 'The correction reason must be 2000 characters or fewer.'; END IF;
  IF _employee IS NULL OR _date IS NULL OR NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_employee) THEN RAISE EXCEPTION 'Select an existing user and attendance date.'; END IF;
  SELECT coalesce(timezone,'Asia/Kolkata') INTO _tz FROM public.organization_settings LIMIT 1;
  _tz:=coalesce(_tz,'Asia/Kolkata');
  _in_time:=nullif(_payload->>'check_in_time','')::time; _out_time:=nullif(_payload->>'check_out_time','')::time;
  IF _in_time IS NULL THEN RAISE EXCEPTION 'Check-in time is required.'; END IF;
  _checkout_date:=coalesce(nullif(_payload->>'checkout_date','')::date,_date);
  IF _out_time IS NOT NULL AND (_checkout_date<_date OR _checkout_date>_date+1) THEN RAISE EXCEPTION 'Checkout must be on the attendance date or the following day.'; END IF;
  _in:=(_date+_in_time) AT TIME ZONE _tz;
  _out:=CASE WHEN _out_time IS NULL THEN NULL ELSE (_checkout_date+_out_time) AT TIME ZONE _tz END;
  IF _out IS NOT NULL AND _out<_in THEN RAISE EXCEPTION 'Checkout cannot be earlier than check-in. Select the next day for an overnight session.'; END IF;
  IF _in>now() OR _out>now() THEN RAISE EXCEPTION 'Attendance times cannot be in the future.'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('attendance:'||_employee::text,0));
  IF _id IS NOT NULL THEN
    SELECT * INTO _before FROM public.attendance WHERE id=_id AND employee_id=_employee FOR UPDATE;
    IF _before.id IS NULL THEN RAISE EXCEPTION 'Attendance record not found for this user.'; END IF;
  ELSE
    SELECT count(*) INTO _count FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date;
    IF _count>1 THEN RAISE EXCEPTION 'Multiple sessions exist. Select the session to correct.'; END IF;
    SELECT * INTO _before FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date FOR UPDATE;
  END IF;
  IF _before.id IS NOT NULL AND (_expected IS NULL OR _expected IS DISTINCT FROM _before.updated_at) THEN RAISE EXCEPTION 'Attendance changed since it was loaded. Reload the record before saving.'; END IF;
  IF _before.id IS NOT NULL AND _before.attendance_date<>_date AND EXISTS(SELECT 1 FROM public.attendance WHERE employee_id=_employee AND attendance_date=_date AND id<>_before.id) THEN RAISE EXCEPTION 'This user already has attendance on the destination date. Select that existing record instead.'; END IF;
  IF _out IS NULL AND EXISTS(SELECT 1 FROM public.attendance WHERE employee_id=_employee AND status='checked_in' AND id IS DISTINCT FROM _before.id) THEN RAISE EXCEPTION 'This user already has an open attendance session. Correct or close it first.'; END IF;
  IF EXISTS(SELECT 1 FROM public.attendance a WHERE a.employee_id=_employee AND a.id IS DISTINCT FROM _before.id AND a.check_in_time IS NOT NULL AND tstzrange(a.check_in_time,coalesce(a.check_out_time,'infinity'::timestamptz),'[)') && tstzrange(_in,coalesce(_out,'infinity'::timestamptz),'[)')) THEN RAISE EXCEPTION 'Attendance times overlap another session for this user.'; END IF;
  IF _before.id IS NULL THEN
    INSERT INTO public.attendance(employee_id,attendance_date,check_in_time,check_out_time,status,office_location_id)
    VALUES(_employee,_date,_in,_out,CASE WHEN _out IS NULL THEN 'checked_in'::public.attendance_status ELSE 'checked_out'::public.attendance_status END,(SELECT location_id FROM public.profiles WHERE id=_employee)) RETURNING * INTO _after;
  ELSE
    UPDATE public.attendance SET attendance_date=_date,check_in_time=_in,check_out_time=_out,
      status=CASE WHEN _out IS NULL THEN 'checked_in'::public.attendance_status ELSE 'checked_out'::public.attendance_status END,auto_checked_out=false
      WHERE id=_before.id RETURNING * INTO _after;
  END IF;
  PERFORM public.recalculate_attendance_day(_employee,_date);
  IF _before.id IS NOT NULL AND _before.attendance_date<>_date THEN PERFORM public.recalculate_attendance_day(_employee,_before.attendance_date); END IF;
  SELECT * INTO _after FROM public.attendance WHERE id=_after.id;
  FOR p IN SELECT * FROM public.payroll_records WHERE employee_id=_employee AND (month=date_trunc('month',_date)::date OR month=date_trunc('month',_before.attendance_date)::date) ORDER BY month FOR UPDATE LOOP
    IF p.status='draft' THEN
      b:=public.compute_payroll(_employee,p.month);
      UPDATE public.payroll_records SET gross_salary=coalesce((b->>'gross_salary')::numeric,0),total_deductions=coalesce((b->>'total_deductions')::numeric,0),net_salary=coalesce((b->>'net_salary')::numeric,0),breakdown=b,generated_at=now() WHERE id=p.id;
    ELSE
      UPDATE public.payroll_records SET breakdown=breakdown||jsonb_build_object('attendance_review_required',true,'attendance_corrected_at',now()) WHERE id=p.id;
      _review:=_review||jsonb_build_array(p.month);
    END IF;
  END LOOP;
  INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,details)
  VALUES(_actor,CASE WHEN _before.id IS NULL THEN 'ATTENDANCE_ADMIN_CREATED' ELSE 'ATTENDANCE_ADMIN_UPDATED' END,'attendance',_after.id,
    jsonb_build_object('employee_id',_employee,'reason',_reason,'before',CASE WHEN _before.id IS NULL THEN NULL ELSE to_jsonb(_before) END,'after',to_jsonb(_after),'payroll_review_months',_review));
  RETURN jsonb_build_object('record',to_jsonb(_after),'payroll_review_months',_review);
END; $$;
REVOKE ALL ON FUNCTION public.admin_save_attendance(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_save_attendance(jsonb) TO authenticated,service_role;