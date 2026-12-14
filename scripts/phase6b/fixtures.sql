-- Only sourced by verify-scoped.sh in a new socket-only V1 test cluster.
reset role;
select ci.assert_true(current_database()='oaktown_portfolio_ci' and inet_server_addr() is null
  and current_setting('listen_addresses')='', 'isolated V1 database required');
insert into public.units(id,property_id,unit_label)
 values(ci.id(1,70),'10000000-0000-4000-8000-000000000010','Main');
insert into public.people(id,display_name,email)
 values(ci.id(4,70),'Synthetic Occupant','review@example.invalid');
insert into public.tenancies(id,unit_id,status) values(ci.id(5,70),ci.id(1,70),'Current');
insert into public.tenancy_people(tenancy_id,person_id) values(ci.id(5,70),ci.id(4,70));
insert into public.leases(id,unit_id,tenancy_id) values(ci.id(7,70),ci.id(1,70),ci.id(5,70));
insert into public.renewal_cases(id,unit_id,lease_id,tenancy_id)
 values(ci.id(11,70),ci.id(1,70),ci.id(7,70),ci.id(5,70));
insert into public.renewal_cases(id,property_id)
 values(ci.id(11,71),'10000000-0000-4000-8000-000000000010');
insert into public.ops_tasks(id,property_id,unit_id,tenancy_id,lease_id,renewal_case_id,workflow_key,task_title)
 values(ci.id(12,70),'10000000-0000-4000-8000-000000000010',ci.id(1,70),ci.id(5,70),
 ci.id(7,70),ci.id(11,70),'renewal','Synthetic follow-up');
insert into public.ops_events(id,entity_type,entity_id,event_type,actor_id,occurred_at,event_metadata)
 select ci.id(16,n),'renewal_case',ci.id(11,70),'renewal_progress_updated',
 '00000000-0000-4000-8000-000000000001','2026-01-01',
 jsonb_build_object('status','review','ignored','excluded') from generate_series(70,71) n;
insert into public.lease_reference_documents(id,source_name,drive_file_id,drive_folder_id,drive_url,sha256,size_bytes,page_count)
 values(ci.id(20,70),'Synthetic.pdf','synthetic_id','excluded','https://drive.google.com/file/d/synthetic_id/view',repeat('a',64),500,8);
insert into ops_bill_private.rules(id,rule_key,label,recipient,day_from,day_through,kind,instructions,start_month,source_ref)
 values(ci.id(21,70),'fictional','Synthetic reminder','Synthetic team',1,3,'payment','Review','2026-01-01','excluded');

-- Native V1 controls, never a grant to V2. Roll back all writes.
begin;
set local role authenticated;
set local request.jwt.claim.sub='00000000-0000-4000-8000-000000000001';
do $$
declare p public.properties; recipient text; receipt jsonb; b public.notice_batches;
begin
 select * into strict p from public.properties where id='10000000-0000-4000-8000-000000000010';
 select notice_addressee_text into strict recipient from public.property_addressees where property_id=p.id;
 receipt:=public.save_property(p.id,p.updated_at,to_jsonb(p)||'{"tenant":""}'::jsonb);
 perform ci.assert_true(receipt->>'notice_addressee_text'=recipient and exists(
   select from public.properties where id=p.id and updated_at=(receipt#>>'{property,updated_at}')::timestamptz
   and updated_at<>p.updated_at),'blank preserves recipient and UUID');
 begin perform public.save_property(p.id,p.updated_at,to_jsonb(p));
   raise exception 'stale property accepted'; exception when serialization_failure then null; end;
 select * into strict b from public.notice_batches where id='12000000-0000-4000-8000-000000000001';
 receipt:=public.save_notice_batch(b.id,b.version,'Synthetic revision',b.payload);
 perform ci.assert_true(exists(select from public.notice_batches where id=b.id and version=b.version+1
   and version=(receipt->>'version')::bigint and payload=b.payload),'batch readback');
 begin perform public.save_notice_batch(b.id,b.version,b.title,b.payload);
   raise exception 'stale batch accepted'; exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
 perform ci.assert_true(not exists(select from public.notice_batches where id=b.id),'cross-user batch');
 begin perform public.save_notice_batch(b.id,b.version+1,b.title,b.payload);
   raise exception 'cross-user update'; exception when serialization_failure then null; end;
 perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000003',true);
 begin perform public.save_property(p.id,p.updated_at,to_jsonb(p));
   raise exception 'viewer property write'; exception when insufficient_privilege then null; end;
end$$;
rollback;
