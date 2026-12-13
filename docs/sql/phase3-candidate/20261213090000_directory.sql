-- Review only. Requires the six-table foundation + Phase 1C. No existing row or task link changes.
begin;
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
commit;
