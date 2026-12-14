-- ============================================================================
-- PHASE 1C-B PREFLIGHT READ-ONLY INSPECTION QUERIES
-- Target: Dedicated Staging ONLY (plfzlbuoqqxfckslfrev.supabase.co)
-- Status: READ-ONLY — Execute BEFORE reviewing or applying candidate SQL.
--         Save sanitized output (zero emails, zero keys, zero tenant PII) as
--         the Staging Schema Manifest pre-gate before Phase 1C-B apply.
-- Production (wjdzaexhhjsjtdgxivyw.supabase.co): STRICTLY PROHIBITED.
-- ============================================================================

begin read only;

-- 1. Installed migrations
select version, name
from supabase_migrations.schema_migrations
order by version;

-- 2. Exact columns, types, nullability, and defaults on core tables
select table_schema, table_name, ordinal_position, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in (
    'staff_memberships',
    'properties',
    'units',
    'tenancies',
    'leases',
    'renewal_cases',
    'ops_tasks',
    'ops_events'
  )
order by table_name, ordinal_position;

-- 3. Existing constraints and indexes
select c.conrelid::regclass as target_table, c.conname, c.convalidated,
       pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.connamespace = 'public'::regnamespace
  and c.conrelid in (
    'public.staff_memberships'::regclass, 'public.properties'::regclass,
    'public.units'::regclass, 'public.renewal_cases'::regclass,
    'public.ops_tasks'::regclass, 'public.ops_events'::regclass
  )
order by c.conrelid::regclass::text, c.conname;

select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('properties', 'staff_memberships', 'ops_tasks', 'ops_events', 'renewal_cases', 'leases', 'units', 'tenancies')
order by tablename, indexname;

-- 4. Existing table privileges and RLS policies
select grantee, table_schema, table_name, privilege_type
from information_schema.table_privileges
where table_schema = 'public'
  and table_name in ('staff_memberships', 'properties', 'units', 'tenancies', 'leases', 'renewal_cases', 'ops_tasks', 'ops_events')
  and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
order by table_name, grantee, privilege_type;

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('staff_memberships', 'properties', 'units', 'tenancies', 'leases', 'renewal_cases', 'ops_tasks', 'ops_events')
order by tablename, policyname;

-- 5. Existing functions and triggers (including prior ops_morning_plan definition)
select n.nspname as schema_name,
       p.proname as function_name,
       pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer,
       p.provolatile as volatility, pg_get_userbyid(p.proowner) as owner,
       p.proacl, p.proconfig,
       case when p.oid = 'public.ops_morning_plan(text,jsonb)'::regprocedure
         then pg_get_functiondef(p.oid) end as prior_head
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'ops_task_private', 'ops_intake_private', 'ops_plan_private', 'ops_agent_private')
order by n.nspname, p.proname;

select event_object_table, trigger_name, action_timing, event_manipulation, action_statement
from information_schema.triggers
where trigger_schema = 'public'
order by event_object_table, trigger_name;

-- 6. Sanitized staff role counts (no emails, no user IDs)
select role, is_active, count(*) as member_count
from public.staff_memberships
group by role, is_active
order by role, is_active desc;

-- 7. Pre-migration record counts
select 'ops_tasks' as table_name, count(*) as row_count from public.ops_tasks
union all
select 'ops_events' as table_name, count(*) as row_count from public.ops_events;

-- 8. Object ownership, RLS and effective permission checks (no session rows).
select c.oid::regclass, pg_get_userbyid(c.relowner) as owner,
       c.relrowsecurity, c.relforcerowsecurity, c.relacl
from pg_class c
where (c.relnamespace = 'public'::regnamespace and c.relkind = 'r')
   or c.oid = 'auth.sessions'::regclass
order by c.oid::regclass::text;

select column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'auth' and table_name = 'sessions'
  and column_name in ('id','user_id','not_after','oauth_client_id');

select rolname, rolbypassrls, has_table_privilege(rolname,'auth.sessions','SELECT') as can_read,
       has_table_privilege(rolname,'auth.sessions','UPDATE') as can_lock
from pg_roles where rolname = 'postgres';

select extname, extnamespace::regnamespace, extversion
from pg_extension where extname = 'pgcrypto';

commit;
