CREATE OR REPLACE FUNCTION public.wifs_lead_business_rules()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $function$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.status <> 'NEW' THEN
    RAISE EXCEPTION 'NEW_LEAD_STAGE_REQUIRED';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status AND coalesce(current_setting('wifs.lead_event', true), '') <> 'FOLLOW_UP' THEN
    RAISE EXCEPTION 'STAGE_FOLLOW_UP_REQUIRED';
  END IF;
  IF NEW.lead_source IS NOT NULL AND (TG_OP = 'INSERT' OR NEW.lead_source IS DISTINCT FROM OLD.lead_source) THEN
    IF NOT EXISTS (SELECT 1 FROM public.lead_sources s WHERE s.code = NEW.lead_source AND s.active) THEN
      RAISE EXCEPTION 'INVALID_LEAD_SOURCE';
    END IF;
  END IF;
  IF NEW.status = 'CONVERTED' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'CONVERTED') THEN
    IF NEW.partner_company_id IS NULL OR NEW.category_id IS NULL OR NEW.converted_amount IS NULL OR NEW.converted_amount <= 0 OR NEW.converted_date IS NULL THEN
      RAISE EXCEPTION 'CONVERSION_DETAILS_REQUIRED';
    END IF;
  END IF;
  IF NEW.status = 'LOST' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'LOST') THEN
    IF NEW.lost_reason IS NULL THEN RAISE EXCEPTION 'LOST_REASON_REQUIRED'; END IF;
    IF NOT EXISTS (SELECT 1 FROM public.lead_lost_reasons r WHERE r.code = NEW.lost_reason AND r.active) THEN
      RAISE EXCEPTION 'INVALID_LOST_REASON';
    END IF;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'CONVERTED' THEN
    NEW.converted_amount := OLD.converted_amount; NEW.converted_date := OLD.converted_date;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.status = 'LOST' THEN
    NEW.lost_reason := OLD.lost_reason; NEW.lost_reason_note := OLD.lost_reason_note;
  END IF;
  IF NEW.status <> 'CONVERTED' THEN NEW.converted_amount := NULL; NEW.converted_date := NULL; END IF;
  IF NEW.status <> 'LOST' THEN NEW.lost_reason := NULL; NEW.lost_reason_note := NULL; END IF;
  RETURN NEW;
END;
$function$;
CREATE TRIGGER leads_business_rules BEFORE INSERT OR UPDATE ON public.leads
FOR EACH ROW EXECUTE FUNCTION public.wifs_lead_business_rules();