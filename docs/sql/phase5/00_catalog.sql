-- Staging only. Read-only metadata for private review before and after.
-- No session rows, contacts, function bodies, record contents or credentials.
with relations as (
 select oid,relname,relowner,relrowsecurity,relacl from pg_class
 where relkind in ('r','p') and relnamespace in
 (select oid from pg_namespace where nspname in ('public','ops_task_private','ops_plan_private','ops_intake_private','ops_directory','ops_bill_private'))
), fingerprints as (
 select 'memberships' k,to_jsonb(t) v from public.staff_memberships t union all
 select 'properties',to_jsonb(t) from public.properties t union all
 select 'units',to_jsonb(t) from public.units t union all
 select 'renewals',to_jsonb(t) from public.renewal_cases t union all
 select 'tasks',to_jsonb(t) from public.ops_tasks t union all
 select 'events',to_jsonb(t) from public.ops_events t union all
 select 'intake_sessions',to_jsonb(t) from ops_intake_private.sessions t union all
 select 'intake_items',to_jsonb(t) from ops_intake_private.items t union all
 select 'receipts',to_jsonb(t) from ops_intake_private.receipts t union all
 select 'plans',to_jsonb(t) from ops_plan_private.plan_requests t
), routines as (
 select * from pg_proc where pronamespace in
 (select oid from pg_namespace where nspname in ('public','ops_task_private','ops_plan_private','ops_intake_private','ops_directory','ops_bill_private'))
 and (pronamespace<>'public'::regnamespace or left(proname,4)='ops_' or proname='save_property')
)
select jsonb_build_object(
 'version',current_setting('server_version'),'owner',current_user,'zone',current_setting('TimeZone'),
 'exposed_if_visible',current_setting('pgrst.db_schemas',true),
 'ledger',(select jsonb_agg(jsonb_build_array(version,name) order by version) from supabase_migrations.schema_migrations),
 'role_counts',(select jsonb_agg(x) from (select role,is_active,count(*) from public.staff_memberships group by 1,2) x),
 'duplicates',(select count(*) from (select task_code from public.ops_tasks where task_code is not null group by task_code having count(*)>1) x),
 'row_checks',(select jsonb_object_agg(k,jsonb_build_array(n,h)) from (select k,count(*) n,
    encode(sha256(convert_to(jsonb_agg(v order by v)::text,'UTF8')),'hex') h from fingerprints group by k) x),
 'session_contract',(select jsonb_object_agg(attname,atttypid::regtype::text) from pg_attribute
    where attrelid='auth.sessions'::regclass and attname in ('id','user_id','oauth_client_id','not_after')),
 'owner_session_access',jsonb_build_array(has_table_privilege('auth.sessions','SELECT'),has_table_privilege('auth.sessions','UPDATE')),
 'active_relation_locks',(select jsonb_agg(jsonb_build_array(relation::regclass::text,mode,granted)) from pg_locks
    where relation in (select oid from relations) and pid is distinct from pg_backend_pid()),
 'tables',(select jsonb_object_agg(oid::regclass::text,jsonb_build_object(
    'rls',relrowsecurity,'owner',relowner::regrole::text,'acl',relacl::text,
    'columns',(select jsonb_agg(jsonb_build_array(attname,format_type(atttypid,atttypmod),attnotnull,attacl::text) order by attnum)
       from pg_attribute where attrelid=t.oid and attnum>0 and not attisdropped),
    'effective',(select jsonb_object_agg(u,jsonb_build_array(has_any_column_privilege(u,t.oid,'SELECT'),
       has_any_column_privilege(u,t.oid,'UPDATE,INSERT,REFERENCES'),has_table_privilege(u,t.oid,'DELETE,TRIGGER,TRUNCATE')))
       from unnest(array['anon','authenticated']) u),
    'policies',(select jsonb_agg(jsonb_build_array(polname,polcmd,polroles,polpermissive,
      pg_get_expr(polqual,polrelid),pg_get_expr(polwithcheck,polrelid))) from pg_policy where polrelid=t.oid),
    'constraints',(select jsonb_agg(jsonb_build_array(conname,convalidated,pg_get_constraintdef(c.oid))) from pg_constraint c where conrelid=t.oid),
    'indexes',(select jsonb_agg(jsonb_build_array(indisvalid,pg_get_indexdef(indexrelid))) from pg_index where indrelid=t.oid),
    'triggers',(select jsonb_agg(jsonb_build_array(tgenabled,pg_get_triggerdef(g.oid))) from pg_trigger g where tgrelid=t.oid and not tgisinternal)
 )) from relations t),
 'schemas',(select jsonb_object_agg(nspname,jsonb_build_array(nspowner::regrole::text,nspacl::text,
     has_schema_privilege('anon',oid,'USAGE'),has_schema_privilege('authenticated',oid,'USAGE'),
     has_schema_privilege('anon',oid,'CREATE'),has_schema_privilege('authenticated',oid,'CREATE')))
     from pg_namespace where nspname='public' or left(nspname,4)='ops_'),
 'default_acl',(select jsonb_agg(jsonb_build_array(defaclrole::regrole::text,defaclnamespace::regnamespace::text,defaclobjtype,defaclacl::text))
    from pg_default_acl where defaclrole='postgres'::regrole),
 'routines',(select jsonb_object_agg(oid::regprocedure::text,jsonb_build_array(proowner::regrole::text,prosecdef,proconfig,
   proargnames,pg_get_function_result(oid),proacl::text,has_function_privilege('anon',oid,'EXECUTE'),
   has_function_privilege('authenticated',oid,'EXECUTE'),encode(sha256(convert_to(prosrc,'UTF8')),'hex'))) from routines)
) as private_review;
