-- Additive only. The definer checks identity, effective access and completeness.
-- All operational records are selected by the caller under existing V1 policies.
begin;
set local lock_timeout='2s';
create schema ops_managed;
revoke all on schema ops_managed from public,anon,authenticated,oaktown_task_agent;
create function ops_managed.identity() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare j jsonb:=current_setting('request.jwt.claims',true)::jsonb; result jsonb;
begin
 if j->>'iss' is distinct from 'https://wjdzaexhhjsjtdgxivyw.supabase.co/auth/v1'
 or j->>'aud' is distinct from 'authenticated' or j->>'role' is distinct from 'authenticated'
 or j ?| array['client_id','oauth_client_id'] or j->'is_anonymous' is distinct from 'false'::jsonb
 or j->>'sub' is distinct from auth.uid()::text
 or coalesce((j->>'exp')::bigint,0)<=extract(epoch from clock_timestamp())
 then raise insufficient_privilege; end if;
 select jsonb_build_object('actor',m.user_id,'session',s.id,'role',m.role,
 'until',least((j->>'exp')::bigint,floor(extract(epoch from s.not_after))))
 into strict result from public.staff_memberships m join auth.sessions s on s.user_id=m.user_id
 where m.is_active and m.role in ('admin','viewer','editor') and m.user_id=auth.uid()
 and s.id::text=j->>'session_id' and to_jsonb(s)->>'oauth_client_id' is null
 and (s.not_after is null or s.not_after>clock_timestamp());
 return result;
exception when no_data_found or data_exception then raise insufficient_privilege;
end$$;

create function public.ops_managed_status() returns jsonb language plpgsql stable security invoker set search_path='' as $$
begin
 if current_user<>'authenticated' or current_setting('row_security')<>'on'
 or current_setting('transaction_read_only')<>'on'
 or exists(select from pg_roles where rolname=current_user and (rolsuper or rolbypassrls))
 then raise insufficient_privilege;end if;
 return ops_managed.identity();
end$$;

create function ops_managed.complete(counts jsonb) returns boolean language plpgsql stable security definer set search_path='' as $$
declare rel text; n bigint; t regclass;
begin
 perform ops_managed.identity();
 foreach rel in array array['properties','units','property_aliases','unit_aliases','people','tenancies',
 'tenancy_people','leases','rent_schedules','bookings','renewal_cases','ops_tasks','ops_events','lease_reference_documents','staff_memberships'] loop
 t:=('public.'||rel)::regclass;
 if not (select relrowsecurity from pg_class where oid=t)
 or not has_table_privilege('authenticated',t,'SELECT')
 or has_any_column_privilege('anon',t,'SELECT,INSERT,UPDATE,REFERENCES')
 or has_table_privilege('anon',t,'DELETE,TRUNCATE')
 then raise insufficient_privilege;end if;
 if rel='staff_memberships' then continue;end if;
 execute format('select count(*) from public.%I',rel) ||
   case when rel='tenancy_people' then ' where from_date is null or from_date <= (now() at time zone ''America/New_York'')::date' else '' end into n;
 if n>5000 or n is distinct from (counts->>rel)::bigint then return false;end if;
 end loop;
 return true;
end$$;

create function public.ops_managed_snapshot() returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare staff_state jsonb:=public.ops_managed_status(); data jsonb;
begin
 data:=(

with identity as (select current_setting('request.jwt.claims',true)::jsonb j)
    select jsonb_build_object('actor',auth.uid(),'session',j->>'session_id',
      'properties',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,portfolio_id,street_address,unit,city,state,postal_code,landlord_entity,portfolio_state,updated_at from public.properties order by id limit 5001) r),
'units',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,property_id,unit_code,unit_label,unit_class,occupancy_status,managed_by,verification_status from public.units order by id limit 5001) r),
'propertyAliases',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,property_id,alias from public.property_aliases order by id limit 5001) r),
'unitAliases',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,unit_id,alias from public.unit_aliases order by id limit 5001) r),
'people',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,display_name,email,phone,contact_verification from public.people order by id limit 5001) r),
'tenancies',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,unit_id,case when move_in_date > (now() at time zone 'America/New_York')::date
    or move_out_date <= (now() at time zone 'America/New_York')::date then 'unknown' else status end status
    from public.tenancies order by id limit 5001) r),
'parties',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,tenancy_id,person_id,party_role,to_date from public.tenancy_people
    where from_date is null or from_date <= (now() at time zone 'America/New_York')::date order by id limit 5001) r),
'leases',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,unit_id,tenancy_id,source_lease_key,lease_label,term_start,term_end,lease_status,verification_status from public.leases order by id limit 5001) r),
'bookings',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,unit_id,source_booking_key,booking_label,status,check_in,check_out from public.bookings order by id limit 5001) r),
'cases',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,property_id,unit_id,lease_id,tenancy_id,oak_record_id,category,current_status,action_status,
    signature_status,turbo_tenant_status,next_action,action_owner_label,recorded_end,is_applicable,
    recorded_start,verification_flags,fixed_offer_raw,m2m_offer_raw from public.renewal_cases order by id limit 5001) r),
'tasks',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,task_code,parent_task_id,task_title,status,priority,due_at,assigned_label,assigned_user_id,
    property_id,unit_id,tenancy_id,lease_id,renewal_case_id,notes,workflow_key,updated_at,completed_at,archived_at,
    (select jsonb_object_agg(key,value) from jsonb_each(intake_details)
      where key in ('next_action','waiting_on','blocked_reason','completion_summary','due','follow_up')) intake_details
    from public.ops_tasks order by id limit 5001) r),
'history',(select coalesce(jsonb_agg(r order by occurred_at desc,id desc),'[]'::jsonb)
      from (select id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,
    coalesce((select jsonb_object_agg(key,value) from jsonb_each(event_metadata)
      where key in ('version','status','next_action','note','message','previous_event_id')), '{}'::jsonb) event_metadata
    from public.ops_events where entity_type='renewal_case' and event_type='renewal_progress_updated' order by occurred_at desc,id desc limit 1001) r),
'references',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,source_name,page_count,sha256,received_at,drive_file_id from public.lease_reference_documents order by id limit 5001) r),
'rents',(select coalesce(jsonb_agg(r order by id),'[]'::jsonb)
      from (select id,lease_id,amount_usd::text,billing_period,effective_from,effective_to,rent_kind,verification_status from public.rent_schedules order by id limit 5001) r),
'addressees','[]'::jsonb,
      'bills',(select jsonb_build_object(
        'rules',(select coalesce(jsonb_agg(r),'[]') from jsonb_to_recordset(b->'rules')
          r(id uuid,label text,day_from int,day_through int,active boolean,recipient text,instructions text,start_month date,lead_days int,kind text)),
        'occurrences',(select coalesce(jsonb_agg(o),'[]') from jsonb_to_recordset(b->'occurrences')
          o(rule_id uuid,period date,revision int,last_event_id uuid,last_action text,reminded_at timestamptz,verified_at timestamptz,updated_at timestamptz,note text)))
        from public.ops_bill_reminders() b
        where jsonb_typeof(b->'rules')='array' and jsonb_typeof(b->'occurrences')='array'))
    from identity
    where current_user='authenticated' and current_setting('transaction_read_only')='on'
      and current_setting('row_security')='on' and j->>'role'='authenticated'
      and j->>'sub'=auth.uid()::text and j->'is_anonymous'='false'::jsonb
      and not (j ? 'client_id') and exists(select from public.staff_memberships
        where user_id=auth.uid() and is_active and role in ('viewer','editor','admin'))

 ) || jsonb_build_object('events',(select coalesce(jsonb_agg(e order by occurred_at desc,id desc),'[]')
 from (select id,entity_type,entity_id,event_type,actor_id,occurred_at,summary,
 jsonb_strip_nulls(jsonb_build_object('receipt_id',event_metadata->'receipt_id')) event_metadata
 from public.ops_events order by occurred_at desc,id desc limit 5001)e));
 if data is null or not ops_managed.complete(jsonb_build_object(
 'properties',jsonb_array_length(data->'properties'),
 'units',jsonb_array_length(data->'units'),
 'property_aliases',jsonb_array_length(data->'propertyAliases'),
 'unit_aliases',jsonb_array_length(data->'unitAliases'),
 'people',jsonb_array_length(data->'people'),
 'tenancies',jsonb_array_length(data->'tenancies'),
 'tenancy_people',jsonb_array_length(data->'parties'),
 'leases',jsonb_array_length(data->'leases'),
 'rent_schedules',jsonb_array_length(data->'rents'),
 'bookings',jsonb_array_length(data->'bookings'),
 'renewal_cases',jsonb_array_length(data->'cases'),
 'ops_tasks',jsonb_array_length(data->'tasks'),
 'lease_reference_documents',jsonb_array_length(data->'references'),
 'ops_events',jsonb_array_length(data->'events')
 )) then raise exception 'Incomplete operational read'; end if;
 return data || jsonb_build_object('staff',staff_state,'stamp',encode(sha256(convert_to(data::text,'UTF8')),'hex'));
end$$;
-- Recompute the same RLS projection when checking for changes without resending records.
create function public.ops_managed_stamp() returns text language sql stable security invoker set search_path=''
return public.ops_managed_snapshot()->>'stamp';
revoke all on all functions in schema ops_managed from public,anon,authenticated,oaktown_task_agent;
grant execute on function ops_managed.identity(),ops_managed.complete(jsonb) to authenticated;
grant usage on schema ops_managed to authenticated;
revoke all on function public.ops_managed_status(),public.ops_managed_snapshot(),public.ops_managed_stamp() from public,anon,oaktown_task_agent;
grant execute on function public.ops_managed_status(),public.ops_managed_snapshot(),public.ops_managed_stamp() to authenticated;
commit;
