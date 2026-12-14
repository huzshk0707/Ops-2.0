-- Uninstalled candidate. Only the disposable harness supplies a gateway identity.
begin;
create role ops_secure_gateway nologin noinherit;
create schema oaktown_secure;
revoke all on schema oaktown_secure from public, anon, authenticated, service_role;
alter default privileges in schema oaktown_secure revoke all on tables from public, anon, authenticated, service_role;
set local search_path = oaktown_secure, pg_catalog;

create table devices (
  id uuid primary key,
  property_id uuid not null references public.properties(id),
  unit_id uuid,
  kind text not null check (kind in ('lockbox','door','gate')),
  foreign key (unit_id,property_id) references public.units(id,property_id),
  unique (id,kind)
);
create table accounts (
  id uuid primary key,
  account_type text not null check (account_type in ('utility','vendor')),
  owner_authority uuid,
  authority_until timestamptz,
  unique (id,account_type)
);

-- Scope reservations and initial grants require independent provisioning.
create table records (
  id uuid primary key,
  device_id uuid,
  account_id uuid,
  kind text not null check (kind in ('lockbox','door','gate','utility_reference','utility_verifier','vendor_reference')),
  account_type text generated always as (split_part(kind,'_',1)) stored,
  foreign key (device_id,kind) references devices(id,kind),
  foreign key (account_id,account_type) references accounts(id,account_type),
  check ((kind in ('lockbox','door','gate') and device_id is not null and account_id is null)
      or (kind in ('utility_reference','utility_verifier','vendor_reference') and account_id is not null and device_id is null)),
  unique(device_id,kind),
  unique(account_id,kind),
  version integer not null default 0 check(version >= 0),
  revoked_at timestamptz
);
create table versions (
  record_id uuid references records(id),
  version integer check(version > 0),
  source_kind text not null check(source_kind in ('owner_confirmation','staff_report','legacy_document','transcript')),
  created_by uuid not null references public.staff_memberships(user_id),
  created_at timestamptz not null default clock_timestamp(),
  verified_by uuid references public.staff_memberships(user_id),
  verified_at timestamptz,
  expires_at timestamptz not null,
  ciphertext bytea not null check(octet_length(ciphertext) between 17 and 144),
  nonce bytea not null unique check(octet_length(nonce)=12),
  wrapped_key bytea not null check(octet_length(wrapped_key) between 40 and 8192),
  key_id uuid not null,
  primary key(record_id,version),
  check (verified_by is distinct from created_by),
  check ((verified_by is null) = (verified_at is null)),
  check (expires_at > created_at)
);
create table record_grants (
  record_id uuid references records(id),
  staff_id uuid references public.staff_memberships(user_id),
  capability text check(capability in ('metadata','reveal','edit','document','delegate')),
  granted_by uuid not null references public.staff_memberships(user_id),
  granted_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  primary key(record_id,staff_id,capability),
  check(expires_at>granted_at and granted_by<>staff_id)
);
create table audit (
  receipt uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  actor uuid not null,
  record_id uuid,
  purpose text not null check(purpose in ('property_access','utility_service','vendor_service','record_review','administration')),
  operation text not null check(operation in ('search','create','verify','reveal','rotate','revoke','grant','withdraw')),
  outcome text not null check(outcome in ('allowed','denied','failed')),
  occurred_at timestamptz not null default clock_timestamp()
);
create index audit_rate on audit(actor,occurred_at);
create index audit_request on audit(actor,request_id);
alter table accounts enable row level security;
alter table devices enable row level security;
alter table records enable row level security;
alter table versions enable row level security;
alter table record_grants enable row level security;
alter table audit enable row level security;
revoke all on all tables in schema oaktown_secure from public,anon,authenticated,service_role,ops_secure_gateway;

-- Trusted server supplies the verified identity independently of the operation.
-- Never grant this function to browser or PostgREST roles.
create function dispatch(identity_claims jsonb, cmd jsonb, sealed jsonb)
returns jsonb language plpgsql security definer set search_path = pg_catalog,oaktown_secure as $$
declare
  who uuid := (identity_claims->>'actor')::uuid;
  sid uuid := (identity_claims->>'session')::uuid;
  request uuid := (cmd->>'request')::uuid;
  rid uuid := (cmd->>'id')::uuid;
  action text := cmd->>'action';
  reason text := cmd->>'purpose';
  recipient uuid := (cmd->>'recipient')::uuid;
  permission text := cmd->>'capability';
  staff_role text;
  r records%rowtype;
  v versions%rowtype;
  scope jsonb;
  result jsonb;
  stamp timestamptz;
  deadline timestamptz;
  session_limit timestamptz;
  metadata_limit timestamptz;
  receipt_id uuid;
  outcome_code text := 'denied';
begin
  if current_setting('synchronous_commit') = 'off' then raise exception 'Durable commit required'; end if;
  -- Serialize the actor's quota and replay check, then lock the record for
  -- the whole decision, mutation and audit. Never trust a role in the body.
  perform pg_advisory_xact_lock(hashtextextended(who::text, 61));
  <<decision>>
  begin
    if exists(select from audit where actor=who and request_id=request)
       or (select count(*) from audit where actor=who and occurred_at>clock_timestamp()-interval '1 minute')>=30
       or (action='reveal' and (select count(*) from audit where actor=who and operation='reveal'
           and occurred_at>clock_timestamp()-interval '1 minute')>=5) then exit decision; end if;
    select m.role,s.not_after into staff_role,session_limit from public.staff_memberships m
      join auth.sessions s on s.user_id=m.user_id
      where m.user_id=who and m.is_active and s.id=sid and s.oauth_client_id is null
        and (s.not_after is null or s.not_after>clock_timestamp())
      for share of m,s;
    if not found or (identity_claims->>'client') is distinct from 'native' then exit decision; end if;
    if action='search' then
      if reason<>'record_review' or not (cmd->>'field' in ('property','unit','device','account','record')) then exit decision; end if;
      select jsonb_agg(jsonb_build_object(
        'id',m.id,'kind',m.kind,'version',m.version,'deviceId',m.device_id,'accountId',m.account_id,
        'propertyId',d.property_id,'unitId',d.unit_id,'expiresAt',p.expires_at,
        'status',case when m.revoked_at is not null then 'revoked' when m.version=0 then 'reserved'
          when p.expires_at<=clock_timestamp() then 'expired' when p.verified_by is null then 'unverified' else 'verified' end
      ) order by m.id) into result
      from records m join record_grants g on g.record_id=m.id
        left join devices d on d.id=m.device_id
        left join versions p on p.record_id=m.id and p.version=m.version
      where g.staff_id=who and g.capability='metadata' and g.revoked_at is null and g.expires_at>clock_timestamp()
        and (case cmd->>'field' when 'property' then d.property_id when 'unit' then d.unit_id
          when 'device' then m.device_id when 'account' then m.account_id when 'record' then m.id end)=(cmd->>'lookup')::uuid;
      result := jsonb_build_object('matches',coalesce(result,'[]'::jsonb));
    else
      select * into r from records where id=rid for update;
      if not found or r.revoked_at is not null or r.version is distinct from (cmd->>'version')::int then exit decision; end if;
      stamp := clock_timestamp();
      if staff_role not in ('admin','editor') or (identity_claims->>'aal') is distinct from 'aal2'
        or coalesce((identity_claims->>'strongAt')::timestamptz between stamp-interval '5 minutes' and stamp,false) is not true
        then exit decision; end if;
      select jsonb_build_object('kind',r.kind,'deviceId',r.device_id,'accountId',r.account_id,
        'propertyId',d.property_id,'unitId',d.unit_id) into scope
        from (values (1)) x(n) left join devices d on d.id=r.device_id;
      if scope is distinct from cmd->'scope' then exit decision; end if;
      select expires_at into metadata_limit from record_grants where record_id=rid and staff_id=who and capability='metadata'
          and revoked_at is null and expires_at>stamp;
      if not found then exit decision; end if;
      select expires_at into deadline from record_grants where record_id=rid and staff_id=who
        and capability=case when action in ('grant','withdraw') then 'delegate'
                            when action='reveal' then 'reveal' else 'edit' end
        and revoked_at is null and expires_at>stamp;
      if not found then exit decision; end if;
      if action in ('grant','withdraw') then
        if staff_role<>'admin' or reason<>'administration' or recipient=who or
          permission not in ('metadata','reveal','edit','document') or
          not exists(select from public.staff_memberships where user_id=recipient and is_active)
          then exit decision; end if;
        if action='grant' then
          if (cmd->>'until')::timestamptz>deadline then exit decision; end if;
          insert into record_grants(record_id,staff_id,capability,granted_by,expires_at)
            values(rid,recipient,permission,who,(cmd->>'until')::timestamptz)
            on conflict(record_id,staff_id,capability) do update set granted_by=who,granted_at=stamp,
              expires_at=excluded.expires_at,revoked_at=null
              where record_grants.revoked_at is not null or record_grants.expires_at<=stamp;
        else
          update record_grants set revoked_at=stamp where record_id=rid and staff_id=recipient
            and capability=permission and revoked_at is null;
        end if;
        if not found then exit decision; end if;
      elsif action='revoke' and reason='administration' and r.version>0 then
        update records set revoked_at=stamp where id=rid;
        update record_grants set revoked_at=stamp where record_id=rid and revoked_at is null;
      else
        if r.kind='utility_verifier' and not exists(select from accounts where id=r.account_id
            and owner_authority is not null and authority_until>stamp) then exit decision; end if;
        if action in ('create','rotate') and reason='record_review' then
          if (action='create')<>(r.version=0) or sealed is null then exit decision; end if;
          insert into versions(record_id,version,source_kind,created_by,expires_at,ciphertext,nonce,wrapped_key,key_id)
            values(rid,r.version+1,cmd->>'sourceKind',who,(cmd->>'expiresAt')::timestamptz,
              decode(sealed->>'ciphertext','base64'),decode(sealed->>'nonce','base64'),
              decode(sealed->>'wrapped','base64'),(sealed->>'keyId')::uuid);
          update records set version=version+1 where id=rid returning * into r;
        elsif action='verify' and reason='record_review' then
          update versions set verified_by=who,verified_at=stamp where record_id=rid and version=r.version
            and created_by<>who and verified_by is null and expires_at>stamp;
          if not found then exit decision; end if;
        elsif action='reveal' and reason=(case when r.device_id is not null then 'property_access'
            when r.account_type='utility' then 'utility_service' else 'vendor_service' end) then
          select * into v from versions where record_id=rid and version=r.version
            and verified_by is not null and expires_at>stamp;
          if not found then exit decision; end if;
          deadline := least(deadline,metadata_limit,session_limit,v.expires_at,
            (identity_claims->>'expiresAt')::timestamptz,(identity_claims->>'strongAt')::timestamptz + interval '5 minutes',
            (select authority_until from accounts where id=r.account_id and r.kind='utility_verifier'));
          result := jsonb_build_object('validUntil',deadline,'ciphertext',encode(v.ciphertext,'base64'),'nonce',encode(v.nonce,'base64'),
              'wrapped',encode(v.wrapped_key,'base64'),'keyId',v.key_id);
        else exit decision;
        end if;
      end if;
    end if;
    if coalesce((identity_claims->>'expiresAt')::timestamptz>clock_timestamp(),false) is not true
      or not exists(select from auth.sessions where id=sid and user_id=who
        and (not_after is null or not_after>clock_timestamp())) then raise exception 'Invalid session'; end if;
    outcome_code := 'allowed';
  exception when others then
    outcome_code := 'failed';
  end decision;
  insert into audit(request_id,actor,record_id,purpose,operation,outcome)
    values(request,who,rid,reason,action,outcome_code) returning receipt into receipt_id;
  if outcome_code<>'allowed' then return jsonb_build_object('allowed',false,'receipt',receipt_id); end if;
  return jsonb_build_object('allowed',true,'receipt',receipt_id,'version',r.version,'result',result);
end;
$$;
revoke all on function dispatch(jsonb,jsonb,jsonb) from public,anon,authenticated,service_role;
grant usage on schema oaktown_secure to ops_secure_gateway;
grant execute on function dispatch(jsonb,jsonb,jsonb) to ops_secure_gateway;
-- Append the failure inside the original transaction. Never amend a prior receipt.
create function disclosure_failed(p_receipt uuid)
returns void language plpgsql security definer set search_path = pg_catalog,oaktown_secure as $$
begin
  insert into audit(request_id,actor,record_id,purpose,operation,outcome)
    select request_id,actor,record_id,purpose,operation,'failed' from audit
    where receipt=p_receipt and operation='reveal' and outcome='allowed'
      and xmin=pg_current_xact_id()::xid;
  if not found then raise exception 'Missing disclosure decision'; end if;
end;
$$;
revoke all on function disclosure_failed(uuid) from public,anon,authenticated,service_role;
grant execute on function disclosure_failed(uuid) to ops_secure_gateway;
commit;
