-- Containment only. Safe for partial installs after 01. Preserve V1 and every receipt.
begin;
set local lock_timeout='5s';
do $$
begin
 if to_regprocedure('public.ops_proposal_delivery(text,jsonb)') is not null then
   revoke execute on function public.ops_proposal_delivery(text,jsonb) from oaktown_task_agent;
   update ops_managed.delivery_grants set expires=clock_timestamp();
 end if;
 if to_regprocedure('public.ops_workday(text,jsonb)') is not null then
   revoke execute on function public.ops_workday(text,jsonb) from authenticated;
   update ops_managed.reviewers set expires=clock_timestamp();
 end if;
 if to_regnamespace('ops_finance') is not null then
   update ops_finance.gate set enabled=false;
   if to_regclass('ops_finance.opening_ticket') is not null then
     update ops_finance.gate set reviews=false;
     delete from ops_finance.opening_ticket;
     update ops_finance.permissions set can_initialize=false;
     revoke execute on all functions in schema ops_finance from ops_register,ops_export,ops_reviewer,ops_lookup,ops_opening;
     revoke usage on schema ops_finance from ops_register,ops_export,ops_reviewer,ops_lookup,ops_opening;
   end if;
 end if;
 if to_regnamespace('ops_knowledge_private') is not null then
   revoke execute on function public.ops_knowledge_read(text),ops_knowledge_private.read_approved(text) from authenticated;
 end if;
end$$;
revoke execute on function public.ops_managed_status(),public.ops_managed_snapshot(),public.ops_managed_stamp() from authenticated;
revoke execute on all functions in schema ops_managed from authenticated;
revoke usage on schema ops_managed from authenticated;
commit;
