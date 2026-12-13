-- ============================================================================
-- EXECUTABLE POST-WRITE EMERGENCY REVOCATION / DISABLE PLAN
--
-- PURPOSE:
--   - Safely disables ALL Phase 1C write RPCs AFTER writes have occurred
--     without dropping or mutating ANY receipts, tasks, or ops_events history.
--   - Preserves active Viewer/Editor/Admin SELECT reads and read-only
--     public.ops_morning_plan('head', ...) lookups.
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- 1. Revoke all write RPC execute grants from client roles
revoke all on function public.ops_task_update_v1(uuid, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function public.ops_task_set_archived(uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.ops_task_intake(text, uuid, jsonb) from public, anon, authenticated;

revoke all on function ops_task_private.update_v1(uuid, timestamptz, jsonb) from public, anon, authenticated;
revoke all on function ops_task_private.set_archived(uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function ops_intake_private.run(text, uuid, jsonb) from public, anon, authenticated;
revoke all on function ops_plan_private.morning_plan(text, jsonb) from public, anon, authenticated;

-- 2. Re-confirm direct table writes remain revoked (SELECT-only for authenticated)
revoke insert, update, delete, truncate on public.ops_tasks from public, anon, authenticated;
revoke insert, update, delete, truncate on public.ops_events from public, anon, authenticated;

-- 3. Replace public.ops_morning_plan with read-only head wrapper that refuses
--    all write/review actions while still serving verified head lookups.
create or replace function ops_plan_private.morning_plan_readonly_head(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  ctx jsonb := ops_plan_private.plan_context();
  day date;
  prior uuid;
  p ops_plan_private.plan_requests%rowtype;
begin
  if action is distinct from 'head' then
    raise exception 'Phase 1C write operations have been revoked; read-only head lookups remain available'
      using errcode = '42501';
  end if;

  if payload is null
     or jsonb_typeof(payload) is distinct from 'object'
     or exists (select 1 from jsonb_object_keys(payload) x where x <> 'work_date')
     or coalesce(payload ->> 'work_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Valid plan date required' using errcode = '22023';
  end if;

  day := (payload ->> 'work_date')::date;
  prior := ops_plan_private.plan_latest(day);
  select * into p
  from ops_plan_private.plan_requests
  where event_id = prior
    and receipt is not null;

  return jsonb_build_object(
    'schema_version', 'oaktown.daily-plan-head.v1',
    'work_date', day,
    'approval_id', prior,
    'event', case when prior is null then null else ops_plan_private.plan_event(p) end
  );
end;
$$;

revoke all on function ops_plan_private.morning_plan_readonly_head(text, jsonb) from public, anon, authenticated;
grant execute on function ops_plan_private.morning_plan_readonly_head(text, jsonb) to authenticated;

create or replace function public.ops_morning_plan(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select ops_plan_private.morning_plan_readonly_head(action, payload);
$$;

revoke all on function public.ops_morning_plan(text, jsonb) from public, anon;
grant execute on function public.ops_morning_plan(text, jsonb) to authenticated;

-- All rows in public.ops_tasks, public.ops_events, ops_intake_private.*,
-- and ops_plan_private.plan_requests remain 100% preserved.
commit;
