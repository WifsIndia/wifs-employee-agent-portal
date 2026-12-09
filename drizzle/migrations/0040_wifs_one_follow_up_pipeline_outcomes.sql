CREATE OR REPLACE FUNCTION public.wifs_record_follow_up(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $function$
DECLARE
  _lead_id uuid := nullif(_payload->>'lead_id','')::uuid;
  _lead public.leads;
  _id uuid;
  _type text := upper(coalesce(_payload->>'interaction_type',''));
  _outcome text := upper(coalesce(_payload->>'outcome',''));
  _at timestamptz := coalesce(nullif(_payload->>'interaction_at','')::timestamptz, now());
  _notes text := trim(coalesce(_payload->>'summary',''));
  _next_action text := nullif(trim(coalesce(_payload->>'next_action','')),'');
  _next date := nullif(_payload->>'next_follow_up','')::date;
  _closing text := nullif(trim(coalesce(_payload->>'closing_notes','')),'');
  _company uuid := nullif(_payload->>'partner_company_id','')::uuid;
  _converted_amount numeric := nullif(_payload->>'converted_amount','')::numeric;
  _converted_date date := nullif(_payload->>'converted_date','')::date;
  _lost_reason text := nullif(_payload->>'lost_reason','');
  _lost_note text := nullif(trim(coalesce(_payload->>'lost_reason_note','')),'');
BEGIN
  IF public.wifs_is_cm(auth.uid()) THEN RETURN public.wifs_cm_record_follow_up(_payload); END IF;
  IF auth.uid() IS NULL OR _lead_id IS NULL OR NOT public.has_permission(auth.uid(),'leads','create') OR NOT public.can_access_lead(auth.uid(), _lead_id, 'edit') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  SELECT * INTO _lead FROM public.leads WHERE id = _lead_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _lead.status IN ('CONVERTED','LOST') THEN RAISE EXCEPTION 'LEAD_CLOSED'; END IF;
  IF _type NOT IN ('CALL','MEETING','WHATSAPP','EMAIL','OTHER') OR _outcome NOT IN ('NEW','CONTACTED','REQUIREMENT_IDENTIFIED','QUOTATION_SHARED','FOLLOW_UP','NEGOTIATION','CONVERTED','LOST') OR length(_notes) = 0 OR length(_notes) > 5000 THEN RAISE EXCEPTION 'INVALID_FOLLOW_UP'; END IF;
  IF _at > now() + interval '5 minutes' THEN RAISE EXCEPTION 'FUTURE_INTERACTION'; END IF;
  IF _outcome NOT IN ('CONVERTED','LOST') THEN
    IF _next_action IS NULL OR _next IS NULL THEN RAISE EXCEPTION 'NEXT_FOLLOW_UP_REQUIRED'; END IF;
    IF _next < public.wifs_business_today() THEN RAISE EXCEPTION 'PAST_FOLLOW_UP'; END IF;
    _closing := NULL;
  ELSE
    _next := NULL;
    _next_action := NULL;
  END IF;
  IF _outcome = 'CONVERTED' THEN
    _company := coalesce(_company, _lead.partner_company_id);
    IF _company IS NULL OR _lead.category_id IS NULL OR _converted_amount IS NULL OR _converted_amount <= 0 OR _converted_date IS NULL THEN RAISE EXCEPTION 'CONVERSION_DETAILS_REQUIRED'; END IF;
    _lost_reason := NULL;
    _lost_note := NULL;
  ELSIF _outcome = 'LOST' THEN
    IF _lost_reason IS NULL THEN RAISE EXCEPTION 'LOST_REASON_REQUIRED'; END IF;
    _converted_amount := NULL;
    _converted_date := NULL;
  ELSE
    _converted_amount := NULL;
    _converted_date := NULL;
    _lost_reason := NULL;
    _lost_note := NULL;
  END IF;
  PERFORM set_config('wifs.lead_event', 'FOLLOW_UP', true);
  INSERT INTO public.lead_activities(lead_id, interaction_type, summary, created_by, interaction_at, outcome, next_action, next_follow_up, closing_notes)
  VALUES (_lead_id, _type, _notes, auth.uid(), _at, _outcome, _next_action, _next, coalesce(_lost_note, _closing)) RETURNING id INTO _id;
  PERFORM set_config('wifs.lead_activity', _id::text, true);
  UPDATE public.leads SET
    status = _outcome,
    next_action = _next_action,
    next_follow_up = _next,
    partner_company_id = CASE WHEN _outcome = 'CONVERTED' THEN _company ELSE partner_company_id END,
    converted_amount = _converted_amount,
    converted_date = _converted_date,
    lost_reason = _lost_reason,
    lost_reason_note = _lost_note
  WHERE id = _lead_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  PERFORM set_config('wifs.lead_event', '', true);
  PERFORM set_config('wifs.lead_activity', '', true);
  RETURN _id;
END;
$function$;
REVOKE EXECUTE ON FUNCTION public.wifs_record_follow_up(jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_record_follow_up(jsonb) TO authenticated, service_role;