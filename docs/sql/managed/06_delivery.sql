-- Pending delivery only. V1 continues to own token issuance, client and consent.
begin;
set local lock_timeout='3s';
create table ops_managed.delivery_grants(
 actor uuid references ops_managed.reviewers, client_id text references ops_agent_private.clients,
 expires timestamptz not null, primary key(actor,client_id)
);
create table ops_managed.deliveries(
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users,
 client_id text not null, origin_session uuid not null, item jsonb not null,
 received timestamptz not null default clock_timestamp(), decided timestamptz,
 decision text check(decision in ('approved','rejected')), ticket uuid unique references ops_managed.tickets,
 check((decision is null)=(decided is null)), check((decision is not distinct from 'approved')=(ticket is not null))
);
create unique index delivery_once on ops_managed.deliveries(lower(item->>'ref'));
alter table ops_managed.delivery_grants enable row level security;
alter table ops_managed.deliveries enable row level security;
revoke all on ops_managed.delivery_grants,ops_managed.deliveries from public,authenticated,anon,oaktown_task_agent;

create function ops_managed.delivery_access(a uuid,c text) returns boolean
 language sql set search_path='' as $$
 select exists(select from ops_managed.delivery_grants g
 join ops_agent_private.clients x using(client_id)
 join auth.oauth_consents o on o.user_id=g.actor and o.client_id::text=x.client_id
 where g.actor=a and x.client_id=c and g.expires>clock_timestamp() and x.enabled
 and not x.can_write and not x.can_submit_plans and o.revoked_at is null for share)
$$;

create function public.ops_proposal_delivery(action text,payload jsonb) returns jsonb
 language plpgsql security definer set search_path='' set lock_timeout='3s' as $$
declare j jsonb:=current_setting('request.jwt.claims',true)::jsonb; a uuid:=auth.uid();
 c text:=j->>'client_id'; sid uuid:=(j->>'session_id')::uuid; x ops_managed.deliveries; k text;
begin
 if j->>'role' is distinct from 'oaktown_task_agent' or a is null or j->>'sub' is distinct from a::text
 or j->>'iss' is distinct from 'https://wjdzaexhhjsjtdgxivyw.supabase.co/auth/v1'
 or j->>'aud' is distinct from 'https://wjdzaexhhjsjtdgxivyw.supabase.co/functions/v1/oaktown-task-api/mcp'
 or j->'is_anonymous' is distinct from 'false'::jsonb
 or coalesce((j->>'exp')::bigint,0)<=extract(epoch from clock_timestamp())
 or not exists(select from auth.sessions s where s.id=sid and s.user_id=a
 and to_jsonb(s)->>'oauth_client_id'=c and (s.not_after is null or s.not_after>clock_timestamp()) for share)
 or not exists(select from public.staff_memberships where user_id=a and is_active and role in ('admin','editor') for share)
 or not exists(select from ops_managed.reviewers where actor=a and tasks and expires>clock_timestamp() for share)
 or not ops_managed.delivery_access(a,c)
 then raise insufficient_privilege;end if;
 perform 1 from ops_managed.launch where ticket is not null and restored is null for update;
 if not found then raise insufficient_privilege;end if;
 if action is null or action not in ('submit','status') or jsonb_typeof(payload) is distinct from 'object'
 or octet_length(payload::text)>12000 or coalesce(payload->>'ref','')!~'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$'
 or coalesce(payload->>'kind','') not in ('voice','text','email')
 or coalesce(payload->>'operation','') not in ('create','update')
 or not payload ?& array['ref','kind','operation','title','nextAction','excerpt','source']
 or payload-array['ref','kind','operation','title','nextAction','excerpt','source']-
 (case when payload->>'operation'='create' then array['priority','propertyId','unitId','tenancyId','leaseId','workflow','description','due','followUp','waiting','reason']
 else array['taskId','version'] end)<>'{}'
 then raise invalid_parameter_value;end if;
 for k in select jsonb_object_keys(payload) loop
 if k='priority' then continue;end if;
 if jsonb_typeof(payload->k)<>'string' or btrim(payload->>k)='' or btrim(payload->>k)<>payload->>k
 or length(payload->>k)>(case k when 'title' then 200 when 'source' then 120 when 'nextAction' then 500 when 'reason' then 500 else 1000 end)
 or (k like '%Id' and (payload->>k)::uuid::text<>payload->>k)
 or (k in ('due','followUp') and (payload->>k)::date::text<>payload->>k)
 then raise invalid_parameter_value;end if;
 end loop;
 select * into x from ops_managed.deliveries where lower(item->>'ref')=lower(payload->>'ref');
 if found then
  if x.actor<>a or x.client_id<>c or x.item<>payload then raise unique_violation;end if;
 elsif action='status' then raise no_data_found;
 else
  if exists(select from ops_managed.tickets where kind='proposal' and lower(body->>'ref')=lower(payload->>'ref') and receipt is not null)
  or (select count(*) from ops_managed.deliveries where actor=a and decision is null)>=100
  then raise unique_violation;end if;
  if payload->>'operation'='update' then
   if not exists(select from public.ops_tasks where id=(payload->>'taskId')::uuid and archived_at is null
      and status not in ('completed','cancelled') and task_title=payload->>'title'
      and updated_at=(payload->>'version')::timestamptz for share) then raise serialization_failure;end if;
  elsif (payload?'reason')<>(payload?'waiting')
    or (payload?'waiting' and payload->>'waiting' not in ('Leslie','Garry','Vendor','Tenant'))
    or (payload?'workflow' and (not payload?'propertyId'
        or payload->>'workflow' not in ('maintenance','renewal','properties','notices','listings')
        or (payload?'leaseId' and payload->>'workflow'<>'renewal')))
    or coalesce(payload->'priority' not in ('1','2','3'),true)
    or (payload?'propertyId' and not exists(select from public.properties where id=(payload->>'propertyId')::uuid))
    or (payload?'unitId' and not exists(select from public.units where id=(payload->>'unitId')::uuid and property_id=(payload->>'propertyId')::uuid))
    or (payload?'tenancyId' and not exists(select from public.tenancies where id=(payload->>'tenancyId')::uuid and unit_id=(payload->>'unitId')::uuid))
    or (payload?'leaseId' and not exists(select from public.leases where id=(payload->>'leaseId')::uuid and unit_id=(payload->>'unitId')::uuid
      and (not payload?'tenancyId' or tenancy_id=(payload->>'tenancyId')::uuid)))
  then raise invalid_parameter_value;end if;
  insert into ops_managed.deliveries(actor,client_id,origin_session,item) values(a,c,sid,payload) returning * into x;
 end if;
 return jsonb_build_object('schema','ops.pending.v1','id',x.id,'ref',x.item->>'ref','status',coalesce(x.decision,'pending'));
end$$;

-- Called by ops_workday under the same launch lock as task intake and rejection.
create function ops_managed.check_delivery(a uuid,b jsonb) returns void language plpgsql set search_path='' as $$
declare x ops_managed.deliveries; p jsonb:=b#>'{payload,export,proposals,0}'; s jsonb:=b#>'{payload,export,sources,0}';
begin
 select * into x from ops_managed.deliveries where lower(item->>'ref')=lower(b->>'ref') for update;
 if not found then
   if b?'delivery' then raise insufficient_privilege; end if;
   return;
 end if;
 if x.id::text is distinct from b->>'delivery' or x.actor<>a or x.decision is not null
 or not ops_managed.delivery_access(a,x.client_id)
 or x.item->>'ref' is distinct from b->>'ref' or x.item->>'operation' is distinct from p->>'operation'
 or x.item->>'taskId' is distinct from p->>'task_id'
 or (x.item->>'version')::timestamptz is distinct from (p->>'expected_updated_at')::timestamptz
 or x.item->>'source' is distinct from s->>'label' or x.item->>'excerpt' is distinct from s->>'evidence_excerpt'
 or jsonb_array_length(b#>'{payload,export,sources}') is distinct from 1
 or p->'source_refs' is distinct from jsonb_build_array(s->>'source_ref')
 or x.item->>'kind' is distinct from s->>'kind'
 then raise insufficient_privilege;end if;
end$$;
revoke all on function ops_managed.delivery_access(uuid,text),ops_managed.check_delivery(uuid,jsonb),
 public.ops_proposal_delivery(text,jsonb) from public,anon,authenticated,oaktown_task_agent;
grant execute on function public.ops_proposal_delivery(text,jsonb) to oaktown_task_agent;
commit;
