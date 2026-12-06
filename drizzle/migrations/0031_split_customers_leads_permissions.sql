ALTER TABLE public.role_permissions DROP CONSTRAINT role_permissions_module_check;
ALTER TABLE public.role_permissions ADD CONSTRAINT role_permissions_module_check CHECK (module = ANY (ARRAY['dashboard','staff','attendance','leave','payroll','locations','reports','settings','roles','employees','tasks','work_logs','documents','announcements','notifications','companies','business_activity','customers','leads','audit_logs','useful_links','tutorials','meetings']::text[]));

INSERT INTO public.role_permissions(role_id, module, can_view, can_create, can_edit, can_delete, can_approve)
SELECT role_id, m.module, can_view, can_create, can_edit, can_delete, CASE WHEN m.module = 'leads' THEN can_approve ELSE false END
FROM public.role_permissions rp CROSS JOIN (VALUES ('customers'), ('leads')) m(module)
WHERE rp.module = 'business_activity'
ON CONFLICT DO NOTHING;

DO $$
DECLARE f record; def text; target text;
BEGIN
  FOR f IN SELECT p.oid, p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname = 'public' AND p.prokind = 'f' AND p.prosrc LIKE '%business_activity%' LOOP
    target := CASE WHEN f.proname IN ('can_access_customer', 'wifs_save_customer') THEN 'customers' ELSE 'leads' END;
    def := replace(pg_get_functiondef(f.oid), '''business_activity''', '''' || target || '''');
    EXECUTE def;
  END LOOP;
END $$;

DO $$
DECLARE p record; target text; q text; c text; stmt text;
BEGIN
  FOR p IN SELECT * FROM pg_policies WHERE schemaname = 'public'
           AND (coalesce(qual,'') LIKE '%business_activity%' OR coalesce(with_check,'') LIKE '%business_activity%') LOOP
    target := CASE WHEN p.tablename = 'customers' THEN 'customers' ELSE 'leads' END;
    q := replace(p.qual, '''business_activity''', '''' || target || '''');
    c := replace(p.with_check, '''business_activity''', '''' || target || '''');
    stmt := format('ALTER POLICY %I ON public.%I', p.policyname, p.tablename);
    IF q IS NOT NULL THEN stmt := stmt || ' USING (' || q || ')'; END IF;
    IF c IS NOT NULL THEN stmt := stmt || ' WITH CHECK (' || c || ')'; END IF;
    EXECUTE stmt;
  END LOOP;
END $$;

COMMENT ON TABLE public.role_permissions IS 'Module "business_activity" is DEPRECATED: replaced by separate "customers" and "leads" modules.';