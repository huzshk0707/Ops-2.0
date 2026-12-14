-- Disable the candidate without dropping a single revision or touching V1.
begin;
update ops_finance.gate set enabled=false;
revoke all on schema ops_finance from public,anon,authenticated,oaktown_task_agent;
revoke all on all functions in schema ops_finance from public,anon,authenticated,oaktown_task_agent;
revoke all on all tables in schema ops_finance from public,anon,authenticated,oaktown_task_agent;
commit;
