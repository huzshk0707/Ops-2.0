# Staging-Only Phase 1C Backend Migration Proposal (CONDITIONAL)

> **STOP GATE — DO NOT APPLY IN PHASE 1C-A**  
> **Status:** `CONDITIONAL PROPOSAL — AWAITING OWNER REVIEW & PHASE 1C-B PREFLIGHT`  
> **Target Environment:** Dedicated Staging ONLY (`plfzlbuoqqxfckslfrev.supabase.co`)  
> **Production (`wjdzaexhhjsjtdgxivyw.supabase.co`):** **STRICTLY UNTOUCHED — ZERO MIGRATIONS OR WRITES**  
> **V1 Source Reference:** `huzshk0707/Oaktown-ops` @ `d1c01a334e3c0a2b2c272cedc602569ef5002522` (`v0.5.6`)

---

## 1. Why This Proposal Is Conditional

During Phase 1C-A, AI Studio has **no direct database connection** (`pg_catalog` / `information_schema`) to Staging (`plfzlbuoqqxfckslfrev.supabase.co`) and **must not** run remote SQL migrations.

Known Staging state from Phase 1B inspection:
- Installed migration: `20261207193908_v2_staging_readonly_foundation` only.
- Installed `ops_morning_plan`: `STABLE` read-only stub accepting `action = 'head'` only.
- Absent on Staging: `public.ops_task_intake`, `public.ops_task_update_v1`, `public.ops_task_set_archived`, `ops_intake_private.*`, and native staff `ops_morning_plan` (`prepare`/`review`/`approve`/`status`/`pending`).
- Active staff memberships: `2` active `Viewer` accounts, `0` active `Editor` accounts.

**Mandatory Gate Before Applying Anything in Phase 1C-B:**
1. Run the **Section 2 Read-Only Preflight Queries** in Staging SQL Editor first.
2. Confirm exact `ops_tasks`, `ops_events`, `properties`, `units`, `leases` / `tenancies`, and `renewal_cases` column names and existing RLS policies.
3. Reconcile any schema mismatch (for example, whether Staging uses `lease_id` alone or both `lease_id` and `tenancy_id` on `ops_tasks`) before executing Section 4.
4. Take a Staging database backup / snapshot before running the transaction.

---

## 2. Read-Only Preflight Inspection Queries (Run First in Phase 1C-B)

Run these read-only queries against `plfzlbuoqqxfckslfrev.supabase.co` before applying any DDL:

```sql
-- 1. Verify target project and installed migrations
select version, name
from supabase_migrations.schema_migrations
order by version;

-- 2. Inspect exact columns on core tables (especially ops_tasks & ops_events)
select table_schema, table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('staff_memberships', 'properties', 'units', 'leases', 'tenancies', 'renewal_cases', 'ops_tasks', 'ops_events')
order by table_name, ordinal_position;

-- 3. Inspect existing constraints and indexes on ops_tasks and ops_events
select tc.table_name, tc.constraint_name, tc.constraint_type
from information_schema.table_constraints tc
where tc.table_schema = 'public'
  and tc.table_name in ('ops_tasks', 'ops_events', 'staff_memberships')
order by tc.table_name, tc.constraint_name;

-- 4. Inspect existing RLS policies and grants
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('staff_memberships', 'properties', 'units', 'renewal_cases', 'ops_tasks', 'ops_events')
order by tablename, policyname;

-- 5. Inspect existing functions and triggers
select n.nspname as schema_name, p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, p.provolatile as volatility
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'ops_intake_private', 'ops_agent_private')
order by n.nspname, p.proname;

select event_object_table, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where trigger_schema = 'public'
order by event_object_table, trigger_name;
```

---

## 3. Exact Scope & Explicit Out-of-Scope Boundaries

### Included in Conditional Staging Proposal
1. **`public.ops_tasks` archive + version trigger parity:** Ensure `archived_at timestamptz`, `archived_by uuid`, `intake_details jsonb not null default '{}'::jsonb`, and `ops_touch_updated_at()` `BEFORE UPDATE` trigger (using `clock_timestamp()` so every update advances microsecond `updated_at`).
2. **RLS hardening:** Active `viewer` accounts stay strictly `SELECT`-only; active `admin`/`editor` accounts may mutate `ops_tasks` and insert audited `ops_events` only through active staff policies; `anon` and `public` have zero access.
3. **`ops_intake_private` + `public.ops_task_intake(text, uuid, jsonb)`:** Ported verbatim from V1 `task_intake_v1.sql` + `task_cleanup_v1.sql` archived-task & receipt patch + `20261123030000_reviewed_activity_performer.sql` (`completed_by` and `label` on `activities`).
4. **`public.ops_task_update_v1(uuid, timestamptz, jsonb)`:** Ported from V1 `today_task_editor_v1.sql` (exact 12-key `p_changes` contract, `security invoker`, active `admin`/`editor` gate `42501`, microsecond `p_expected_updated_at` conflict `40001`, archived-task rejection `22023`, and `ops_events` audit entry).
5. **`public.ops_task_set_archived(uuid, timestamptz, boolean)`:** Ported from V1 `task_cleanup_v1.sql` (status-preserving archive/restore, microsecond `p_expected_updated_at` check `40001`, and `task_archived` / `task_restored` audit entry).
6. **Native Staff-Only `ops_morning_plan(text, jsonb)`:** Preserves read-only `head` for active `viewer`/`editor`/`admin` and enables native staff `prepare`, `review`, `approve`, `status`, `pending`, `get`, and `list` for active `admin`/`editor` sessions with `ops_plan_approval_guard` trigger on `public.ops_events`.

### Explicitly Excluded (DO NOT INSTALL in Phase 1C)
- **NO** ChatGPT OAuth / MCP schema (`oaktown_task_agent` role, `auth.oauth_consents`, `ops_agent_private.clients`, `ops_agent_private.plan_consents`, `oaktown-task-api` Edge Function, `submit`/`configure`/`capabilities`/`consent` agent channels).
- **NO** Lease Page 8 migration (`20261116060547_lease_preparation_page8_editor.sql`).
- **NO** Secure Records Vault tables or storage buckets (Draft PR #97).
- **NO** Oaktown Brain sync (`ops_knowledge_cache` sync job).
- **NO** Production changes (`wjdzaexhhjsjtdgxivyw.supabase.co`).

---

## 4. Conditional Staging-Only SQL Migration (Ordered, Single Transaction)

> **Preflight Note on `tenancy_id` vs `lease_id`:** V1 `ops_task_intake` reads `tenancy_id` while `ops_task_update_v1` uses `lease_id`. Verify in Section 2 Query #2 whether Staging `ops_tasks` has `tenancy_id`, `lease_id`, or both. If `tenancy_id` is absent on Staging, confirm whether to add nullable `tenancy_id uuid` (no FK change unless `tenancies` exists) or adapt the `ops_intake_private.run` projection before running.

```sql
-- ============================================================================
-- CONDITIONAL STAGING-ONLY MIGRATION: Phase 1C Reviewed Task Execution
-- Target: plfzlbuoqqxfckslfrev.supabase.co ONLY (NEVER production)
-- Reference: Oaktown-ops @ d1c01a334e3c0a2b2c272cedc602569ef5002522
-- ============================================================================

begin;

-- ----------------------------------------------------------------------------
-- PART 1: ops_tasks archive columns, updated_at microsecond trigger & RLS
-- ----------------------------------------------------------------------------
alter table public.ops_tasks
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id),
  add column if not exists tenancy_id uuid;

alter table public.ops_tasks
  alter column intake_details set default '{}'::jsonb;

create index if not exists ops_tasks_archived_at_idx
  on public.ops_tasks (archived_at)
  where archived_at is not null;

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

revoke all on function public.ops_touch_updated_at() from public, anon;

drop trigger if exists ops_tasks_touch_updated_at on public.ops_tasks;
create trigger ops_tasks_touch_updated_at
  before update on public.ops_tasks
  for each row
  execute function public.ops_touch_updated_at();

-- Ensure RLS stays enabled; viewers remain SELECT-only; active admin/editor
-- receive bounded write access enforced by RPCs and triggers.
alter table public.ops_tasks enable row level security;
alter table public.ops_events enable row level security;

revoke all on public.ops_tasks from public, anon;
revoke all on public.ops_events from public, anon;

grant select, insert, update on public.ops_tasks to authenticated;
grant select, insert on public.ops_events to authenticated;

drop policy if exists ops_tasks_editor_insert on public.ops_tasks;
create policy ops_tasks_editor_insert on public.ops_tasks
  for insert to authenticated
  with check (
    exists (
      select 1 from public.staff_memberships
      where user_id = (select auth.uid())
        and is_active = true
        and role in ('admin', 'editor')
    )
  );

drop policy if exists ops_tasks_editor_update on public.ops_tasks;
create policy ops_tasks_editor_update on public.ops_tasks
  for update to authenticated
  using (
    exists (
      select 1 from public.staff_memberships
      where user_id = (select auth.uid())
        and is_active = true
        and role in ('admin', 'editor')
    )
  )
  with check (
    exists (
      select 1 from public.staff_memberships
      where user_id = (select auth.uid())
        and is_active = true
        and role in ('admin', 'editor')
    )
  );

drop policy if exists ops_events_editor_insert on public.ops_events;
create policy ops_events_editor_insert on public.ops_events
  for insert to authenticated
  with check (
    actor_id = (select auth.uid())
    and exists (
      select 1 from public.staff_memberships
      where user_id = (select auth.uid())
        and is_active = true
        and role in ('admin', 'editor')
    )
  );

-- ----------------------------------------------------------------------------
-- PART 2: ops_task_update_v1 (V1 today_task_editor_v1.sql)
-- Exact 12-key p_changes contract, security invoker, microsecond version check
-- ----------------------------------------------------------------------------
create or replace function public.ops_task_update_v1(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_changes jsonb
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  old_row public.ops_tasks%rowtype;
  saved public.ops_tasks%rowtype;
  prop_id uuid;
  unit_id uuid;
  lease_id uuid;
  case_id uuid;
  title text;
  st text;
  prio text;
  assignee text;
  due_txt text;
  fup_txt text;
  due_date date;
  fup_date date;
  action_txt text;
  notes_txt text;
  details jsonb;
  val jsonb;
  k text;
  req_keys text[] := array[
    'property_id','unit_id','lease_id','renewal_case_id','task_title','status',
    'priority','assigned_label','due_date','follow_up_date','next_action','notes'
  ];
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships
    where user_id = actor and is_active and role in ('admin', 'editor')
  ) then
    raise exception 'Active editor access required' using errcode = '42501';
  end if;

  if p_task is null or p_expected_updated_at is null
     or jsonb_typeof(p_changes) is distinct from 'object' then
    raise exception 'Task, version, and reviewed changes are required' using errcode = '22023';
  end if;

  if exists (select 1 from jsonb_object_keys(p_changes) x where not (x = any(req_keys)))
     or exists (select 1 from unnest(req_keys) x where not (p_changes ? x)) then
    raise exception 'Unsupported or incomplete task edit payload' using errcode = '22023';
  end if;

  for k in select unnest(req_keys) loop
    val := p_changes -> k;
    if jsonb_typeof(val) not in ('string', 'null') then
      raise exception 'Invalid task edit field type for %', k using errcode = '22023';
    end if;
  end loop;

  select * into old_row from public.ops_tasks where id = p_task for update;
  if not found then
    raise exception 'Task not found' using errcode = 'P0002';
  end if;
  if old_row.archived_at is not null then
    raise exception 'Restore archived tasks before editing' using errcode = '22023';
  end if;
  if old_row.updated_at is distinct from p_expected_updated_at then
    raise exception 'This task changed elsewhere. Refresh and review the saved version before saving again.'
      using errcode = '40001';
  end if;

  title := btrim(coalesce(p_changes ->> 'task_title', ''));
  if length(title) not between 1 and 200 then
    raise exception 'Task title must be 1 to 200 characters' using errcode = '22023';
  end if;

  st := p_changes ->> 'status';
  if st is null or not (st = any(array['pending','in_progress','waiting','blocked','completed','cancelled'])) then
    raise exception 'Invalid task status' using errcode = '22023';
  end if;

  prio := p_changes ->> 'priority';
  if prio is null or not (prio = any(array['low','normal','high','urgent'])) then
    raise exception 'Invalid task priority' using errcode = '22023';
  end if;

  assignee := nullif(btrim(coalesce(p_changes ->> 'assigned_label', '')), '');
  if assignee is not null and length(assignee) > 120 then
    raise exception 'Assignee label too long' using errcode = '22023';
  end if;

  action_txt := nullif(btrim(coalesce(p_changes ->> 'next_action', '')), '');
  if action_txt is not null and length(action_txt) > 1000 then
    raise exception 'Next action too long' using errcode = '22023';
  end if;

  notes_txt := nullif(btrim(coalesce(p_changes ->> 'notes', '')), '');
  if notes_txt is not null and length(notes_txt) > 2500 then
    raise exception 'Notes too long' using errcode = '22023';
  end if;

  due_txt := nullif(btrim(coalesce(p_changes ->> 'due_date', '')), '');
  if due_txt is not null then
    if due_txt !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Invalid due date format' using errcode = '22023';
    end if;
    due_date := due_txt::date;
    if to_char(due_date, 'YYYY-MM-DD') <> due_txt then
      raise exception 'Invalid due calendar date' using errcode = '22023';
    end if;
  end if;

  fup_txt := nullif(btrim(coalesce(p_changes ->> 'follow_up_date', '')), '');
  if fup_txt is not null then
    if fup_txt !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Invalid follow-up date format' using errcode = '22023';
    end if;
    fup_date := fup_txt::date;
    if to_char(fup_date, 'YYYY-MM-DD') <> fup_txt then
      raise exception 'Invalid follow-up calendar date' using errcode = '22023';
    end if;
  end if;

  prop_id := nullif(btrim(coalesce(p_changes ->> 'property_id', '')), '')::uuid;
  unit_id := nullif(btrim(coalesce(p_changes ->> 'unit_id', '')), '')::uuid;
  lease_id := nullif(btrim(coalesce(p_changes ->> 'lease_id', '')), '')::uuid;
  case_id := nullif(btrim(coalesce(p_changes ->> 'renewal_case_id', '')), '')::uuid;

  if prop_id is not null and not exists (select 1 from public.properties p where p.id = prop_id) then
    raise exception 'Selected property not found' using errcode = '22023';
  end if;
  if unit_id is not null and not exists (
    select 1 from public.units u where u.id = unit_id and (prop_id is null or u.property_id = prop_id)
  ) then
    raise exception 'Selected unit does not match property' using errcode = '22023';
  end if;
  if case_id is not null and not exists (
    select 1 from public.renewal_cases rc
    where rc.id = case_id
      and (prop_id is null or rc.property_id is null or rc.property_id = prop_id)
      and (unit_id is null or rc.unit_id is null or rc.unit_id = unit_id)
  ) then
    raise exception 'Selected renewal case does not match property/unit' using errcode = '22023';
  end if;

  details := coalesce(old_row.intake_details, '{}'::jsonb);
  if action_txt is null then
    details := details - 'next_action';
  else
    details := details || jsonb_build_object('next_action', action_txt);
  end if;

  if due_txt is null then
    details := details - 'due';
  else
    details := details || jsonb_build_object(
      'due',
      jsonb_build_object('date', due_txt, 'time', null, 'timezone', 'America/New_York', 'original_text', due_txt)
    );
  end if;

  if fup_txt is null then
    details := details - 'follow_up';
  else
    details := details || jsonb_build_object(
      'follow_up',
      jsonb_build_object('date', fup_txt, 'time', null, 'timezone', 'America/New_York', 'original_text', fup_txt)
    );
  end if;

  update public.ops_tasks
  set property_id = prop_id,
      unit_id = unit_id,
      lease_id = lease_id,
      renewal_case_id = case_id,
      task_title = title,
      status = st,
      priority = prio,
      assigned_label = assignee,
      due_at = case when due_txt is null then null else old_row.due_at end,
      completed_at = case
        when st = 'completed' then coalesce(old_row.completed_at, clock_timestamp())
        else null
      end,
      notes = notes_txt,
      intake_details = details
  where id = p_task
    and updated_at = p_expected_updated_at
  returning * into saved;

  if not found then
    raise exception 'This task changed elsewhere. Refresh and review the saved version before saving again.'
      using errcode = '40001';
  end if;

  insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
  values (
    'task',
    saved.id,
    'task_updated_from_today',
    actor,
    'Reviewed task edit saved',
    jsonb_build_object(
      'reviewed_version', p_expected_updated_at,
      'before', jsonb_build_object('task_title', old_row.task_title, 'status', old_row.status, 'priority', old_row.priority),
      'after', jsonb_build_object('task_title', saved.task_title, 'status', saved.status, 'priority', saved.priority)
    )
  );

  return jsonb_build_object(
    'task_id', saved.id,
    'updated_at', saved.updated_at,
    'status', saved.status,
    'property_id', saved.property_id,
    'unit_id', saved.unit_id,
    'lease_id', saved.lease_id,
    'renewal_case_id', saved.renewal_case_id
  );
end;
$$;

revoke all on function public.ops_task_update_v1(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.ops_task_update_v1(uuid, timestamptz, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- PART 3: ops_task_set_archived (V1 task_cleanup_v1.sql)
-- Preserves saved status and audit history; requires microsecond version check
-- ----------------------------------------------------------------------------
create or replace function public.ops_task_set_archived(
  p_task uuid,
  p_expected_updated_at timestamptz,
  p_archived boolean
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  saved public.ops_tasks%rowtype;
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships
    where user_id = actor and is_active and role in ('admin', 'editor')
  ) then
    raise exception 'Active editor access required' using errcode = '42501';
  end if;

  if p_task is null or p_expected_updated_at is null or p_archived is null then
    raise exception 'Task, expected version, and archive state are required' using errcode = '22023';
  end if;

  update public.ops_tasks t
  set archived_at = case when p_archived then clock_timestamp() else null end,
      archived_by = case when p_archived then actor else null end
  where t.id = p_task
    and t.updated_at = p_expected_updated_at
    and (t.archived_at is not null) is distinct from p_archived
  returning * into saved;

  if not found then
    raise exception 'Task changed elsewhere or is already in that archive state. Refresh before retrying.'
      using errcode = '40001';
  end if;

  insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary, event_metadata)
  values (
    'task',
    saved.id,
    case when p_archived then 'task_archived' else 'task_restored' end,
    actor,
    case when p_archived then 'Task archived from reviewed execution' else 'Task restored from archive' end,
    jsonb_build_object(
      'archive_state', case when p_archived then 'archived' else 'restored' end,
      'reviewed_task_version', p_expected_updated_at,
      'preserved_status', saved.status
    )
  );

  return jsonb_build_object(
    'task_id', saved.id,
    'archived_at', saved.archived_at,
    'updated_at', saved.updated_at
  );
end;
$$;

revoke all on function public.ops_task_set_archived(uuid, timestamptz, boolean) from public, anon;
grant execute on function public.ops_task_set_archived(uuid, timestamptz, boolean) to authenticated;

-- ----------------------------------------------------------------------------
-- PART 4: ops_intake_private + public.ops_task_intake
-- Ported from V1 task_intake_v1.sql + task_cleanup_v1.sql + 20261123030000
-- (Includes completed_by & label on activities + archived-task guard + idempotent receipts)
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

-- NOTE FOR PHASE 1C-B REVIEWER:
-- Copy ops_intake_private.assert, ops_intake_private.check_fields, and
-- ops_intake_private.run verbatim from Oaktown-ops@d1c01a3:
--   1) supabase/schema/task_intake_v1.sql
--   2) supabase/schema/task_cleanup_v1.sql (archived-task check + receipt projection)
--   3) supabase/migrations/20261123030000_reviewed_activity_performer.sql
-- Re-confirm `tenancy_id` / `lease_id` columns from Section 2 preflight output
-- before executing ops_intake_private.run + public.ops_task_intake.

-- ----------------------------------------------------------------------------
-- PART 5: Native Staff-Only ops_morning_plan (NO OAuth/MCP/clients/consents)
-- Preserves read-only `head` for Viewer/Editor/Admin; enables native staff
-- `prepare`, `review`, `approve`, `status`, `pending`, `get`, `list` for Admin/Editor.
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

create unique index if not exists ops_plan_requests_one_successor_per_day
  on ops_plan_private.plan_requests (work_date, coalesce(expected_event_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where receipt is not null;

-- NOTE FOR PHASE 1C-B REVIEWER:
-- Port ops_agent_private.{plan_hash, plan_validate, plan_latest, plan_event,
-- guard_plan_approval, morning_plan} from Oaktown-ops@d1c01a3
-- `supabase/migrations/20261116012926_morning_plan_review_authorization.sql`
-- into `ops_plan_private` with ONLY the native `authenticated` staff branch:
--   - REMOVE `oaktown_task_agent`, `auth.oauth_consents`, `clients`, `plan_consents`, `submit`, `configure`, `capabilities`, `consent`.
--   - KEEP `head` allowed for active `viewer`, `editor`, and `admin`.
--   - RESTRICT `prepare`, `review`, `approve`, `status`, `pending`, `get`, `list` to active `admin`/`editor` native sessions.
--   - KEEP `ops_plan_approval_guard` trigger on `public.ops_events` so direct client inserts of `morning_plan_approved_v1` fail with `42501`.

commit;
```

---

## 5. Rollback Plan (Staging Only)

If Phase 1C-B verification reveals any regression on Staging:
1. Run rollback SQL in a single transaction to drop the new write RPCs/private schemas and restore the Phase 1B `STABLE` read-only `public.ops_morning_plan(head)` stub:
```sql
begin;
drop trigger if exists ops_plan_approval_guard on public.ops_events;
drop function if exists public.ops_task_update_v1(uuid, timestamptz, jsonb);
drop function if exists public.ops_task_set_archived(uuid, timestamptz, boolean);
drop function if exists public.ops_task_intake(text, uuid, jsonb);
drop schema if exists ops_intake_private cascade;
drop schema if exists ops_plan_private cascade;
drop policy if exists ops_tasks_editor_insert on public.ops_tasks;
drop policy if exists ops_tasks_editor_update on public.ops_tasks;
drop policy if exists ops_events_editor_insert on public.ops_events;
-- Re-install Phase 1B read-only ops_morning_plan(head) stub from 20261207193908_v2_staging_readonly_foundation.
commit;
```
2. Keep `ops_tasks.archived_at` / `archived_by` nullable columns in place (additive, non-breaking) unless a full Staging snapshot restore is requested.
3. Confirm `VITE_SUPABASE_STAGING_WRITE_TEST_ENABLED=false` in client environments.

---

## 6. Post-Apply Verification Queries (Phase 1C-B Checklist)

After applying the reviewed SQL in Phase 1C-B (never during Phase 1C-A):
1. **Anonymous role:** confirm `anon` receives permission denied on `ops_tasks`, `ops_events`, `ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, and `ops_morning_plan`.
2. **Existing Viewer accounts (unchanged):** confirm `SELECT` reads and `ops_morning_plan('head', ...)` succeed, and EVERY write RPC (`ops_task_intake`, `ops_task_update_v1`, `ops_task_set_archived`, `ops_morning_plan('prepare' | 'review' | 'approve')`) fails with `42501`.
3. **Dedicated fictional-test Editor account:** confirm reviewed create, edit (12-key `ops_task_update_v1`), stale version conflict (`40001`), identical `batch_ref` replay idempotency, changed payload `batch_ref` rejection, work activity recording (`completed_by`), archive/restore preserving status, archived-task edit rejection (`22023`), and SOD `prepare` → `review` → `approve` → `head` readback verification (plus competing approval `40001` rejection and direct `ops_events` forgery `42501` rejection).
4. **Cleanup:** archive/clean up fictional test fixtures or keep them explicitly tagged `[STAGING TEST]`.
