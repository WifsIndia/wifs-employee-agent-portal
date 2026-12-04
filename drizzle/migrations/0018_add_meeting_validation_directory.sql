CREATE OR REPLACE FUNCTION public.meeting_employee_directory()
RETURNS TABLE(id uuid, full_name text, email text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.email
  FROM public.profiles p
  WHERE p.status = 'active' AND p.deleted_at IS NULL
  ORDER BY p.full_name, p.email;
$$;

REVOKE EXECUTE ON FUNCTION public.meeting_employee_directory() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.meeting_employee_directory() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.validate_meeting()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF length(trim(NEW.title)) = 0 OR length(NEW.title) > 200 THEN
    RAISE EXCEPTION 'Meeting title is required and must be at most 200 characters.';
  END IF;
  IF NEW.description IS NOT NULL AND length(NEW.description) > 5000 THEN
    RAISE EXCEPTION 'Meeting description must be at most 5000 characters.';
  END IF;
  IF NEW.meeting_link !~ '^https?://[^[:space:]]+$' OR length(NEW.meeting_link) > 2048 THEN
    RAISE EXCEPTION 'Meeting link must be a valid http or https URL.';
  END IF;
  IF NEW.end_time <= NEW.start_time THEN
    RAISE EXCEPTION 'Meeting end time must be later than start time.';
  END IF;
  IF NEW.status = 'scheduled'
     AND (NEW.meeting_date + NEW.start_time) AT TIME ZONE 'Asia/Kolkata' <= now() THEN
    RAISE EXCEPTION 'Meetings cannot be scheduled in the past (IST).';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER meetings_validate
BEFORE INSERT OR UPDATE ON public.meetings
FOR EACH ROW EXECUTE FUNCTION public.validate_meeting();

CREATE TRIGGER meetings_set_updated_at
BEFORE UPDATE ON public.meetings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
