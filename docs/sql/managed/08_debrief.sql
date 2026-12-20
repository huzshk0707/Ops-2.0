-- Optional personal drafts. Keep recorded activities and task history immutable.
begin;
set local lock_timeout='3s';
create table ops_managed.debriefs(
 actor uuid not null, performer text not null, work_day date not null,
 revision bigint not null, content jsonb not null,
 primary key(actor,performer,work_day)
);
alter table ops_managed.debriefs enable row level security;
revoke all on ops_managed.debriefs from public,anon,authenticated,oaktown_task_agent;

create function public.ops_personal_debrief(p_day date,p_revision bigint,p_content jsonb)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='4s' as $$
declare a uuid:=auth.uid(); s jsonb:=public.ops_workday('state','{}'); who text:=s->>'performer';
 latest ops_managed.debriefs; v bigint; doc jsonb; item jsonb; entry record;
begin
 if a is null or nullif(btrim(who),'') is null or s->>'tasks' is distinct from 'true'
 or p_day is null or p_day is distinct from (s->>'day')::date
 or p_day is distinct from (statement_timestamp() at time zone 'America/New_York')::date
 then raise insufficient_privilege; end if;
 -- Serialize this staff member's saves even if two devices open an empty day.
 perform pg_advisory_xact_lock(hashtextextended('debrief/'||a::text,0));
 select * into latest from ops_managed.debriefs where actor=a and performer=who and work_day<=p_day
 order by work_day desc limit 1;
 v:=coalesce(latest.revision,0);
 if p_content is null then
   if p_revision is not null then raise invalid_parameter_value; end if;
   if latest.work_day=p_day then doc:=latest.content;
   else
     select jsonb_build_object('notes','','comments','{}'::jsonb,'plans',coalesce(jsonb_agg(x order by n),'[]'::jsonb))
     into doc from jsonb_array_elements(latest.content->'plans') with ordinality t(x,n)
     where x->>'kind'<>'once' or (x->>'date')::date>=p_day;
   end if;
 else
   if p_revision is distinct from v then raise serialization_failure; end if;
   doc:=p_content;
   if octet_length(doc::text)>56000 or jsonb_typeof(doc) is distinct from 'object'
    or doc-array['comments','notes','plans']<>'{}' or jsonb_typeof(doc->'comments') is distinct from 'object'
    or jsonb_typeof(doc->'notes') is distinct from 'string' or length(doc->>'notes')>4000
    or jsonb_typeof(doc->'plans') is distinct from 'array' or jsonb_array_length(doc->'plans')>150
   then raise invalid_parameter_value; end if;
   for entry in select * from jsonb_each(doc->'comments') loop
     if jsonb_typeof(entry.value)<>'string' or length(entry.value#>>'{}')>4000
      or not exists(select from jsonb_array_elements(s->'activities') x where x->>'id'=entry.key)
     then raise invalid_parameter_value; end if;
   end loop;
   for item in select * from jsonb_array_elements(doc->'plans') loop
     if jsonb_typeof(item) is distinct from 'object' or item-array['id','title','kind','date','next']<>'{}'
      or jsonb_typeof(item->'id') is distinct from 'string' or (item->>'id')::uuid::text<>item->>'id'
      or jsonb_typeof(item->'title') is distinct from 'string' or length(btrim(item->>'title')) not between 1 and 180
      or coalesce(item->>'kind','') not in ('once','daily','weekly','flexible','monthly')
      or jsonb_typeof(item->'date') is distinct from 'string' or item->>'date'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or (item->>'date')::date is null or (item?'next' and (item->>'kind'<>'flexible'
       or jsonb_typeof(item->'next') is distinct from 'string' or item->>'next'!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or date_trunc('week',(item->>'next')::date::timestamp)<=date_trunc('week',(item->>'date')::date::timestamp)))
     then raise invalid_parameter_value; end if;
   end loop;
   if exists(select from jsonb_array_elements(doc->'plans') x group by x->>'id' having count(*)>1)
   then raise invalid_parameter_value; end if;
   v:=v+1;
   insert into ops_managed.debriefs values(a,who,p_day,v,doc)
    on conflict(actor,performer,work_day) do update set revision=excluded.revision,content=excluded.content;
 end if;
 return jsonb_build_object('revision',v,'day',p_day,'content',doc);
end$$;
revoke all on function public.ops_personal_debrief(date,bigint,jsonb) from public,anon,oaktown_task_agent;
grant execute on function public.ops_personal_debrief(date,bigint,jsonb) to authenticated;
commit;
