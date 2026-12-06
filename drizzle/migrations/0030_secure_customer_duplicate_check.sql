CREATE OR REPLACE FUNCTION public.wifs_mobile_duplicate_state(_mobile text, _alternate text, _exclude uuid)
 RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  WITH m AS (
    SELECT c.id FROM public.customers c
    WHERE (_exclude IS NULL OR c.id <> _exclude)
      AND (c.primary_mobile_normalized IN (_mobile, nullif(_alternate,''))
        OR nullif(regexp_replace(coalesce(c.alternate_mobile,''),'[^0-9]','','g'),'') IN (_mobile, nullif(_alternate,'')))
  )
  SELECT CASE
    WHEN auth.uid() IS NULL OR NOT EXISTS (SELECT 1 FROM m) THEN 'none'
    WHEN EXISTS (SELECT 1 FROM m WHERE NOT public.wifs_customer_visible(auth.uid(), m.id)) THEN 'restricted'
    ELSE 'visible' END;
$function$;
REVOKE EXECUTE ON FUNCTION public.wifs_mobile_duplicate_state(text, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.wifs_mobile_duplicate_state(text, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.wifs_save_customer(_payload jsonb)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
DECLARE _id uuid:=nullif(_payload->>'id','')::uuid; _mobile text:=regexp_replace(coalesce(_payload->>'primary_mobile',''),'[^0-9]','','g'); _alternate text:=regexp_replace(coalesce(_payload->>'alternate_mobile',''),'[^0-9]','','g'); _action text; _number text; _dup text; _changed boolean := true; _old public.customers;
BEGIN
 _action:=CASE WHEN _id IS NULL THEN 'create' ELSE 'edit' END;
 IF auth.uid() IS NULL OR NOT public.has_permission(auth.uid(),'business_activity','view') OR NOT public.has_permission(auth.uid(),'business_activity',_action) THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
 IF length(trim(coalesce(_payload->>'full_name','')))=0 OR length(_mobile) NOT BETWEEN 6 AND 20 OR (_alternate<>'' AND length(_alternate) NOT BETWEEN 6 AND 20) THEN RAISE EXCEPTION 'INVALID_CUSTOMER'; END IF;
 FOR _number IN SELECT DISTINCT n FROM unnest(ARRAY[_mobile,_alternate]) n WHERE n<>'' ORDER BY n LOOP PERFORM pg_advisory_xact_lock(hashtextextended(_number,0)); END LOOP;
 IF _id IS NOT NULL THEN
   SELECT * INTO _old FROM public.customers WHERE id=_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF;
   _changed := coalesce(_old.primary_mobile_normalized, regexp_replace(_old.primary_mobile,'[^0-9]','','g')) IS DISTINCT FROM _mobile
     OR regexp_replace(coalesce(_old.alternate_mobile,''),'[^0-9]','','g') IS DISTINCT FROM _alternate;
 END IF;
 IF _changed THEN
   _dup := public.wifs_mobile_duplicate_state(_mobile, _alternate, _id);
   IF _dup = 'restricted' THEN RAISE EXCEPTION 'DUPLICATE_MOBILE_RESTRICTED'; END IF;
   IF _dup = 'visible' AND NOT coalesce((_payload->>'allow_duplicate')::boolean,false) THEN RAISE EXCEPTION 'DUPLICATE_MOBILE'; END IF;
 END IF;
 IF _id IS NULL THEN INSERT INTO public.customers(full_name,primary_mobile,alternate_mobile,email,city,created_by) VALUES(trim(_payload->>'full_name'),trim(_payload->>'primary_mobile'),nullif(trim(_payload->>'alternate_mobile'),''),nullif(trim(_payload->>'email'),''),nullif(trim(_payload->>'city'),''),auth.uid()) RETURNING id INTO _id;
 ELSE UPDATE public.customers SET full_name=trim(_payload->>'full_name'),primary_mobile=trim(_payload->>'primary_mobile'),alternate_mobile=nullif(trim(_payload->>'alternate_mobile'),''),email=nullif(trim(_payload->>'email'),''),city=nullif(trim(_payload->>'city'),'') WHERE id=_id; IF NOT FOUND THEN RAISE EXCEPTION 'NOT_ALLOWED'; END IF; END IF;
 RETURN _id;
END; $function$;