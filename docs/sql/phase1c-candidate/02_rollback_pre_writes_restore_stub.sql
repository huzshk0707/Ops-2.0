-- ============================================================================
-- EXECUTABLE PRE-WRITE ROLLBACK PLAN (RESTORES PRIOR READ-ONLY STUB)
--
-- SAFETY INVARIANT:
--   - Refuses to drop any private tables/schemas if ANY intake sessions,
--     items, receipts, SOD plan requests, or Phase 1C audit events exist!
--   - NEVER performs blind DROP SCHEMA ... CASCADE over operational or test
--     history. If writes have already occurred, use:
--       03_revoke_post_writes_preserve_history.sql
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '30s';

-- Hold through COMMIT so an in-flight write cannot land after the guard.
lock table public.ops_tasks, public.ops_events, ops_intake_private.sessions,
  ops_intake_private.items, ops_intake_private.receipts, ops_plan_private.plan_requests
  in access exclusive mode;

-- Guard: refuse destructive object removal if any Phase 1C records exist
do $pre_write_guard$
declare
  intake_count bigint := 0;
  plan_count bigint := 0;
  event_count bigint := 0;
begin
  if to_regclass('ops_intake_private.sessions') is not null then
    select count(*) into intake_count from ops_intake_private.sessions;
  end if;
  intake_count := intake_count + (select count(*) from ops_intake_private.items);
  if to_regclass('ops_intake_private.receipts') is not null then
    intake_count := intake_count + (select count(*) from ops_intake_private.receipts);
  end if;
  if to_regclass('ops_plan_private.plan_requests') is not null then
    select count(*) into plan_count from ops_plan_private.plan_requests;
  end if;
  select count(*) into event_count
  from public.ops_events
  where event_type in (
    'task_updated_from_today',
    'task_archived',
    'task_restored',
    'task_intake_reviewed',
    'task_work_recorded',
    'morning_plan_approved_v1'
  );

  if intake_count > 0 or plan_count > 0 or event_count > 0 then
    raise exception
      'Refusing pre-write rollback: % intake rows, % plan requests, % Phase 1C audit events exist. Use 03_revoke_post_writes_preserve_history.sql instead.',
      intake_count, plan_count, event_count
      using errcode = '55000';
  end if;
end;
$pre_write_guard$;

-- 1. Drop Phase 1C triggers
drop trigger ops_tasks_touch_updated_at on public.ops_tasks;
drop function public.ops_touch_updated_at() restrict;
drop trigger if exists ops_plan_approval_guard on public.ops_events;
drop trigger if exists ops_stamp_event_attribution on public.ops_events;
drop trigger if exists ops_task_guard_parent on public.ops_tasks;

-- 2. Drop Phase 1C write RPCs and helper functions (explicit RESTRICT, never CASCADE)
drop function if exists public.ops_task_update_v1(uuid, timestamptz, jsonb) restrict;
drop function if exists public.ops_task_set_archived(uuid, timestamptz, boolean) restrict;
drop function if exists public.ops_task_intake(text, uuid, jsonb) restrict;

drop function if exists public.ops_stamp_event_attribution() restrict;
drop function if exists public.ops_task_guard_parent() restrict;

-- Restore the invoker before removing its statically bound dependency. Restore prior Phase 1B STABLE read-only public.ops_morning_plan(head) stub
create or replace function public.ops_morning_plan(action text, payload jsonb default '{}'::jsonb)
returns jsonb language plpgsql stable security invoker set search_path = ''
as $$
declare day date;
begin
  if not exists(select 1 from public.staff_memberships where user_id=(select auth.uid()) and is_active) then
    raise exception 'Active staging staff required' using errcode='42501';
  end if;
  if action is distinct from 'head' then
    raise exception 'Staging is read-only: only head supported' using errcode='42501';
  end if;
  if jsonb_typeof(payload) is distinct from 'object'
     or coalesce(payload->>'work_date','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or exists(select 1 from jsonb_object_keys(payload) x where x<>'work_date') then
    raise exception 'Valid plan date required' using errcode='22023';
  end if;
  day:=(payload->>'work_date')::date;
  return jsonb_build_object('schema_version','oaktown.daily-plan-head.v1','work_date',day,'approval_id',null,'event',null);
end
$$;

revoke all on function public.ops_morning_plan(text, jsonb) from public, anon;
grant execute on function public.ops_morning_plan(text, jsonb) to authenticated;

-- 3. Drop empty private objects explicitly in dependency order (RESTRICT only)
drop function if exists ops_task_private.update_v1(uuid, timestamptz, jsonb) restrict;
drop function if exists ops_task_private.set_archived(uuid, timestamptz, boolean) restrict;
drop schema if exists ops_task_private restrict;

drop function if exists ops_intake_private.run(text, uuid, jsonb) restrict;
drop function if exists ops_intake_private.check_fields(jsonb) restrict;
drop function if exists ops_intake_private.assert(boolean, text) restrict;
drop table if exists ops_intake_private.receipts restrict;
drop table if exists ops_intake_private.items restrict;
drop table if exists ops_intake_private.sessions restrict;
drop schema if exists ops_intake_private restrict;

drop function if exists ops_plan_private.morning_plan(text, jsonb) restrict;
drop function if exists ops_plan_private.guard_plan_approval() restrict;
drop function if exists ops_plan_private.plan_event(ops_plan_private.plan_requests) restrict;
drop function if exists ops_plan_private.plan_latest(date) restrict;
drop function if exists ops_plan_private.plan_validate(jsonb, boolean) restrict;
drop function if exists ops_plan_private.plan_context() restrict;
drop function if exists ops_plan_private.plan_hash(jsonb) restrict;
drop table if exists ops_plan_private.plan_requests restrict;
drop schema if exists ops_plan_private restrict;

commit;
