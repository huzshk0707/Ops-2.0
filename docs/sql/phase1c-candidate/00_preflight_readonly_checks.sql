-- ============================================================================
-- PHASE 1C-B PREFLIGHT READ-ONLY INSPECTION QUERIES
-- Target: Dedicated Staging ONLY (plfzlbuoqqxfckslfrev.supabase.co)
-- Status: READ-ONLY — Execute BEFORE reviewing or applying candidate SQL.
--         Save sanitized output (zero emails, zero keys, zero tenant PII) as
--         the Staging Schema Manifest pre-gate before Phase 1C-B apply.
-- Production (wjdzaexhhjsjtdgxivyw.supabase.co): STRICTLY PROHIBITED.
-- ============================================================================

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
select tc.table_name, tc.constraint_name, tc.constraint_type
from information_schema.table_constraints tc
where tc.table_schema = 'public'
  and tc.table_name in (
    'staff_memberships', 'properties', 'units', 'tenancies', 'leases', 'renewal_cases', 'ops_tasks', 'ops_events'
  )
order by tc.table_name, tc.constraint_name;

select schemaname, tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename in ('ops_tasks', 'ops_events', 'renewal_cases', 'leases', 'units', 'tenancies')
order by tablename, indexname;

-- 4. Existing table privileges and RLS policies
select grantee, table_schema, table_name, privilege_type
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('staff_memberships', 'properties', 'units', 'tenancies', 'leases', 'renewal_cases', 'ops_tasks', 'ops_events')
  and grantee in ('public', 'anon', 'authenticated')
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
       p.provolatile as volatility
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
