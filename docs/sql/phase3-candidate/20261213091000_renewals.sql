-- Candidate only. Preserve V1 event shape without direct browser writes or check/append races.
begin;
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
commit;
