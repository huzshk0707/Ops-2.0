-- Restricted, reviewed patch/import path. No table names, expressions or
-- privileges are supplied by a client. One record type per ticket, parents first.
begin;
set local lock_timeout='3s';
create table ops_managed.import_log(
 ticket uuid not null references ops_managed.tickets, kind text not null, target uuid not null,
 digest text not null, source_row int not null, fingerprint text not null,
 primary key(kind,digest,source_row), unique(ticket,target)
);
alter table ops_managed.import_log enable row level security;
revoke all on ops_managed.import_log from public,anon,authenticated,oaktown_task_agent;

create function ops_managed.import_table(k text) returns text language sql immutable set search_path='' as $$
 select case k when 'property' then 'properties' when 'unit' then 'units' when 'person' then 'people'
 when 'tenancy' then 'tenancies' when 'party' then 'tenancy_people' when 'lease' then 'leases'
 when 'rent' then 'rent_schedules' end
$$;

create function ops_managed.import_record(k text,target uuid) returns jsonb language plpgsql set search_path='' as $$
declare r jsonb;
begin
 execute format('select to_jsonb(t) from public.%I t where id=$1',ops_managed.import_table(k)) into r using target;
 return r;
end$$;

create function ops_managed.canonical_preview(rows_in jsonb) returns jsonb language plpgsql set search_path='' as $$
declare k text:=rows_in#>>'{0,kind}'; allowed text[]; required text[]; fixed text[]:='{}';
 x jsonb; v jsonb; old_row jsonb; merged jsonb; target uuid; pair record;
 output jsonb:='[]'; reset_key text; existing jsonb;
begin
 if jsonb_typeof(rows_in) is distinct from 'array' or jsonb_array_length(rows_in) not between 1 and 50
 or (select count(distinct (value->>'id')::uuid) from jsonb_array_elements(rows_in))<>jsonb_array_length(rows_in)
 then raise invalid_parameter_value;end if;
 case k
 when 'property' then
  required:='{street_address,city,state,postal_code}'; allowed:='{unit,landlord_entity}';reset_key:='verification_status';
 when 'unit' then
  fixed:='{property_id,unit_code}';required:='{property_id,unit_label,unit_class}';allowed:='{occupancy_status}';reset_key:='verification_status';
 when 'person' then
  fixed:='{source_person_key}';required:='{source_person_key,display_name}';allowed:='{email,phone}';reset_key:='contact_verification';
 when 'tenancy' then
  fixed:='{unit_id}';required:='{unit_id,status,move_in_date}';allowed:='{move_out_date,tenancy_kind}';
 when 'party' then
  fixed:='{tenancy_id,person_id,party_role}';required:=fixed;allowed:='{from_date,to_date}';
 when 'lease' then
  fixed:='{source_lease_key,unit_id,tenancy_id}';required:=fixed||array['lease_status','term_start'];
  allowed:='{term_end,lease_label,contract_kind}';reset_key:='verification_status';
 when 'rent' then
  fixed:='{lease_id,rent_kind,billing_period,effective_from}';required:=fixed||array['amount_usd'];
  allowed:='{effective_to}';reset_key:='verification_status';
 else raise invalid_parameter_value;
 end case;
 allowed:=allowed||required||fixed;
 for x in select value from jsonb_array_elements(rows_in) loop
  v:=x->'values';target:=(x->>'id')::uuid;
  if x->>'kind' is distinct from k or x-array['kind','id','digest','row','expected','values','verified','asOf']<>'{}'
   or not x?'expected' or x->'verified' is distinct from 'true'::jsonb
   or coalesce(x->>'digest','')!~'^[a-f0-9]{64}$' or coalesce(x->>'row','')!~'^[1-9][0-9]{0,8}$'
   or jsonb_typeof(x->'row')<>'number' or target::text<>x->>'id'
   or coalesce(x->>'asOf','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (x->>'asOf')::date>(now() at time zone 'America/New_York')::date
   or jsonb_typeof(v) is distinct from 'object' or v='{}' or v-allowed<>'{}'
   or exists(select from ops_managed.import_log l where l.kind=k and l.digest=x->>'digest' and l.source_row=(x->>'row')::int)
   then raise invalid_parameter_value;end if;
  old_row:=ops_managed.import_record(k,target);
  if old_row is null then
   if x->'expected'<>'null' or not v?&required then raise invalid_parameter_value;end if;
  elsif (x->>'expected')::timestamptz is distinct from (old_row->>'updated_at')::timestamptz
    or k='party' or v?|fixed or old_row@>v then raise serialization_failure;
  end if;
  for pair in select key,value from jsonb_each_text(v) loop
   if jsonb_typeof(v->pair.key)<>'string' or pair.value='' or btrim(pair.value)<>pair.value
   or length(pair.value)>250 or pair.value~'[[:cntrl:]]'
   or (pair.key like '%\_id' and pair.value::uuid::text<>pair.value)
   or (pair.key in ('term_start','term_end','move_in_date','move_out_date','effective_from','effective_to','from_date','to_date')
       and (pair.value!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or pair.value::date::text<>pair.value))
   or (pair.key='amount_usd' and pair.value!~'^(0|[1-9][0-9]{0,9})[.][0-9]{2}$')
   or (pair.key='state' and pair.value!~'^[A-Z]{2}$')
   then raise invalid_parameter_value;end if;
  end loop;
  if v?'amount_usd' then v:=v||jsonb_build_object('amount_usd',(v->>'amount_usd')::numeric);end if;
  if old_row is not null and old_row@>v then raise invalid_parameter_value;end if;
  if reset_key is not null then v:=v||jsonb_build_object(reset_key,'unverified');end if;
  merged:=coalesce(old_row,'{}')||v;
  if (merged->>'from_date')::date>(merged->>'to_date')::date
   or (merged->>'term_start')::date>(merged->>'term_end')::date
   or (merged->>'move_in_date')::date>(merged->>'move_out_date')::date
   or (merged->>'effective_from')::date>(merged->>'effective_to')::date
   or (k='unit' and not exists(select from public.properties where id=(merged->>'property_id')::uuid))
   or (k in ('tenancy','lease') and not exists(select from public.units where id=(merged->>'unit_id')::uuid))
   or (k='party' and not exists(select from public.tenancies t join public.people h on h.id=(merged->>'person_id')::uuid where t.id=(merged->>'tenancy_id')::uuid))
   or (k='lease' and not exists(select from public.tenancies where id=(merged->>'tenancy_id')::uuid and unit_id=(merged->>'unit_id')::uuid))
   or (k='rent' and not exists(select from public.leases where id=(merged->>'lease_id')::uuid))
   or (k='tenancy' and exists(select from public.tenancies where unit_id=(merged->>'unit_id')::uuid and move_in_date=(merged->>'move_in_date')::date and id<>target))
   or (k='rent' and exists(select from public.rent_schedules where lease_id=(merged->>'lease_id')::uuid and rent_kind=merged->>'rent_kind' and id<>target
    and daterange(effective_from,effective_to,'[]') && daterange((merged->>'effective_from')::date,(merged->>'effective_to')::date,'[]')))
   then raise invalid_parameter_value;end if;
  select jsonb_object_agg(key,value) into existing from jsonb_each(old_row)
    where key=any(allowed) or key=reset_key or key='updated_at';
  output:=output||jsonb_build_array(x||jsonb_build_object('before',existing,'write',v,
    'version',encode(sha256(convert_to(old_row::text,'UTF8')),'hex')));
 end loop;
 return jsonb_build_object('rows',output,'pending','[]'::jsonb);
end$$;

create function ops_managed.apply_canonical(b jsonb,tid uuid) returns jsonb language plpgsql set search_path='' as $$
declare x jsonb; k text:=b#>>'{rows,0,kind}'; rel text:=ops_managed.import_table(k);
 v jsonb; cols text; target uuid; saved jsonb; n int:=0;
begin
 execute format('lock table public.%I in share row exclusive mode',rel);
 for x in select value from jsonb_array_elements(b->'rows') loop
  if ops_managed.canonical_preview(jsonb_build_array(x-array['before','write','version']))#>'{rows,0}' is distinct from x
   then raise serialization_failure;end if;
  target:=(x->>'id')::uuid;v:=x->'write';
  -- Only names checked against the per-kind allowlist above. Values stay bound.
  select string_agg(quote_ident(key),',' order by key) into cols from jsonb_object_keys(v) key;
  if x->'expected'='null' then
   execute format('insert into public.%1$I(id,%2$s) select $1,%2$s from jsonb_populate_record(null::public.%1$I,$2)',rel,cols)
    using target,v;
  else
   execute format('update public.%1$I set (%2$s,updated_at)=(select %2$s,clock_timestamp() from jsonb_populate_record(null::public.%1$I,$2)) where id=$1 and updated_at=$3',rel,cols)
    using target,v,(x->>'expected')::timestamptz;
  end if;
  saved:=ops_managed.import_record(k,target);
  if saved is null or not saved@>v then raise serialization_failure;end if;
  insert into ops_managed.import_log values(tid,k,target,x->>'digest',(x->>'row')::int,
    encode(sha256(convert_to(saved::text,'UTF8')),'hex'));
  n:=n+1;
 end loop;
 return jsonb_build_object('saved',n,'verified',n,'kind',k);
end$$;
revoke all on function ops_managed.import_table(text),ops_managed.import_record(text,uuid),
 ops_managed.canonical_preview(jsonb),ops_managed.apply_canonical(jsonb,uuid) from public,anon,authenticated,oaktown_task_agent;
commit;
