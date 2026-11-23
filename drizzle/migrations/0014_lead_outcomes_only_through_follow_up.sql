
CREATE OR REPLACE FUNCTION public.guard_lead_activity_insert() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF (NEW.outcome IS NOT NULL OR NEW.next_action IS NOT NULL OR NEW.next_follow_up IS NOT NULL OR NEW.closing_notes IS NOT NULL)
     AND coalesce(current_setting('wifs.lead_event', true), '') <> 'FOLLOW_UP' THEN
    RAISE EXCEPTION 'INVALID_FOLLOW_UP';
  END IF;
  RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_lead_activity_insert() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER lead_activities_guard_insert BEFORE INSERT ON public.lead_activities FOR EACH ROW EXECUTE FUNCTION public.guard_lead_activity_insert();

CREATE OR REPLACE FUNCTION public.wifs_record_follow_up(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _lead_id uuid := nullif(_payload->>'lead_id','')::uuid; _lead public.leads; _id uuid;
  _type text := upper(coalesce(_payload->>'interaction_type',''));
  _outcome text := upper(coalesce(_payload->>'outcome',''));
  _at timestamptz := coalesce(nullif(_payload->>'interaction_at','')::timestamptz, now());
  _notes text := trim(coalesce(_payload->>'summary',''));
  _next_action text := nullif(trim(coalesce(_payload->>'next_action','')),'');
  _next date := nullif(_payload->>'next_follow_up','')::date;
  _closing text := nullif(trim(coalesce(_payload->>'closing_notes','')),'');
BEGIN
  IF auth.uid() IS NULL OR _lead_id IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','create') OR NOT public.can_access_lead(auth.uid(), _lead_id, 'edit') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO _lead FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _lead.status IN ('CONVERTED','LOST') THEN RAISE EXCEPTION 'LEAD_CLOSED'; END IF;
  IF _type NOT IN ('CALL','MEETING','WHATSAPP','EMAIL','OTHER') OR _outcome NOT IN ('IN_PROGRESS','CONVERTED','LOST') OR length(_notes) = 0 OR length(_notes) > 5000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  IF _at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'FUTURE_INTERACTION'; END IF;
  IF _outcome = 'IN_PROGRESS' THEN
    IF _next_action IS NULL OR _next IS NULL THEN RAISE EXCEPTION 'NEXT_FOLLOW_UP_REQUIRED'; END IF;
    IF _next < public.wifs_business_today() THEN RAISE EXCEPTION 'PAST_FOLLOW_UP'; END IF;
    _closing := NULL;
  ELSE
    _next := NULL; _next_action := NULL;
  END IF;
  PERFORM set_config('wifs.lead_event', 'FOLLOW_UP', true);
  INSERT INTO public.lead_activities(lead_id, interaction_type, summary, created_by, interaction_at, outcome, next_action, next_follow_up, closing_notes)
  VALUES (_lead_id, _type, _notes, auth.uid(), _at, _outcome, _next_action, _next, _closing) RETURNING id INTO _id;
  PERFORM set_config('wifs.lead_activity', _id::text, true);
  UPDATE public.leads SET status = _outcome, next_action = _next_action, next_follow_up = _next WHERE id = _lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_activity', '', true);
  RETURN _id;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_record_follow_up(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.wifs_record_follow_up(jsonb) TO authenticated;
