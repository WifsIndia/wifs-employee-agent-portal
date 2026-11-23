ALTER TABLE public.leads ADD CONSTRAINT leads_product_interest_valid CHECK (product_interest IN ('LIFE_INSURANCE','HEALTH_INSURANCE','MUTUAL_FUNDS')) NOT VALID;
ALTER TABLE public.customers ADD CONSTRAINT customers_required_details CHECK (length(trim(full_name)) > 0 AND length(primary_mobile_normalized) BETWEEN 6 AND 20) NOT VALID;
CREATE OR REPLACE FUNCTION public.wifs_save_customer(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _id uuid := nullif(_payload->>'id','')::uuid; _mobile text := regexp_replace(coalesce(_payload->>'primary_mobile',''),'[^0-9]','','g'); _action text;
BEGIN
 _action := CASE WHEN _id IS NULL THEN 'create' ELSE 'edit' END;
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity',_action) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF length(trim(coalesce(_payload->>'full_name',''))) = 0 OR length(_mobile) NOT BETWEEN 6 AND 20 THEN RAISE EXCEPTION 'INVALID_CUSTOMER'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_mobile,0));
 IF EXISTS(SELECT 1 FROM public.customers WHERE primary_mobile_normalized=_mobile AND (_id IS NULL OR id<>_id)) AND NOT coalesce((_payload->>'allow_duplicate')::boolean,false) THEN RAISE EXCEPTION 'DUPLICATE_MOBILE'; END IF;
 IF _id IS NULL THEN
 INSERT INTO public.customers(full_name,primary_mobile,alternate_mobile,email,city,created_by) VALUES(trim(_payload->>'full_name'),trim(_payload->>'primary_mobile'),nullif(trim(_payload->>'alternate_mobile'),''),nullif(trim(_payload->>'email'),''),nullif(trim(_payload->>'city'),''),auth.uid()) RETURNING id INTO _id;
 ELSE
 UPDATE public.customers SET full_name=trim(_payload->>'full_name'),primary_mobile=trim(_payload->>'primary_mobile'),alternate_mobile=nullif(trim(_payload->>'alternate_mobile'),''),email=nullif(trim(_payload->>'email'),''),city=nullif(trim(_payload->>'city'),'') WHERE id=_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 END IF;
 RETURN _id;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_save_customer(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wifs_save_customer(jsonb) TO authenticated;
CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _customer uuid := nullif(_payload->>'customer_id','')::uuid; _lead uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF _customer IS NULL THEN
 IF _payload->'customer' IS NULL THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
 _customer := public.wifs_save_customer(_payload->'customer');
 END IF;
 INSERT INTO public.leads(customer_id,product_interest,status,owner_id,lead_source,next_follow_up,notes,created_by) VALUES(_customer,_payload->>'product_interest',coalesce(_payload->>'status','NEW'),(_payload->>'owner_id')::uuid,nullif(_payload->>'lead_source',''),nullif(_payload->>'next_follow_up','')::date,nullif(_payload->>'notes',''),auth.uid()) RETURNING id INTO _lead;
 RETURN _lead;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_create_lead(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wifs_create_lead(jsonb) TO authenticated;
CREATE POLICY customers_require_view ON public.customers AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'business_activity','view')) WITH CHECK (public.has_permission(auth.uid(),'business_activity','view'));
CREATE POLICY leads_require_view ON public.leads AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'business_activity','view')) WITH CHECK (public.has_permission(auth.uid(),'business_activity','view'));
CREATE POLICY lead_activities_require_view ON public.lead_activities AS RESTRICTIVE FOR ALL TO authenticated USING (public.has_permission(auth.uid(),'business_activity','view')) WITH CHECK (public.has_permission(auth.uid(),'business_activity','view'));