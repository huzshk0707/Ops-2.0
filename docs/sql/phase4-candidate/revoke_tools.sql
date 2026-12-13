begin;
revoke execute on function public.ops_tool_review(text,uuid,jsonb,boolean),public.ops_renewal_history(uuid,uuid) from public,anon,authenticated;
-- Keep underlying writes revoked. Retain every receipt, event and business row.
commit;
