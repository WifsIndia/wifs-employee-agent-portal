CREATE OR REPLACE FUNCTION public.validate_meeting()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public'
AS $function$
BEGIN
  IF length(trim(NEW.title)) = 0 OR length(NEW.title) > 200 THEN
    RAISE EXCEPTION 'Meeting title is required and must be at most 200 characters.';
  END IF;
  IF NEW.description IS NOT NULL AND length(NEW.description) > 5000 THEN
    RAISE EXCEPTION 'Meeting description must be at most 5000 characters.';
  END IF;
  IF NEW.meeting_type = 'offline' THEN
    NEW.meeting_location := NULLIF(trim(coalesce(NEW.meeting_location, '')), '');
    IF NEW.meeting_location IS NULL OR length(NEW.meeting_location) > 500 THEN
      RAISE EXCEPTION 'Meeting location is required for offline meetings (at most 500 characters).';
    END IF;
    NEW.meeting_link := '';
  ELSE
    IF NEW.meeting_link !~ '^https?://[^[:space:]]+$' OR length(NEW.meeting_link) > 2048 THEN
      RAISE EXCEPTION 'Meeting link must be a valid http or https URL.';
    END IF;
    NEW.meeting_location := NULL;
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
$function$;