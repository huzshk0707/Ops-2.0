-- ============================================================================
-- EXECUTABLE STAGING MIGRATION CANDIDATE (OUTSIDE AUTO-DEPLOY PATHS)
-- Phase 1C Reviewed Task Execution — Native Staff Only
--
-- STOP GATE:
--   - DO NOT EXECUTE IN PHASE 1C-A.
--   - Target ONLY Dedicated Staging (plfzlbuoqqxfckslfrev.supabase.co) in
--     Phase 1C-B AFTER inspecting 00_preflight_readonly_checks.sql output,
--     verifying the sanitized Staging Schema Manifest, and taking a backup.
--   - NEVER target Production (wjdzaexhhjsjtdgxivyw.supabase.co).
--
-- V1 Source Pin: huzshk0707/Oaktown-ops @ d1c01a334e3c0a2b2c272cedc602569ef5002522
-- Explicitly Excluded:
--   - OAuth/MCP agent channels (oaktown_task_agent, auth.oauth_consents,
--     ops_agent_private.clients, ops_agent_private.plan_consents, submit,
--     configure, capabilities, consent)
--   - Lease Page 8, Secure Vault, Brain sync
--
-- Security Architecture:
--   - public.ops_tasks and public.ops_events are SELECT-only for `authenticated`
--     (direct INSERT/UPDATE/DELETE revoked from public, anon, authenticated).
--   - All reviewed writes flow strictly through audited RPCs wrapped in
--     narrowly scoped private SECURITY DEFINER functions (set search_path = '')
--     enforcing auth.uid(), active staff_memberships admin/editor role (42501),
--     microsecond optimistic locking (40001), ops_stamp_event_attribution, and
--     ops_plan_approval_guard triggers.
-- ============================================================================

begin;

set local lock_timeout = '5s';
set local statement_timeout = '45s';

-- ----------------------------------------------------------------------------
-- PART 1: Additive Columns, Constraints, Indexes & Attribution Triggers
-- ----------------------------------------------------------------------------
alter table public.ops_tasks
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id),
  add column if not exists tenancy_id uuid,
  add column if not exists lease_id uuid,
  add column if not exists task_code text,
  add column if not exists parent_task_id uuid references public.ops_tasks(id),
  add column if not exists source_task_key text;

alter table public.ops_tasks
  alter column intake_details set default '{}'::jsonb;

create index if not exists ops_tasks_archived_at_idx
  on public.ops_tasks (archived_at)
  where archived_at is not null;

create index if not exists ops_tasks_archived_by_idx
  on public.ops_tasks (archived_by);

create unique index if not exists ops_tasks_source_task_key_uidx
  on public.ops_tasks (source_task_key)
  where source_task_key is not null;

create index if not exists ops_tasks_unit_property_idx
  on public.ops_tasks (unit_id, property_id);

create index if not exists ops_tasks_tenancy_unit_idx
  on public.ops_tasks (tenancy_id, unit_id);

create index if not exists ops_tasks_lease_unit_idx
  on public.ops_tasks (lease_id, unit_id);

create index if not exists ops_tasks_lease_tenancy_idx
  on public.ops_tasks (lease_id, tenancy_id);

-- Composite relational integrity constraints (V1 20261104220620)
do $rel_constraints$
begin
  if not exists (select 1 from pg_constraint where conname = 'ops_tasks_unit_property_fkey') then
    alter table public.ops_tasks
      add constraint ops_tasks_unit_property_fkey
      foreign key (unit_id, property_id) references public.units (id, property_id)
      on delete restrict not valid;
    alter table public.ops_tasks validate constraint ops_tasks_unit_property_fkey;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'ops_tasks_tenancy_unit_fkey') then
    alter table public.ops_tasks
      add constraint ops_tasks_tenancy_unit_fkey
      foreign key (tenancy_id, unit_id) references public.tenancies (id, unit_id)
      on delete restrict not valid;
    alter table public.ops_tasks validate constraint ops_tasks_tenancy_unit_fkey;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'ops_tasks_lease_unit_fkey') then
    alter table public.ops_tasks
      add constraint ops_tasks_lease_unit_fkey
      foreign key (lease_id, unit_id) references public.leases (id, unit_id)
      on delete restrict not valid;
    alter table public.ops_tasks validate constraint ops_tasks_lease_unit_fkey;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'ops_tasks_lease_tenancy_fkey') then
    alter table public.ops_tasks
      add constraint ops_tasks_lease_tenancy_fkey
      foreign key (lease_id, tenancy_id) references public.leases (id, tenancy_id)
      on delete restrict not valid;
    alter table public.ops_tasks validate constraint ops_tasks_lease_tenancy_fkey;
  end if;

  if not exists (select 1 from pg_constraint where conname = 'ops_tasks_linked_unit_required') then
    alter table public.ops_tasks
      add constraint ops_tasks_linked_unit_required
      check ((tenancy_id is null and lease_id is null) or unit_id is not null) not valid;
    alter table public.ops_tasks validate constraint ops_tasks_linked_unit_required;
  end if;
end;
$rel_constraints$;

-- Enforce single-level subtask hierarchy (V1 20261108050604)
create or replace function public.ops_task_guard_parent()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  parent_parent uuid;
begin
  if new.parent_task_id is null then
    return new;
  end if;
  if new.parent_task_id = new.id then
    raise exception 'Task cannot be its own parent' using errcode = '22023';
  end if;
  select t.parent_task_id into parent_parent
  from public.ops_tasks t
  where t.id = new.parent_task_id;
  if not found then
    raise exception 'Parent task not found' using errcode = '22023';
  end if;
  if parent_parent is not null then
    raise exception 'Subtasks cannot be nested more than one level deep' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function public.ops_task_guard_parent() from public, anon, authenticated;

drop trigger if exists ops_task_guard_parent on public.ops_tasks;
create trigger ops_task_guard_parent
  before insert or update of parent_task_id on public.ops_tasks
  for each row
  execute function public.ops_task_guard_parent();

-- Microsecond updated_at trigger (clock_timestamp ensures consecutive updates differ)
create or replace function public.ops_touch_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

revoke all on function public.ops_touch_updated_at() from public, anon, authenticated;

drop trigger if exists ops_tasks_touch_updated_at on public.ops_tasks;
create trigger ops_tasks_touch_updated_at
  before update on public.ops_tasks
  for each row
  execute function public.ops_touch_updated_at();

-- Event attribution trigger (V1 20261104220620)
create or replace function public.ops_stamp_event_attribution()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is not null then
    new.actor_id := actor;
    new.occurred_at := clock_timestamp();
  elsif current_user in ('anon', 'authenticated') then
    raise exception 'Authenticated staff identity required for journal entries' using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.ops_stamp_event_attribution() from public, anon, authenticated;

drop trigger if exists ops_stamp_event_attribution on public.ops_events;
create trigger ops_stamp_event_attribution
  before insert on public.ops_events
  for each row
  execute function public.ops_stamp_event_attribution();

-- Enforce SELECT-only direct table privileges for authenticated; block direct table bypass/forgery.
alter table public.ops_tasks enable row level security;
alter table public.ops_events enable row level security;

revoke all on public.ops_tasks from public, anon, authenticated;
revoke all on public.ops_events from public, anon, authenticated;

grant select on public.ops_tasks to authenticated;
grant select on public.ops_events to authenticated;

drop policy if exists ops_tasks_editor_insert on public.ops_tasks;
drop policy if exists ops_tasks_editor_update on public.ops_tasks;
drop policy if exists ops_events_editor_insert on public.ops_events;

drop policy if exists ops_tasks_active_staff_select on public.ops_tasks;
create policy ops_tasks_active_staff_select on public.ops_tasks
  for select to authenticated
  using (
    exists (
      select 1
      from public.staff_memberships m
      where m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

drop policy if exists ops_events_active_staff_select on public.ops_events;
create policy ops_events_active_staff_select on public.ops_events
  for select to authenticated
  using (
    exists (
      select 1
      from public.staff_memberships m
      where m.user_id = (select auth.uid())
        and m.is_active = true
    )
  );

-- ----------------------------------------------------------------------------
-- PART 2: Private Audited Task Write Schema (ops_task_private)
-- Adapts V1 20261104220620 ops_task_update_v1 & task_cleanup_v1 ops_task_set_archived
-- into narrowly scoped SECURITY DEFINER helpers so direct table writes stay revoked.
-- ----------------------------------------------------------------------------
create schema if not exists ops_task_private;
revoke all on schema ops_task_private from public, anon, authenticated;

create or replace function ops_task_private.update_v1(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $body$
declare
  actor uuid := auth.uid();
  old_row public.ops_tasks%rowtype;
  new_row public.ops_tasks%rowtype;
  keys text[] := array[
    'task_title','property_id','unit_id','lease_id','renewal_case_id',
    'status','priority','assigned_label','due_date','follow_up_date',
    'next_action','notes'
  ];
  k text;
  property uuid;
  unit uuid;
  lease uuid;
  renewal uuid;
  task_status text;
  task_priority text;
  assignee text;
  action_text text;
  new_notes text;
  task_name text;
  due_text text;
  follow_text text;
  due_day date;
  follow_day date;
  details jsonb;
  unit_property uuid;
  lease_unit uuid;
  renewal_unit uuid;
  renewal_property uuid;
  renewal_lease uuid;
begin
  if actor is null or not exists (
    select 1
    from public.staff_memberships m
    where m.user_id = actor
      and m.is_active = true
      and m.role in ('admin', 'editor')
  ) then
    raise exception 'Active editor access required' using errcode = '42501';
  end if;

  if p_task is null
     or p_expected_updated_at is null
     or jsonb_typeof(p_changes) is distinct from 'object' then
    raise exception 'Task, reviewed version and edit object required' using errcode = '22023';
  end if;

  for k in select jsonb_object_keys(p_changes) loop
    if not (k = any(keys)) then
      raise exception 'Unsupported field: %', k using errcode = '22023';
    end if;
  end loop;

  foreach k in array keys loop
    if not (p_changes ? k) then
      raise exception 'Missing reviewed field %', k using errcode = '22023';
    end if;
    if jsonb_typeof(p_changes -> k) not in ('string', 'null') then
      raise exception 'Expected text or null for %', k using errcode = '22023';
    end if;
  end loop;

  select * into old_row
  from public.ops_tasks t
  where t.id = p_task
  for update;

  if not found or old_row.archived_at is not null then
    raise exception 'Task missing or archived; restore before editing' using errcode = '22023';
  end if;

  if old_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'Task changed since review. Refresh to avoid overwriting another update.'
      using errcode = '40001';
  end if;

  begin
    property := nullif(p_changes ->> 'property_id', '')::uuid;
    unit := nullif(p_changes ->> 'unit_id', '')::uuid;
    lease := nullif(p_changes ->> 'lease_id', '')::uuid;
    renewal := nullif(p_changes ->> 'renewal_case_id', '')::uuid;
  exception
    when invalid_text_representation then
      raise exception 'Invalid property, unit, lease or renewal ID' using errcode = '22023';
  end;

  if unit is not null then
    select u.property_id into unit_property
    from public.units u
    where u.id = unit;
    if not found or property is distinct from unit_property then
      raise exception 'Unit does not belong to chosen property' using errcode = '22023';
    end if;
  end if;

  if property is not null and not exists (select 1 from public.properties p where p.id = property) then
    raise exception 'Selected property does not exist' using errcode = '22023';
  end if;

  if lease is not null then
    select l.unit_id into lease_unit
    from public.leases l
    where l.id = lease;
    if not found or unit is distinct from lease_unit then
      raise exception 'Lease does not belong to selected unit' using errcode = '22023';
    end if;
  end if;

  if renewal is not null then
    select r.unit_id,
           coalesce((to_jsonb(r) ->> 'property_id')::uuid, u.property_id),
           r.lease_id
      into renewal_unit, renewal_property, renewal_lease
    from public.renewal_cases r
    left join public.units u on u.id = r.unit_id
    where r.id = renewal;

    if not found
       or (renewal_unit is not null and unit is distinct from renewal_unit)
       or (renewal_property is not null and property is distinct from renewal_property)
       or (renewal_lease is not null and lease is not null and lease is distinct from renewal_lease)
       or (
         renewal_lease is not null
         and not exists (
           select 1
           from public.leases linked_lease
           where linked_lease.id = renewal_lease
             and linked_lease.unit_id = unit
         )
       ) then
      raise exception 'Renewal does not match selected property, unit or lease' using errcode = '22023';
    end if;
  end if;

  task_name := nullif(btrim(p_changes ->> 'task_title'), '');
  if task_name is null or length(task_name) > 200 then
    raise exception 'Task title required (maximum 200 characters)' using errcode = '22023';
  end if;

  task_status := nullif(btrim(p_changes ->> 'status'), '');
  task_priority := nullif(btrim(p_changes ->> 'priority'), '');
  if task_status is null
     or task_status not in ('pending','in_progress','waiting','blocked','completed','cancelled')
     or task_priority is null
     or task_priority not in ('low','normal','high','urgent') then
    raise exception 'Unsupported task status or priority' using errcode = '22023';
  end if;

  assignee := nullif(btrim(p_changes ->> 'assigned_label'), '');
  action_text := nullif(btrim(p_changes ->> 'next_action'), '');
  new_notes := nullif(btrim(p_changes ->> 'notes'), '');
  if length(coalesce(assignee, '')) > 120
     or length(coalesce(action_text, '')) > 1000
     or length(coalesce(new_notes, '')) > 2500 then
    raise exception 'Assignee, action or notes exceeds maximum length' using errcode = '22023';
  end if;

  due_text := nullif(p_changes ->> 'due_date', '');
  follow_text := nullif(p_changes ->> 'follow_up_date', '');

  if due_text is not null then
    if due_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Due date must be YYYY-MM-DD' using errcode = '22023';
    end if;
    begin
      due_day := due_text::date;
      if to_char(due_day, 'YYYY-MM-DD') <> due_text then
        raise exception 'Invalid due date' using errcode = '22023';
      end if;
    exception
      when datetime_field_overflow then
        raise exception 'Invalid due date' using errcode = '22023';
    end;
  end if;

  if follow_text is not null then
    if follow_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Follow-up date must be YYYY-MM-DD' using errcode = '22023';
    end if;
    begin
      follow_day := follow_text::date;
      if to_char(follow_day, 'YYYY-MM-DD') <> follow_text then
        raise exception 'Invalid follow-up date' using errcode = '22023';
      end if;
    exception
      when datetime_field_overflow then
        raise exception 'Invalid follow-up date' using errcode = '22023';
    end;
  end if;

  details := coalesce(old_row.intake_details, '{}'::jsonb) - 'due' - 'follow_up';
  if due_day is not null then
    details := jsonb_set(
      details,
      '{due}',
      jsonb_build_object(
        'date', due_text,
        'time', null,
        'timezone', 'America/New_York',
        'original_text', 'Set by staff in Today'
      )
    );
  end if;
  if follow_day is not null then
    details := jsonb_set(
      details,
      '{follow_up}',
      jsonb_build_object(
        'date', follow_text,
        'time', null,
        'timezone', 'America/New_York',
        'original_text', 'Set by staff in Today'
      )
    );
  end if;
  if action_text is null then
    details := details - 'next_action';
  else
    details := jsonb_set(details, '{next_action}', to_jsonb(action_text));
  end if;

  update public.ops_tasks t
  set property_id = property,
      unit_id = unit,
      lease_id = lease,
      renewal_case_id = renewal,
      tenancy_id = case
        when unit is distinct from old_row.unit_id or lease is distinct from old_row.lease_id
          then null
        else old_row.tenancy_id
      end,
      workflow_key = case
        when renewal is not null or lease is not null then 'renewal'
        when property is null then 'general'
        when old_row.workflow_key in ('general', 'renewal') then 'properties'
        else old_row.workflow_key
      end,
      task_title = task_name,
      status = task_status,
      priority = task_priority,
      assigned_label = assignee,
      assigned_user_id = case
        when assignee is distinct from old_row.assigned_label then null
        else old_row.assigned_user_id
      end,
      notes = new_notes,
      intake_details = details,
      due_at = case
        when old_row.due_at is not null
         and due_text = (old_row.due_at at time zone 'America/New_York')::date::text
          then old_row.due_at
        else null
      end,
      completed_at = case
        when task_status = 'completed' then coalesce(old_row.completed_at, clock_timestamp())
        else null
      end
  where t.id = p_task
    and t.updated_at = p_expected_updated_at
    and t.archived_at is null
  returning t.* into new_row;

  if not found then
    raise exception 'Task changed during edit. Refresh before saving' using errcode = '40001';
  end if;

  insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
  values (
    'task',
    p_task,
    'task_updated_from_today',
    actor,
    'Staff-reviewed task details updated',
    jsonb_build_object(
      'before', jsonb_build_object(
        'status', old_row.status,
        'priority', old_row.priority,
        'property_id', old_row.property_id,
        'unit_id', old_row.unit_id,
        'lease_id', old_row.lease_id,
        'renewal_case_id', old_row.renewal_case_id
      ),
      'after', jsonb_build_object(
        'status', new_row.status,
        'priority', new_row.priority,
        'property_id', new_row.property_id,
        'unit_id', new_row.unit_id,
        'lease_id', new_row.lease_id,
        'renewal_case_id', new_row.renewal_case_id
      ),
      'reviewed_version', p_expected_updated_at,
      'edit_source', 'today_dashboard'
    )
  );

  return jsonb_build_object(
    'task_id', new_row.id,
    'updated_at', new_row.updated_at,
    'status', new_row.status,
    'property_id', new_row.property_id,
    'unit_id', new_row.unit_id,
    'lease_id', new_row.lease_id,
    'renewal_case_id', new_row.renewal_case_id
  );
end;
$body$;

create or replace function ops_task_private.set_archived(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_archived boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $task_archive$
declare
  actor uuid := auth.uid();
  out_task public.ops_tasks%rowtype;
begin
  if actor is null or not exists (
    select 1
    from public.staff_memberships m
    where m.user_id = actor
      and m.is_active = true
      and m.role in ('admin', 'editor')
  ) then
    raise exception 'Active editor access required' using errcode = '42501';
  end if;

  if p_task is null or p_expected_updated_at is null or p_archived is null then
    raise exception 'Task, reviewed version and archive choice required' using errcode = '22023';
  end if;

  update public.ops_tasks t
  set archived_at = case when p_archived then clock_timestamp() else null end,
      archived_by = case when p_archived then actor else null end
  where t.id = p_task
    and t.updated_at = p_expected_updated_at
    and (t.archived_at is not null) is distinct from p_archived
  returning t.* into out_task;

  if not found then
    raise exception 'Task unavailable, already changed, or already in the requested state. Refresh and try again.'
      using errcode = '40001';
  end if;

  insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
  values (
    'task',
    p_task,
    case when p_archived then 'task_archived' else 'task_restored' end,
    actor,
    case when p_archived then 'Archived task from active inbox' else 'Restored task to active inbox' end,
    jsonb_build_object(
      'archive_state', p_archived,
      'reviewed_task_version', p_expected_updated_at
    )
  );

  return jsonb_build_object(
    'task_id', out_task.id,
    'archived_at', out_task.archived_at,
    'updated_at', out_task.updated_at
  );
end;
$task_archive$;

revoke all on all functions in schema ops_task_private from public, anon, authenticated;
grant execute on function ops_task_private.update_v1(uuid, timestamptz, jsonb) to authenticated;
grant execute on function ops_task_private.set_archived(uuid, timestamptz, boolean) to authenticated;

create or replace function public.ops_task_update_v1(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select ops_task_private.update_v1(p_task, p_expected_updated_at, p_changes);
$$;

revoke all on function public.ops_task_update_v1(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.ops_task_update_v1(uuid, timestamptz, jsonb) to authenticated;

create or replace function public.ops_task_set_archived(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_archived boolean
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select ops_task_private.set_archived(p_task, p_expected_updated_at, p_archived);
$$;

revoke all on function public.ops_task_set_archived(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.ops_task_set_archived(uuid, timestamptz, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- PART 3: ops_intake_private + public.ops_task_intake
-- Reconciles V1 task_intake_v1.sql + task_cleanup_v1.sql + 20261123030000
-- ----------------------------------------------------------------------------
create schema if not exists ops_intake_private;
revoke all on schema ops_intake_private from public, anon, authenticated;

create table if not exists ops_intake_private.sessions (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default clock_timestamp()
);

create table if not exists ops_intake_private.items (
  session_id uuid not null references ops_intake_private.sessions(id) on delete cascade,
  kind text not null check (kind in ('source', 'proposal', 'activity')),
  ref text not null,
  payload jsonb not null,
  task_id uuid,
  primary key (session_id, kind, ref)
);

create table if not exists ops_intake_private.receipts (
  session_id uuid not null references ops_intake_private.sessions(id) on delete cascade,
  batch_ref text not null,
  request jsonb not null,
  receipt jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (session_id, batch_ref)
);

alter table ops_intake_private.sessions enable row level security;
alter table ops_intake_private.items enable row level security;
alter table ops_intake_private.receipts enable row level security;

revoke all on ops_intake_private.sessions from public, anon, authenticated;
revoke all on ops_intake_private.items from public, anon, authenticated;
revoke all on ops_intake_private.receipts from public, anon, authenticated;

create or replace function ops_intake_private.assert(ok boolean, msg text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if ok is distinct from true then
    raise exception using errcode = '22023', message = msg;
  end if;
end;
$$;

create or replace function ops_intake_private.check_fields(v jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  k text;
  x jsonb;
  dt date;
begin
  perform ops_intake_private.assert(jsonb_typeof(v) = 'object', 'Task changes must be objects');
  for k, x in select * from jsonb_each(v) loop
    perform ops_intake_private.assert(
      k = any(array[
        'task_title','status','priority','assigned_label','next_action',
        'waiting_on','blocked_reason','due','follow_up','completion_summary'
      ]),
      'Unsupported task field'
    );
    if k in ('due', 'follow_up') then
      perform ops_intake_private.assert(
        jsonb_typeof(x) = 'object'
        and x ->> 'timezone' = 'America/New_York'
        and (x ->> 'date') ~ '^\d{4}-\d{2}-\d{2}$',
        'Invalid schedule'
      );
      begin
        dt := (x ->> 'date')::date;
      exception
        when datetime_field_overflow then
          raise exception 'Invalid calendar date' using errcode = '22023';
      end;
      perform ops_intake_private.assert(to_char(dt, 'YYYY-MM-DD') = x ->> 'date', 'Invalid calendar date');
      perform ops_intake_private.assert(
        x ->> 'time' is null or (x ->> 'time') ~ '^([01]\d|2[0-3]):[0-5]\d$',
        'Invalid schedule time'
      );
      perform ops_intake_private.assert(
        length(btrim(coalesce(x ->> 'original_text', ''))) between 1 and 2000,
        'Original date wording required'
      );
      perform ops_intake_private.assert(
        not exists (
          select 1 from jsonb_object_keys(x) q
          where q not in ('date', 'time', 'timezone', 'original_text')
        ),
        'Unsupported schedule field'
      );
    else
      perform ops_intake_private.assert(
        jsonb_typeof(x) = 'string'
        and length(btrim(x #>> '{}')) between 1 and (case when k = 'task_title' then 300 else 2000 end),
        'Invalid task text'
      );
      if k = 'status' then
        perform ops_intake_private.assert(
          (x #>> '{}') = any(array['pending','in_progress','waiting','blocked','completed','cancelled']),
          'Invalid status'
        );
      end if;
      if k = 'priority' then
        perform ops_intake_private.assert(
          (x #>> '{}') = any(array['low','normal','high','urgent']),
          'Invalid priority'
        );
      end if;
    end if;
  end loop;
end;
$$;

create or replace function ops_intake_private.run(
  p_action text,
  p_session uuid,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_variable
declare
  actor uuid := auth.uid();
  sid uuid;
  export jsonb;
  p jsonb;
  a jsonb;
  s jsonb;
  prior jsonb;
  ctx jsonb;
  fields jsonb;
  details jsonb;
  task public.ops_tasks%rowtype;
  taskid uuid;
  propertyid uuid;
  unitid uuid;
  tenancyid uuid;
  caseid uuid;
  targets jsonb := '{}';
  checked jsonb := '{}';
  result jsonb := '[]';
  activity_result jsonb := '[]';
  ref text;
  op text;
  key text;
  source_ref text;
  wf text;
  mins numeric;
  work_day date;
  stamp timestamptz := clock_timestamp();
  receipt jsonb;
  existing_request jsonb;
begin
  -- Intentional uniform hardening vs V1 22023: raise 42501 on unauthorized / Viewer role
  if actor is null or not exists (
    select 1
    from public.staff_memberships m
    where m.user_id = actor
      and m.is_active = true
      and m.role in ('admin', 'editor')
  ) then
    raise exception 'Active editor access required' using errcode = '42501';
  end if;

  if p_action = 'new' then
    insert into ops_intake_private.sessions (actor_id)
    values (actor)
    returning id into sid;
    return jsonb_build_object('session_id', sid);
  end if;

  if p_action = 'sessions' then
    return coalesce(
      (
        select jsonb_agg(to_jsonb(z))
        from (
          select id, created_at
          from ops_intake_private.sessions
          where actor_id = actor
          order by created_at desc
          limit 100
        ) z
      ),
      '[]'::jsonb
    );
  end if;

  perform 1
  from ops_intake_private.sessions
  where id = p_session
    and actor_id = actor
  for update;
  perform ops_intake_private.assert(found, 'Intake session unavailable for this account');

  if p_action = 'state' then
    perform ops_intake_private.assert(
      (select count(*) from public.ops_tasks) <= 1000,
      'Task snapshot exceeds v1 limit; contact administrator'
    );
    return jsonb_build_object(
      'session_id', p_session,
      'items', coalesce(
        (
          select jsonb_agg(jsonb_build_object('kind', i.kind, 'ref', i.ref, 'payload', i.payload, 'task_id', i.task_id))
          from ops_intake_private.items i
          where i.session_id = p_session
        ),
        '[]'::jsonb
      ),
      'tasks', coalesce(
        (
          select jsonb_agg(jsonb_build_object(
            'id', id,
            'task_title', task_title,
            'status', status,
            'priority', priority,
            'assigned_label', assigned_label,
            'property_id', property_id,
            'unit_id', unit_id,
            'tenancy_id', tenancy_id,
            'renewal_case_id', renewal_case_id,
            'workflow_key', workflow_key,
            'updated_at', updated_at,
            'intake_details', intake_details,
            'archived_at', archived_at
          ))
          from public.ops_tasks
        ),
        '[]'::jsonb
      ),
      'receipts', coalesce(
        (
          select jsonb_agg(r.receipt order by r.created_at desc)
          from ops_intake_private.receipts r
          where r.session_id = p_session
        ),
        '[]'::jsonb
      )
    );
  end if;

  perform ops_intake_private.assert(p_action = 'save', 'Unknown intake action');
  perform ops_intake_private.assert(
    octet_length(p_payload::text) <= 300000 and p_payload ->> 'reviewed' = 'true',
    'Review the intake before saving'
  );

  export := p_payload -> 'export';
  perform ops_intake_private.assert(
    jsonb_typeof(export) = 'object'
    and not exists (
      select 1 from jsonb_object_keys(export) k
      where k not in (
        'schema_version','session_id','batch_ref','work_date','timezone',
        'snapshot_ref','sources','proposals','activities','questions'
      )
    ),
    'Unsupported export field'
  );
  perform ops_intake_private.assert(
    export ->> 'schema_version' = 'oaktown.task-intake.v1'
    and export ->> 'timezone' = 'America/New_York',
    'Unsupported intake format'
  );
  perform ops_intake_private.assert(
    export ->> 'session_id' is null or (export ->> 'session_id')::uuid = p_session,
    'Export belongs to another session'
  );
  perform ops_intake_private.assert(
    (export ->> 'batch_ref') ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$',
    'Invalid batch reference'
  );
  perform ops_intake_private.assert(
    (export ->> 'work_date') ~ '^\d{4}-\d{2}-\d{2}$',
    'Work date required'
  );
  begin
    work_day := (export ->> 'work_date')::date;
    perform ops_intake_private.assert(to_char(work_day, 'YYYY-MM-DD') = export ->> 'work_date', 'Invalid work date');
  exception
    when datetime_field_overflow then
      raise exception 'Invalid work date' using errcode = '22023';
  end;

  select r.request, r.receipt into existing_request, receipt
  from ops_intake_private.receipts r
  where r.session_id = p_session
    and r.batch_ref = export ->> 'batch_ref';

  if found then
    perform ops_intake_private.assert(
      existing_request = p_payload,
      'Batch reference already saved with different content. Use a new batch reference.'
    );
    return receipt;
  end if;

  perform ops_intake_private.assert(
    jsonb_typeof(export -> 'sources') = 'array' and jsonb_array_length(export -> 'sources') <= 100,
    'Invalid sources'
  );
  perform ops_intake_private.assert(
    jsonb_typeof(export -> 'proposals') = 'array' and jsonb_array_length(export -> 'proposals') <= 50,
    'Invalid proposals'
  );
  perform ops_intake_private.assert(
    jsonb_typeof(export -> 'activities') = 'array' and jsonb_array_length(export -> 'activities') <= 100,
    'Invalid activities'
  );
  perform ops_intake_private.assert(
    jsonb_typeof(p_payload -> 'resolutions') = 'object'
    and jsonb_typeof(p_payload -> 'expected_versions') = 'object'
    and jsonb_typeof(p_payload -> 'accept_clears') = 'array'
    and jsonb_typeof(p_payload -> 'accept_suggestions') = 'array',
    'Invalid review decisions'
  );

  -- Reject duplicate references within a payload before processing.
  for key, ref in
    select 'source', v ->> 'source_ref' from jsonb_array_elements(export -> 'sources') v
    union all
    select 'proposal', v ->> 'proposal_ref' from jsonb_array_elements(export -> 'proposals') v
    union all
    select 'activity', v ->> 'activity_ref' from jsonb_array_elements(export -> 'activities') v
  loop
    perform ops_intake_private.assert(
      ref ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$' and not checked ? (key || ':' || ref),
      'Invalid or duplicate reference'
    );
    checked := checked || jsonb_build_object(key || ':' || ref, true);
  end loop;
  checked := '{}'::jsonb;

  for s in select value from jsonb_array_elements(export -> 'sources') loop
    ref := s ->> 'source_ref';
    perform ops_intake_private.assert(
      jsonb_typeof(s) = 'object'
      and jsonb_typeof(s -> 'evidence_excerpt') = 'string'
      and jsonb_typeof(s -> 'label') = 'string'
      and length(btrim(s ->> 'label')) between 1 and 2000
      and not exists (
        select 1 from jsonb_object_keys(s) k
        where k not in ('source_ref', 'kind', 'label', 'occurred_at', 'evidence_excerpt')
      ),
      'Invalid source'
    );
    perform ops_intake_private.assert(
      s ->> 'kind' = any(array['voice', 'image', 'email', 'text'])
      and length(btrim(s ->> 'evidence_excerpt')) between 1 and 8000,
      'Invalid source evidence'
    );
    select payload into prior
    from ops_intake_private.items
    where session_id = p_session and kind = 'source' and items.ref = ref;
    if found then
      perform ops_intake_private.assert(prior = s, 'Source reference changed after import');
    else
      insert into ops_intake_private.items values (p_session, 'source', ref, s, null);
    end if;
  end loop;

  -- Pre-lock known task rows in stable order to prevent deadlocks
  perform 1
  from public.ops_tasks
  where id in (
    select (v ->> 'task_id')::uuid from jsonb_array_elements(export -> 'proposals') v where v ->> 'task_id' is not null
    union
    select (v ->> 'task_id')::uuid from jsonb_array_elements(export -> 'activities') v where v ->> 'task_id' is not null
    union
    select i.task_id from ops_intake_private.items i where i.session_id = p_session and i.task_id is not null
  )
  order by id
  for update;

  for p in select value from jsonb_array_elements(export -> 'proposals') loop
    ref := p ->> 'proposal_ref';
    op := p ->> 'operation';
    perform ops_intake_private.assert(
      not exists (
        select 1 from jsonb_object_keys(p) k
        where k not in (
          'proposal_ref','operation','task_id','related_proposal_ref','expected_updated_at',
          'match_reason','context','changes','suggestions','source_refs',
          'needs_clarification','proposed_clear_fields'
        )
      ),
      'Unsupported proposal field'
    );
    perform ops_intake_private.assert(
      length(btrim(coalesce(p ->> 'match_reason', ''))) between 1 and 2000
      and jsonb_typeof(p -> 'match_reason') = 'string',
      'Match reason required'
    );
    perform ops_intake_private.assert(
      jsonb_typeof(p -> 'context') = 'object'
      and not exists (
        select 1 from jsonb_object_keys(p -> 'context') k
        where k not in ('workflow_key','property_id','unit_id','tenancy_id','renewal_case_id','context_label')
      ),
      'Invalid context'
    );
    perform ops_intake_private.assert(
      op = any(array['create', 'update', 'activity', 'duplicate', 'clarify']),
      'Invalid operation'
    );
    perform ops_intake_private.check_fields(p -> 'changes');
    perform ops_intake_private.check_fields(p -> 'suggestions');
    perform ops_intake_private.assert(
      jsonb_typeof(p -> 'source_refs') = 'array' and jsonb_array_length(p -> 'source_refs') > 0,
      'Evidence required'
    );
    for source_ref in select jsonb_array_elements_text(p -> 'source_refs') loop
      perform ops_intake_private.assert(
        exists (select 1 from jsonb_array_elements(export -> 'sources') v where v ->> 'source_ref' = source_ref),
        'Missing source in export'
      );
    end loop;

    select payload, items.task_id into prior, taskid
    from ops_intake_private.items
    where session_id = p_session and kind = 'proposal' and items.ref = ref;
    if found then
      perform ops_intake_private.assert(prior = p, 'Proposal changed after import. Use a new update reference.');
      targets := targets || jsonb_build_object(ref, taskid);
      result := result || jsonb_build_array(jsonb_build_object('proposal_ref', ref, 'task_id', taskid, 'result', 'already_imported'));
      continue;
    end if;

    if op = 'create' then
      perform ops_intake_private.assert(
        p ->> 'task_id' is null and p ->> 'related_proposal_ref' is null,
        'Invalid create target'
      );
      ctx := p_payload -> 'resolutions' -> ref;
      perform ops_intake_private.assert(jsonb_typeof(ctx) = 'object', 'Resolve every new task context before saving');
      wf := p -> 'context' ->> 'workflow_key';
      perform ops_intake_private.assert(
        wf = any(array['notices','renewal','properties','maintenance','listings','general']),
        'Invalid workflow'
      );
      propertyid := (ctx ->> 'property_id')::uuid;
      unitid := (ctx ->> 'unit_id')::uuid;
      tenancyid := (p -> 'context' ->> 'tenancy_id')::uuid;
      caseid := (p -> 'context' ->> 'renewal_case_id')::uuid;
      if wf = 'general' then
        perform ops_intake_private.assert(
          propertyid is null and unitid is null and tenancyid is null and caseid is null,
          'General operations cannot carry property context'
        );
      else
        perform ops_intake_private.assert(
          propertyid is not null and exists (select 1 from public.properties where id = propertyid),
          'Choose a real property'
        );
        if unitid is not null then
          perform ops_intake_private.assert(
            exists (select 1 from public.units where id = unitid and property_id = propertyid),
            'Unit does not belong to property'
          );
        end if;
        if tenancyid is not null then
          perform ops_intake_private.assert(
            exists (select 1 from public.tenancies where id = tenancyid and unit_id = unitid),
            'Tenancy does not match unit'
          );
        end if;
        if caseid is not null then
          perform ops_intake_private.assert(
            exists (
              select 1 from public.renewal_cases
              where id = caseid
                and (property_id = propertyid or unit_id = unitid)
                and (unit_id is null or unit_id = unitid)
            ),
            'Renewal case does not match context'
          );
        end if;
      end if;
      fields := jsonb_build_object('status', 'pending', 'priority', 'normal') || (p -> 'changes');
      if p_payload -> 'accept_suggestions' ? ref then
        fields := fields || (p -> 'suggestions');
      end if;
      perform ops_intake_private.assert(
        length(btrim(coalesce(fields ->> 'task_title', ''))) between 1 and 300,
        'Task title required'
      );
      insert into public.ops_tasks (
        property_id, unit_id, tenancy_id, renewal_case_id, workflow_key,
        task_title, status, priority, assigned_user_id, assigned_label, source_task_key
      )
      values (
        propertyid, unitid, tenancyid, caseid, wf,
        fields ->> 'task_title', 'pending', 'normal', actor, fields ->> 'assigned_label',
        'intake:' || p_session || ':' || ref
      )
      returning id into taskid;
      checked := checked || jsonb_build_object(taskid::text, true);
    else
      perform ops_intake_private.assert(
        not (p ->> 'task_id' is not null and p ->> 'related_proposal_ref' is not null),
        'Ambiguous task target'
      );
      if p ->> 'task_id' is not null then
        taskid := (p ->> 'task_id')::uuid;
      else
        taskid := (targets ->> (p ->> 'related_proposal_ref'))::uuid;
        if taskid is null then
          select i.task_id into taskid
          from ops_intake_private.items i
          where i.session_id = p_session
            and i.kind = 'proposal'
            and i.ref = p ->> 'related_proposal_ref';
        end if;
      end if;
      perform ops_intake_private.assert(taskid is not null, 'Unknown or forward task reference');
      fields := p -> 'changes';
      if p_payload -> 'accept_suggestions' ? ref then
        fields := fields || (p -> 'suggestions');
      end if;
    end if;

    select * into task from public.ops_tasks where id = taskid for update;
    perform ops_intake_private.assert(found, 'Task unavailable');
    perform ops_intake_private.assert(task.archived_at is null, 'Archived task must be restored before changes');

    if not checked ? taskid::text then
      -- Intentional uniform hardening vs V1 22023: raise 40001 on stale expected version
      if p_payload -> 'expected_versions' ->> taskid::text is null
         or (p_payload -> 'expected_versions' ->> taskid::text)::timestamptz is distinct from task.updated_at then
        raise exception 'Task changed since review. Refresh and review again.' using errcode = '40001';
      end if;
      if p ->> 'expected_updated_at' is not null
         and (p ->> 'expected_updated_at')::timestamptz is distinct from task.updated_at then
        raise exception 'AI snapshot is stale' using errcode = '40001';
      end if;
      checked := checked || jsonb_build_object(taskid::text, true);
    end if;

    perform ops_intake_private.assert(
      op in ('create', 'update')
      or (fields = '{}'::jsonb and coalesce(p -> 'proposed_clear_fields', '[]'::jsonb) = '[]'::jsonb),
      'Observations cannot change fields'
    );

    details := coalesce(task.intake_details, '{}'::jsonb) || (fields - array['task_title', 'status', 'priority', 'assigned_label']);
    for key in select jsonb_array_elements_text(coalesce(p -> 'proposed_clear_fields', '[]'::jsonb)) loop
      perform ops_intake_private.assert(
        key = any(array['waiting_on','blocked_reason','due','follow_up','completion_summary'])
        and not fields ? key,
        'Invalid clearing'
      );
      if p_payload -> 'accept_clears' ? ref then
        details := details - key;
      end if;
    end loop;

    if op in ('create', 'update') and (fields <> '{}'::jsonb or p_payload -> 'accept_clears' ? ref) then
      update public.ops_tasks
      set task_title = coalesce(fields ->> 'task_title', task_title),
          status = coalesce(fields ->> 'status', status),
          priority = coalesce(fields ->> 'priority', priority),
          assigned_label = coalesce(fields ->> 'assigned_label', assigned_label),
          intake_details = details,
          due_at = case
            when fields ? 'due' then
              case
                when details -> 'due' ->> 'time' is not null
                  then ((details -> 'due' ->> 'date') || ' ' || (details -> 'due' ->> 'time'))::timestamp at time zone 'America/New_York'
                else null
              end
            when p_payload -> 'accept_clears' ? ref and (p -> 'proposed_clear_fields') ? 'due'
              then null
            else due_at
          end,
          completed_at = case
            when fields ->> 'status' = 'completed' then coalesce(completed_at, stamp)
            when fields ? 'status' then null
            else completed_at
          end
      where id = taskid;
    end if;

    insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
    values (
      'task',
      taskid,
      'task_intake_reviewed',
      actor,
      p ->> 'match_reason',
      jsonb_build_object(
        'session_id', p_session,
        'proposal', p,
        'accepted_clears', p_payload -> 'accept_clears' ? ref,
        'accepted_suggestions', p_payload -> 'accept_suggestions' ? ref
      )
    );

    insert into ops_intake_private.items values (p_session, 'proposal', ref, p, taskid);
    targets := targets || jsonb_build_object(ref, taskid);
    result := result || jsonb_build_array(jsonb_build_object('proposal_ref', ref, 'task_id', taskid, 'result', 'imported'));
  end loop;

  -- Validate final consolidated state of all touched tasks
  for taskid in
    select distinct i.task_id
    from ops_intake_private.items i
    where i.session_id = p_session
      and i.kind = 'proposal'
      and i.ref in (select v ->> 'proposal_ref' from jsonb_array_elements(export -> 'proposals') v)
  loop
    select * into task from public.ops_tasks where id = taskid;
    perform ops_intake_private.assert(
      task.status <> 'waiting' or length(btrim(coalesce(task.intake_details ->> 'waiting_on', ''))) > 0,
      'Waiting task needs waiting_on'
    );
    perform ops_intake_private.assert(
      task.status = 'waiting' or not task.intake_details ? 'waiting_on',
      'Review clearing obsolete waiting_on'
    );
    perform ops_intake_private.assert(
      task.status <> 'blocked' or length(btrim(coalesce(task.intake_details ->> 'blocked_reason', ''))) > 0,
      'Blocked task needs reason'
    );
    perform ops_intake_private.assert(
      task.status <> 'completed' or length(btrim(coalesce(task.intake_details ->> 'completion_summary', ''))) > 0,
      'Completed task needs summary'
    );
  end loop;

  -- Recorded work activities with V1 20261123030000 completed_by performer attribution
  for a in select value from jsonb_array_elements(export -> 'activities') loop
    ref := a ->> 'activity_ref';
    perform ops_intake_private.assert(
      not exists (
        select 1 from jsonb_object_keys(a) k
        where k not in (
          'activity_ref','task_id','proposal_ref','work_date','summary',
          'minutes','duration_basis','source_refs','completed_by'
        )
      ),
      'Unsupported activity field'
    );
    if a ? 'completed_by' then
      perform ops_intake_private.assert(
        jsonb_typeof(a -> 'completed_by') = 'string'
        and length(btrim(a ->> 'completed_by')) between 1 and 100
        and (a ->> 'completed_by') !~ '^[[:space:]]|[[:space:]]$',
        'Invalid performer'
      );
    end if;
    perform ops_intake_private.assert(
      jsonb_typeof(a -> 'summary') = 'string'
      and (
        (a ->> 'duration_basis' = 'not_provided' and a -> 'minutes' = 'null'::jsonb)
        or (a ->> 'duration_basis' <> 'not_provided' and jsonb_typeof(a -> 'minutes') = 'number')
      ),
      'Invalid activity value type'
    );

    select payload, items.task_id into prior, taskid
    from ops_intake_private.items
    where session_id = p_session and kind = 'activity' and items.ref = ref;
    if found then
      perform ops_intake_private.assert(prior = a, 'Activity changed after import');
      activity_result := activity_result || jsonb_build_array(jsonb_build_object('activity_ref', ref, 'task_id', taskid, 'result', 'already_imported'));
      continue;
    end if;

    perform ops_intake_private.assert(
      (a ->> 'task_id' is null) <> (a ->> 'proposal_ref' is null),
      'Activity needs one task target'
    );
    taskid := coalesce((a ->> 'task_id')::uuid, (targets ->> (a ->> 'proposal_ref'))::uuid);
    if taskid is null then
      select i.task_id into taskid
      from ops_intake_private.items i
      where i.session_id = p_session
        and i.kind = 'proposal'
        and i.ref = a ->> 'proposal_ref';
    end if;
    perform ops_intake_private.assert(
      taskid is not null and exists (select 1 from public.ops_tasks where id = taskid),
      'Activity target unavailable'
    );
    if a ? 'completed_by' then
      perform ops_intake_private.assert(
        exists (select 1 from public.ops_tasks where id = taskid and archived_at is null),
        'Restore the archived task before recording work'
      );
    end if;

    perform ops_intake_private.assert(
      length(btrim(a ->> 'summary')) between 1 and 2000
      and (a ->> 'work_date') ~ '^\d{4}-\d{2}-\d{2}$',
      'Invalid activity'
    );
    begin
      work_day := (a ->> 'work_date')::date;
      perform ops_intake_private.assert(to_char(work_day, 'YYYY-MM-DD') = a ->> 'work_date', 'Invalid activity date');
    exception
      when datetime_field_overflow then
        raise exception 'Invalid activity date' using errcode = '22023';
    end;

    perform ops_intake_private.assert(
      a ->> 'duration_basis' = any(array['reported', 'user_estimate', 'not_provided']),
      'Invalid duration basis'
    );
    mins := (a ->> 'minutes')::numeric;
    perform ops_intake_private.assert(
      (a ->> 'duration_basis' = 'not_provided' and mins is null)
      or (a ->> 'duration_basis' <> 'not_provided' and mins between 0 and 1440),
      'Invalid activity duration'
    );
    perform ops_intake_private.assert(
      jsonb_typeof(a -> 'source_refs') = 'array' and jsonb_array_length(a -> 'source_refs') > 0,
      'Activity evidence required'
    );
    for source_ref in select jsonb_array_elements_text(a -> 'source_refs') loop
      perform ops_intake_private.assert(
        exists (select 1 from jsonb_array_elements(export -> 'sources') v where v ->> 'source_ref' = source_ref),
        'Missing activity source'
      );
    end loop;

    insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
    values (
      'task',
      taskid,
      'task_work_recorded',
      actor,
      a ->> 'summary',
      jsonb_build_object('session_id', p_session, 'activity', a)
    );
    insert into ops_intake_private.items values (p_session, 'activity', ref, a, taskid);
    activity_result := activity_result || jsonb_build_array(jsonb_build_object('activity_ref', ref, 'task_id', taskid, 'result', 'imported'));
  end loop;

  receipt := jsonb_build_object(
    'schema_version', 'oaktown.task-receipt.v1',
    'session_id', p_session,
    'batch_ref', export ->> 'batch_ref',
    'saved_at', stamp,
    'proposals', result,
    'activities', activity_result,
    'tasks', coalesce(
      (
        select jsonb_agg(jsonb_build_object(
          'id', t.id,
          'task_title', t.task_title,
          'status', t.status,
          'priority', t.priority,
          'workflow_key', t.workflow_key,
          'property_id', t.property_id,
          'unit_id', t.unit_id,
          'tenancy_id', t.tenancy_id,
          'renewal_case_id', t.renewal_case_id,
          'updated_at', t.updated_at,
          'intake_details', t.intake_details,
          'context_label', case
            when t.workflow_key = 'general' then 'General operations'
            else concat_ws(' · ', pr.street_address, u.unit_label)
          end
        ))
        from public.ops_tasks t
        left join public.properties pr on pr.id = t.property_id
        left join public.units u on u.id = t.unit_id
        where t.id in (
          select (v ->> 'task_id')::uuid
          from jsonb_array_elements(result || activity_result) v
        )
      ),
      '[]'::jsonb
    )
  );

  insert into ops_intake_private.receipts values (p_session, export ->> 'batch_ref', p_payload, receipt, stamp);
  return receipt;
end;
$$;

revoke all on all functions in schema ops_intake_private from public, anon, authenticated;
grant execute on function ops_intake_private.run(text, uuid, jsonb) to authenticated;

create or replace function public.ops_task_intake(
  p_action text,
  p_session uuid default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select ops_intake_private.run(p_action, p_session, p_payload);
$$;

revoke all on function public.ops_task_intake(text, uuid, jsonb) from public, anon;
grant execute on function public.ops_task_intake(text, uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- PART 4: Native Staff-Only ops_plan_private + public.ops_morning_plan
-- Adapted from V1 20261116012926_morning_plan_review_authorization.sql
-- Explicitly excludes OAuth/MCP agent tables, roles, consents, and actions.
-- ----------------------------------------------------------------------------
create schema if not exists ops_plan_private;
revoke all on schema ops_plan_private from public, anon, authenticated;

create table if not exists ops_plan_private.plan_requests (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique default gen_random_uuid(),
  actor_id uuid not null references auth.users(id),
  origin_session_id uuid not null,
  request_ref text not null check (request_ref ~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'),
  request jsonb not null,
  expected_event_id uuid,
  work_date date not null,
  event_body jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null default (clock_timestamp() + interval '30 minutes'),
  review_token uuid,
  review_session_id uuid,
  reviewer_id uuid references auth.users(id),
  reviewed_at timestamptz,
  approved_at timestamptz,
  receipt jsonb,
  unique (actor_id, request_ref)
);

alter table ops_plan_private.plan_requests enable row level security;
revoke all on ops_plan_private.plan_requests from public, anon, authenticated;

create index if not exists ops_plan_requests_actor_idx
  on ops_plan_private.plan_requests (actor_id, created_at desc);

create index if not exists ops_plan_requests_day_idx
  on ops_plan_private.plan_requests (work_date, approved_at desc, event_id desc)
  where receipt is not null;

-- Single successor per day including initial NULL head (PostgreSQL 15+ NULLS NOT DISTINCT)
create unique index if not exists ops_plan_requests_successor_idx
  on ops_plan_private.plan_requests (work_date, expected_event_id) nulls not distinct
  where receipt is not null;

create or replace function ops_plan_private.plan_hash(value jsonb)
returns text
language sql
immutable
security invoker
set search_path = ''
as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(value::text, 'UTF8')), 'hex');
$$;

create or replace function ops_plan_private.plan_context()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
  actor uuid := auth.uid();
  membership text;
  sid uuid;
  session_record auth.sessions%rowtype;
begin
  if actor is null
     or c ->> 'sub' is distinct from actor::text
     or c ->> 'is_anonymous' is distinct from 'false'
     or coalesce(c ->> 'session_id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    raise exception 'An active staff session is required' using errcode = '42501';
  end if;

  select m.role into membership
  from public.staff_memberships m
  where m.user_id = actor
    and m.is_active = true
  for share;

  if not found then
    raise exception 'Active staff access required' using errcode = '42501';
  end if;

  sid := (c ->> 'session_id')::uuid;
  select * into session_record
  from auth.sessions s
  where s.id = sid
    and s.user_id = actor
    and (s.not_after is null or s.not_after > clock_timestamp())
  for share;

  if not found then
    raise exception 'Staff session expired or revoked' using errcode = '42501';
  end if;

  if c ->> 'role' is distinct from 'authenticated'
     or nullif(c ->> 'client_id', '') is not null
     or nullif(to_jsonb(session_record) ->> 'oauth_client_id', '') is not null then
    raise exception 'Use a native staff session for review' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'actor', actor,
    'session', sid,
    'role', c ->> 'role',
    'staff_role', membership
  );
end;
$$;

create or replace function ops_plan_private.plan_validate(
  p jsonb,
  lock_tasks boolean default false
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r jsonb;
  s jsonb;
  t public.ops_tasks%rowtype;
  calendar date;
begin
  if jsonb_typeof(p) is distinct from 'object'
     or octet_length(p::text) > 90000
     or p ->> 'schema_version' is distinct from 'oaktown.sod-draft.v1'
     or coalesce(p ->> 'planId', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
     or jsonb_typeof(p -> 'revision') is distinct from 'number'
     or coalesce(p ->> 'revision', '') !~ '^[0-9]{1,9}$'
     or coalesce(p ->> 'workDate', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     or jsonb_typeof(p -> 'text') is distinct from 'string'
     or length(btrim(p ->> 'text')) not between 1 and 90000
     or jsonb_typeof(p -> 'rows') is distinct from 'array'
     or jsonb_array_length(p -> 'rows') > 50
     or jsonb_typeof(p -> 'sources') is distinct from 'object'
     or jsonb_typeof(p -> 'stale') is distinct from 'array'
     or p -> 'stale' <> '[]'::jsonb
     or p ->> 'greeting' not in ('normal', 'weekend')
     or jsonb_typeof(p -> 'greeting') is distinct from 'string'
     or jsonb_typeof(p -> 'extras') is distinct from 'string'
     or jsonb_typeof(p -> 'constants') is distinct from 'array'
     or exists (
       select 1 from jsonb_object_keys(p) x
       where x not in (
         'schema_version','planId','revision','workDate','text',
         'rows','sources','stale','greeting','extras','constants'
       )
     ) then
    raise exception 'Invalid SOD envelope or unresolved sources' using errcode = '22023';
  end if;

  begin
    calendar := (p ->> 'workDate')::date;
  exception
    when others then
      raise exception 'Invalid plan date' using errcode = '22023';
  end;
  if to_char(calendar, 'YYYY-MM-DD') <> p ->> 'workDate' then
    raise exception 'Invalid plan date' using errcode = '22023';
  end if;

  if (select count(*) <> count(distinct value ->> 'id') from jsonb_array_elements(p -> 'rows')) then
    raise exception 'Duplicate plan rows' using errcode = '22023';
  end if;

  for r in select value from jsonb_array_elements(p -> 'rows') order by value ->> 'id' loop
    s := p -> 'sources' -> (r ->> 'sourceId');
    if jsonb_typeof(r) is distinct from 'object'
       or jsonb_typeof(r -> 'id') is distinct from 'string'
       or length(r ->> 'id') not between 1 and 200
       or r ->> 'type' not in ('task', 'planning')
       or jsonb_typeof(r -> 'type') is distinct from 'string'
       or jsonb_typeof(r -> 'subject') is distinct from 'string'
       or length(btrim(r ->> 'subject')) not between 1 and 220
       or jsonb_typeof(r -> 'action') is distinct from 'string'
       or length(btrim(r ->> 'action')) not between 1 and 820
       or r ->> 'section' not in (
         'Immediate priorities','Deposits and payments','Property operations',
         'Staff assignments','Pending and blocked','Additional work'
       )
       or jsonb_typeof(r -> 'section') is distinct from 'string'
       or jsonb_typeof(s) is distinct from 'object'
       or jsonb_typeof(s -> 'label') is distinct from 'string'
       or length(btrim(s ->> 'label')) not between 1 and 500 then
      raise exception 'Invalid source-cited plan row' using errcode = '22023';
    end if;

    if r ->> 'type' = 'task' then
      if coalesce(r ->> 'id', '') !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
         or nullif(r ->> 'updatedAt', '') is null
         or r ->> 'id' is distinct from ((r ->> 'id')::uuid)::text
         or s ->> 'kind' is distinct from 'saved_task'
         or s ->> 'taskId' is distinct from r ->> 'id' then
        raise exception 'Saved task identity and version required' using errcode = '22023';
      end if;

      if lock_tasks then
        select * into t from public.ops_tasks where id = (r ->> 'id')::uuid for share;
      else
        select * into t from public.ops_tasks where id = (r ->> 'id')::uuid;
      end if;

      if not found
         or t.archived_at is not null
         or t.status in ('completed', 'cancelled')
         or t.updated_at is distinct from (r ->> 'updatedAt')::timestamptz
         or t.updated_at is distinct from (s ->> 'version')::timestamptz then
        raise exception 'A saved task changed or is no longer active; prepare a new review' using errcode = '40001';
      end if;
    end if;
  end loop;

  for r in select value from jsonb_array_elements(p -> 'constants') loop
    if jsonb_typeof(r) is distinct from 'object'
       or jsonb_typeof(r -> 'id') is distinct from 'string'
       or jsonb_typeof(r -> 'text') is distinct from 'string' then
      raise exception 'Invalid recurring plan responsibility' using errcode = '22023';
    end if;
  end loop;
end;
$$;

create or replace function ops_plan_private.plan_latest(day date)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select p.event_id
  from ops_plan_private.plan_requests p
  where p.work_date = day
    and p.receipt is not null
    and not exists (
      select 1
      from ops_plan_private.plan_requests n
      where n.work_date = day
        and n.expected_event_id = p.event_id
        and n.receipt is not null
    )
  order by p.approved_at desc, p.event_id desc
  limit 1;
$$;

create or replace function ops_plan_private.plan_event(p ops_plan_private.plan_requests)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select to_jsonb(e) || jsonb_build_object(
    'review_proof',
    jsonb_build_object(
      'schema_version', 'oaktown.sod-review.v1',
      'event_id', e.id,
      'request_id', p.id,
      'reviewer_id', p.reviewer_id,
      'reviewed_at', p.reviewed_at,
      'content_hash', ops_plan_private.plan_hash(p.event_body),
      'channel', 'native_staff_review'
    )
  )
  from public.ops_events e
  where p.receipt is not null
    and e.id = p.event_id
    and e.actor_id = p.reviewer_id
    and e.entity_type = p.event_body ->> 'entity_type'
    and e.entity_id = (p.event_body ->> 'entity_id')::uuid
    and e.event_type = p.event_body ->> 'event_type'
    and e.summary = p.event_body ->> 'summary'
    and e.event_metadata = p.event_body -> 'event_metadata';
$$;

create or replace function ops_plan_private.guard_plan_approval()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.event_type = 'morning_plan_approved_v1' then
    if not exists (
      select 1
      from ops_plan_private.plan_requests p
      where p.event_id = new.id
        and p.approved_at is not null
        and p.reviewer_id = auth.uid()
        and p.review_session_id::text = (nullif(current_setting('request.jwt.claims', true), '')::jsonb) ->> 'session_id'
        and new.actor_id = p.reviewer_id
        and new.entity_type = p.event_body ->> 'entity_type'
        and new.entity_id = (p.event_body ->> 'entity_id')::uuid
        and new.event_metadata = p.event_body -> 'event_metadata'
        and new.summary = p.event_body ->> 'summary'
    ) then
      raise exception 'SOD approval requires the native staff review operation' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ops_plan_approval_guard on public.ops_events;
create trigger ops_plan_approval_guard
  before insert on public.ops_events
  for each row
  execute function ops_plan_private.guard_plan_approval();

create or replace function ops_plan_private.morning_plan(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  ctx jsonb := ops_plan_private.plan_context();
  actor uuid := (ctx ->> 'actor')::uuid;
  sid uuid := (ctx ->> 'session')::uuid;
  staff_role text := ctx ->> 'staff_role';
  p ops_plan_private.plan_requests%rowtype;
  plan jsonb;
  body jsonb;
  day date;
  prior uuid;
  result jsonb;
  rows jsonb;
  pos integer;
begin
  if payload is null then
    payload := '{}'::jsonb;
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then
    raise exception 'Plan payload must be an object' using errcode = '22023';
  end if;

  -- Explicitly reject OAuth / MCP agent actions in Phase 1C native-only mode
  if action in ('submit', 'configure', 'capabilities', 'consent') then
    raise exception 'OAuth/MCP agent plan channels are excluded from Phase 1C native staff review'
      using errcode = '42501';
  end if;

  -- Read-only actions allowed for active Viewer, Editor, and Admin
  if action in ('head', 'list', 'get') then
    if action = 'head' then
      if exists (select 1 from jsonb_object_keys(payload) x where x <> 'work_date')
         or coalesce(payload ->> 'work_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
        raise exception 'Valid plan date required' using errcode = '22023';
      end if;
      day := (payload ->> 'work_date')::date;
      if to_char(day, 'YYYY-MM-DD') <> payload ->> 'work_date' then
        raise exception 'Valid plan date required' using errcode = '22023';
      end if;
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
    end if;

    if action = 'get' then
      if exists (select 1 from jsonb_object_keys(payload) x where x <> 'event_id') then
        raise exception 'Invalid event lookup' using errcode = '22023';
      end if;
      select * into p
      from ops_plan_private.plan_requests
      where event_id = (payload ->> 'event_id')::uuid
        and receipt is not null;
      if not found then
        raise exception 'Server-reviewed approval not found' using errcode = 'P0002';
      end if;
      result := ops_plan_private.plan_event(p);
      if result is null then
        raise exception 'Review proof does not match journal' using errcode = '40001';
      end if;
      return result;
    end if;

    if exists (select 1 from jsonb_object_keys(payload) x where x not in ('work_date', 'offset', 'reviewer_id'))
       or coalesce(payload ->> 'work_date', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
      raise exception 'Valid Eastern plan date required' using errcode = '22023';
    end if;
    day := (payload ->> 'work_date')::date;
    pos := coalesce((payload ->> 'offset')::integer, 0);
    if pos < 0 or pos > 10000 then
      raise exception 'Invalid history offset' using errcode = '22023';
    end if;
    select coalesce(jsonb_agg(x.event order by x.approved_at desc, x.event_id desc), '[]'::jsonb)
      into rows
    from (
      select ops_plan_private.plan_event(q) as event, q.approved_at, q.event_id
      from ops_plan_private.plan_requests q
      where q.work_date = day
        and q.receipt is not null
        and (not (payload ? 'reviewer_id') or q.reviewer_id = (payload ->> 'reviewer_id')::uuid)
      order by q.approved_at desc, q.event_id desc
      limit 100 offset pos
    ) x
    where x.event is not null;
    return rows;
  end if;

  -- Mutating / review-workflow actions strictly require active Admin or Editor
  if staff_role not in ('admin', 'editor') then
    raise exception 'Active editor access required for SOD review and approval' using errcode = '42501';
  end if;

  if action = 'prepare' then
    if coalesce(payload ->> 'request_ref', '') !~ '^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$'
       or not (payload ? 'expected_approval_id') then
      raise exception 'Immutable request reference and expected approval ID required' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(
      hashtextextended('sod-request:' || actor::text || ':native:' || (payload ->> 'request_ref'), 0)
    );

    select * into p
    from ops_plan_private.plan_requests q
    where q.actor_id = actor
      and q.request_ref = payload ->> 'request_ref'
    for update;

    if found then
      if p.request is distinct from payload then
        raise exception 'Request reference reused with different content' using errcode = '22023';
      end if;
    else
      if exists (
        select 1 from jsonb_object_keys(payload) x
        where x not in ('request_ref', 'expected_approval_id', 'plan')
      ) then
        raise exception 'Invalid native plan proposal' using errcode = '22023';
      end if;
      plan := payload -> 'plan';
      perform ops_plan_private.plan_validate(plan, false);
      day := (plan ->> 'workDate')::date;
      prior := (payload ->> 'expected_approval_id')::uuid;

      if ops_plan_private.plan_latest(day) is distinct from prior then
        raise exception 'Daily approval changed; retrieve the current plan and review again' using errcode = '40001';
      end if;

      if (
        select count(*)
        from ops_plan_private.plan_requests q
        where q.actor_id = actor
          and q.receipt is null
          and q.expires_at > clock_timestamp()
      ) >= 20 then
        raise exception 'Finish or wait for pending plan reviews before submitting more' using errcode = '22023';
      end if;

      insert into ops_plan_private.plan_requests (
        actor_id, origin_session_id, request_ref, request, expected_event_id, work_date, event_body
      )
      values (
        actor, sid, payload ->> 'request_ref', payload, prior, day, '{}'::jsonb
      )
      returning * into p;

      body := jsonb_build_object(
        'id', p.event_id,
        'entity_type', 'morning_plan',
        'entity_id', plan ->> 'planId',
        'event_type', 'morning_plan_approved_v1',
        'summary', 'Staff-approved morning plan for ' || (plan ->> 'workDate'),
        'event_metadata', jsonb_build_object(
          'schema_version', 'oaktown.morning-plan.v1',
          'plan_id', plan ->> 'planId',
          'revision', plan -> 'revision',
          'work_date', plan ->> 'workDate',
          'plan', plan,
          'approval_contract', 'oaktown.sod-review.v1',
          'review_request_id', p.id
        )
      );

      update ops_plan_private.plan_requests
      set event_body = body
      where id = p.id
      returning * into p;
    end if;

    return jsonb_build_object(
      'schema_version', 'oaktown.plan-submission.v1',
      'proposal_id', p.id,
      'expires_at', p.expires_at,
      'state', case when p.receipt is null then 'pending_staff_review' else 'approved' end,
      'work_date', p.work_date,
      'text', p.event_body -> 'event_metadata' -> 'plan' ->> 'text',
      'expected_approval_id', p.expected_event_id,
      'event_id', p.event_id,
      'content_hash', ops_plan_private.plan_hash(p.event_body),
      'approval_required', p.receipt is null,
      'receipt', p.receipt
    );

  elsif action = 'pending' then
    if payload <> '{}'::jsonb then
      raise exception 'Invalid pending review lookup' using errcode = '22023';
    end if;
    return coalesce(
      (
        select jsonb_agg(x.item order by x.created_at)
        from (
          select jsonb_build_object(
            'proposal_id', id,
            'work_date', work_date,
            'created_at', created_at,
            'expires_at', expires_at,
            'from_chatgpt', false,
            'text', event_body -> 'event_metadata' -> 'plan' ->> 'text'
          ) as item, created_at
          from ops_plan_private.plan_requests
          where actor_id = actor
            and receipt is null
            and expires_at > clock_timestamp()
          order by created_at
          limit 20
        ) x
      ),
      '[]'::jsonb
    );

  elsif action in ('review', 'approve', 'status') then
    if exists (
      select 1 from jsonb_object_keys(payload) x
      where x not in ('proposal_id', 'review_token', 'confirmation', 'reviewed')
    ) then
      raise exception 'Invalid review request' using errcode = '22023';
    end if;

    select * into p
    from ops_plan_private.plan_requests
    where id = (payload ->> 'proposal_id')::uuid
      and actor_id = actor
    for update;

    if not found then
      raise exception 'Plan submission not found for this account' using errcode = 'P0002';
    end if;

    if action = 'status' then
      return jsonb_build_object(
        'schema_version', 'oaktown.plan-submission.v1',
        'proposal_id', p.id,
        'state', case
          when p.receipt is not null then 'approved'
          when p.expires_at <= clock_timestamp() then 'expired'
          else 'pending_staff_review'
        end,
        'receipt', p.receipt,
        'event', case when p.receipt is not null then ops_plan_private.plan_event(p) else null end
      );
    end if;

    if action = 'review' then
      if p.receipt is not null then
        return jsonb_build_object('approved', true, 'event', ops_plan_private.plan_event(p));
      end if;
      if p.expires_at <= clock_timestamp() then
        raise exception 'Plan proposal expired; submit a fresh review' using errcode = '22023';
      end if;
      perform ops_plan_private.plan_validate(p.event_body -> 'event_metadata' -> 'plan', false);
      update ops_plan_private.plan_requests
      set review_token = gen_random_uuid(),
          review_session_id = sid,
          reviewer_id = actor
      where id = p.id
      returning * into p;
      return jsonb_build_object(
        'schema_version', 'oaktown.plan-review.v1',
        'proposal_id', p.id,
        'review_token', p.review_token,
        'expires_at', p.expires_at,
        'event', p.event_body,
        'content_hash', ops_plan_private.plan_hash(p.event_body),
        'confirmation', 'APPROVE ' || p.id
      );
    end if;

    -- action = 'approve'
    if payload -> 'reviewed' is distinct from 'true'::jsonb
       or payload ->> 'review_token' is distinct from p.review_token::text
       or p.review_token is null
       or p.review_session_id is distinct from sid
       or p.reviewer_id is distinct from actor
       or payload ->> 'confirmation' is distinct from ('APPROVE ' || p.id) then
      raise exception 'Exact native staff review confirmation required' using errcode = '42501';
    end if;

    if p.receipt is not null then
      return jsonb_build_object(
        'event', ops_plan_private.plan_event(p),
        'receipt', p.receipt,
        'replayed', true
      );
    end if;

    if p.expires_at <= clock_timestamp() then
      raise exception 'Plan proposal expired; submit a new review' using errcode = '22023';
    end if;

    perform pg_advisory_xact_lock(hashtextextended('sod-day:' || p.work_date::text, 0));

    if ops_plan_private.plan_latest(p.work_date) is distinct from p.expected_event_id then
      raise exception 'Daily approval changed since review' using errcode = '40001';
    end if;

    perform ops_plan_private.plan_validate(p.event_body -> 'event_metadata' -> 'plan', true);

    update ops_plan_private.plan_requests
    set reviewed_at = clock_timestamp(),
        approved_at = clock_timestamp()
    where id = p.id
    returning * into p;

    insert into public.ops_events (id, entity_type, entity_id, event_type, actor_id, summary, event_metadata)
    values (
      p.event_id,
      'morning_plan',
      (p.event_body ->> 'entity_id')::uuid,
      'morning_plan_approved_v1',
      actor,
      p.event_body ->> 'summary',
      p.event_body -> 'event_metadata'
    );

    result := jsonb_build_object(
      'schema_version', 'oaktown.plan-approval-receipt.v1',
      'proposal_id', p.id,
      'event_id', p.event_id,
      'reviewer_id', actor,
      'reviewed_at', p.reviewed_at,
      'saved_at', p.approved_at,
      'content_hash', ops_plan_private.plan_hash(p.event_body),
      'previous_event_id', p.expected_event_id
    );

    begin
      update ops_plan_private.plan_requests
      set receipt = result
      where id = p.id
      returning * into p;
    exception
      when unique_violation then
        raise exception 'A competing daily plan was approved first; review the latest plan'
          using errcode = '40001';
    end;

    return jsonb_build_object(
      'event', ops_plan_private.plan_event(p),
      'receipt', p.receipt,
      'replayed', false
    );
  end if;

  raise exception 'Unsupported plan operation' using errcode = '22023';
end;
$$;

revoke all on all functions in schema ops_plan_private from public, anon, authenticated;
grant execute on function ops_plan_private.morning_plan(text, jsonb) to authenticated;

create or replace function public.ops_morning_plan(
  action text,
  payload jsonb default '{}'::jsonb
)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
  select ops_plan_private.morning_plan(action, payload);
$$;

revoke all on function public.ops_morning_plan(text, jsonb) from public, anon;
grant execute on function public.ops_morning_plan(text, jsonb) to authenticated;

commit;
