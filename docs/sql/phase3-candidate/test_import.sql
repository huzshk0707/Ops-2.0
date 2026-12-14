-- Derived from V1 master-backlog-import-check.sql. Disposable test only.
do $$begin if current_database()<>'oaktown_disposable_ci' then raise exception 'Disposable DB required';end if;end$$;
set role authenticated;
set request.jwt.claims='{"role":"authenticated","is_anonymous":false,"sub":"10000000-0000-4000-8000-000000000003","session_id":"20000000-0000-4000-8000-000000000003"}';
do $test$
declare
 manifest jsonb;preview jsonb;receipt jsonb;replay jsonb;
 parentid uuid;childid uuid; count_before integer;bad jsonb;
begin
 manifest:=jsonb_build_object('schema_version','oaktown.master-backlog.v1','batch_ref','master-backlog-20991231','entries',jsonb_build_array(
  jsonb_build_object('task_code','W03','task_title','Fictional renewal plan','status','pending','priority','normal','work_level','Renewals','source_ref','Active Tasks!A12:L12','next_action','Review the hypothetical cases',
   'owner_label','Leslie','origin','Meeting','cluster_level','Renewals / fictional',
   'property_target','Fictional property, not linked','source_caution','Verify fictional source','update_notes','Fictional note'),
  jsonb_build_object('task_code','M12','task_title','Fictional signed-check task','status','waiting','priority','high','work_level','Renewals','parent_code','W03','source_ref','Active Tasks!A13:L13','waiting_on','Fictional coordinator','needs_verification',true),
  jsonb_build_object('task_code','M13','task_title','Fictional completed verification','status','completed','priority','normal','work_level','Renewals','parent_code','W03','source_ref','Active Tasks!A14:L14','completion_summary','Reported complete in a fictional source')
 ));
 select count(*) into count_before from public.ops_tasks;
 preview:=public.ops_master_backlog_import('preview',manifest);
 if preview->>'rows'<>'3' or preview->>'to_create'<>'3' or preview->>'parent_links'<>'2' then raise exception 'Bad preview'; end if;
 if (select count(*) from public.ops_tasks)<>count_before then raise exception 'Preview wrote task rows';end if;
 begin perform public.ops_master_backlog_import('save',manifest,preview->>'preview_token',false);raise exception 'Unreviewed save permitted';exception when invalid_parameter_value then null;end;
 begin perform public.ops_master_backlog_import('save',manifest,'stale',true);raise exception 'Stale save permitted';exception when invalid_parameter_value then null;end;
 receipt:=public.ops_master_backlog_import('save',manifest,preview->>'preview_token',true);
 if receipt->>'created'<>'3' or jsonb_array_length(receipt->'rows')<>3 then raise exception 'Bad import receipt';end if;
 select id into parentid from public.ops_tasks where task_code='W03';
 select id into childid from public.ops_tasks where task_code='M12';
 if not exists(select 1 from public.ops_tasks t where t.id=parentid
   and t.assigned_label='Leslie' and t.assigned_user_id is null
   and t.intake_details->>'source_owner_label'='Leslie'
   and t.intake_details->>'source_origin'='Meeting'
   and t.intake_details->>'cluster_level'='Renewals / fictional'
   and t.intake_details->>'source_property_target'='Fictional property, not linked'
   and t.intake_details->>'source_caution'='Verify fictional source'
   and t.intake_details->>'source_update_notes'='Fictional note'
   and t.property_id is null and t.lease_id is null)
 then raise exception 'Original owner or workbook context lost';end if;
 if exists(select 1 from public.ops_tasks where task_code='M12' and (assigned_user_id is not null or assigned_label is not null))
 then raise exception 'Importer silently assigned unowned task to executor';end if;
 if parentid is null or childid is null or not exists(
   select 1 from public.ops_tasks t where t.id=childid and t.parent_task_id=parentid and status='waiting'
     and t.intake_details->>'waiting_on'='Fictional coordinator'
 ) then raise exception 'Hierarchy or waiting state missing';end if;
 if not exists(select 1 from public.ops_tasks where task_code='M13' and status='completed'
   and completed_at is null and intake_details->>'completion_summary'='Reported complete in a fictional source'
 ) then raise exception 'Historical completion date was fabricated or summary lost';end if;
 if (select count(*) from public.ops_events where event_type='master_backlog_imported' and entity_id in(parentid,childid))<>2 then raise exception 'Missing provenance events';end if;
 replay:=public.ops_master_backlog_import('save',manifest,preview->>'preview_token',true);
 if replay->>'replayed'<>'true' or (select count(*) from public.ops_tasks)<>count_before+3 then raise exception 'Idempotent replay failed';end if;
 begin perform 1 from ops_intake_private.master_backlog_imports; raise exception 'Private receipt ledger exposed'; exception when insufficient_privilege then null; end;
 -- Another manifest with the same task code and different content must be rejected.
 bad:=jsonb_set(manifest,'{batch_ref}','"master-backlog-20991230"');
 bad:=jsonb_set(bad,'{entries,1,task_title}','"Conflicting fictional title"');
 begin perform public.ops_master_backlog_import('preview',bad);raise exception 'Collision was accepted';exception when invalid_parameter_value then null;end;
 -- Parent missing / self-parent / invalid completed summary.
 bad:=jsonb_set(manifest,'{batch_ref}','"master-backlog-20991229"');
 bad:=jsonb_set(bad,'{entries,1,parent_code}','"W09"');
 begin perform public.ops_master_backlog_import('preview',bad);raise exception 'Missing parent was accepted';exception when invalid_parameter_value then null;end;
 bad:=jsonb_set(bad,'{entries,1,parent_code}','"M12"');
 begin perform public.ops_master_backlog_import('preview',bad);raise exception 'Self parent was accepted';exception when invalid_parameter_value then null;end;
 -- A second batch with one invalid row must not insert any records.
 bad:=jsonb_set(manifest,'{batch_ref}','"master-backlog-20991228"');
 bad:=jsonb_set(bad,'{entries,0,task_code}','"W04"');
 begin perform public.ops_master_backlog_import('preview',bad);raise exception 'Partial collision accepted';exception when invalid_parameter_value then null;end;
 end $test$;
