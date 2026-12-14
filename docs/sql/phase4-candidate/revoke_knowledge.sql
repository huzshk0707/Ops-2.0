-- Disable retrieval, retain all approved/revoked records and review history.
begin;
revoke execute on function public.ops_knowledge_read(text) from public,anon,authenticated;
revoke execute on function ops_knowledge_private.read_approved(text) from public,anon,authenticated;
commit;
