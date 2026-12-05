CREATE OR REPLACE FUNCTION public.attendance_context()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $$
DECLARE _tz text; _gps boolean; _validation jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'NOT_AUTHENTICATED'; END IF;
  SELECT coalesce(timezone,'Asia/Kolkata'),coalesce(require_gps,true) INTO _tz,_gps FROM public.organization_settings LIMIT 1;
  _tz := coalesce(_tz,'Asia/Kolkata'); _gps := coalesce(_gps,true);
  _validation := public.attendance_location_status(NULL,NULL,NULL);
  RETURN jsonb_build_object('timezone',_tz,'today',(now() AT TIME ZONE _tz)::date,'gpsRequired',_gps,'maxAccuracy',(_validation->>'max_accuracy')::integer);
END; $$;
REVOKE ALL ON FUNCTION public.attendance_context() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.attendance_context() TO authenticated, service_role;