DO $$
DECLARE d text;
BEGIN
  SELECT pg_get_functiondef('public.admin_save_attendance(jsonb)'::regprocedure) INTO d;
  IF position('gross_salary=coalesce((b->>''gross_salary'')::numeric,0)' IN d)=0 THEN RAISE EXCEPTION 'Unexpected correction payroll calculation'; END IF;
  EXECUTE replace(d,'gross_salary=coalesce((b->>''gross_salary'')::numeric,0)','gross_salary=coalesce((b->>''prorated_base'')::numeric,0)');
END $$;