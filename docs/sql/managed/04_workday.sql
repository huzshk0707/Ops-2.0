-- Additive, after 01. No users or permissions seeded. Only the configured
-- reviewer can issue/confirm a ticket. Native V1 contracts remain unchanged.
begin;
set local lock_timeout='3s';
create table ops_managed.reviewers (
 actor uuid primary key references auth.users, expires timestamptz not null,
 opening boolean not null default false, tasks boolean not null default false,
 operations boolean not null default false, sources boolean not null default false, canonical boolean not null default false,
 context_read boolean not null default false, context_properties uuid[] not null default '{}', performer text,
 check(performer is null or length(btrim(performer)) between 1 and 100)
);
create table ops_managed.tickets (
 id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users,
 sid uuid not null, kind text not null, body jsonb not null, issued timestamptz not null default clock_timestamp(),
 day date not null, cancelled boolean not null default false, receipt jsonb, applied timestamptz
);
create unique index work_receipt_ref on ops_managed.tickets(lower(body->>'ref'))
 where receipt is not null and kind='proposal';
-- The hardened V1 editor clears tenancy when adding a lease. Preserve
-- both identities without changing V1 contracts or rewriting old rows.
create table ops_managed.task_lease(
 task_id uuid primary key references public.ops_tasks,
 tenancy_id uuid not null, lease_id uuid not null,
 foreign key(lease_id,tenancy_id) references public.leases(id,tenancy_id)
);
alter table ops_managed.task_lease enable row level security;
revoke all on ops_managed.task_lease from public,anon,authenticated,oaktown_task_agent;
create table ops_managed.launch (
 singleton boolean primary key default true check(singleton), ticket uuid unique references ops_managed.tickets,
 previous_plan uuid, restored uuid references ops_managed.tickets
);
insert into ops_managed.launch(singleton) values(true);
alter table ops_managed.reviewers enable row level security;
alter table ops_managed.tickets enable row level security;
alter table ops_managed.launch enable row level security;
revoke all on ops_managed.reviewers,ops_managed.tickets,ops_managed.launch from public,anon,authenticated,oaktown_task_agent;
create function ops_managed.board() returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'version',updated_at,'status',status,
 'parent',parent_task_id,'property',property_id,'unit',unit_id,'tenancy',tenancy_id,'lease',lease_id,
 'renewal',renewal_case_id,'workflow',workflow_key,'title',task_title,'due',due_at) order by id),'[]')
 from public.ops_tasks where archived_at is null
$$;
create function ops_managed.performer_ready() returns boolean language sql stable set search_path='' as $$
 select strpos(prosrc,'Invalid performer')>0 and strpos(prosrc,'Restore the archived task before recording work')>0
 from pg_proc where oid='ops_intake_private.run(text,uuid,jsonb)'::regprocedure
$$;

create function ops_managed.intake(b jsonb, performer text, work_day date, log_only boolean) returns jsonb
 language plpgsql set search_path='' as $$
declare sid uuid; result jsonb; p jsonb:=b->'payload'; item jsonb:=p#>'{export,proposals,0}';
 target uuid; t public.ops_tasks; original public.ops_tasks; link uuid:=(b->>'lease')::uuid;
begin
 if (p#>>'{export,work_date}')::date is distinct from work_day or
 jsonb_array_length(p#>'{export,proposals}') is distinct from (case when log_only then 0 else 1 end) or
 (p#>'{export,activities}') is null or item->>'operation' not in ('create','update')
 then raise invalid_parameter_value;end if;
 if log_only or jsonb_array_length(p#>'{export,activities}')>0 or item#>>'{changes,status}'='completed' then
  if performer is null or not ops_managed.performer_ready()
   or jsonb_array_length(p#>'{export,activities}')<>1
   or p#>>'{export,activities,0,completed_by}' is distinct from performer
   or p#>>'{export,activities,0,task_id}' is distinct from (case when log_only then b->>'id' else item->>'task_id' end)
   or p#>>'{export,activities,0,work_date}' is distinct from work_day::text
   then raise insufficient_privilege;end if;
 end if;
 if log_only then
  select * into strict original from public.ops_tasks where id=(b->>'id')::uuid and updated_at=(b->>'version')::timestamptz and archived_at is null for update;
 elsif item->>'operation'='create' then
  if exists(select from public.ops_tasks where archived_at is null and status not in ('completed','cancelled')
   and regexp_replace(lower(task_title),'[^[:alnum:]]','','g')=regexp_replace(lower(item#>>'{changes,task_title}'),'[^[:alnum:]]','','g'))
   then raise unique_violation;end if;
 else
  select * into strict original from public.ops_tasks where id=(item->>'task_id')::uuid
   and archived_at is null and updated_at=(item->>'expected_updated_at')::timestamptz for update;
  if link is not null or original.status in ('completed','cancelled') then raise invalid_parameter_value;end if;
 end if;
 sid:=(public.ops_task_intake('new')->>'session_id')::uuid;
 p:=jsonb_set(p,'{export,session_id}',to_jsonb(sid));
 result:=public.ops_task_intake('save',sid,p);
 target:=(result#>>'{tasks,0,id}')::uuid;
 select * into strict t from public.ops_tasks where id=target and updated_at=(result#>>'{tasks,0,updated_at}')::timestamptz;
 if original.id is not null and (original.id,original.property_id,original.unit_id,original.tenancy_id,original.lease_id,original.renewal_case_id)
 is distinct from (t.id,t.property_id,t.unit_id,t.tenancy_id,t.lease_id,t.renewal_case_id)
 then raise serialization_failure;end if;
 if link is not null or b ? 'description' then
  if original.id is not null or length(b->>'description')>1000 then raise invalid_parameter_value;end if;
  -- V1 intake omits lease_id. Attach it through the existing reviewed edit RPC
  -- with the same unit. Verify tenancy identity after the edit.
  if link is not null and not exists(select from public.leases where id=link and unit_id=t.unit_id
       and (t.tenancy_id is null or tenancy_id=t.tenancy_id)) then raise invalid_parameter_value;end if;
  original:=t;
  if link is not null and t.tenancy_id is not null then
   insert into ops_managed.task_lease values(t.id,t.tenancy_id,link);
  end if;
  if t.tenancy_id is null or b ? 'description' then
   perform public.ops_task_update_v1(t.id,t.updated_at,jsonb_build_object('task_title',t.task_title,
    'property_id',t.property_id,'unit_id',t.unit_id,'lease_id',case when t.tenancy_id is null then link end,'renewal_case_id',t.renewal_case_id,
    'status',t.status,'priority',t.priority,'assigned_label',t.assigned_label,'notes',coalesce(b->>'description',t.notes),
    'due_date',t.intake_details#>>'{due,date}','follow_up_date',t.intake_details#>>'{follow_up,date}',
    'next_action',t.intake_details->>'next_action'));
   select * into strict t from public.ops_tasks where id=target;
   if (t.tenancy_id is null and t.lease_id is distinct from link) or t.tenancy_id is distinct from original.tenancy_id then raise serialization_failure;end if;
  end if;
 end if;
 if jsonb_array_length(p#>'{export,activities}')=1 and not exists(
  select from public.ops_events where entity_id=t.id and actor_id=auth.uid() and event_type='task_work_recorded'
    and event_metadata->>'session_id'=sid::text and event_metadata->'activity'=p#>'{export,activities,0}')
 then raise serialization_failure;end if;
 if not exists(select from public.ops_events where entity_id=t.id and actor_id=auth.uid()
   and event_type=(case when log_only then 'task_work_recorded' else 'task_intake_reviewed' end) and event_metadata->>'session_id'=sid::text)
 or not exists(select from ops_intake_private.receipts where session_id=sid and receipt=result)
 then raise serialization_failure;end if;
 return jsonb_build_object('id',t.id,'version',t.updated_at,'session',sid,'batch',result->>'batch_ref',
  'activity',(select id from public.ops_events where entity_id=t.id and actor_id=auth.uid()
   and event_type='task_work_recorded' and event_metadata->>'session_id'=sid::text),'lease',link,'native',result->>'schema_version');
end$$;
create function public.ops_workday(action text,p jsonb default '{}') returns jsonb
 language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare who jsonb:=ops_managed.identity(); v_actor uuid:=(who->>'actor')::uuid; session_id uuid:=(who->>'session')::uuid;
 g ops_managed.reviewers; l ops_managed.launch; v_ticket ops_managed.tickets; k text; b jsonb;
 d date:=(statement_timestamp() at time zone 'America/New_York')::date;
 head jsonb; outcome jsonb; r jsonb; saved jsonb; tid uuid; ready boolean; opened boolean;
begin
 select * into g from ops_managed.reviewers where actor=v_actor and expires>clock_timestamp() for share;
 if not found and who->>'role' in ('admin','editor') and action='state' then return 'null'::jsonb;end if;
 if not found or who->>'role' not in ('admin','editor') then raise insufficient_privilege;end if;
 perform 1 from public.staff_memberships where user_id=v_actor and is_active and role=who->>'role' for share;
 if not found then raise insufficient_privilege;end if;
 select * into strict l from ops_managed.launch for update;
 opened:=l.ticket is not null and l.restored is null;
 ready:=g.performer is not null and ops_managed.performer_ready();
 if action in ('reject','decision') then
   if not opened or not g.tasks then raise insufficient_privilege;end if;
   if action='reject' then
     if p->>'confirmation' is distinct from 'REJECT '||(p->>'id') then raise insufficient_privilege;end if;
     update ops_managed.deliveries set decision='rejected',decided=clock_timestamp()
     where id=(p->>'id')::uuid and actor=v_actor and decision is null;
   end if;
   select jsonb_build_object('id',id,'decision',decision,'ticket',ticket) into strict r
   from ops_managed.deliveries where id=(p->>'id')::uuid and actor=v_actor;
   return r;
 end if;
 if action='context' then
  if not g.context_read or not coalesce((p->>'property')::uuid=any(g.context_properties),false) then raise insufficient_privilege;end if;
  return ops_managed.context((p->>'property')::uuid);
 end if;
 if action='register' then
  if not (g.sources or g.operations) then raise insufficient_privilege;end if;
  return ops_managed.register(p,g.sources);
 end if;
 if action='state' then
  if opened and g.tasks then
   head:=public.ops_morning_plan('head',jsonb_build_object('work_date',d));
   if not exists(select from ops_managed.tickets where kind='sod' and day=d and receipt->>'event_id'=head->>'approval_id'
      and applied>(select applied from ops_managed.tickets where id=l.ticket)) then head:=null;end if;
  end if;
  return jsonb_build_object('opening',g.opening and who->>'role'='admin','opened',opened,'tasks',opened and g.tasks,'sources',g.sources,
   'canonical',g.canonical and g.sources and who->>'role'='admin',
   'inbox',case when opened and g.tasks then (select coalesce(jsonb_agg(jsonb_build_object(
     'id',id,'item',item,'received',received) order by received,id),'[]') from ops_managed.deliveries
     where actor=v_actor and decision is null) else '[]'::jsonb end,
   'operations',g.operations,'context',g.context_read,
   'permissions',encode(sha256(convert_to(to_jsonb(g)::text,'UTF8')),'hex'),'head',head,'day',d,'previous',case when opened and g.tasks then ops_agent_private.plan_latest(d) end,'performer',case when ready then g.performer end,
   'cutoff',l.ticket,'links',(select coalesce(jsonb_object_agg(t.id,x.lease_id),'{}')
      from ops_managed.task_lease x join public.ops_tasks t on t.id=x.task_id and t.tenancy_id=x.tenancy_id and t.lease_id is null),
   'activities',case when opened and ready and g.tasks then (select coalesce(jsonb_agg(jsonb_build_object(
    'id',e.id,'entity_id',e.entity_id,'entity_type',e.entity_type,'event_type',e.event_type,'actor_id',e.actor_id,
    'occurred_at',e.occurred_at,'event_metadata',jsonb_build_object('activity',e.event_metadata->'activity'))),'[]')
    from public.ops_events e where e.actor_id=v_actor and e.event_type='task_work_recorded'
    and e.event_metadata#>>'{activity,completed_by}'=g.performer and e.event_metadata#>>'{activity,work_date}'=d::text
    and exists(select from ops_managed.tickets v where v.actor=v_actor and v.receipt->>'activity'=e.id::text)
    and e.occurred_at>(select applied from ops_managed.tickets where id=l.ticket)) else '[]'::jsonb end);
 end if;
 if action='prepare' then
  k:=p->>'kind'; b:=p->'body';
  if jsonb_typeof(b) is distinct from 'object' or octet_length(b::text)>300000 then raise invalid_parameter_value;end if;
 else
  select * into strict v_ticket from ops_managed.tickets where id=(p->>'ticket')::uuid and actor=v_actor for update;
  k:=v_ticket.kind;b:=v_ticket.body;
  if action='receipt' then
   if (k in ('open','restore') and not g.opening) or (k in ('focus','proposal','work','archive','edit','sod') and not g.tasks)
    or (k in ('bill','property','renewal') and not g.operations)
    or (k='sources' and not (g.sources or g.operations)) then raise insufficient_privilege;end if;
   if v_ticket.receipt is null then raise invalid_parameter_value;end if;
   if k='canonical' then
    if not (g.canonical and g.sources and who->>'role'='admin') then raise insufficient_privilege;end if;
    if (select count(*) from ops_managed.import_log i where i.ticket=v_ticket.id and
      i.fingerprint=encode(sha256(convert_to(ops_managed.import_record(i.kind,i.target)::text,'UTF8')),'hex'))
      <>(v_ticket.receipt->>'saved')::int then raise serialization_failure;end if;
   end if;
   if k='sources' and (select count(*) from ops_managed.observations o where o.ticket=v_ticket.id
      and exists(select from jsonb_array_elements(b->'rows') where value-'before'=o.data))<>(v_ticket.receipt->>'saved')::int
    then raise serialization_failure;end if;
   return v_ticket.receipt;
  end if;
  if v_ticket.sid<>session_id or v_ticket.cancelled or v_ticket.day<>d or v_ticket.issued<clock_timestamp()-interval '10 minutes'
   or v_ticket.receipt is not null then raise invalid_parameter_value;end if;
  if action='cancel' then update ops_managed.tickets set cancelled=true where id=v_ticket.id;return '{}'::jsonb;end if;
  if action is distinct from 'confirm' or p->'approved' is distinct from 'true'::jsonb then raise insufficient_privilege;end if;
 end if;
 if k in ('open','restore') then
  if not g.opening or who->>'role'<>'admin' or (k='open' and l.ticket is not null) or (k='restore' and not opened) then raise insufficient_privilege;end if;
  if action='prepare' then
   if k='open' then
    b:=jsonb_build_object('board',ops_managed.board(),'head',ops_agent_private.plan_latest(d));
   else
    select jsonb_build_object('board',receipt->'rows','cutoff',id) into b from ops_managed.tickets where id=l.ticket;
   end if;
  end if;
 elsif k in ('proposal','focus','sod','edit','archive','work') then
  if not g.tasks or not opened then raise insufficient_privilege;end if;
  if k in ('focus','proposal','work') and (b#>'{payload,accept_suggestions}' is distinct from '[]'::jsonb
    or b#>'{payload,reviewed}' is distinct from 'true'::jsonb) then raise invalid_parameter_value;end if;
  if k='proposal' and (coalesce(b->>'ref','')!~'^[a-zA-Z0-9][a-zA-Z0-9_-]{0,59}$'
   or exists(select from ops_managed.tickets where kind='proposal' and lower(body->>'ref')=lower(b->>'ref') and receipt is not null)
   or b#>'{payload,export,activities}' is distinct from '[]'::jsonb
   or b#>'{payload,accept_clears}' is distinct from '[]'::jsonb
   or coalesce(b#>>'{payload,export,proposals,0,changes,status}','pending') not in ('waiting','pending')) then raise invalid_parameter_value;end if;
  if k='proposal' then perform ops_managed.check_delivery(v_actor,b);end if;
  if k='proposal' and b#>>'{payload,export,proposals,0,operation}'='update' and
    (b#>'{payload,export,proposals,0,changes}')-'next_action'<>'{}' then raise invalid_parameter_value;end if;
  if k='work' and b ? 'lease' then raise invalid_parameter_value;end if;
  if k='focus' and (b#>>'{payload,export,proposals,0,operation}' is distinct from 'update'
   or (b#>'{payload,export,proposals,0,changes}')-array['status','completion_summary','follow_up','waiting_on','blocked_reason']<>'{}'
   or exists(select from jsonb_array_elements_text(b#>'{payload,export,proposals,0,proposed_clear_fields}') where value not in ('waiting_on','blocked_reason'))
   or coalesce(b#>>'{payload,export,proposals,0,changes,status}','pending') not in ('pending','completed','waiting')) then raise invalid_parameter_value;end if;
  if k='sod' and action='prepare' then
   if b->>'previous' is distinct from ops_agent_private.plan_latest(d)::text then raise serialization_failure;end if;
   if b#>>'{plan,workDate}' is distinct from d::text then raise invalid_parameter_value;end if;
   r:=public.ops_morning_plan('prepare',jsonb_build_object('request_ref',gen_random_uuid(),
    'expected_approval_id',ops_agent_private.plan_latest(d),'plan',b->'plan'));
   b:=public.ops_morning_plan('review',jsonb_build_object('proposal_id',r->'proposal_id'));
  end if;
 elsif k='canonical' then
  if not (g.canonical and g.sources and who->>'role'='admin') then raise insufficient_privilege;end if;
  if action='prepare' then b:=ops_managed.canonical_preview(b->'rows');end if;
 elsif k='sources' then
  if not g.sources and not g.operations then raise insufficient_privilege;end if;
  if not g.sources and exists(select from jsonb_array_elements(b->'rows') where coalesce(value->>'kind','') not in ('maintenance','listing','lead','application')) then raise insufficient_privilege;end if;
  if action='prepare' then b:=ops_managed.preview(b->'rows');end if;
 elsif k in ('property','bill','renewal') then
  if not g.operations then raise insufficient_privilege;end if;
 else raise invalid_parameter_value;end if;
 if action='prepare' then
  insert into ops_managed.tickets(actor,sid,kind,body,day) values(v_actor,session_id,k,b,d) returning id into tid;
  return jsonb_build_object('ticket',tid,'kind',k,'body',b);
 end if;
 if k in ('open','restore') then
  lock table public.ops_tasks in share row exclusive mode;
  if p->>'confirmation' is distinct from upper(k)||' '||v_ticket.id::text then raise insufficient_privilege;end if;
  if k='open' then
   lock table public.ops_events in share row exclusive mode;
   if b->'board' is distinct from ops_managed.board() or b->>'head' is distinct from ops_agent_private.plan_latest(d)::text then raise serialization_failure;end if;
   update ops_managed.launch set ticket=v_ticket.id,previous_plan=ops_agent_private.plan_latest(d);
  else
   if b->>'cutoff' is distinct from l.ticket::text then raise serialization_failure;end if;
   update ops_managed.launch set restored=v_ticket.id;
  end if;
  outcome:=jsonb_build_object('rows','[]'::jsonb);
  for r in select value from jsonb_array_elements(b->'board') loop
   saved:=public.ops_task_set_archived((r->>'id')::uuid,(r->>'version')::timestamptz,k='open');
   if not exists(select from public.ops_tasks where id=(r->>'id')::uuid and (archived_at is not null)=(k='open')
     and updated_at=(saved->>'updated_at')::timestamptz) then raise serialization_failure;end if;
   outcome:=jsonb_insert(outcome,'{rows,-1}',r||jsonb_build_object('version',saved->'updated_at'),true);
  end loop;
  if k='open' and ops_managed.board()<>'[]'::jsonb then raise serialization_failure;end if;
 elsif k in ('proposal','focus','work') then
  lock table public.ops_tasks in share row exclusive mode;
  outcome:=ops_managed.intake(b, g.performer,d,k='work');
  if k='proposal' and b?'delivery' then
    update ops_managed.deliveries set decision='approved',decided=clock_timestamp(),ticket=v_ticket.id
    where actor=v_actor and id=(b->>'delivery')::uuid and decision is null;
    if not found then raise serialization_failure;end if;
  end if;
 elsif k='sod' then
  if p->>'confirmation' is distinct from b->>'confirmation' then raise insufficient_privilege;end if;
  r:=public.ops_morning_plan('approve',jsonb_build_object('proposal_id',b->'proposal_id','review_token',b->'review_token',
   'confirmation',p->>'confirmation','reviewed',true));
  outcome:=r->'receipt';
 elsif k='edit' then
  if b#>>'{changes,status}'='completed' or b->>'version' is null then raise insufficient_privilege;end if;
  perform 1 from public.ops_tasks t where t.id=(b->>'id')::uuid and t.status not in ('completed','cancelled') and
   (t.property_id,t.unit_id,t.lease_id,t.renewal_case_id) is not distinct from
   ((b#>>'{changes,property_id}')::uuid,(b#>>'{changes,unit_id}')::uuid,(b#>>'{changes,lease_id}')::uuid,(b#>>'{changes,renewal_case_id}')::uuid) for update;
  if not found then raise invalid_parameter_value;end if;
  outcome:=public.ops_task_update_v1((b->>'id')::uuid,(b->>'version')::timestamptz,b->'changes');
 elsif k='archive' then
  if nullif(btrim(b->>'reason'),'') is null or jsonb_typeof(b->'archive') is distinct from 'boolean' then raise invalid_parameter_value;end if;
  outcome:=public.ops_task_set_archived((b->>'id')::uuid,(b->>'version')::timestamptz,(b->>'archive')::boolean);
 elsif k='canonical' then outcome:=ops_managed.apply_canonical(b,v_ticket.id);
 else outcome:=ops_managed.operation(k,b,v_ticket.id);
 end if;
 perform ops_managed.identity();
 if outcome is null or g.expires<=clock_timestamp() or (clock_timestamp() at time zone 'America/New_York')::date<>d then raise insufficient_privilege;end if;
 update ops_managed.tickets set receipt=outcome,applied=clock_timestamp() where id=v_ticket.id;
 return outcome;
end$$;
revoke all on function ops_managed.board(),ops_managed.performer_ready(),ops_managed.intake(jsonb,text,date,boolean) from public,anon,authenticated,oaktown_task_agent;
revoke all on function public.ops_workday(text,jsonb) from public,anon,oaktown_task_agent;
grant execute on function public.ops_workday(text,jsonb) to authenticated;
commit;
