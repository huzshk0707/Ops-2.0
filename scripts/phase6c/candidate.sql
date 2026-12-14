-- Review-only additive candidate. No public endpoint, new roles, data or client grants.
begin;
set local lock_timeout='2s';
do $$begin
 if not exists(select from pg_class c join pg_attribute a on a.attrelid=c.oid
   where c.oid='public.properties'::regclass and c.relrowsecurity and a.attname='id' and a.atttypid='uuid'::regtype)
   or not exists(select from pg_roles where rolname='oaktown_task_agent')
 then raise exception 'Review native identity and scope prerequisites'; end if;
end$$;
create schema ops_finance;
revoke all on schema ops_finance from public,anon,authenticated,oaktown_task_agent;
create table ops_finance.gate(singleton boolean primary key check(singleton), enabled boolean not null default false);
insert into ops_finance.gate values(true,false);
create table ops_finance.permissions(
 actor uuid primary key references auth.users(id), expires timestamptz not null,
 portfolio boolean not null default false, can_review boolean not null default false,
 can_export boolean not null default false, property_ids uuid[] not null default '{}',
 loan_groups text[] not null default '{}', brain_until timestamptz,
 can_initialize boolean not null default false
);
create table ops_finance.receipts(
 revision integer primary key check(revision>0), actor uuid not null references auth.users(id),
 request_ref text not null, fingerprint text not null, approved_at timestamptz not null default clock_timestamp(),
 review jsonb not null check(jsonb_typeof(review)='object'), digest text unique, original bytea,
 unique(actor,request_ref),
 check((original is null and digest is null) or (original is not null and digest is not null
   and octet_length(original)<=4000000 and encode(sha256(original),'hex')=digest))
);
create table ops_finance.assets(
 property_id uuid primary key references public.properties(id),entity text not null,
 unique(property_id,entity)
);
create table ops_finance.groups(group_id text primary key,entity text not null,unique(group_id,entity));
create table ops_finance.facilities(
 loan_id text primary key, entity text not null, group_id text not null,
 foreign key(group_id,entity) references ops_finance.groups(group_id,entity),unique(loan_id,entity)
);
-- Append a new version for any later change to collateral, never rewrite historical facts.
create table ops_finance.collateral(
 property_id uuid not null,loan_id text not null,entity text not null,collateral text not null,
 allocation numeric(13,2) check(allocation>=0),proof jsonb not null,
 revision integer references ops_finance.receipts,active boolean not null,
 foreign key(property_id,entity) references ops_finance.assets(property_id,entity),
 foreign key(loan_id,entity) references ops_finance.facilities(loan_id,entity),
 primary key(property_id,loan_id,revision)
);
create table ops_finance.snapshot(
 revision integer not null references ops_finance.receipts,
 property_id uuid references ops_finance.assets,loan_id text references ops_finance.facilities,
 facts jsonb not null check(jsonb_typeof(facts)='object'),proof jsonb not null check(jsonb_typeof(proof)='object'),
 check(num_nonnulls(property_id,loan_id)=1),unique(revision,property_id),unique(revision,loan_id)
);
create function ops_finance.immutable() returns trigger language plpgsql set search_path='' as $$
begin raise exception 'Financial history is append-only';end$$;
do $$declare t text;begin
 foreach t in array array['gate','permissions','receipts','assets','groups','facilities','collateral','snapshot'] loop
 execute format('alter table ops_finance.%I enable row level security',t);
 if t not in ('gate','permissions') then
 execute format('create trigger preserve before update or delete or truncate on ops_finance.%I for each statement execute function ops_finance.immutable()',t);
 end if;
 end loop;
end$$;
-- Candidate only. Native authenticated staff + expiring finance and Brain scopes.
-- Trusted gateway verifies resource, signature and session before invoking this projection.
create function ops_finance.lookup(target uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 j jsonb:=nullif(current_setting('request.jwt.claims',true),'')::jsonb;
 actor_id uuid:=auth.uid(); perm ops_finance.permissions; result jsonb;
begin
 if j->>'role' is distinct from 'authenticated' or j->>'sub' is distinct from actor_id::text
    or j ? 'client_id' or j ? 'oauth_client_id' or j->'is_anonymous' is distinct from 'false'::jsonb
    or not exists(select from auth.sessions s where s.user_id=actor_id and s.id::text=j->>'session_id'
       and to_jsonb(s)->>'oauth_client_id' is null and (s.not_after is null or s.not_after>clock_timestamp()))
    or coalesce((j->>'exp')::bigint,0)<=extract(epoch from clock_timestamp())
 then raise insufficient_privilege;end if;
 select g.* into strict perm from ops_finance.permissions g
 join public.staff_memberships m on m.user_id=g.actor and m.is_active and m.role in ('viewer','editor','admin')
 where g.actor=actor_id and g.expires>clock_timestamp() and g.brain_until>clock_timestamp()
 and target=any(g.property_ids) and exists(select from ops_finance.gate where enabled);
 with links as (
   select distinct on(loan_id) loan_id,active,allocation,collateral from ops_finance.collateral
   where property_id=target order by loan_id,revision desc
 ), debts as (
   select f.group_id,f.loan_id,l.allocation,s.facts,s.proof from links l
   join ops_finance.facilities f using(loan_id)
   left join lateral (select facts,proof from ops_finance.snapshot where loan_id=l.loan_id order by revision desc limit 1)s on true
   where l.active
 ), reviewed as (
   -- Each field keeps its own source date. Missing proof never inherits a sibling's date.
   select d.*,e.evidence,e.approved,
     coalesce(d.facts?'exception' or d.facts->>'status'='Unknown' or d.facts->>'status' is null
       or (d.facts->>'reviewDue')::date<=current_date or e.incomplete,true) as needs_review
   from debts d
   cross join lateral (
     select jsonb_object_agg(label,val) approved, jsonb_object_agg(label,jsonb_build_object(
       'state',state,'asOf',as_of,
       'sourceRef',case when src is not null then 'ref-'||substr(encode(sha256(convert_to(src,'UTF8')),'hex'),1,16) end
     )) evidence, bool_or(state<>'known') incomplete
     from (
       select label,as_of,src,val,
         case when waiting then 'pending'
              when val is null then 'unknown'
              when as_of is null or src is null or as_of::date>current_date then 'pending'
              when (d.facts->>'reviewDue')::date<current_date then 'stale'
              when d.facts->>'reviewDue' is null then 'pending'
              else 'known' end state
       from (
         select label,
           case when key='bank' and length(d.facts->>key) between 1 and 120
                 and lower(btrim(d.facts->>key)) not in ('','pending','unknown')
                 and d.facts->>key !~* '([[:cntrl:]]|@|https?:|www[.]|[0-9]{9}|account|acct|#)'
                then d.facts->>key
                when key in ('payment','balance') and d.facts->>key ~ '^[0-9]{1,11}[.][0-9]{2}$' then d.facts->>key
                when key='frequency' and d.facts->>key in ('Monthly','Quarterly','Annual','Other') then d.facts->>key
           end val,
           case when jsonb_typeof(d.proof->key->'source')='string' then nullif(btrim(d.proof->key->>'source'),'') end src,
           case when d.proof->key->>'asOf' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
             then d.proof->key->>'asOf' end as_of,
           d.proof->key->'pending'='true'::jsonb or lower(d.facts->>key)='pending' waiting
         from (values ('bank','lender'),('balance','outstanding'),('payment','scheduledPayment'),
                      ('frequency','frequency')) keys(key,label)
       ) fields
     ) states
   ) e
 )
 select jsonb_build_object('schema','ops.finance.property.v1','property',target,
   'asset',p.facts->>'asset','lifecycle',p.facts->>'lifecycle','marketing',p.facts->>'marketing',
   'operationalStatus',v.portfolio_state,'accounting','unavailable',
   'mortgage',coalesce(p.facts->>'mortgage','Unknown'),'reviewDue',p.facts->>'reviewDue',
   'pending',p.facts?'exception' or coalesce(p.facts->>'mortgage','Unknown')='Unknown' or (p.facts->>'mortgage'='Mortgaged' and not exists(select from debts))
     or coalesce((p.facts->>'reviewDue')::date<=current_date,true)
     or exists(select from reviewed where needs_review),
   'loans',coalesce((select jsonb_agg(jsonb_build_object('group',group_id,'facility',loan_id,
     'kind',facts->>'kind','status',facts->>'status',
     'lender',approved->>'lender','scheduledPayment',approved->>'scheduledPayment',
     'frequency',approved->>'frequency','outstanding',approved->>'outstanding',
     'allocation',allocation::text,'asOf',evidence#>>'{outstanding,asOf}',
     'sourceRef',evidence#>>'{outstanding,sourceRef}','evidence',evidence,
     'pending',needs_review) order by loan_id) from reviewed),'[]'::jsonb))
 into strict result from public.properties v join ops_finance.assets a on a.property_id=v.id and a.entity=v.landlord_entity
 join lateral (select facts,proof from ops_finance.snapshot where property_id=target order by revision desc limit 1)p on true
 where v.id=target and not exists(select from debts where (group_id=any(perm.loan_groups)) is not true);
 return result;
exception when no_data_found or data_exception then raise insufficient_privilege;
end$$;
revoke all on all tables in schema ops_finance from public,anon,authenticated,oaktown_task_agent;
revoke all on all functions in schema ops_finance from public,anon,authenticated,oaktown_task_agent;
commit;
