-- One metadata-only statement for separate planner authorization. Keep output private.
-- Compares fingerprints, never exports routine bodies, policy expressions or application rows.
with roles as (
 select wanted.name, r.oid, r.rolsuper, r.rolbypassrls
 from (values ('anon'),('authenticated'),('oaktown_task_agent'),('supabase_auth_admin')) wanted(name)
 left join pg_catalog.pg_roles r on r.rolname=wanted.name
), relations as (
 select c.oid,n.nspname,c.relname,c.relowner,c.relkind,c.relrowsecurity,c.relforcerowsecurity
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace
 where c.relkind in ('r','p','v','m') and (
  (n.nspname='public' and c.relname in ('properties','property_addressees','units','unit_aliases',
   'property_aliases','people','tenancies','tenancy_people','leases','lease_signatures','rent_schedules',
   'bookings','renewal_cases','lease_reference_documents','notice_batches','ops_tasks','ops_events',
   'staff_memberships','source_links','import_batches','verification_issues'))
  or n.nspname in ('ops_intake_private','ops_bill_private','ops_agent_private'))
), routines as (
 select p.*,n.nspname from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace
 where p.prokind='f' and (
  (n.nspname='public' and p.proname in ('ops_task_intake','ops_task_update_v1','ops_task_set_archived',
   'ops_morning_plan','ops_task_agent','ops_task_agent_token_hook','save_property','save_notice_batch',
   'ops_bill_reminders','ops_bill_reminder_record','ops_master_backlog_import','ops_directory_snapshot',
   'ops_renewal_history','ops_lease_references','ops_tool_review'))
  or n.nspname in ('ops_intake_private','ops_bill_private','ops_agent_private')
  or p.oid in (select tgfoid from pg_catalog.pg_trigger where not tgisinternal and tgrelid in (select oid from relations)))
)
select jsonb_build_object(
 'roles',(select jsonb_object_agg(name,jsonb_build_array(oid is not null,rolsuper,rolbypassrls)) from roles),
 'relations',(select jsonb_object_agg(c.nspname||'.'||c.relname,jsonb_build_object(
   'kind',c.relkind,'owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force',c.relforcerowsecurity,
   'columns',(select jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull)
     order by a.attnum) from pg_catalog.pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
   'access',(select jsonb_object_agg(r.name,jsonb_build_object(
     'usage',has_schema_privilege(r.oid,c.nspname,'USAGE'),
     'table',(select jsonb_agg(priv order by priv) from unnest(array['SELECT','INSERT','UPDATE','DELETE']) priv
       where has_table_privilege(r.oid,c.oid,priv)),
     'column_only',(select jsonb_agg(a.attname||':'||priv order by a.attnum,priv)
       from pg_catalog.pg_attribute a cross join unnest(array['SELECT','INSERT','UPDATE']) priv
       where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and not has_table_privilege(r.oid,c.oid,priv)
         and has_column_privilege(r.oid,c.oid,a.attnum,priv)))) from roles r where r.oid is not null),
   'policies',(select jsonb_object_agg(p.polname,jsonb_build_array(p.polcmd,p.polpermissive,
     (select jsonb_agg(case when x=0 then 'PUBLIC' else pg_get_userbyid(x) end) from unnest(p.polroles) x),
     md5(pg_get_expr(p.polqual,p.polrelid)),md5(pg_get_expr(p.polwithcheck,p.polrelid))))
     from pg_catalog.pg_policy p where p.polrelid=c.oid),
   'constraints',(select jsonb_object_agg(k.conname,jsonb_build_array(k.convalidated,md5(pg_get_constraintdef(k.oid))))
     from pg_catalog.pg_constraint k where k.conrelid=c.oid),
   'triggers',(select jsonb_object_agg(t.tgname,jsonb_build_array(t.tgenabled,md5(pg_get_triggerdef(t.oid))))
     from pg_catalog.pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal)
 )) from relations c),
 'functions',(select jsonb_agg(jsonb_build_object(
   'schema',p.nspname,'name',p.proname,'args',pg_get_function_identity_arguments(p.oid),
   'result',pg_get_function_result(p.oid),'owner',pg_get_userbyid(p.proowner),'definer',p.prosecdef,
   'search_path',(select setting from unnest(p.proconfig) setting where setting like 'search_path=%'),
   'definition',md5(pg_get_functiondef(p.oid)),
   'performer_guard',case when p.nspname='ops_intake_private' and p.proname='run'
     then position('Invalid performer' in p.prosrc)>0 end,
   'access',(select jsonb_object_agg(r.name,jsonb_build_array(has_schema_privilege(r.oid,p.pronamespace,'USAGE'),
     has_function_privilege(r.oid,p.oid,'EXECUTE'))) from roles r where r.oid is not null)
 ) order by p.nspname,p.proname,p.oid) from routines p)
);
