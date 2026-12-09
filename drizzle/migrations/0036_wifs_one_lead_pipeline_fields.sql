CREATE TABLE public.lead_sources (
  code text PRIMARY KEY,
  label text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.lead_sources TO authenticated;
GRANT ALL ON public.lead_sources TO service_role;
ALTER TABLE public.lead_sources ENABLE ROW LEVEL SECURITY;
CREATE POLICY lead_sources_read ON public.lead_sources FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'leads', 'view'));
CREATE POLICY lead_sources_admin_manage ON public.lead_sources FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
INSERT INTO public.lead_sources(code, label, sort_order) VALUES
  ('WEBSITE','Website',10),('WHATSAPP','WhatsApp',20),('FACEBOOK','Facebook',30),('INSTAGRAM','Instagram',40),
  ('GOOGLE_ADS','Google Ads',50),('TELEPHONE','Telephone',60),('WALK_IN','Walk-in',70),
  ('AGENT_REFERENCE','Agent Reference',80),('ADO_REFERENCE','ADO Reference',90),
  ('EMPLOYEE_REFERENCE','Employee Reference',100),('EXISTING_CUSTOMER_REFERENCE','Existing Customer Reference',110),
  ('COMPANY_REFERENCE','Company Reference',120),('OTHER','Other',990);
CREATE TABLE public.lead_lost_reasons (
  code text PRIMARY KEY,
  label text NOT NULL UNIQUE,
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.lead_lost_reasons TO authenticated;
GRANT ALL ON public.lead_lost_reasons TO service_role;
ALTER TABLE public.lead_lost_reasons ENABLE ROW LEVEL SECURITY;
CREATE POLICY lead_lost_reasons_read ON public.lead_lost_reasons FOR SELECT TO authenticated
  USING (public.has_permission(auth.uid(), 'leads', 'view'));
CREATE POLICY lead_lost_reasons_admin_manage ON public.lead_lost_reasons FOR ALL TO authenticated
  USING (public.is_admin(auth.uid())) WITH CHECK (public.is_admin(auth.uid()));
INSERT INTO public.lead_lost_reasons(code, label, sort_order) VALUES
  ('NOT_INTERESTED','Not interested',10),('TOO_EXPENSIVE','Too expensive',20),
  ('ALREADY_INSURED','Already insured',30),('NOT_REACHABLE','Not reachable',40),
  ('WENT_TO_COMPETITOR','Went to competitor',50),('OTHER','Other',990);
ALTER TABLE public.leads
  ADD COLUMN expected_amount numeric(14,2),
  ADD COLUMN requirement text,
  ADD COLUMN lost_reason text,
  ADD COLUMN lost_reason_note text,
  ADD COLUMN converted_amount numeric(14,2),
  ADD COLUMN converted_date date;
ALTER TABLE public.leads ADD CONSTRAINT leads_expected_amount_nonnegative CHECK (expected_amount IS NULL OR expected_amount >= 0);
ALTER TABLE public.leads ADD CONSTRAINT leads_converted_amount_positive CHECK (converted_amount IS NULL OR converted_amount > 0);
ALTER TABLE public.leads ADD CONSTRAINT leads_requirement_length CHECK (requirement IS NULL OR char_length(requirement) <= 1000);
ALTER TABLE public.leads ADD CONSTRAINT leads_lost_reason_note_length CHECK (lost_reason_note IS NULL OR char_length(lost_reason_note) <= 5000);
UPDATE public.leads l SET lead_source = s.code
FROM public.lead_sources s
WHERE l.lead_source IS NOT NULL
  AND (upper(btrim(l.lead_source)) = s.code OR lower(btrim(l.lead_source)) = lower(s.label));
UPDATE public.leads l
SET notes = concat_ws(E'\n', nullif(l.notes, ''), 'Original lead source: ' || btrim(l.lead_source)),
    lead_source = 'OTHER'
WHERE l.lead_source IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM public.lead_sources s WHERE s.code = l.lead_source);
ALTER TABLE public.leads ADD CONSTRAINT leads_source_fk FOREIGN KEY (lead_source) REFERENCES public.lead_sources(code);
ALTER TABLE public.leads ADD CONSTRAINT leads_lost_reason_fk FOREIGN KEY (lost_reason) REFERENCES public.lead_lost_reasons(code);
ALTER TABLE public.leads DROP CONSTRAINT leads_status_check;
UPDATE public.leads SET status = 'FOLLOW_UP' WHERE status = 'IN_PROGRESS';
ALTER TABLE public.leads ADD CONSTRAINT leads_status_check CHECK (status = ANY (ARRAY[
  'NEW','CONTACTED','REQUIREMENT_IDENTIFIED','QUOTATION_SHARED','FOLLOW_UP','NEGOTIATION','CONVERTED','LOST'
]::text[]));
COMMENT ON COLUMN public.leads.product_interest IS 'DEPRECATED: derived automatically from category_id; retained for compatibility.';