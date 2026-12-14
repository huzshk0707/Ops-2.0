-- STAGING plfzlbuoqqxfckslfrev ONLY. Separate authorization required. One statement. Never replay.
do $oa5$
begin
  perform set_config('search_path','pg_catalog',true);
  perform set_config('lock_timeout','5s',true);
  if current_user<>'postgres' or to_regclass('ops_directory.tool_receipts') is null or
     not exists(select from supabase_migrations.schema_migrations where version='20261213055130'
       and name='phase1c_reviewed_execution_staging')
  then raise exception 'Wrong owner or installation state'; end if;
-- docs/sql/phase4-candidate/revoke_tools.sql  SHA-256 401558576f7924c13156a20bab474f80c83fc1b18e1254c62eac7606ea884029
execute $unit$
revoke execute on function public.ops_tool_review(text,uuid,jsonb,boolean),public.ops_renewal_history(uuid,uuid) from public,anon,authenticated;
-- Keep underlying writes revoked. Retain every receipt, event and business row.
$unit$;
-- docs/sql/phase3-candidate/rollback_operations.sql  SHA-256 8cda0201d925d3e56cc6cb4d85558ef3672ed7611cf70d612d7f0b89c2943020
execute $unit$
-- Emergency rollback for the three 3C candidates. Retain the audit trail and task hierarchy.
revoke execute on function
 public.ops_master_backlog_import(text,jsonb,text,boolean),
 ops_intake_private.master_backlog_import(text,jsonb,text,boolean),
 public.ops_bill_reminders(), ops_bill_private.snapshot(),
 public.ops_bill_reminder_record(uuid,date,text,integer,text), ops_bill_private.record(uuid,date,text,integer,text),
 public.ops_lease_references()
 from authenticated,anon,public;
$unit$;
-- docs/sql/phase3-candidate/rollback_renewals.sql  SHA-256 1453d3f4a359935bedd00d93d3ab76cdf7765a906e824c9b5b8cdff746ab04e2
execute $unit$
revoke execute on function public.ops_record_renewal(uuid,jsonb) from public,anon,authenticated;
$unit$;
-- docs/sql/phase3-candidate/rollback_directory.sql  SHA-256 8658a31ff56337a64a708d11fc2892ad1328a98f3fec85d9ba302f162a47d31c
execute $unit$
-- Emergency disable. Retain data, versions, audit history and Phase 1C.
revoke execute on function public.ops_directory_snapshot(),public.save_property(uuid,timestamptz,jsonb) from public,anon,authenticated;
$unit$;
  if exists(select from pg_proc cross join unnest(array['anon','authenticated']) u
       where pronamespace in ('public'::regnamespace,'ops_bill_private'::regnamespace,'ops_intake_private'::regnamespace)
       and proname in ('ops_directory_snapshot','ops_bill_reminders','ops_lease_references','ops_tool_review','ops_renewal_history',
         'save_property','ops_record_renewal','ops_master_backlog_import','ops_bill_reminder_record','record','snapshot','master_backlog_import')
       and has_function_privilege(u,oid,'EXECUTE'))
  then raise exception 'Inherited execute remains. Stop traffic and review privileges.'; end if;
  perform pg_notify('pgrst','reload schema');
end
$oa5$;
