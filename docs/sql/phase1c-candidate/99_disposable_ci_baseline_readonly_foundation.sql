-- ============================================================================
-- SYNTHETIC DISPOSABLE CI BASELINE ONLY (NOT A LIVE STAGING SCHEMA DUMP)
--
-- PURPOSE:
--   Reproduces the known read-only Staging foundation + minimal Supabase auth
--   primitives inside a disposable local/CI PostgreSQL 16+ database named
--   `oaktown_disposable_ci` so the Phase 1C candidate SQL and rollback scripts
--   can be tested end-to-end without touching Staging or Production.
--
-- HONESTY NOTE:
--   Live Staging (`20261207193908_v2_staging_readonly_foundation`) has NOT been
--   directly dumped via pg_catalog in Phase 1C-A. Before applying candidate SQL
--   to Staging in Phase 1C-B, extract the real sanitized Staging Schema Manifest
--   using `00_preflight_readonly_checks.sql` and reconcile any column diff.
-- ============================================================================

begin;

-- Fail closed if run outside disposable CI database
do $$
begin
  if current_database() <> 'oaktown_disposable_ci' then
    raise exception 'Refusing to initialize synthetic CI baseline on database "%" (expected oaktown_disposable_ci)', current_database();
  end if;
end;
$$;

create extension if not exists pgcrypto;

-- Minimal Supabase-like roles
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
end;
$$;

grant usage on schema public to anon, authenticated;

-- Minimal Supabase auth schema & helpers
create schema if not exists auth;
grant usage on schema auth to anon, authenticated;

create table if not exists auth.users (
  id uuid primary key,
  email text not null unique
);

create table if not exists auth.sessions (
  id uuid primary key,
  user_id uuid not null references auth.users(id),
  not_after timestamptz,
  oauth_client_id uuid
);

revoke all on auth.users from public, anon, authenticated;
revoke all on auth.sessions from public, anon, authenticated;

create or replace function auth.uid()
returns uuid
language sql
stable
set search_path = ''
as $$
  select nullif(
    coalesce(
      nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub',
      ''
    ),
    ''
  )::uuid;
$$;

grant execute on function auth.uid() to anon, authenticated;

-- Core operational tables reproducing V1 + known Staging read-only foundation
create table if not exists public.staff_memberships (
  user_id uuid primary key references auth.users(id),
  role text not null check (role in ('admin', 'editor', 'viewer')),
  is_active boolean not null default true,
  display_name text not null
);

create table if not exists public.properties (
  id uuid primary key default gen_random_uuid(),
  street_address text not null,
  city text,
  state text
);

create table if not exists public.units (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id),
  unit_label text not null,
  unique (id, property_id)
);

create table if not exists public.tenancies (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id),
  unique (id, unit_id)
);

create table if not exists public.leases (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id),
  tenancy_id uuid references public.tenancies(id),
  unique (id, unit_id),
  unique (id, tenancy_id)
);

create table if not exists public.renewal_cases (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id),
  unit_id uuid references public.units(id),
  tenancy_id uuid references public.tenancies(id),
  lease_id uuid references public.leases(id)
);

create table if not exists public.ops_tasks (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id),
  unit_id uuid references public.units(id),
  tenancy_id uuid references public.tenancies(id),
  lease_id uuid references public.leases(id),
  renewal_case_id uuid references public.renewal_cases(id),
  workflow_key text not null default 'general',
  task_code text,
  parent_task_id uuid references public.ops_tasks(id),
  task_title text not null,
  status text not null default 'pending',
  priority text not null default 'normal',
  assigned_user_id uuid references auth.users(id),
  assigned_label text,
  due_at timestamptz,
  completed_at timestamptz,
  notes text,
  intake_details jsonb not null default '{}'::jsonb,
  source_task_key text,
  updated_at timestamptz not null default clock_timestamp()
);

create table if not exists public.ops_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  entity_id uuid,
  event_type text not null,
  actor_id uuid references auth.users(id),
  occurred_at timestamptz not null default clock_timestamp(),
  summary text,
  event_metadata jsonb not null default '{}'::jsonb
);

-- Prior read-only foundation RLS & SELECT-only grants
alter table public.staff_memberships enable row level security;
alter table public.properties enable row level security;
alter table public.units enable row level security;
alter table public.tenancies enable row level security;
alter table public.leases enable row level security;
alter table public.renewal_cases enable row level security;
alter table public.ops_tasks enable row level security;
alter table public.ops_events enable row level security;

revoke all on public.staff_memberships, public.properties, public.units, public.tenancies,
  public.leases, public.renewal_cases, public.ops_tasks, public.ops_events
  from public, anon, authenticated;

grant select on public.staff_memberships, public.properties, public.units, public.tenancies,
  public.leases, public.renewal_cases, public.ops_tasks, public.ops_events
  to authenticated;

create policy staff_memberships_self_select on public.staff_memberships
  for select to authenticated
  using (user_id = (select auth.uid()));

create policy properties_active_staff_select on public.properties
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy units_active_staff_select on public.units
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy tenancies_active_staff_select on public.tenancies
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy leases_active_staff_select on public.leases
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy renewal_cases_active_staff_select on public.renewal_cases
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy ops_tasks_active_staff_select on public.ops_tasks
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

create policy ops_events_active_staff_select on public.ops_events
  for select to authenticated
  using (exists (select 1 from public.staff_memberships m where m.user_id = (select auth.uid()) and m.is_active));

-- Prior Phase 1B read-only ops_morning_plan(head) stub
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
begin
  if actor is null or not exists (
    select 1 from public.staff_memberships m where m.user_id = actor and m.is_active = true
  ) then
    raise exception 'Active staff access required' using errcode = '42501';
  end if;
  if action is distinct from 'head' then
    raise exception 'Staging read-only foundation supports action=head only' using errcode = '42501';
  end if;
  work_day := (payload ->> 'work_date')::date;
  return jsonb_build_object(
    'schema_version', 'oaktown.daily-plan-head.v1',
    'work_date', to_char(work_day, 'YYYY-MM-DD'),
    'approval_id', null,
    'event', null
  );
end;
$$;

revoke all on function public.ops_morning_plan(text, jsonb) from public, anon;
grant execute on function public.ops_morning_plan(text, jsonb) to authenticated;

-- Purely fictional CI test users, sessions, portfolio records, and tasks
insert into auth.users (id, email) values
  ('10000000-0000-4000-8000-000000000001', 'viewer1.ci@oaktown-fictional.example'),
  ('10000000-0000-4000-8000-000000000002', 'viewer2.ci@oaktown-fictional.example'),
  ('10000000-0000-4000-8000-000000000003', 'editor.ci@oaktown-fictional.example'),
  ('10000000-0000-4000-8000-000000000004', 'inactive.ci@oaktown-fictional.example');

insert into auth.sessions (id, user_id, not_after) values
  ('20000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', clock_timestamp() + interval '4 hours'),
  ('20000000-0000-4000-8000-000000000002', '10000000-0000-4000-8000-000000000002', clock_timestamp() + interval '4 hours'),
  ('20000000-0000-4000-8000-000000000003', '10000000-0000-4000-8000-000000000003', clock_timestamp() + interval '4 hours'),
  ('20000000-0000-4000-8000-000000000005', '10000000-0000-4000-8000-000000000003', clock_timestamp() + interval '4 hours'),
  ('20000000-0000-4000-8000-000000000004', '10000000-0000-4000-8000-000000000004', clock_timestamp() + interval '4 hours');

insert into public.staff_memberships (user_id, role, is_active, display_name) values
  ('10000000-0000-4000-8000-000000000001', 'viewer', true, 'Fictional Viewer 1'),
  ('10000000-0000-4000-8000-000000000002', 'viewer', true, 'Fictional Viewer 2'),
  ('10000000-0000-4000-8000-000000000003', 'editor', true, 'Fictional Editor'),
  ('10000000-0000-4000-8000-000000000004', 'editor', false, 'Fictional Inactive Staff');

insert into public.properties (id, street_address, city, state) values
  ('30000000-0000-4000-8000-000000000001', '412 Fictional Maple Court', 'Pittsburgh', 'PA'),
  ('30000000-0000-4000-8000-000000000002', '88 Fictional Cedar Row', 'Pittsburgh', 'PA');

insert into public.units (id, property_id, unit_label) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Unit 2B'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'Unit 1A');

insert into public.tenancies (id, unit_id) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001');

insert into public.leases (id, unit_id, tenancy_id) values
  ('60000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001');

insert into public.renewal_cases (id, property_id, unit_id, tenancy_id, lease_id) values
  ('70000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', '60000000-0000-4000-8000-000000000001');

-- Seed task with explicit Eastern due_at (2026-12-15 17:00:00 America/New_York = 22:00:00Z)
-- and assigned_user_id + tenancy_id so we can verify due_at preservation/clearing,
-- tenancy_id clearing on unit/lease change, and assigned_user_id clearing on assignee change!
insert into public.ops_tasks (
  id, property_id, unit_id, tenancy_id, lease_id, renewal_case_id,
  workflow_key, task_code, task_title, status, priority,
  assigned_user_id, assigned_label, due_at, notes, intake_details, updated_at
) values (
  '80000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  '50000000-0000-4000-8000-000000000001',
  '60000000-0000-4000-8000-000000000001',
  '70000000-0000-4000-8000-000000000001',
  'renewal',
  'OAK-CI-01',
  'Fictional Maple Court Unit 2B deposit verification',
  'in_progress',
  'high',
  '10000000-0000-4000-8000-000000000003',
  'Huzy',
  '2026-12-15 17:00:00 America/New_York'::timestamptz,
  'Initial fictional note',
  '{"next_action":"Verify cleared balance in REI Hub","due":{"date":"2026-12-15","time":"17:00","timezone":"America/New_York","original_text":"Dec 15 5pm ET"}}'::jsonb,
  '2026-12-12T18:00:00.123456Z'::timestamptz
);

commit;
