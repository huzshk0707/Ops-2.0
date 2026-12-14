-- ============================================================================
-- SYNTHETIC DISPOSABLE CI BASELINE ONLY (NOT A LIVE STAGING SCHEMA DUMP)
--
-- PURPOSE:
--   Reproduces the known read-only Staging foundation + minimal Supabase auth
--   primitives inside a disposable local/CI PostgreSQL 16+ database named
--   `oaktown_disposable_ci` so the Phase 1C candidate SQL and rollback scripts
--   can be tested end-to-end without touching Staging or Production.
--
-- Six-table fixture from sanitized 2026-12-13 staging catalog metadata.
-- Only the auth primitives needed here are emulated. All records are fictional.
begin;

-- Fail closed if run outside disposable CI database
do $$
begin
  if current_database() <> 'oaktown_disposable_ci' then
    raise exception 'Refusing to initialize synthetic CI baseline on database "%" (expected oaktown_disposable_ci)', current_database();
  end if;
end;
$$;

create schema extensions;
create extension pgcrypto with schema extensions;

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

alter table auth.sessions enable row level security;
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

create table public.staff_memberships (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('admin','editor','viewer')),
  is_active boolean not null default true,
  added_at timestamptz not null default now()
);

create table public.properties (
  id uuid primary key default gen_random_uuid(),
  street_address text not null check (length(btrim(street_address)) > 0),
  unit text, city text not null check (length(btrim(city)) > 0),
  state text not null check (state ~ '^[A-Z]{2}$'),
  postal_code text not null check (postal_code ~ '^[0-9]{5}(-[0-9]{4})?$'),
  landlord_entity text,
  verification_status text not null default 'unverified' check (verification_status in ('unverified','verified')),
  import_source text not null default 'manual',
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  portfolio_id text, asset_class text, portfolio_state text, portfolio_notes text, portfolio_verified_at timestamptz,
  unique (street_address,city,state,postal_code)
);

create table public.units (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete restrict,
  unit_code text unique, unit_label text not null check (length(btrim(unit_label)) > 0),
  unit_class text not null default 'residential', occupancy_status text not null default 'unknown',
  workflow_type text, managed_by text,
  verification_status text not null default 'unverified'
    check (verification_status in ('unverified','source_confirmed','user_confirmed','document_verified')),
  notes text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique (id,property_id)
);

create table public.renewal_cases (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid references public.units(id) on delete restrict,
  tenancy_id uuid check (tenancy_id is null), lease_id uuid check (lease_id is null),
  oak_record_id text unique, category text, current_status text, action_status text not null default 'not_started',
  signature_status text, turbo_tenant_status text,
  fixed_offer_reference_usd numeric check (fixed_offer_reference_usd >= 0),
  m2m_offer_reference_usd numeric check (m2m_offer_reference_usd >= 0),
  date_basis text, next_action text, action_owner_label text, is_applicable boolean not null default true,
  notes text, verification_flags text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  property_id uuid references public.properties(id) on delete restrict,
  fixed_offer_raw text, m2m_offer_raw text, recorded_start date, recorded_end date,
  source_details jsonb not null default '{}' check (jsonb_typeof(source_details)='object'),
  check (property_id is not null or unit_id is not null),
  foreign key (unit_id,property_id) references public.units(id,property_id) on delete restrict
);

create table public.ops_tasks (
  id uuid primary key default gen_random_uuid(),
  property_id uuid references public.properties(id) on delete restrict,
  unit_id uuid references public.units(id) on delete restrict,
  tenancy_id uuid check (tenancy_id is null),
  renewal_case_id uuid references public.renewal_cases(id) on delete restrict,
  workflow_key text not null, task_title text not null check (length(btrim(task_title)) > 0),
  status text not null default 'pending', priority text not null default 'normal',
  assigned_user_id uuid references auth.users(id) on delete set null,
  assigned_label text, due_at timestamptz, completed_at timestamptz, evidence_ref text, notes text,
  source_task_key text unique, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  intake_details jsonb not null default '{}' check (jsonb_typeof(intake_details)='object'),
  archived_at timestamptz, archived_by uuid references auth.users(id),
  lease_id uuid check (lease_id is null), task_code text check (task_code ~ '^[MWA][0-9]{2}$'),
  parent_task_id uuid references public.ops_tasks(id) on delete restrict,
  check (parent_task_id is null or parent_task_id <> id),
  check (property_id is not null or unit_id is not null or renewal_case_id is not null or workflow_key='general'),
  foreign key (unit_id,property_id) references public.units(id,property_id) on delete restrict
);

create table public.ops_events (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null, entity_id uuid not null, event_type text not null,
  actor_id uuid references auth.users(id) on delete set null, occurred_at timestamptz not null default now(),
  summary text, evidence_ref text,
  event_metadata jsonb not null default '{}' check (jsonb_typeof(event_metadata)='object')
);

create index staging_tasks_updated on public.ops_tasks(updated_at,id);
create index staging_units_property on public.units(property_id);
create index staging_tasks_property on public.ops_tasks(property_id);
create index staging_events_entity on public.ops_events(entity_type,entity_id,occurred_at);
create index staging_tasks_unit on public.ops_tasks(unit_id);
create index staging_renewal_unit on public.renewal_cases(unit_id);

alter table public.staff_memberships enable row level security;
revoke all on public.staff_memberships from public, anon, authenticated;
grant select on public.staff_memberships to authenticated;
create policy own_active_membership on public.staff_memberships for select to authenticated
  using (user_id = (select auth.uid()) and is_active);

do $$
declare rel text;
begin
  foreach rel in array array['properties','units','renewal_cases','ops_tasks','ops_events'] loop
    execute format('alter table public.%I enable row level security', rel);
    execute format('revoke all on public.%I from public, anon, authenticated', rel);
    execute format('grant select on public.%I to authenticated', rel);
    execute format('create policy staging_active_staff_read on public.%I for select to authenticated
      using (exists (select 1 from public.staff_memberships s where s.user_id = (select auth.uid()) and s.is_active))', rel);
  end loop;
end;
$$;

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

insert into public.staff_memberships (user_id, role, is_active) values
  ('10000000-0000-4000-8000-000000000001', 'viewer', true),
  ('10000000-0000-4000-8000-000000000002', 'viewer', true),
  ('10000000-0000-4000-8000-000000000003', 'editor', true),
  ('10000000-0000-4000-8000-000000000004', 'editor', false);

insert into public.properties (id, street_address, city, state, postal_code) values
  ('30000000-0000-4000-8000-000000000001', '412 Fictional Maple Court', 'Pittsburgh', 'PA', '15201'),
  ('30000000-0000-4000-8000-000000000002', '88 Fictional Cedar Row', 'Pittsburgh', 'PA', '15201');

insert into public.units (id, property_id, unit_label) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', 'Unit 2B'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', 'Unit 1A');

insert into public.renewal_cases (id, property_id, unit_id, tenancy_id, lease_id) values
  ('70000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', null, null);

-- Seed task with explicit Eastern due_at (2026-12-15 17:00:00 America/New_York = 22:00:00Z)
-- and assigned_user_id so we can verify due_at preservation/clearing,
-- assigned_user_id clearing on assignee change!
insert into public.ops_tasks (
  id, property_id, unit_id, tenancy_id, lease_id, renewal_case_id,
  workflow_key, task_code, task_title, status, priority,
  assigned_user_id, assigned_label, due_at, notes, intake_details, updated_at
) values (
  '80000000-0000-4000-8000-000000000001',
  '30000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  null,
  null,
  '70000000-0000-4000-8000-000000000001',
  'renewal',
  'M01',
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

insert into public.ops_tasks (workflow_key,task_title,evidence_ref,source_task_key)
select 'general','Fictional task '||n,'fixture-'||n,'seed-'||n from generate_series(2,4) n;

insert into public.ops_events (entity_type,entity_id,event_type,evidence_ref)
select 'task',id,'fixture_created','fictional-evidence' from public.ops_tasks;

commit;
