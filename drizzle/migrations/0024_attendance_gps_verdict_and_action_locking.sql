CREATE OR REPLACE FUNCTION public.authorized_office_for(_uid uuid, _lat double precision, _lon double precision, _accuracy double precision)
RETURNS TABLE(office_id uuid, dist double precision)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE
  _gps boolean := coalesce((select require_gps from public.organization_settings limit 1), true);
  _slack double precision := least(greatest(coalesce(_accuracy, 0), 0), 30);
  _office uuid; _distance double precision;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.employee_locations el JOIN public.office_locations o ON o.id=el.location_id WHERE el.user_id=_uid AND o.active) THEN RAISE EXCEPTION 'NO_AUTHORIZED_LOCATION'; END IF;
  IF _lat IS NULL AND _lon IS NULL THEN
    IF _gps THEN RAISE EXCEPTION 'LOCATION_REQUIRED'; END IF;
    RETURN QUERY SELECT o.id, NULL::double precision FROM public.employee_locations el JOIN public.office_locations o ON o.id=el.location_id WHERE el.user_id=_uid AND o.active ORDER BY o.created_at, o.id LIMIT 1;
    RETURN;
  END IF;
  IF _lat IS NULL OR _lon IS NULL OR NOT (_lat BETWEEN -90 AND 90) OR NOT (_lon BETWEEN -180 AND 180) THEN RAISE EXCEPTION 'INVALID_LOCATION'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.employee_locations el JOIN public.office_locations o ON o.id=el.location_id WHERE el.user_id=_uid AND o.active AND o.latitude IS NOT NULL AND o.longitude IS NOT NULL) THEN RAISE EXCEPTION 'OFFICE_NOT_CONFIGURED'; END IF;
  SELECT o.id, public.distance_meters(_lat,_lon,o.latitude,o.longitude) INTO _office, _distance
  FROM public.employee_locations el JOIN public.office_locations o ON o.id=el.location_id
  WHERE el.user_id=_uid AND o.active AND o.latitude IS NOT NULL AND o.longitude IS NOT NULL
    AND public.distance_meters(_lat,_lon,o.latitude,o.longitude) <= o.radius_meters + _slack
  ORDER BY public.distance_meters(_lat,_lon,o.latitude,o.longitude), o.id LIMIT 1;
  IF _office IS NULL THEN RAISE EXCEPTION 'OUTSIDE_OFFICE'; END IF;
  IF _accuracy IS NULL OR NOT (_accuracy BETWEEN 0 AND 150) THEN RAISE EXCEPTION 'POOR_ACCURACY'; END IF;
  RETURN QUERY SELECT _office, _distance;
END; $$;

CREATE OR REPLACE FUNCTION public.attendance_location_status(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid := auth.uid(); _office uuid; _dist double precision; _name text; _code text := 'OK'; _radius integer;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  BEGIN
    SELECT office_id, dist INTO _office, _dist FROM public.authorized_office_for(_uid,_lat,_lon,_accuracy);
  EXCEPTION WHEN raise_exception THEN
    _code := SQLERRM;
    IF _code NOT IN ('NO_AUTHORIZED_LOCATION','LOCATION_REQUIRED','INVALID_LOCATION','OFFICE_NOT_CONFIGURED','OUTSIDE_OFFICE','POOR_ACCURACY') THEN RAISE; END IF;
    IF _code IN ('OUTSIDE_OFFICE','POOR_ACCURACY') THEN
      SELECT o.id, public.distance_meters(_lat,_lon,o.latitude,o.longitude) INTO _office,_dist
      FROM public.employee_locations el JOIN public.office_locations o ON o.id=el.location_id
      WHERE el.user_id=_uid AND o.active AND o.latitude IS NOT NULL AND o.longitude IS NOT NULL
        AND (_code='OUTSIDE_OFFICE' OR public.distance_meters(_lat,_lon,o.latitude,o.longitude) <= o.radius_meters + least(greatest(coalesce(_accuracy,0),0),30))
      ORDER BY public.distance_meters(_lat,_lon,o.latitude,o.longitude), o.id LIMIT 1;
    END IF;
  END;
  SELECT name,radius_meters INTO _name,_radius FROM public.office_locations WHERE id=_office;
  RETURN jsonb_build_object('code',_code,'office',_name,'distance',_dist,'accuracy',_accuracy,'radius',_radius,'max_accuracy',150);
END; $$;
REVOKE ALL ON FUNCTION public.attendance_location_status(double precision,double precision,double precision) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attendance_location_status(double precision,double precision,double precision) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.check_in(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS public.attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid:=auth.uid(); _office_id uuid; _dist double precision;
  _tz text:=coalesce((SELECT timezone FROM public.organization_settings LIMIT 1),'Asia/Kolkata');
  _today date:=(now() AT TIME ZONE _tz)::date; _row public.attendance;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('attendance:' || _uid::text,0));
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=_uid AND status='active') THEN RAISE EXCEPTION 'INACTIVE_EMPLOYEE'; END IF;
  SELECT office_id,dist INTO _office_id,_dist FROM public.authorized_office_for(_uid,_lat,_lon,_accuracy);
  PERFORM public.auto_close_open_attendance(_uid);
  IF EXISTS (SELECT 1 FROM public.attendance WHERE employee_id=_uid AND status='checked_in') THEN RAISE EXCEPTION 'ALREADY_CHECKED_IN'; END IF;
  INSERT INTO public.attendance(employee_id,attendance_date,check_in_time,check_in_latitude,check_in_longitude,check_in_accuracy,status,office_location_id)
  VALUES(_uid,_today,now(),_lat,_lon,_accuracy,'checked_in',_office_id) RETURNING * INTO _row;
  INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,details) VALUES(_uid,'ATTENDANCE_CHECK_IN','attendance',_row.id,jsonb_build_object('distance_m',round(_dist::numeric,1),'location_id',_office_id,'accuracy_m',_accuracy));
  RETURN _row;
END; $$;
CREATE OR REPLACE FUNCTION public.check_out(_lat double precision, _lon double precision, _accuracy double precision)
RETURNS public.attendance LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _uid uuid:=auth.uid(); _office_id uuid; _dist double precision;
  _tz text:=coalesce((SELECT timezone FROM public.organization_settings LIMIT 1),'Asia/Kolkata');
  _today date:=(now() AT TIME ZONE _tz)::date; _row public.attendance;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('attendance:' || _uid::text,0));
  SELECT office_id,dist INTO _office_id,_dist FROM public.authorized_office_for(_uid,_lat,_lon,_accuracy);
  PERFORM public.auto_close_open_attendance(_uid);
  SELECT * INTO _row FROM public.attendance WHERE employee_id=_uid AND status='checked_in' AND attendance_date=_today ORDER BY check_in_time DESC LIMIT 1 FOR UPDATE;
  IF _row.id IS NULL THEN RAISE EXCEPTION 'NOT_CHECKED_IN'; END IF;
  UPDATE public.attendance SET check_out_time=now(),check_out_latitude=_lat,check_out_longitude=_lon,check_out_accuracy=_accuracy,status='checked_out'
  WHERE id=_row.id AND status='checked_in' RETURNING * INTO _row;
  IF _row.id IS NULL THEN RAISE EXCEPTION 'NOT_CHECKED_IN'; END IF;
  INSERT INTO public.audit_logs(actor_id,action,entity,entity_id,details) VALUES(_uid,'ATTENDANCE_CHECK_OUT','attendance',_row.id,jsonb_build_object('distance_m',round(_dist::numeric,1),'location_id',_office_id,'accuracy_m',_accuracy,'attendance_date',_row.attendance_date));
  RETURN _row;
END; $$;