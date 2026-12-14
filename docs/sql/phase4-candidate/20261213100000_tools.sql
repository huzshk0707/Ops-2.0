-- Review only. Install after all five Phase 3 candidates in an isolated maintenance window.
begin;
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
commit;
