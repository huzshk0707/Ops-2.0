-- Install after scripts/phase6c/candidate.sql. Separate dedicated logins must already exist.
begin;
set local lock_timeout='2s';
alter table ops_finance.gate add column reviews boolean not null default false;
create table ops_finance.opening_ticket(
 actor uuid primary key references ops_finance.permissions(actor),
 fingerprint text not null check(fingerprint ~ '^[0-9a-f]{64}$'),
 issued timestamptz not null default clock_timestamp(), expires timestamptz not null,
 check(expires>issued and expires<=issued+interval '15 minutes')
);
alter table ops_finance.opening_ticket enable row level security;
revoke all on ops_finance.opening_ticket from public,anon,authenticated,oaktown_task_agent;

-- The trusted processes set claims locally only after online native verification.
create function ops_finance.access_for(purpose text) returns jsonb language plpgsql security definer set search_path='' as $$
declare staff jsonb:=ops_managed.identity(); p ops_finance.permissions; g ops_finance.gate; editing boolean;
begin
 if session_user<>(case purpose when 'open' then 'ops_opening' when 'verify' then 'ops_opening'
 when 'export' then 'ops_export' when 'commit' then 'ops_reviewer'
 when 'lookup' then 'ops_lookup' else 'ops_register' end)
 or not exists(select from pg_roles r where rolname=session_user and rolcanlogin and not
 (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication or rolinherit)
 and not exists(select from pg_auth_members where member=r.oid)
 and not has_schema_privilege(r.oid,'ops_finance','CREATE')
 and not has_schema_privilege(r.oid,'public','CREATE')
 and not exists(select from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname in ('public','ops_finance','auth') and c.relkind in ('r','p','v','m')
 and (has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
 or has_table_privilege(r.oid,c.oid,'DELETE,TRUNCATE'))))
 then raise insufficient_privilege;end if;
 if purpose in ('open','commit') then
   select * into strict g from ops_finance.gate for update;
   perform 1 from public.staff_memberships where user_id=auth.uid() for share;
   perform 1 from auth.sessions where id=(staff->>'session')::uuid for share;
   staff:=ops_managed.identity();
 else select * into strict g from ops_finance.gate for share;end if;
 select * into strict p from ops_finance.permissions where actor=auth.uid() and expires>clock_timestamp() for share;
 editing:=p.can_review and staff->>'role' in ('admin','editor');
 if g.enabled<>(purpose not in ('open','verify'))
 or (purpose<>'lookup' and not p.portfolio)
 or (purpose='verify' and not exists(select from ops_finance.receipts where revision=1 and actor=auth.uid()))
 or (purpose='open' and not (editing and p.can_initialize))
 or (purpose='commit' and not (editing and g.reviews))
 or (purpose='export' and not p.can_export)
 then raise insufficient_privilege;end if;
 return jsonb_build_object('actor',p.actor,'active',true,'read',true,'portfolio',p.portfolio,
 'edit',editing and g.reviews,'export',p.can_export,'properties',p.property_ids,'groups',p.loan_groups,
 'expires',least((staff->>'until')::bigint*1000,floor(extract(epoch from p.expires)*1000)));
end$$;

create function ops_finance.read_book(purpose text) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb; result jsonb;
begin
 if purpose is null or purpose not in ('read','export','verify') then raise insufficient_privilege;end if;
 a:=ops_finance.access_for(purpose);
 if exists(select from ops_finance.assets a1 join public.properties v on v.id=a1.property_id
 where v.landlord_entity is distinct from a1.entity) then raise insufficient_privilege;end if;
 select jsonb_build_object('access',a,'book',jsonb_build_object(
 'version',(select max(revision) from ops_finance.receipts),
 'property',(select jsonb_agg(jsonb_build_object('id',x.property_id,'entity',x.entity,
 'values',s.facts,'proof',s.proof) order by x.property_id) from ops_finance.assets x
 left join lateral(select facts,proof from ops_finance.snapshot where property_id=x.property_id order by revision desc limit 1)s on true),
 'loan',coalesce((select jsonb_agg(jsonb_build_object('id',x.loan_id,'entity',x.entity,'group',x.group_id,
 'values',s.facts,'proof',s.proof) order by x.loan_id) from ops_finance.facilities x
 left join lateral(select facts,proof from ops_finance.snapshot where loan_id=x.loan_id order by revision desc limit 1)s on true),'[]'),
 'links',coalesce((select jsonb_agg(jsonb_strip_nulls(jsonb_build_object('property',property_id,'loan',loan_id,
 'allocation',allocation::text,'collateral',collateral,'proof',proof)) order by property_id,loan_id)
 from (select distinct on(property_id,loan_id) * from ops_finance.collateral order by property_id,loan_id,revision desc)x where active),'[]'),
 'history',coalesce((select jsonb_agg(review order by revision) from ops_finance.receipts where revision>1),'[]')))
 into result;
 return result;
end$$;

create function ops_finance.brain(target uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare a jsonb:=ops_finance.access_for('lookup');
begin
 return jsonb_build_object('result',ops_finance.lookup(target),'until',least((a->>'expires')::bigint,
 (select floor(extract(epoch from brain_until)*1000) from ops_finance.permissions where actor=auth.uid())));
end$$;

create function ops_finance.receipt(ref text) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 perform ops_finance.access_for(case when session_user='ops_opening' then 'verify' else 'read' end);
 return (select jsonb_build_object('revision',revision,'actor',actor,'request',request_ref,
 'fingerprint',fingerprint,'digest',encode(sha256(original),'hex'),'review',review)
 from ops_finance.receipts where actor=auth.uid() and request_ref=ref
 and (revision=1)=(session_user='ops_opening'));
end$$;

create function ops_finance.initialize(payload text, fingerprint text, source_bytes bytea) returns integer
language plpgsql security definer set search_path='' as $$
declare plan jsonb:=payload::jsonb; b jsonb:=plan->'book'; r jsonb; v public.properties; t ops_finance.opening_ticket;
 stamp jsonb:=jsonb_build_object('verified',clock_timestamp(),'actor',auth.uid()); category text;
begin
 perform ops_finance.access_for('open');
 select * into strict t from ops_finance.opening_ticket where actor=auth.uid() for update;
 if encode(sha256(convert_to(payload,'UTF8')),'hex') is distinct from fingerprint
 or t.expires<=clock_timestamp() or t.issued>clock_timestamp() or t.fingerprint is distinct from fingerprint
 or plan->>'actor' is distinct from auth.uid()::text or plan->>'expectedRevision' is distinct from '0'
 or b->>'version' is distinct from '1' or coalesce(jsonb_array_length(b->'property'),0)=0
 or exists(select from ops_finance.receipts) or exists(select from ops_finance.assets)
 or source_bytes is null or plan->>'digest' is distinct from encode(sha256(source_bytes),'hex')
 then raise insufficient_privilege;end if;
 -- Stamp only after authenticating the exact reviewed bytes. Preserve array order.
 foreach category in array array['property','loan','links'] loop
 b:=jsonb_set(b,array[category],coalesce((select jsonb_agg(jsonb_set(item,'{proof}',
   case when category='links' then (item->'proof')||stamp
   else coalesce((select jsonb_object_agg(key,value||stamp) from jsonb_each(item->'proof')),'{}') end)
   order by pos) from jsonb_array_elements(b->category) with ordinality items(item,pos)),'[]'));
 end loop;
 plan:=jsonb_set(plan,'{book}',b);
 insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review,digest,original)
 values(1,auth.uid(),plan->>'request',fingerprint,plan,plan->>'digest',source_bytes);
 for r in select value from jsonb_array_elements(b->'property') order by value->>'id' loop
 select * into strict v from public.properties where id=(r->>'id')::uuid for share;
 if v.landlord_entity is distinct from r->>'entity' or v.updated_at is null
 or v.updated_at is distinct from (plan->'propertyVersions'->>(v.id::text))::timestamptz
 then raise exception 'Canonical property changed';end if;
 insert into ops_finance.assets values(v.id,v.landlord_entity);
 insert into ops_finance.snapshot values(1,v.id,null,r->'values',r->'proof');
 end loop;
 insert into ops_finance.groups select distinct value->>'group',value->>'entity' from jsonb_array_elements(b->'loan');
 for r in select value from jsonb_array_elements(b->'loan') loop
 insert into ops_finance.facilities values(r->>'id',r->>'entity',r->>'group');
 insert into ops_finance.snapshot values(1,null,r->>'id',r->'values',r->'proof');
 end loop;
 for r in select value from jsonb_array_elements(b->'links') loop
 insert into ops_finance.collateral values((r->>'property')::uuid,r->>'loan',
 (select entity from ops_finance.facilities where loan_id=r->>'loan'),r->>'collateral',
 (r->>'allocation')::numeric,r->'proof',1,true);
 end loop;
 perform ops_finance.access_for('open');
 if t.expires<=clock_timestamp() then raise insufficient_privilege;end if;
 delete from ops_finance.opening_ticket where actor=auth.uid();
 update ops_finance.permissions set can_initialize=false where actor=auth.uid();
 return 1;
end$$;

-- Append only the reviewed fields to the previous approved snapshots.
create function ops_finance.append_review(receipt jsonb,fingerprint text) returns integer
language plpgsql security definer set search_path='' as $$
declare n integer; target record; old ops_finance.snapshot; c jsonb; k text;
begin
 perform ops_finance.access_for('commit');
 select max(revision)+1 into strict n from ops_finance.receipts;
 if fingerprint is null or fingerprint !~ '^[0-9a-f]{64}$'
 or n is null or (receipt->>'version')::int is distinct from n-1 or (receipt->>'next')::int is distinct from n
 or receipt->>'actor' is distinct from auth.uid()::text or coalesce(jsonb_array_length(receipt->'changes'),0)=0
 then raise exception 'Stale review';end if;
 perform 1 from public.properties v join ops_finance.assets x on x.property_id=v.id order by v.id for share of v;
 if exists(select from public.properties v join ops_finance.assets x on x.property_id=v.id
 where v.landlord_entity is distinct from x.entity) then raise insufficient_privilege;end if;
 insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review)
 values(n,auth.uid(),receipt->>'request',fingerprint,receipt);
 for target in select value->>'kind' kind,value->>'id' id,jsonb_agg(value) changes
 from jsonb_array_elements(receipt->'changes') group by 1,2 loop
 select * into strict old from ops_finance.snapshot where
 (target.kind='loan' and loan_id=target.id) or (target.kind='property' and property_id::text=target.id)
 order by revision desc limit 1;
 for c in select value from jsonb_array_elements(target.changes) loop
 k:=c->>'field';
 if coalesce(old.facts->k,'null') is distinct from c->'before'
 or (c->>'asOf')::date<(old.proof->k->>'asOf')::date
 or (c->>'asOf')::date>current_date then raise exception 'Stale field';end if;
 old.facts:=old.facts||jsonb_build_object(k,c->'after');
 old.proof:=old.proof||jsonb_build_object(k,jsonb_build_object('actor',auth.uid(),'source',receipt->>'source',
 'reason',receipt->>'reason','verified',receipt->>'verified','asOf',c->>'asOf'));
 end loop;
 insert into ops_finance.snapshot values(n,old.property_id,old.loan_id,old.facts,old.proof);
 end loop;
 perform ops_finance.access_for('commit');
 return n;
end$$;
revoke all on all functions in schema ops_finance from public,anon,authenticated,oaktown_task_agent,ops_register,ops_opening,ops_lookup,ops_export,ops_reviewer;
revoke all on all tables in schema ops_finance from public,anon,authenticated,oaktown_task_agent,ops_register,ops_opening,ops_lookup,ops_export,ops_reviewer;
grant usage on schema ops_finance to ops_register,ops_opening,ops_lookup,ops_export,ops_reviewer;
grant execute on function ops_finance.read_book(text) to ops_register,ops_export,ops_opening;
grant execute on function ops_finance.receipt(text) to ops_register,ops_opening;
grant execute on function ops_finance.brain(uuid) to ops_lookup;
grant execute on function ops_finance.append_review(jsonb,text) to ops_reviewer;
grant execute on function ops_finance.initialize(text,text,bytea) to ops_opening;
commit;
