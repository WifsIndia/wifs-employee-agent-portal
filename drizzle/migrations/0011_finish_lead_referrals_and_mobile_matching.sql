ALTER TABLE public.leads ADD COLUMN referral_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL;
CREATE INDEX leads_referral_id_idx ON public.leads(referral_id) WHERE referral_id IS NOT NULL;
CREATE OR REPLACE FUNCTION public.guard_lead_assignment() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _owner_changed boolean; _referral_changed boolean;
BEGIN
 IF TG_OP='INSERT' THEN _owner_changed:=true; _referral_changed:=true;
 ELSE _owner_changed:=NEW.owner_id IS DISTINCT FROM OLD.owner_id; _referral_changed:=NEW.referral_id IS DISTINCT FROM OLD.referral_id; END IF;
 IF auth.uid() IS NOT NULL THEN
 IF _owner_changed AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.owner_id AND p.status='active' AND p.deleted_at IS NULL AND (p.id=auth.uid() OR (public.can_view_employee(auth.uid(),p.id) AND public.in_company_scope(auth.uid(),p.id)))) THEN RAISE EXCEPTION 'INVALID_LEAD_OWNER'; END IF;
 IF _referral_changed AND NEW.referral_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles p WHERE p.id=NEW.referral_id AND p.deleted_at IS NULL AND (p.id=auth.uid() OR (public.can_view_employee(auth.uid(),p.id) AND public.in_company_scope(auth.uid(),p.id)))) THEN RAISE EXCEPTION 'INVALID_LEAD_REFERRAL'; END IF;
 END IF;
 RETURN NEW;
END; $$;
REVOKE ALL ON FUNCTION public.guard_lead_assignment() FROM PUBLIC,anon;
CREATE TRIGGER leads_guard_assignment BEFORE INSERT OR UPDATE ON public.leads FOR EACH ROW EXECUTE FUNCTION public.guard_lead_assignment();
CREATE OR REPLACE FUNCTION public.wifs_save_customer(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _id uuid:=nullif(_payload->>'id','')::uuid; _mobile text:=regexp_replace(coalesce(_payload->>'primary_mobile',''),'[^0-9]','','g'); _alternate text:=regexp_replace(coalesce(_payload->>'alternate_mobile',''),'[^0-9]','','g'); _action text; _number text;
BEGIN
 _action:=CASE WHEN _id IS NULL THEN 'create' ELSE 'edit' END;
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity',_action) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF length(trim(coalesce(_payload->>'full_name','')))=0 OR length(_mobile) NOT BETWEEN 6 AND 20 OR (_alternate<>'' AND length(_alternate) NOT BETWEEN 6 AND 20) THEN RAISE EXCEPTION 'INVALID_CUSTOMER'; END IF;
 FOR _number IN SELECT DISTINCT n FROM unnest(ARRAY[_mobile,_alternate]) n WHERE n<>'' ORDER BY n LOOP PERFORM pg_advisory_xact_lock(hashtextextended(_number,0)); END LOOP;
 IF EXISTS(SELECT 1 FROM public.customers c WHERE (_id IS NULL OR c.id<>_id) AND (c.primary_mobile_normalized IN (_mobile,nullif(_alternate,'')) OR nullif(regexp_replace(coalesce(c.alternate_mobile,''),'[^0-9]','','g'),'') IN (_mobile,nullif(_alternate,'')))) AND NOT coalesce((_payload->>'allow_duplicate')::boolean,false) THEN RAISE EXCEPTION 'DUPLICATE_MOBILE'; END IF;
 IF _id IS NULL THEN INSERT INTO public.customers(full_name,primary_mobile,alternate_mobile,email,city,created_by) VALUES(trim(_payload->>'full_name'),trim(_payload->>'primary_mobile'),nullif(trim(_payload->>'alternate_mobile'),''),nullif(trim(_payload->>'email'),''),nullif(trim(_payload->>'city'),''),auth.uid()) RETURNING id INTO _id;
 ELSE UPDATE public.customers SET full_name=trim(_payload->>'full_name'),primary_mobile=trim(_payload->>'primary_mobile'),alternate_mobile=nullif(trim(_payload->>'alternate_mobile'),''),email=nullif(trim(_payload->>'email'),''),city=nullif(trim(_payload->>'city'),'') WHERE id=_id; IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF; END IF;
 RETURN _id;
END; $$;
CREATE OR REPLACE FUNCTION public.wifs_create_lead(_payload jsonb) RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE _customer uuid:=nullif(_payload->>'customer_id','')::uuid; _lead uuid;
BEGIN
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity','create') THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF _customer IS NOT NULL AND _payload->'customer' IS NOT NULL AND _payload->'customer'<>'null'::jsonb THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 IF _customer IS NULL THEN IF _payload->'customer' IS NULL OR _payload->'customer'='null'::jsonb THEN RAISE EXCEPTION 'CUSTOMER_REQUIRED'; END IF;
 IF nullif(_payload->'customer'->>'id','') IS NOT NULL THEN RAISE EXCEPTION 'CHOOSE_ONE_CUSTOMER'; END IF;
 _customer:=public.wifs_save_customer(_payload->'customer'); END IF;
 INSERT INTO public.leads(customer_id,product_interest,status,owner_id,referral_id,lead_source,next_follow_up,notes,created_by) VALUES(_customer,_payload->>'product_interest',coalesce(_payload->>'status','NEW'),(_payload->>'owner_id')::uuid,nullif(_payload->>'referral_id','')::uuid,nullif(_payload->>'lead_source',''),nullif(_payload->>'next_follow_up','')::date,nullif(_payload->>'notes',''),auth.uid()) RETURNING id INTO _lead;
 RETURN _lead;
END; $$;
REVOKE ALL ON FUNCTION public.wifs_save_customer(jsonb),public.wifs_create_lead(jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.wifs_save_customer(jsonb),public.wifs_create_lead(jsonb) TO authenticated;