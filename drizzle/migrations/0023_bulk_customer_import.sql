create or replace function public.wifs_import_customers(_rows jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = public
as $$
declare r jsonb; ids jsonb := '[]'::jsonb; nid uuid;
begin
  if not public.is_admin(auth.uid()) then raise exception 'NOT_ALLOWED'; end if;
  if jsonb_typeof(_rows) <> 'array' or jsonb_array_length(_rows) > 1000 then raise exception 'INVALID_IMPORT'; end if;
  for r in select * from jsonb_array_elements(_rows) loop
    nid := public.wifs_save_customer(r - 'id' || jsonb_build_object('allow_duplicate', false));
    ids := ids || to_jsonb(nid);
  end loop;
  return ids;
end $$;
revoke execute on function public.wifs_import_customers(jsonb) from public, anon;
grant execute on function public.wifs_import_customers(jsonb) to authenticated;