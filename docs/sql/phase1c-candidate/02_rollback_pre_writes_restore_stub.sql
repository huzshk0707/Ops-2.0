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
drop trigger if exists ops_plan_approval_guard on public.ops_events;
drop trigger if exists ops_stamp_event_attribution on public.ops_events;
drop trigger if exists ops_task_guard_parent on public.ops_tasks;

-- 2. Drop Phase 1C write RPCs and helper functions (explicit RESTRICT, never CASCADE)
drop function if exists public.ops_task_update_v1(uuid, timestamptz, jsonb) restrict;
drop function if exists public.ops_task_set_archived(uuid, timestamptz, boolean) restrict;
drop function if exists public.ops_task_intake(text, uuid, jsonb) restrict;
drop function if exists public.ops_morning_plan(text, jsonb) restrict;
drop function if exists public.ops_stamp_event_attribution() restrict;
drop function if exists public.ops_task_guard_parent() restrict;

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

-- 4. Restore prior Phase 1B STABLE read-only public.ops_morning_plan(head) stub
create or replace function public.ops_morning_plan(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  work_day date;
  latest_event record;
begin
  if actor is null or not exists (
    select 1
    from public.staff_memberships m
    where m.user_id = actor
      and m.is_active = true
  ) then
    raise exception 'Active staff access required' using errcode = '42501';
  end if;

  if action is distinct from 'head' then
    raise exception 'Staging read-only foundation supports action=head only' using errcode = '42501';
  end if;

  if payload is null
     or jsonb_typeof(payload) is distinct from 'object'
     or coalesce(payload ->> 'work_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Valid plan date required' using errcode = '22023';
  end if;

  work_day := (payload ->> 'work_date')::date;

  select e.id, e.entity_type, e.entity_id, e.event_type, e.actor_id, e.occurred_at, e.summary, e.event_metadata
    into latest_event
  from public.ops_events e
  where e.event_type = 'morning_plan_approved_v1'
    and e.event_metadata ->> 'work_date' = to_char(work_day, 'YYYY-MM-DD')
  order by e.occurred_at desc, e.id desc
  limit 1;

  return jsonb_build_object(
    'schema_version', 'oaktown.daily-plan-head.v1',
    'work_date', to_char(work_day, 'YYYY-MM-DD'),
    'approval_id', case when found then latest_event.id else null end,
    'event', case when found then to_jsonb(latest_event) else null end
  );
end;
$$;

revoke all on function public.ops_morning_plan(text, jsonb) from public, anon;
grant execute on function public.ops_morning_plan(text, jsonb) to authenticated;

-- Keep public.ops_tasks and public.ops_events SELECT-only with active-staff RLS;
-- additive nullable columns remain intact (non-breaking).
commit;
