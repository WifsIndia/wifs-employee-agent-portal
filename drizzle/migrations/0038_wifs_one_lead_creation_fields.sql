CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb)
RETURNS uuid LANGUAGE plpgsql SET search_path = public AS $function$
DECLARE
  _customer uuid := nullif(_payload->>'customer_id','')::uuid;
  _lead uuid := gen_random_uuid();
  _assignees uuid[];
BEGIN
  IF auth.uid() IS NULL OR public.wifs_is_cm(auth.uid()) OR NOT public.has_permission(auth.uid(),'leads','view') OR NOT public.has_permission(auth.uid(),'leads','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
  IF _customer IS NOT NULL AND _payload->'customer' IS NOT NULL AND _payload->'customer'<>'null'::jsonb THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
  IF _customer IS NULL THEN
    IF _payload->'customer' IS NULL OR _payload->'customer'='null'::jsonb THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
    IF nullif(_payload->'customer'->>'id','') IS NOT NULL THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
    _customer := public.wifs_save_customer(_payload->'customer');
  END IF;
  INSERT INTO public.leads(id,customer_id,product_interest,category_id,partner_company_id,product_id,status,owner_id,referral_id,lead_source,next_follow_up,next_action,notes,created_by,expected_amount,requirement)
  VALUES(
    _lead,
    _customer,
    nullif(_payload->>'product_interest',''),
    nullif(_payload->>'category_id','')::uuid,
    nullif(_payload->>'partner_company_id','')::uuid,
    nullif(_payload->>'product_id','')::uuid,
    'NEW',
    (_payload->>'owner_id')::uuid,
    nullif(_payload->>'referral_id','')::uuid,
    nullif(_payload->>'lead_source',''),
    nullif(_payload->>'next_follow_up','')::date,
    nullif(_payload->>'next_action',''),
    nullif(_payload->>'notes',''),
    auth.uid(),
    nullif(_payload->>'expected_amount','')::numeric,
    nullif(_payload->>'requirement','')
  );
  SELECT coalesce(array_agg(x.value::uuid), '{}'::uuid[]) INTO _assignees FROM jsonb_array_elements_text(coalesce(_payload->'assignee_ids','[]'::jsonb)) x(value);
  IF cardinality(_assignees) > 0 THEN
    PERFORM public.wifs_set_lead_assignees(_lead, array_prepend((_payload->>'owner_id')::uuid, _assignees));
  END IF;
  RETURN _lead;
END;
$function$;
GRANT EXECUTE ON FUNCTION public.wifs_create_lead(jsonb) TO authenticated, service_role;