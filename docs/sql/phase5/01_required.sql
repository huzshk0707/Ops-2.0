-- STAGING plfzlbuoqqxfckslfrev ONLY. Separate authorization required. One statement. Never replay.
do $oa5$
declare
  relation regclass;
  r record;
  prior jsonb := '{}';
  digest text;
  link text;
  permitted text[] := array['ops_directory_snapshot','ops_bill_reminders','ops_lease_references','ops_tool_review','ops_renewal_history','snapshot'];
begin
  perform set_config('search_path','pg_catalog',true);
  perform set_config('lock_timeout','5s',true);
  if current_user <> 'postgres' or not exists(select from pg_roles where rolname=current_user and rolbypassrls)
     or not has_table_privilege(current_user,'auth.sessions','SELECT')
     or not has_table_privilege(current_user,'auth.sessions','UPDATE')
     or exists(select from unnest(array['anon','authenticated']) u where has_schema_privilege(u,'public','CREATE'))
     or (select array_agg(version::text||'_'||name order by version) from supabase_migrations.schema_migrations)
        is distinct from array['20261207193908_v2_staging_readonly_foundation','20261213055130_phase1c_reviewed_execution_staging']
     or to_regnamespace('ops_directory') is not null or to_regnamespace('ops_bill_private') is not null
     or to_regclass('public.lease_reference_documents') is not null
     or (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p'))<>6
  then raise exception 'Stop: unexpected installation state or owner' using errcode='55000'; end if;
  perform id,user_id,not_after,oauth_client_id from auth.sessions limit 0;

  -- Hash the same 19 routines as the accepted Phase 1C disposable baseline, under pg_catalog.
  select encode(sha256(convert_to(string_agg(p.oid::regprocedure::text||':'||prosecdef::text||':'||
    coalesce(proconfig::text,'')||':'||prosrc,E'\n' order by p.oid::regprocedure::text collate "C"),'UTF8')),'hex')
  into digest from pg_proc p where pronamespace in ('public'::regnamespace,'ops_task_private'::regnamespace,
      'ops_intake_private'::regnamespace,'ops_plan_private'::regnamespace)
    and (pronamespace<>'public'::regnamespace or proname in ('ops_task_guard_parent','ops_touch_updated_at',
       'ops_stamp_event_attribution','ops_task_update_v1','ops_task_set_archived','ops_task_intake','ops_morning_plan'));
  if digest is distinct from '0a6fd0be5d6798889751b613f0186b35498d532e7e4932186dc7f092c421cdc1'
     or exists(select from pg_proc where pronamespace in ('public'::regnamespace,'ops_task_private'::regnamespace,
       'ops_intake_private'::regnamespace,'ops_plan_private'::regnamespace)
       and (pronamespace<>'public'::regnamespace or left(proname,4)='ops_')
       and (proowner<>'postgres'::regrole or has_function_privilege('anon',oid,'EXECUTE')
        or has_function_privilege('authenticated',oid,'EXECUTE') is distinct from
          (proname in ('morning_plan','ops_morning_plan','ops_task_intake','ops_task_set_archived','ops_task_update_v1','run','set_archived','update_v1'))))
  then raise exception 'Stop: Phase 1C routine drift' using errcode='55000'; end if;

  lock table public.staff_memberships,public.properties,public.units,public.renewal_cases,
    public.ops_tasks,public.ops_events,ops_intake_private.sessions,ops_intake_private.items,
    ops_intake_private.receipts,ops_plan_private.plan_requests in share row exclusive mode;
  if (select count(*) from public.staff_memberships)<>2
     or (select count(*) from public.staff_memberships where is_active and role='viewer')<>2
     or (select count(*) from public.ops_tasks)<>4 or (select count(*) from public.ops_events)<>4
     or (select count(*) from public.properties)<>2 or (select count(*) from public.units)<>2
     or (select count(*) from public.renewal_cases)<>1
     or exists(select task_code from public.ops_tasks where task_code is not null group by task_code having count(*)>1)
  then raise exception 'Stop: reconcile counts, roles or duplicate codes' using errcode='55000'; end if;

  foreach relation in array array['public.ops_tasks'::regclass,'public.renewal_cases'::regclass] loop
    foreach link in array array['lease_id','tenancy_id'] loop
      if not exists(select from pg_constraint c where c.conrelid=relation and c.contype='c' and c.convalidated
        and pg_get_expr(c.conbin,c.conrelid)=format('(%I IS NULL)',link))
      then raise exception 'Stop: missing null-only check'; end if;
    end loop;
  end loop;
  foreach relation in array array['public.staff_memberships'::regclass,'public.properties'::regclass,
    'public.units'::regclass,'public.renewal_cases'::regclass,'public.ops_tasks'::regclass,'public.ops_events'::regclass,
    'ops_intake_private.sessions'::regclass,'ops_intake_private.items'::regclass,
    'ops_intake_private.receipts'::regclass,'ops_plan_private.plan_requests'::regclass] loop
    if not exists(select from pg_class where oid=relation and relowner='postgres'::regrole and relrowsecurity)
       or has_any_column_privilege('anon',relation,'SELECT')
       or has_table_privilege('authenticated',relation,'SELECT') is distinct from (relation::text like 'public.%')
       or exists(select from unnest(array['anon','authenticated']) u where
          has_any_column_privilege(u,relation,'INSERT,UPDATE,REFERENCES') or has_table_privilege(u,relation,'TRIGGER,TRUNCATE,DELETE'))
    then raise exception 'Stop: foundation permissions on %',relation; end if;
    execute format('select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t))::text,''[]''),''UTF8'')),''hex'') from %s t',relation) into digest;
    prior:=prior||jsonb_build_object(relation::text,digest);
  end loop;
-- docs/sql/phase3-candidate/20261213090000_directory.sql  SHA-256 23317d8e246adf5887ea9105239f38a07a801754fb44e9743cd240261c849511
execute $unit$
-- Review only. Requires the six-table foundation + Phase 1C. No existing row or task link changes.
set local lock_timeout='5s';
do $$begin
 perform 'ops_plan_private.plan_context()'::regprocedure;
 perform 'public.ops_task_update_v1(uuid,timestamptz,jsonb)'::regprocedure;
 if exists(select from pg_class where oid in ('public.properties'::regclass,'public.units'::regclass)
 and (not relrowsecurity or has_table_privilege('authenticated',oid,'INSERT,UPDATE,DELETE')))
 then raise exception 'Unexpected portfolio permissions'; end if;
end$$;
create schema ops_directory;
revoke all on schema ops_directory from public, anon, authenticated;
create table ops_directory.property_addressees(
 property_id uuid primary key references public.properties(id),
 notice_addressee_text text not null check(length(btrim(notice_addressee_text)) between 1 and 500),
 includes_all_occupants boolean not null, named_people text[] not null default '{}',
 verification_status text not null default 'unverified'
);
-- V1 d1c01a3 relational subset, private and unseeded
create table ops_directory.property_aliases (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete restrict,
  alias text not null check(length(btrim(alias))>0),
  source_note text,
  created_at timestamptz not null default now()
);
create unique index property_alias_unique on ops_directory.property_aliases(property_id,lower(btrim(alias)));

create table ops_directory.unit_aliases (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete restrict,
  alias text not null check(length(btrim(alias))>0),
  source_note text,
  created_at timestamptz not null default now()
);
create unique index unit_alias_unique on ops_directory.unit_aliases(unit_id,lower(btrim(alias)));

create table ops_directory.people (
  id uuid primary key default gen_random_uuid(),
  source_person_key text unique,
  display_name text not null check(length(btrim(display_name))>0),
  email text,
  phone text,
  contact_verification text not null default 'unverified',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index people_email_idx on ops_directory.people(lower(btrim(email))) where email is not null;

create table ops_directory.tenancies (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete restrict,
  tenancy_kind text not null default 'residential',
  status text not null default 'unknown',
  move_in_date date,
  move_out_date date,
  status_basis text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint tenancies_date_order check(move_in_date is null or move_out_date is null or move_out_date>=move_in_date),
  unique(id, unit_id)
);
create index tenancies_unit_idx on ops_directory.tenancies(unit_id);

create table ops_directory.tenancy_people (
  id uuid primary key default gen_random_uuid(),
  tenancy_id uuid not null references ops_directory.tenancies(id) on delete restrict,
  person_id uuid not null references ops_directory.people(id) on delete restrict,
  party_role text not null default 'tenant',
  from_date date,
  to_date date,
  created_at timestamptz not null default now(),
  unique(tenancy_id,person_id,party_role)
);
create index tenancy_people_person_idx on ops_directory.tenancy_people(person_id);

create table ops_directory.leases (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete restrict,
  tenancy_id uuid,
  source_lease_key text unique,
  lease_label text,
  contract_kind text not null default 'residential',
  lease_status text not null default 'unverified',
  source_status text,
  term_start date,
  term_end date,
  date_basis text,
  signature_status text not null default 'unverified',
  signed_document_ref text,
  turbo_tenant_status text not null default 'unverified',
  verification_status text not null default 'unverified',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (tenancy_id,unit_id) references ops_directory.tenancies(id,unit_id) on delete restrict,
  constraint leases_term_order check(term_start is null or term_end is null or term_end>=term_start)
);
create index leases_unit_idx on ops_directory.leases(unit_id);
create index leases_tenancy_idx on ops_directory.leases(tenancy_id);
create index leases_term_end_idx on ops_directory.leases(term_end);

create table ops_directory.lease_signatures (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references ops_directory.leases(id) on delete restrict,
  person_id uuid references ops_directory.people(id) on delete restrict,
  signer_name text,
  signer_role text not null default 'tenant',
  signature_status text not null default 'not_confirmed',
  requested_at timestamptz,
  signed_at timestamptz,
  method text,
  evidence_ref text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint signature_person_or_name check(person_id is not null or nullif(btrim(signer_name),'') is not null)
);
create index lease_signatures_lease_idx on ops_directory.lease_signatures(lease_id);

create table ops_directory.rent_schedules (
  id uuid primary key default gen_random_uuid(),
  lease_id uuid not null references ops_directory.leases(id) on delete restrict,
  amount_usd numeric(12,2) not null check(amount_usd>=0),
  billing_period text not null default 'monthly',
  effective_from date,
  effective_to date,
  rent_kind text not null default 'contracted',
  verification_status text not null default 'unverified',
  approved_by text,
  source_reference text,
  turbo_tenant_applied_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint rent_dates_order check(effective_from is null or effective_to is null or effective_to>=effective_from)
);
create index rent_schedules_lease_idx on ops_directory.rent_schedules(lease_id);

create table ops_directory.bookings (
  id uuid primary key default gen_random_uuid(),
  unit_id uuid not null references public.units(id) on delete restrict,
  source_booking_key text unique,
  booking_label text,
  guest_person_id uuid references ops_directory.people(id) on delete restrict,
  check_in date,
  check_out date,
  status text not null default 'unverified',
  source_status text,
  verification_status text not null default 'unverified',
  platform text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint booking_dates_order check(check_in is null or check_out is null or check_out>=check_in)
);
create index bookings_unit_idx on ops_directory.bookings(unit_id);


create index on ops_directory.bookings(guest_person_id);
create index on ops_directory.lease_signatures(person_id);
create index on ops_directory.leases(tenancy_id,unit_id);
alter table ops_directory.leases add unique(id,unit_id), add unique(id,tenancy_id);
revoke all on all tables in schema ops_directory from public,anon,authenticated;
do $$declare r record; begin
 for r in select tablename from pg_tables where schemaname='ops_directory' loop
  execute format('alter table ops_directory.%I enable row level security',r.tablename);
 end loop;
end$$;
create trigger ops_property_updated before update on public.properties
 for each row execute function public.ops_touch_updated_at();

-- V1 20261027074540. Definer + native session check instead of direct table grants.
create function public.save_property(p_id uuid,p_expected_updated_at timestamptz,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare saved public.properties; recipient text; existing_recipient text;
begin
 perform ops_plan_private.plan_context();
 if exists (select from jsonb_each_text(p_data) where length(value)>500)
  or p_data - array['street_address','city','state','postal_code','unit','landlord_entity','tenant'] <> '{}'::jsonb
  or exists(select from jsonb_each(p_data) where jsonb_typeof(value) not in ('string','null'))
 then raise exception 'Invalid property fields' using errcode='22023'; end if;
 if not exists(select 1 from public.staff_memberships where user_id=auth.uid() and is_active and role in ('admin','editor'))
 then raise exception 'Property editing is not approved.' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'Invalid property data.'; end if;
 recipient=coalesce(btrim(p_data->>'tenant'),'');
 if length(recipient)>500 then raise exception 'Notice addressee must be 500 characters or fewer.'; end if;
 if p_id is null then
  insert into public.properties(street_address,unit,city,state,postal_code,landlord_entity)
  values(btrim(p_data->>'street_address'),nullif(btrim(p_data->>'unit'),''),btrim(p_data->>'city'),upper(btrim(p_data->>'state')),btrim(p_data->>'postal_code'),nullif(btrim(p_data->>'landlord_entity'),''))
  returning * into saved;
 else
  update public.properties
  set street_address=btrim(p_data->>'street_address'),
   unit=nullif(btrim(p_data->>'unit'),''),
   city=btrim(p_data->>'city'),state=upper(btrim(p_data->>'state')),
   postal_code=btrim(p_data->>'postal_code'),
   landlord_entity=nullif(btrim(p_data->>'landlord_entity'),''),
   verification_status='unverified'
  where id=p_id and updated_at=p_expected_updated_at
  returning * into saved;
  if not found then raise exception 'This property changed elsewhere. Refresh the directory before saving.' using errcode='40001'; end if;
 end if;
 if recipient<>'' then
  insert into ops_directory.property_addressees(property_id,notice_addressee_text,includes_all_occupants)
  values(saved.id,recipient,recipient ~* '\mall occupants\M')
  on conflict(property_id) do update
   set notice_addressee_text=excluded.notice_addressee_text,
       includes_all_occupants=excluded.includes_all_occupants,
       named_people='{}',verification_status='unverified';
 end if;
 select notice_addressee_text into existing_recipient from ops_directory.property_addressees where property_id=saved.id;
 select * into saved from public.properties where id=saved.id;
 insert into public.ops_events(entity_type,entity_id,event_type,summary)
 values('property',saved.id,case when p_id is null then 'property_created' else 'property_updated' end,'Property reviewed');
 return jsonb_build_object('property',to_jsonb(saved),'notice_addressee_text',coalesce(existing_recipient,''));
end $$;
revoke all on function public.save_property(uuid,timestamptz,jsonb) from public,anon;
grant execute on function public.save_property(uuid,timestamptz,jsonb) to authenticated;

-- A single consistent snapshot. No private notes, signed links or balances.
create function public.ops_directory_snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform ops_plan_private.plan_context();
 return jsonb_build_object(
  'properties', coalesce((select jsonb_agg(r) from (select id,street_address,unit,city,state,postal_code,landlord_entity,portfolio_state,updated_at from public.properties) r),'[]'),
  'units', coalesce((select jsonb_agg(r) from (select id,property_id,unit_label,unit_code,unit_class,occupancy_status,managed_by,verification_status from public.units) r),'[]'),
  'addressees', coalesce((select jsonb_agg(r) from (select property_id,notice_addressee_text from ops_directory.property_addressees) r),'[]'),
  'propertyAliases', coalesce((select jsonb_agg(r) from (select property_id,alias from ops_directory.property_aliases) r),'[]'),
  'unitAliases', coalesce((select jsonb_agg(r) from (select unit_id,alias from ops_directory.unit_aliases) r),'[]'),
  'people', coalesce((select jsonb_agg(r) from (select id,display_name,email,phone,contact_verification from ops_directory.people) r),'[]'),
  'tenancies', coalesce((select jsonb_agg(r) from (select id,unit_id,status from ops_directory.tenancies) r),'[]'),
  'parties', coalesce((select jsonb_agg(r) from (select person_id,tenancy_id,party_role,to_date from ops_directory.tenancy_people) r),'[]'),
  'leases', coalesce((select jsonb_agg(r) from (select id,unit_id,tenancy_id,source_lease_key,lease_label,lease_status,term_start,term_end,verification_status from ops_directory.leases) r),'[]'),
  'bookings', coalesce((select jsonb_agg(r) from (select unit_id,source_booking_key,booking_label,status,check_in,check_out from ops_directory.bookings) r),'[]')
 );
end$$;
revoke all on function public.ops_directory_snapshot() from public,anon;
grant execute on function public.ops_directory_snapshot() to authenticated;
$unit$;
-- docs/sql/phase3-candidate/20261213091000_renewals.sql  SHA-256 edfab1b62ea58bc9448cac147561aba892ef4ca6e3efeec7fe13c1938d355611
execute $unit$
-- Candidate only. Preserve V1 event shape without direct browser writes or check/append races.
set local lock_timeout='5s';
create function public.ops_record_renewal(p_case uuid,p_metadata jsonb)
returns uuid language plpgsql security definer set search_path='' as $$
declare prev uuid; saved uuid; staff jsonb:=ops_plan_private.plan_context();
begin
 if (staff->>'staff_role') not in ('admin','editor') then raise insufficient_privilege; end if;
 if jsonb_typeof(p_metadata) is distinct from 'object'
   or p_metadata->'version' is distinct from '1'::jsonb
   or not p_metadata ?& array['status','next_action','note','message','previous_event_id']
   or p_metadata-array['version','status','next_action','note','message','previous_event_id']<>'{}'::jsonb
   or exists(select from jsonb_each(p_metadata) where key<>'version' and jsonb_typeof(value) not in ('string','null'))
   or coalesce(p_metadata->>'status','') not in ('unreviewed','not_started','preparing','ready_to_send','sent_for_signature','awaiting_signatures','partially_signed','signed','completed','follow_up_needed','on_hold','month_to_month','declined')
   or length(p_metadata->>'message')>500 or length(p_metadata->>'next_action')>500 or length(p_metadata->>'note')>2000
   or btrim(concat(p_metadata->>'message',p_metadata->>'next_action',p_metadata->>'note'))=''
 then raise exception 'Invalid renewal update' using errcode='22023'; end if;
 perform 1 from public.renewal_cases where id=p_case for update;
 if not found then raise exception 'Case missing' using errcode='22023'; end if;
 select id into prev from public.ops_events where entity_type='renewal_case' and entity_id=p_case
 and event_type='renewal_progress_updated' order by occurred_at desc,id desc limit 1;
 if prev::text is distinct from p_metadata->>'previous_event_id' then
   raise exception 'Reload and review the latest event' using errcode='40001'; end if;
 insert into public.ops_events(entity_type,entity_id,event_type,actor_id,summary,event_metadata)
 values('renewal_case',p_case,'renewal_progress_updated',auth.uid(),coalesce(p_metadata->>'message','Manual update: '||(p_metadata->>'status')),p_metadata)
 returning id into saved;
 return saved;
end$$;
revoke all on function public.ops_record_renewal(uuid,jsonb) from public,anon;
grant execute on function public.ops_record_renewal(uuid,jsonb) to authenticated;
$unit$;
-- docs/sql/phase3-candidate/20261213092000_import.sql  SHA-256 720cb3b4b617fce2cb38e6d26ffc368419321e0f5389433d68e635ee051fce9d
execute $unit$
-- Stage A2: additive task hierarchy and a reviewed, repeat-safe Master Backlog import.
-- STAGED ONLY. Do not apply to production through GitHub CI.
set local lock_timeout='5s';
set local statement_timeout='60s';
-- Existing hierarchy, null-only links and Phase 1C parent guard remain in force.
-- Stop on pre-existing duplicate task codes. Never rewrite them.
create unique index ops_task_code_unique on public.ops_tasks(task_code) where task_code is not null;
create table ops_intake_private.master_backlog_imports(
 batch_ref text primary key,
 fingerprint text not null,
 receipt jsonb not null,
 imported_by uuid not null references auth.users(id),
 imported_at timestamptz not null default clock_timestamp()
);
alter table ops_intake_private.master_backlog_imports enable row level security;
revoke all on ops_intake_private.master_backlog_imports from public,anon,authenticated;

-- p_mode = preview is read-only; p_mode = save requires an exact preview token,
-- an affirmative reviewed flag and the existing authenticated staff editor scope.
create function ops_intake_private.master_backlog_import(
 p_mode text,p_manifest jsonb,p_preview_token text default null,p_reviewed boolean default false
) returns jsonb language plpgsql security definer set search_path='' as $import$
declare
 actor uuid := auth.uid();
 rows jsonb; rowdata jsonb; prior public.ops_tasks%rowtype;
 refs jsonb:='{}'::jsonb; reply_rows jsonb:='[]'::jsonb;
 code text; parent_code text; parentid uuid; sourcekey text; src text;
 title text; stat text; prio text; level text; detail jsonb; batch text;
 existing public.ops_tasks%rowtype; manifest_hash text; state_hash text; token text;
 old ops_intake_private.master_backlog_imports%rowtype;
 outcome jsonb; new_id uuid; n integer; rowcount integer; already integer:=0; field text;
begin
 perform ops_plan_private.plan_context();
 if actor is null or not exists(
   select 1 from public.staff_memberships m where m.user_id=actor
   and m.is_active and m.role in ('admin','editor')
 ) then raise exception 'Active editor access required' using errcode='42501'; end if;
 if p_mode is null or p_mode not in ('preview','save') then raise exception 'Invalid import mode' using errcode='22023'; end if;
 if jsonb_typeof(p_manifest) is distinct from 'object'
    or exists(select 1 from pg_catalog.jsonb_object_keys(p_manifest) k
              where k not in ('schema_version','batch_ref','entries'))
    or p_manifest->>'schema_version' is distinct from 'oaktown.master-backlog.v1'
    or jsonb_typeof(p_manifest->'batch_ref') is distinct from 'string'
    or coalesce(p_manifest->>'batch_ref','') !~ '^master-backlog-[0-9]{8}$'
 then raise exception 'Invalid Master Backlog manifest' using errcode='22023'; end if;
 rows:=p_manifest->'entries'; batch:=p_manifest->>'batch_ref';
 if jsonb_typeof(rows) is distinct from 'array' then raise exception 'Entries must be an array' using errcode='22023'; end if;
 rowcount:=pg_catalog.jsonb_array_length(rows);
 if rowcount<1 or rowcount>50 or pg_catalog.octet_length(p_manifest::text)>180000
 then raise exception 'Invalid import size' using errcode='22023'; end if;

 -- Serialize imports and compute an optimistic token from current task state.
 perform pg_catalog.pg_advisory_xact_lock(5210808);
 if p_mode='save' then lock table public.ops_tasks in share row exclusive mode; end if;
 manifest_hash:=pg_catalog.md5(p_manifest::text);
 select pg_catalog.md5(coalesce(pg_catalog.string_agg(t.id::text||':'||t.updated_at::text||':'||
   coalesce(t.task_code,'')||':'||coalesce(t.source_task_key,''),'|' order by t.id),'empty'))
 into state_hash from public.ops_tasks t;
 token:=pg_catalog.md5(manifest_hash||':'||state_hash);

 if p_mode='save' then
   if p_reviewed is not true or p_preview_token is distinct from token
   then
     -- A completed, byte-identical batch may be replayed with its original
     -- reviewed token: returns the existing receipt, never inserts again.
     select * into old from ops_intake_private.master_backlog_imports b where b.batch_ref=batch;
     if found and old.fingerprint=manifest_hash and p_reviewed is true
         and p_preview_token=old.receipt->>'preview_token'
     then return old.receipt||pg_catalog.jsonb_build_object('replayed',true); end if;
     raise exception 'Preview expired or not approved; refresh and review' using errcode='22023';
   end if;
 end if;

 -- Validate all rows before any write. Never accept tenant/property link IDs.
 for rowdata in select value from pg_catalog.jsonb_array_elements(rows) loop
   if pg_catalog.jsonb_typeof(rowdata) is distinct from 'object' or exists(
     select 1 from pg_catalog.jsonb_object_keys(rowdata) k where k not in
       ('task_code','task_title','status','priority','work_level','parent_code',
        'next_action','waiting_on','blocked_reason','completion_summary','completed_on',
        'needs_verification','source_ref','original_status','original_priority',
        'origin','cluster_level','owner_label','property_target','source_caution','update_notes')
   ) then raise exception 'Unsupported row fields' using errcode='22023'; end if;
   foreach field in array array['task_code','task_title','status','priority','work_level','source_ref'] loop
     if jsonb_typeof(rowdata->field) is distinct from 'string'
     then raise exception 'Required text field %',field using errcode='22023'; end if;
   end loop;
   foreach field in array array['parent_code','next_action','waiting_on','blocked_reason','completion_summary','original_status','original_priority'] loop
     if rowdata ? field and jsonb_typeof(rowdata->field) not in ('string','null')
        or length(coalesce(rowdata->>field,'')) > (case field when 'parent_code' then 3 when 'waiting_on' then 120 when 'blocked_reason' then 1200 else 2000 end)
     then raise exception 'Invalid text field %',field using errcode='22023'; end if;
   end loop;
   foreach field in array array['origin','cluster_level','owner_label','property_target','source_caution','update_notes'] loop
     if rowdata ? field and jsonb_typeof(rowdata->field) not in ('string','null')
        or length(coalesce(rowdata->>field,'')) > (case field when 'owner_label' then 120 else 2000 end)
     then raise exception 'Invalid workbook source field %',field using errcode='22023'; end if;
   end loop;
   code:=rowdata->>'task_code'; src:=rowdata->>'source_ref';
   title:=rowdata->>'task_title'; stat:=rowdata->>'status';
   prio:=rowdata->>'priority';level:=rowdata->>'work_level';
   parent_code:=nullif(rowdata->>'parent_code','');
   if code is null or code !~ '^[MWA][0-9]{2}$'
      or refs ? code
      or length(btrim(title))=0 or length(title)>300
      or coalesce(stat,'') not in ('pending','in_progress','waiting','blocked','completed','cancelled')
      or coalesce(prio,'') not in ('low','normal','high','urgent')
      or length(btrim(level))=0 or length(level)>90
      or coalesce(src,'') !~ '^Active Tasks!A[0-9]{1,4}:L[0-9]{1,4}$'
      or length(coalesce(rowdata->>'waiting_on',''))>120
      or length(coalesce(rowdata->>'blocked_reason',''))>1200
      or length(coalesce(rowdata->>'completion_summary',''))>2000
      or (rowdata ? 'needs_verification' and pg_catalog.jsonb_typeof(rowdata->'needs_verification')<>'boolean')
   then raise exception 'Invalid or duplicate task row %',coalesce(code,'?') using errcode='22023'; end if;
   if stat='waiting' and length(btrim(coalesce(rowdata->>'waiting_on','')))=0
     or stat='blocked' and length(btrim(coalesce(rowdata->>'blocked_reason','')))=0
     or stat='completed' and length(btrim(coalesce(rowdata->>'completion_summary','')))=0
     or stat<>'completed' and rowdata ? 'completed_on'
     or stat<>'waiting' and length(btrim(coalesce(rowdata->>'waiting_on','')))>0
   then raise exception 'Status details inconsistent for %',code using errcode='22023'; end if;
   if rowdata ? 'completed_on' then
     if jsonb_typeof(rowdata->'completed_on') is distinct from 'string'
       or rowdata->>'completed_on' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
     then raise exception 'Invalid historical completion date' using errcode='22023';end if;
     perform (rowdata->>'completed_on')::date;
   end if;
   if parent_code is not null and (parent_code !~ '^[MWA][0-9]{2}$' or parent_code=code)
   then raise exception 'Invalid parent task code' using errcode='22023'; end if;
   refs:=refs||pg_catalog.jsonb_build_object(code,true);
 end loop;

 -- Every referenced parent must be included in the same reviewed manifest,
 -- and existing task-code collisions are never silently adopted.
 for rowdata in select value from pg_catalog.jsonb_array_elements(rows) loop
   code:=rowdata->>'task_code'; parent_code:=nullif(rowdata->>'parent_code','');
   if parent_code is not null and not (refs ? parent_code)
   then raise exception 'Parent missing from manifest for %',code using errcode='22023'; end if;
   if parent_code is not null and not exists(
      select 1 from pg_catalog.jsonb_array_elements(rows) r
       where r->>'task_code'=parent_code and nullif(r->>'parent_code','') is null
   ) then raise exception 'Only root parents supported by initial import' using errcode='22023'; end if;
   sourcekey:='master-backlog:'||batch||':'||code;
   select * into existing from public.ops_tasks t where t.task_code=code or t.source_task_key=sourcekey;
   if found then
     if existing.task_code is distinct from code or existing.source_task_key is distinct from sourcekey
        or existing.intake_details->>'source_fingerprint' is distinct from pg_catalog.md5(rowdata::text)
     then raise exception 'Conflicting existing task for %',code using errcode='22023'; end if;
     already:=already+1;
   end if;
 end loop;
 if p_mode='preview' then
   return pg_catalog.jsonb_build_object(
      'schema_version','oaktown.master-backlog-preview.v1','batch_ref',batch,
      'preview_token',token,'manifest_fingerprint',manifest_hash,
      'rows',rowcount,'to_create',rowcount-already,'already_imported',already,
      'completed', (select count(*) from pg_catalog.jsonb_array_elements(rows) r where r->>'status'='completed'),
      'parent_links',(select count(*) from pg_catalog.jsonb_array_elements(rows) r where nullif(r->>'parent_code','') is not null),
      'task_codes',(select pg_catalog.jsonb_agg(r->>'task_code') from pg_catalog.jsonb_array_elements(rows) r)
   );
 end if;

 -- Do not allow overwriting a prior batch_ref with changed content.
 select * into old from ops_intake_private.master_backlog_imports b where b.batch_ref=batch;
 if found then
   if old.fingerprint<>manifest_hash then raise exception 'Batch reference already used' using errcode='22023'; end if;
   return old.receipt||pg_catalog.jsonb_build_object('replayed',true);
 end if;

 -- Create roots first, then children. Never update existing tasks or add links
 -- to preexisting portfolio/lease/renewal records.
 for n in 0..1 loop
 for rowdata in select value from pg_catalog.jsonb_array_elements(rows) loop
   parent_code:=nullif(rowdata->>'parent_code','');
   if (n=0 and parent_code is not null) or (n=1 and parent_code is null) then continue; end if;
   code:=rowdata->>'task_code'; title:=rowdata->>'task_title';stat:=rowdata->>'status';prio:=rowdata->>'priority';level:=rowdata->>'work_level';
   sourcekey:='master-backlog:'||batch||':'||code;
   select * into existing from public.ops_tasks where task_code=code;
   if found then
     new_id:=existing.id;
   else
     parentid:=null;
     if parent_code is not null then
       select id into parentid from public.ops_tasks where task_code=parent_code;
       if parentid is null then raise exception 'Parent not imported' using errcode='22023'; end if;
     end if;
     detail:=pg_catalog.jsonb_build_object(
       'work_level',level,
       'source_ref',rowdata->>'source_ref',
       'source_batch',batch,
       'source_fingerprint',pg_catalog.md5(rowdata::text),
       'original_status',rowdata->>'original_status',
       'original_priority',rowdata->>'original_priority',
       'needs_verification',coalesce((rowdata->>'needs_verification')::boolean,false),
       'source_origin',rowdata->'origin',
       'cluster_level',rowdata->'cluster_level',
       'source_owner_label',rowdata->'owner_label',
       'source_property_target',rowdata->'property_target',
       'source_caution',rowdata->'source_caution',
       'source_update_notes',rowdata->'update_notes'
     );
     if length(coalesce(rowdata->>'next_action',''))>0 then detail:=detail||pg_catalog.jsonb_build_object('next_action',rowdata->>'next_action');end if;
     if length(coalesce(rowdata->>'waiting_on',''))>0 then detail:=detail||pg_catalog.jsonb_build_object('waiting_on',rowdata->>'waiting_on');end if;
     if length(coalesce(rowdata->>'blocked_reason',''))>0 then detail:=detail||pg_catalog.jsonb_build_object('blocked_reason',rowdata->>'blocked_reason');end if;
     if length(coalesce(rowdata->>'completion_summary',''))>0 then detail:=detail||pg_catalog.jsonb_build_object('completion_summary',rowdata->>'completion_summary');end if;
     if rowdata ? 'completed_on' then detail:=detail||pg_catalog.jsonb_build_object('completed_on',rowdata->>'completed_on');end if;
     insert into public.ops_tasks(task_code,parent_task_id,workflow_key,task_title,status,priority,source_task_key,intake_details,assigned_label,assigned_user_id)
     values(code,parentid,'general',title,stat,prio,sourcekey,detail,nullif(btrim(rowdata->>'owner_label'),''),null)
     returning id into new_id;
     -- Historical "completed" is preserved without manufacturing a timestamp.
     insert into public.ops_events(entity_type,entity_id,event_type,actor_id,summary,event_metadata)
     values('task',new_id,'master_backlog_imported',actor,'Imported from reviewed Master Backlog',
       pg_catalog.jsonb_build_object('batch_ref',batch,'task_code',code,'source_ref',rowdata->>'source_ref',
        'fingerprint',pg_catalog.md5(rowdata::text),'original_status',rowdata->>'original_status',
        'mapped_status',stat,'work_level',level,'parent_code',parent_code,
        'source_owner_label',rowdata->'owner_label','source_origin',rowdata->'origin',
        'source_caution',rowdata->'source_caution'));

   end if;
   reply_rows:=reply_rows||pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('task_code',code,'id',new_id,'status',stat,'parent_code',parent_code));
 end loop;
 end loop;
 outcome:=pg_catalog.jsonb_build_object(
   'schema_version','oaktown.master-backlog-receipt.v1','batch_ref',batch,
   'preview_token',token,'manifest_fingerprint',manifest_hash,
   'created',rowcount-already,'already_imported',already,'rows',reply_rows,
   'saved_at',pg_catalog.clock_timestamp()
 );
 insert into ops_intake_private.master_backlog_imports(batch_ref,fingerprint,receipt,imported_by)
 values(batch,manifest_hash,outcome,actor);
 return outcome;
end $import$;
revoke all on function ops_intake_private.master_backlog_import(text,jsonb,text,boolean) from public,anon;
grant execute on function ops_intake_private.master_backlog_import(text,jsonb,text,boolean) to authenticated;
-- Match the existing intake boundary: exposed RPC is invoker-only; the private
-- implementation checks the verified actor before using its owner's rights.
create function public.ops_master_backlog_import(
 p_mode text,p_manifest jsonb,p_preview_token text default null,p_reviewed boolean default false
) returns jsonb language sql security invoker set search_path=''
 return ops_intake_private.master_backlog_import(p_mode,p_manifest,p_preview_token,p_reviewed);

revoke all on function public.ops_master_backlog_import(text,jsonb,text,boolean) from public,anon;
grant execute on function public.ops_master_backlog_import(text,jsonb,text,boolean) to authenticated;
comment on function public.ops_master_backlog_import(text,jsonb,text,boolean)
 is 'Staff-reviewed, preview-token-gated Master Backlog import; no writes during preview, no portfolio link inference.';
$unit$;
-- docs/sql/phase3-candidate/20261213092100_bills.sql  SHA-256 3529cb7ef7f25bdcba2e9f66177333a0eec9d95e15995397431de3473fb8d504
execute $unit$
-- Private recurring reminder configuration and per-month staff attestations.
-- No bill names, balances, account details or production schedule are seeded here.
set local lock_timeout='5s';
set local statement_timeout='60s';
create schema ops_bill_private;
revoke all on schema ops_bill_private from public,anon,authenticated;


create table ops_bill_private.rules(
 id uuid primary key default gen_random_uuid(),
 rule_key text not null unique check(length(rule_key) between 1 and 80),
 label text not null check(length(btrim(label)) between 1 and 100),
 recipient text not null check(length(btrim(recipient)) between 1 and 80),
 day_from integer not null check(day_from between 1 and 31),
 day_through integer not null check(day_through between day_from and 31),
 kind text not null check(kind in ('payment','autopay_check')),
 instructions text not null check(length(btrim(instructions)) between 1 and 1000),
 start_month date not null check(extract(day from start_month)=1),
 lead_days integer not null default 3 check(lead_days between 0 and 14),
 active boolean not null default true,
 source_ref text not null check(length(btrim(source_ref)) between 1 and 250),
 created_at timestamptz not null default clock_timestamp(),
 created_by_role text not null default session_user
);
create table ops_bill_private.events(
 id uuid primary key default gen_random_uuid(),
 rule_id uuid not null references ops_bill_private.rules(id),
 period date not null check(extract(day from period)=1),
 revision integer not null check(revision>0),
 action text not null check(action in ('reminded','verified','reopened')),
 actor_id uuid not null,
 note text check(length(note)<=500),
 occurred_at timestamptz not null default clock_timestamp(),
 unique(rule_id,period,revision)
);
create table ops_bill_private.occurrences(
 rule_id uuid not null references ops_bill_private.rules(id),
 period date not null check(extract(day from period)=1),
 revision integer not null check(revision>0),
 reminded_at timestamptz,
 verified_at timestamptz,
 note text check(length(note)<=500),
 last_action text not null check(last_action in ('reminded','verified','reopened')),
 last_event_id uuid not null references ops_bill_private.events(id),
 updated_at timestamptz not null,
 primary key(rule_id,period)
);
create index bill_occurrences_last_event_idx on ops_bill_private.occurrences(last_event_id);
alter table ops_bill_private.rules enable row level security;
alter table ops_bill_private.events enable row level security;
alter table ops_bill_private.occurrences enable row level security;
revoke all on all tables in schema ops_bill_private from public,anon,authenticated;

-- Private definers provide narrowly checked access to tables with no client grants.
-- Public API functions below remain invokers. No JWT user_metadata is trusted.
create function ops_bill_private.snapshot() returns jsonb
language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
 perform ops_plan_private.plan_context();
 if auth.uid() is null or not exists(select 1 from public.staff_memberships
  where user_id=auth.uid() and is_active and role in ('admin','editor','viewer'))
 then raise exception 'Active staff access required' using errcode='42501';end if;
 if (select count(*) from ops_bill_private.rules)>100
  or (select count(*) from ops_bill_private.occurrences)>5000
 then raise exception 'Reminder record limit reached; review required' using errcode='54000';end if;
 select jsonb_build_object(
  'rules',coalesce((select jsonb_agg(to_jsonb(r)-'created_by_role' order by r.day_from,r.id) from ops_bill_private.rules r),'[]'::jsonb),
  'occurrences',coalesce((select jsonb_agg(to_jsonb(o) order by o.period,o.rule_id) from ops_bill_private.occurrences o),'[]'::jsonb),
  'can_edit',exists(select 1 from public.staff_memberships where user_id=auth.uid() and is_active and role in ('admin','editor'))
 ) into result;
 return result;
end$$;
revoke all on function ops_bill_private.snapshot() from public,anon;
grant execute on function ops_bill_private.snapshot() to authenticated;

create function ops_bill_private.record(
 p_rule uuid,p_period date,p_action text,p_expected_revision integer,p_note text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); rule ops_bill_private.rules%rowtype;
 old_row ops_bill_private.occurrences%rowtype; saved ops_bill_private.occurrences%rowtype;
 event_id uuid; version integer; note_text text:=nullif(btrim(p_note),''); stamp timestamptz:=clock_timestamp();
 current_month date:=date_trunc('month',statement_timestamp() at time zone 'America/New_York')::date;
begin
 perform ops_plan_private.plan_context();
 if actor is null or not exists(select 1 from public.staff_memberships
  where user_id=actor and is_active and role in ('admin','editor'))
 then raise exception 'Active editor access required' using errcode='42501';end if;
 if p_rule is null or p_period is null or extract(day from p_period)<>1
  or p_expected_revision is null or p_expected_revision<0 or p_action is null
  or p_action not in ('reminded','verified','reopened') or length(coalesce(note_text,''))>500
 then raise exception 'Invalid reviewed reminder update' using errcode='22023';end if;
 if p_action in ('verified','reopened') and length(coalesce(note_text,''))<5
 then raise exception 'A short confirmation or reopening note is required' using errcode='22023';end if;
 -- Locks serialize each rule, including first writes where no occurrence exists.
 select * into rule from ops_bill_private.rules where id=p_rule and active for update;
 if not found or p_period<rule.start_month or p_period>(current_month+interval '1 month')::date
 then raise exception 'Reminder or month is not available' using errcode='22023';end if;
 select * into old_row from ops_bill_private.occurrences where rule_id=p_rule and period=p_period;
 if coalesce(old_row.revision,0)<>p_expected_revision
 then raise exception 'Reminder changed; refresh before saving' using errcode='40001';end if;
 if (old_row.verified_at is not null and p_action<>'reopened')
  or (old_row.verified_at is null and p_action='reopened')
 then raise exception 'Review the current confirmation state before updating' using errcode='22023';end if;
 version:=coalesce(old_row.revision,0)+1;
 insert into ops_bill_private.events(rule_id,period,revision,action,actor_id,note,occurred_at)
 values(p_rule,p_period,version,p_action,actor,note_text,stamp) returning id into event_id;
 insert into ops_bill_private.occurrences(rule_id,period,revision,reminded_at,verified_at,note,last_action,last_event_id,updated_at)
 values(p_rule,p_period,version,case when p_action='reminded' then stamp else old_row.reminded_at end,
  case when p_action='verified' then stamp else null end,note_text,p_action,event_id,stamp)
 on conflict(rule_id,period) do update set revision=excluded.revision,reminded_at=excluded.reminded_at,
  verified_at=excluded.verified_at,note=excluded.note,last_action=excluded.last_action,
  last_event_id=excluded.last_event_id,updated_at=excluded.updated_at
 returning * into saved;
 return to_jsonb(saved);
end$$;
revoke all on function ops_bill_private.record(uuid,date,text,integer,text) from public,anon;
grant execute on function ops_bill_private.record(uuid,date,text,integer,text) to authenticated;

create function public.ops_bill_reminders() returns jsonb
language sql security invoker set search_path='' return ops_bill_private.snapshot();
create function public.ops_bill_reminder_record(p_rule uuid,p_period date,p_action text,p_expected_revision integer,p_note text default null)
returns jsonb language sql security invoker set search_path=''
 return ops_bill_private.record(p_rule,p_period,p_action,p_expected_revision,p_note);
revoke all on function public.ops_bill_reminders() from public,anon;
revoke all on function public.ops_bill_reminder_record(uuid,date,text,integer,text) from public,anon;
grant execute on function public.ops_bill_reminders() to authenticated;
grant execute on function public.ops_bill_reminder_record(uuid,date,text,integer,text) to authenticated;
$unit$;
-- docs/sql/phase3-candidate/20261213092200_references.sql  SHA-256 0c55e9e371b22668737a44651ee17bc12cceb98643d6089cfa04eda589ab51f8
execute $unit$
-- Reference catalog only. Original filled PDFs stay in restricted Google Drive.

create table public.lease_reference_documents (
 id uuid primary key default gen_random_uuid(),
 source_name text not null check (length(btrim(source_name)) between 1 and 255),
 drive_file_id text not null unique check (drive_file_id ~ '^[A-Za-z0-9_-]+$'),
 drive_folder_id text not null check (drive_folder_id ~ '^[A-Za-z0-9_-]+$'),
 drive_url text not null check (starts_with(drive_url, 'https://drive.google.com/file/d/' || drive_file_id || '/')),
 sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
 size_bytes bigint not null check (size_bytes > 0),
 page_count smallint not null check (page_count > 0),
 condition_page smallint not null default 8 check (condition_page > 0 and condition_page <= page_count),
 reference_notes jsonb not null default '{}'::jsonb check (jsonb_typeof(reference_notes) = 'object'),
 received_at timestamptz not null default now(),
 unique (sha256, source_name)
);

alter table public.lease_reference_documents enable row level security;
revoke all on public.lease_reference_documents from public, anon, authenticated;


create function public.ops_lease_references() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform ops_plan_private.plan_context();
 return coalesce((select jsonb_agg(r order by r.received_at desc) from
 (select id, source_name, drive_file_id, page_count, received_at, sha256
 from public.lease_reference_documents) r),'[]'::jsonb);
end$$;
revoke all on function public.ops_lease_references() from public,anon;
grant execute on function public.ops_lease_references() to authenticated;

comment on table public.lease_reference_documents is
 'Private source-document catalog for future lease-preparation work. Drive holds the original PDFs. Reference documents do not establish a current tenancy, verified condition, fee rule or executable instruction.';

$unit$;
-- docs/sql/phase4-candidate/20261213100000_tools.sql  SHA-256 a51a9092913e1987a37ad9c55f8d04606eddba399ae9128c0c0dfedb8cc7a2b5
execute $unit$
-- Review only. Install after all five Phase 3 candidates in an isolated maintenance window.
set local lock_timeout='5s';
create table ops_directory.tool_receipts (
 actor uuid not null references auth.users(id),
 request_ref uuid not null,
 operation text not null,
 fingerprint bytea not null,
 result jsonb not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(actor,request_ref)
);
alter table ops_directory.tool_receipts enable row level security;
revoke all on ops_directory.tool_receipts from public,anon,authenticated;

-- Do not leave a second path around the request ledger.
revoke execute on function public.save_property(uuid,timestamptz,jsonb),
 public.ops_record_renewal(uuid,jsonb),
 public.ops_master_backlog_import(text,jsonb,text,boolean),
 ops_intake_private.master_backlog_import(text,jsonb,text,boolean),
 public.ops_bill_reminder_record(uuid,date,text,integer,text),
 ops_bill_private.record(uuid,date,text,integer,text)
 from public,anon,authenticated;

create function public.ops_tool_review(p_action text,p_request_ref uuid,p_input jsonb,p_reviewed boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 ctx jsonb:=ops_plan_private.plan_context();
 uid uuid:=auth.uid();
 prior ops_directory.tool_receipts;
 digest bytea:=sha256(convert_to(p_input::text,'UTF8'));
 output jsonb;
begin
 if (ctx->>'staff_role') not in ('admin','editor') or uid is null then raise insufficient_privilege; end if;
 if jsonb_typeof(p_input) is distinct from 'object' or octet_length(p_input::text)>1048576 then
   raise invalid_parameter_value;
 end if;
 if p_action='preview' and p_reviewed is false and p_request_ref is null then
   return public.ops_master_backlog_import('preview',p_input->'p_manifest',null,false);
 end if;
 if p_request_ref is null then raise invalid_parameter_value; end if;
 perform pg_advisory_xact_lock(hashtextextended(uid::text || p_request_ref::text,0));
 select * into prior from ops_directory.tool_receipts where actor=uid and request_ref=p_request_ref;
 if p_action='receipt' and p_reviewed is false then
   if prior.actor is null then return null; end if;
   if prior.fingerprint<>digest then raise serialization_failure; end if;
 else
   if p_reviewed is not true or p_action is null then raise invalid_parameter_value; end if;
   if prior.actor is not null then
     if prior.fingerprint<>digest or prior.operation<>p_action then raise serialization_failure; end if;
   else
     case p_action
     when 'property' then
       if (p_input->>'p_id' is null)<>(p_input->>'p_expected_updated_at' is null)
          or coalesce(p_input->'p_data'->>'postal_code','') !~ '^[0-9]{5}(-[0-9]{4})?$'
          or coalesce(p_input->'p_data'->>'state','') !~ '^[A-Z]{2}$'
       then raise invalid_parameter_value; end if;
       output:=public.save_property((p_input->>'p_id')::uuid,(p_input->>'p_expected_updated_at')::timestamptz,p_input->'p_data');
       output:=jsonb_build_object('id',output#>>'{property,id}','updated_at',output#>>'{property,updated_at}');
     when 'renewal' then
       output:=jsonb_build_object('id',public.ops_record_renewal((p_input->>'p_case')::uuid,p_input->'p_metadata'));
     when 'bill' then
       output:=public.ops_bill_reminder_record((p_input->>'p_rule')::uuid,(p_input->>'p_period')::date,
         p_input->>'p_action',(p_input->>'p_expected_revision')::integer,p_input->>'p_note');
       output:=output-'note';
     when 'import' then
       if p_input->>'p_mode' is distinct from 'save' or p_input->'p_reviewed' is distinct from 'true'::jsonb
          or nullif(p_input->>'p_preview_token','') is null then raise invalid_parameter_value; end if;
       output:=public.ops_master_backlog_import('save',p_input->'p_manifest',p_input->>'p_preview_token',true);
     else raise invalid_parameter_value;
     end case;
     insert into ops_directory.tool_receipts(actor,request_ref,operation,fingerprint,result)
     values(uid,p_request_ref,p_action,digest,output) returning * into prior;
   end if;
 end if;
 return jsonb_build_object('schema_version','oaktown.tool-receipt.v1','actor_id',prior.actor,
  'request_ref',prior.request_ref,'operation',prior.operation,'result',prior.result);
end$$;

-- JSON scalars have no PostgREST row cap. Explicitly detect oversized history in the client.
create function public.ops_renewal_history(p_case uuid,p_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform ops_plan_private.plan_context();
 return coalesce((select jsonb_agg(r order by occurred_at desc,id desc) from
 (select id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,event_metadata
 from public.ops_events where entity_type='renewal_case' and event_type='renewal_progress_updated'
 and (p_case is null or entity_id=p_case) and (p_id is null or id=p_id)
 order by occurred_at desc,id desc limit 1001) r),'[]'::jsonb);
end$$;
revoke all on function public.ops_tool_review(text,uuid,jsonb,boolean),public.ops_renewal_history(uuid,uuid) from public,anon;
grant execute on function public.ops_tool_review(text,uuid,jsonb,boolean),public.ops_renewal_history(uuid,uuid) to authenticated;
$unit$;

  for r in select * from jsonb_each_text(prior) loop
    execute format('select encode(sha256(convert_to(coalesce(jsonb_agg(to_jsonb(t) order by to_jsonb(t))::text,''[]''),''UTF8'')),''hex'') from %s t',r.key::regclass) into digest;
    if digest is distinct from r.value then raise exception 'Stop: existing data changed in %',r.key; end if;
  end loop;
  if exists(select from pg_namespace n cross join unnest(array['anon','authenticated']) u
    where n.nspname in ('ops_directory','ops_bill_private','ops_intake_private','ops_task_private','ops_plan_private')
    and has_schema_privilege(u,n.oid,'USAGE,CREATE'))
  then raise exception 'Stop: private schema exposure'; end if;
  foreach relation in array array['ops_directory.property_addressees'::regclass,'ops_directory.property_aliases'::regclass,
    'ops_directory.unit_aliases'::regclass,'ops_directory.people'::regclass,'ops_directory.tenancies'::regclass,
    'ops_directory.tenancy_people'::regclass,'ops_directory.leases'::regclass,'ops_directory.lease_signatures'::regclass,
    'ops_directory.rent_schedules'::regclass,'ops_directory.bookings'::regclass,'ops_directory.tool_receipts'::regclass,
    'ops_intake_private.master_backlog_imports'::regclass,'ops_bill_private.rules'::regclass,'ops_bill_private.events'::regclass,
    'ops_bill_private.occurrences'::regclass,'public.lease_reference_documents'::regclass] loop
    if not exists(select from pg_class where oid=relation and relrowsecurity and relowner='postgres'::regrole)
       or exists(select from unnest(array['anon','authenticated']) u where
         has_any_column_privilege(u,relation,'SELECT,INSERT,UPDATE,REFERENCES') or has_table_privilege(u,relation,'TRIGGER,TRUNCATE,DELETE'))
    then raise exception 'Stop: unexpected grants on %',relation; end if;
    execute format('select count(*) from %s',relation) into digest;
    if digest<>'0' then raise exception 'Stop: unexpected records'; end if;
  end loop;
  if (select count(*) from pg_proc where (pronamespace='public'::regnamespace and proname in
       ('ops_directory_snapshot','ops_bill_reminders','ops_lease_references','ops_tool_review','ops_renewal_history',
        'save_property','ops_record_renewal','ops_master_backlog_import','ops_bill_reminder_record'))
       or pronamespace='ops_bill_private'::regnamespace
       or (pronamespace='ops_intake_private'::regnamespace and proname='master_backlog_import'))<>12
     or exists(select from pg_proc where pronamespace in ('public'::regnamespace,'ops_bill_private'::regnamespace,'ops_intake_private'::regnamespace)
       and proname=any(permitted || array['save_property','ops_record_renewal','ops_master_backlog_import','ops_bill_reminder_record','record','master_backlog_import'])
       and (proowner<>'postgres'::regrole or proconfig is distinct from array['search_path=""']
          or has_function_privilege('anon',oid,'EXECUTE')
          or has_function_privilege('authenticated',oid,'EXECUTE') is distinct from (proname=any(permitted))))
  then raise exception 'Stop: unexpected tool RPC boundary'; end if;
  perform pg_notify('pgrst','reload schema');
end
$oa5$;
