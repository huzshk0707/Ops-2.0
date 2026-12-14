-- Normalized private observations. No writes to the V1 lease or tenant tables.
begin;
set local lock_timeout='3s';
create table ops_managed.observations(
 ticket uuid not null references ops_managed.tickets, kind text not null, ref text not null,
 property_id uuid not null references public.properties, unit_id uuid references public.units,
 tenancy_id uuid references public.tenancies, person_id uuid references public.people,
 lease_id uuid references public.leases, revision integer not null, as_of date not null,
 data jsonb not null, primary key(kind,ref,revision)
);
alter table ops_managed.observations enable row level security;
create unique index source_once on ops_managed.observations(kind,(data->>'digest'),(data->>'row'));
create view ops_managed.latest as select distinct on (kind,ref) * from ops_managed.observations
 order by kind,ref,revision desc;
revoke all on ops_managed.observations,ops_managed.latest from public,anon,authenticated,oaktown_task_agent;

create function ops_managed.reason(x jsonb) returns text language plpgsql set search_path='' as $$
declare
 k text:=x->>'kind'; f jsonb:=x->'facts'; prev ops_managed.observations;
 a uuid:=(x->>'propertyId')::uuid; u uuid:=(x->>'unitId')::uuid;
 t uuid:=(x->>'tenancyId')::uuid; l uuid:=(x->>'leaseId')::uuid; h uuid:=(x->>'personId')::uuid;
 d date:=(x->>'asOf')::date; pair record;
begin
 if jsonb_typeof(x)<>'object' or x-array['kind','ref','propertyId','unitId','tenancyId','leaseId','personId',
  'digest','row','asOf','expected','facts','verified']<>'{}' or x->'verified' is distinct from 'true'::jsonb
  or coalesce(k,'') not in ('property','unit','room','tenant','lease','signature','renewal','rent','rule','deposit',
    'charge','maintenance','listing','lead','application') or coalesce(x->>'ref','')!~'^[A-Za-z0-9_-]{1,80}$'
  or coalesce(x->>'digest','')!~'^[a-f0-9]{64}$' or coalesce(x->>'row','')!~'^[1-9][0-9]{0,8}$'
  or d is null or d::text<>x->>'asOf' or d>(now() at time zone 'America/New_York')::date
  or jsonb_typeof(f) is distinct from 'object' or f='{}' then return 'Verify source, row, date and fields';end if;
 if not exists(select from public.properties where id=a for share)
  or (k in ('unit','room','tenant','lease','signature','rent','rule','deposit') and u is null)
  or (u is not null and not exists(select from public.units where id=u and property_id=a for share))
  or (t is not null and not exists(select from public.tenancies where id=t and unit_id=u for share))
  or (l is not null and not exists(select from public.leases where id=l and unit_id=u and (t is null or tenancy_id=t) for share))
  or (h is not null and not exists(select from public.tenancy_people where tenancy_id=t and person_id=h for share))
  or (k='tenant' and h is null) or (k in ('lease','signature') and l is null)
  or (k in ('deposit','charge','rent','rule') and t is null and l is null)
 then return 'Resolve canonical property, unit, tenancy, person or lease';end if;
 if (k='property' and x->>'ref'<>a::text) or (k='unit' and x->>'ref'<>u::text)
  or (k='lease' and x->>'ref'<>l::text) or (k='tenant' and x->>'ref'<>t::text||'_'||h::text)
 then return 'Use canonical reference';end if;
 for pair in select * from jsonb_each_text(f) loop
  if pair.value is null or jsonb_typeof(f->pair.key) not in ('number','string') then return 'Missing fact';end if;
  case
   when pair.key in ('start','end','due','closed','signed','effective','followUp') then
    if pair.value::date::text<>pair.value then return 'Invalid date'; end if;
   when pair.key in ('amountCents','rentCents','balanceCents') then
    if pair.value!~'^[0-9]{1,12}$' or jsonb_typeof(f->pair.key)<>'number' then return 'Verify cents';end if;
   when pair.key in ('status','category','frequency','priority') then
    if pair.value!~'^[a-z][a-z_]{0,39}$' then return 'Use a status or category code';end if;
   when pair.key='summary' then
    if length(btrim(pair.value)) not between 1 and 500 then return 'Review summary';end if;
   else return 'Unsupported field';
  end case;
 end loop;
 if f->>'start'>f->>'end' or (k='lease' and not f ?& array['start','end'])
  or (k in ('deposit','charge','rent','rule') and not f ?| array['amountCents','rentCents','balanceCents'])
  or (k='tenant' and coalesce(f->>'status','') not in ('active','past','archived'))
  or (k in ('maintenance','listing','lead','application','signature','renewal') and not f ? 'status')
 then return 'Verify lifecycle, dates or amount';end if;
 select * into prev from ops_managed.latest where kind=k and ref=x->>'ref';
 if x->'expected' is distinct from to_jsonb(coalesce(prev.revision,0)) or d<prev.as_of
  or (prev.revision is not null and (a,u,t,l,h) is distinct from
  (prev.property_id,prev.unit_id,prev.tenancy_id,prev.lease_id,prev.person_id))
 then return 'Changed version, date or identity';end if;
 if prev.data->'facts'=f or exists(select from ops_managed.observations where kind=k and data->>'digest'=x->>'digest'
   and data->>'row'=x->>'row') then return 'Already recorded';end if;
 return null;
end$$;

create function ops_managed.preview(rows jsonb) returns jsonb language plpgsql set search_path='' as $$
declare x jsonb; ready jsonb:='[]'; pending jsonb:='[]'; why text; n int:=0; prior jsonb;
begin
 if jsonb_typeof(rows) is distinct from 'array' or jsonb_array_length(rows) not between 1 and 50 then raise invalid_parameter_value;end if;
 for x in select value from jsonb_array_elements(rows) loop
  n:=n+1;
  begin
   why:=ops_managed.reason(x);
   if why is null and (select count(*) from jsonb_array_elements(rows) where value->>'kind'=x->>'kind'
     and (value->>'ref'=x->>'ref' or (value->>'digest'=x->>'digest' and value->>'row'=x->>'row')))>1
    then why:='Duplicate in batch';end if;
  exception when data_exception then why:='Invalid UUID, date or value';end;
  if why is null then
   select data->'facts' into prior from ops_managed.latest where kind=x->>'kind' and ref=x->>'ref';
   ready:=ready||jsonb_build_array(x||jsonb_build_object('before',prior));
  else pending:=pending||jsonb_build_array(jsonb_build_object('position',n,'reason',why));end if;
 end loop;
 return jsonb_build_object('rows',ready,'pending',pending);
end$$;

create function ops_managed.register(p jsonb,full_access boolean) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(data||jsonb_build_object('revision',revision,'ticket',ticket)
   order by as_of desc,kind,ref,revision desc),'[]') from ops_managed.observations o
 where (full_access or kind in ('maintenance','listing','lead','application')) and property_id=(p->>'property')::uuid and
 (p->>'history'='yes' or not exists(select from ops_managed.observations n where n.kind=o.kind and n.ref=o.ref and n.revision>o.revision))
$$;
create function ops_managed.context(a uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare result jsonb;
begin
 select jsonb_build_object('property',p.id,'version',p.updated_at,'state',p.portfolio_state,'asOf',statement_timestamp(),
 'units',(select coalesce(jsonb_agg(id),'[]') from public.units where property_id=a),
 'leases',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'unit',u.id,'tenancy',l.tenancy_id,
  'start',l.term_start,'end',l.term_end,'status',l.lease_status,'verification',l.verification_status)),'[]')
  from public.leases l join public.units u on u.id=l.unit_id where u.property_id=a),
 'renewals',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'status',c.current_status,'action',c.action_status)),'[]')
  from public.renewal_cases c left join public.units u on u.id=c.unit_id where coalesce(c.property_id,u.property_id)=a),
 'tasks',(select coalesce(jsonb_agg(jsonb_build_object('id',id,'title',task_title,'version',updated_at,'status',status,'unit',unit_id,
  'tenancy',tenancy_id,'lease',coalesce(lease_id,(select x.lease_id from ops_managed.task_lease x where x.task_id=ops_tasks.id and x.tenancy_id=ops_tasks.tenancy_id)))),'[]')
  from public.ops_tasks where property_id=a and archived_at is null),
 'sources',(select coalesce(jsonb_agg(jsonb_build_object('kind',kind,'ref',ref,'version',revision,'asOf',as_of,
  'unit',unit_id,'lease',lease_id,'verified',true,'digest',data->'digest','row',data->'row',
  'facts',(data->'facts')-array['summary','amountCents','rentCents','balanceCents'])),'[]')
  from ops_managed.latest where property_id=a and kind not in ('tenant','lead','application','deposit','charge','rent','rule')))
 into strict result from public.properties p where id=a;
 return result;
end$$;

create function ops_managed.renewal(p_case uuid,p_metadata jsonb)
returns uuid language plpgsql set search_path='' as $$
declare prev uuid; saved uuid; staff jsonb:=ops_managed.identity();
begin
 if (staff->>'role') not in ('admin','editor') then raise insufficient_privilege; end if;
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
 lock table public.ops_events in share row exclusive mode;
 select id into prev from public.ops_events where entity_type='renewal_case' and entity_id=p_case
 and event_type='renewal_progress_updated' order by occurred_at desc,id desc limit 1;
 if prev::text is distinct from p_metadata->>'previous_event_id' then
   raise exception 'Reload and review the latest event' using errcode='40001'; end if;
 insert into public.ops_events(entity_type,entity_id,event_type,actor_id,summary,event_metadata)
 values('renewal_case',p_case,'renewal_progress_updated',auth.uid(),coalesce(p_metadata->>'message','Manual update: '||(p_metadata->>'status')),p_metadata)
 returning id into saved;
 return saved;
end$$;

create function ops_managed.operation(k text,b jsonb,tid uuid) returns jsonb language plpgsql set search_path='' as $$
declare x jsonb; r jsonb; ev uuid; n integer;
begin
 if k='sources' then
  if jsonb_array_length(b->'rows')=0 then raise invalid_parameter_value;end if;
  for x in select value-'before' from jsonb_array_elements(b->'rows') loop
   if ops_managed.reason(x) is not null then raise serialization_failure;end if;
   insert into ops_managed.observations values(tid,x->>'kind',x->>'ref',(x->>'propertyId')::uuid,(x->>'unitId')::uuid,
    (x->>'tenancyId')::uuid,(x->>'personId')::uuid,(x->>'leaseId')::uuid,(x->>'expected')::integer+1,(x->>'asOf')::date,x);
  end loop;
  select count(*) into n from ops_managed.latest where ticket=tid;
  if n<>jsonb_array_length(b->'rows') then raise serialization_failure;end if;
  return jsonb_build_object('saved',n,'verified',n,'ticket',tid,'pending',b->'pending');
 elsif k='property' then
  if jsonb_typeof(b->'p_data') is distinct from 'object' or not (b->'p_data') ?& array['street_address','unit','city','state','postal_code','landlord_entity','tenant']
   or b->>'p_id' is null or b->>'p_expected_updated_at' is null or coalesce(b#>>'{p_data,tenant}','')<>''
   or (b->'p_data')-array['street_address','city','unit','state','postal_code','landlord_entity','tenant']<>'{}'
   then raise invalid_parameter_value;end if;
  r:=public.save_property((b->>'p_id')::uuid,(b->>'p_expected_updated_at')::timestamptz,b->'p_data');
  return jsonb_build_object('id',b->>'p_id','updated_at',r#>>'{property,updated_at}');
 elsif k='bill' then
  return public.ops_bill_reminder_record((b->>'p_rule')::uuid,(b->>'p_period')::date,b->>'p_action',
   (b->>'p_expected_revision')::integer,b->>'p_note');
 elsif k='renewal' then
  ev:=ops_managed.renewal((b->>'p_case')::uuid,b->'p_metadata');
  return jsonb_build_object('id',ev);
 end if;
 raise invalid_parameter_value;
end$$;
revoke all on function ops_managed.operation(text,jsonb,uuid),ops_managed.renewal(uuid,jsonb),
 ops_managed.context(uuid),ops_managed.reason(jsonb),ops_managed.register(jsonb,boolean),ops_managed.preview(jsonb)
 from public,anon,authenticated,oaktown_task_agent;
commit;
