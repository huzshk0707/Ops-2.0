-- Emergency disable. Retain data, versions, audit history and Phase 1C.
begin;
revoke execute on function public.ops_directory_snapshot(),public.save_property(uuid,timestamptz,jsonb) from public,anon,authenticated;
commit;
