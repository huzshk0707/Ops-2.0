-- Review-only owner-operated publication transaction, not an API endpoint.
-- Inputs must be prepared from a separately approved complete private manifest.
begin;
set local lock_timeout='5s';
alter table ops_knowledge_private.ops_knowledge_cache add column revoked_at timestamptz;
create table ops_knowledge_private.publication_state(
  singleton boolean primary key default true check(singleton), generation bigint not null check(generation>=0));
insert into ops_knowledge_private.publication_state values(true,0);
create table ops_knowledge_private.publication_history(
  generation bigint primary key check(generation>0), publication_ref uuid unique not null,
  input_hash text not null, expected_generation bigint not null, published_at timestamptz not null default now(),
  published_by text not null, reviewed_projection_snapshot jsonb not null, manifest jsonb not null);
alter table ops_knowledge_private.publication_state enable row level security;
alter table ops_knowledge_private.publication_history enable row level security;
revoke all on ops_knowledge_private.publication_state,ops_knowledge_private.publication_history from public,anon,authenticated;

-- The owner supplies reviewed projected content, not raw Brain Markdown.
-- A complete approved manifest is required; never call this on a partial fetch.
create function ops_knowledge_private.publish_reviewed(p_expected_generation bigint,p_publication_ref uuid,p_manifest jsonb,p_complete_reviewed boolean)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare g bigint; prior ops_knowledge_private.publication_history%rowtype; item jsonb; id text; projection jsonb;
  field text; reviewed timestamptz; synced timestamptz; expiry timestamptz; existing ops_knowledge_private.ops_knowledge_cache%rowtype;
  h text; ids text[]:='{}'; publish_at timestamptz:=clock_timestamp();
begin
  if current_user<>'postgres' then raise exception 'Trusted operator only' using errcode='42501'; end if;
  if p_expected_generation is null or p_expected_generation<0 or p_publication_ref is null or p_complete_reviewed is distinct from true
     or jsonb_typeof(p_manifest) is distinct from 'array' then raise exception 'Complete reviewed manifest required' using errcode='22023'; end if;
  if jsonb_array_length(p_manifest)>100 or octet_length(p_manifest::text)>2000000 then raise exception 'Manifest exceeds limits' using errcode='22023'; end if;
  h:=encode(sha256(convert_to(p_manifest::text,'UTF8')),'hex');
  select generation into g from ops_knowledge_private.publication_state where singleton for update;
  select * into prior from ops_knowledge_private.publication_history where publication_ref=p_publication_ref;
  if found then
    if prior.input_hash<>h or prior.expected_generation<>p_expected_generation then raise exception 'Publication reference changed' using errcode='40001'; end if;
    return jsonb_build_object('generation',prior.generation,'publication_ref',p_publication_ref,'input_hash',h,'replayed',true);
  end if;
  if g<>p_expected_generation then raise exception 'Publication generation changed' using errcode='40001'; end if;
  -- Limit and validate the whole batch; any error aborts every mutation.
  for item in select value from jsonb_array_elements(p_manifest) loop
    if jsonb_typeof(item) is distinct from 'object' or jsonb_typeof(item->'sopId') is distinct from 'string'
      or length(btrim(item->>'sopId')) not between 1 and 128 then raise exception 'Invalid workflow identity' using errcode='22023'; end if;
    id:=item->>'sopId';
    if id=any(ids) then raise exception 'Duplicate workflow identity' using errcode='22023'; end if;
    ids:=array_append(ids,id);
    if item->>'reviewStatus'='revoked' then
      if (select count(*) from jsonb_object_keys(item))<>2 then raise exception 'Invalid revocation' using errcode='22023'; end if;
      update ops_knowledge_private.ops_knowledge_cache set review_status='revoked',revoked_at=coalesce(revoked_at,publish_at) where sop_id=id;
      continue;
    end if;
    if item->>'reviewStatus' is distinct from 'approved' or item->>'classification' is distinct from 'staff_workflow'
       or (select array_agg(k order by k) from jsonb_object_keys(item) k) is distinct from
          array['classification','expiresAt','module','projection','reviewStatus','reviewedAt','reviewedBy','sopId','sourceCommit','sourceHash','sourcePath','syncedAt','version']
      then raise exception 'Unapproved or malformed projection' using errcode='22023'; end if;
    foreach field in array array['module','sourcePath','sourceCommit','sourceHash','version','reviewedBy','reviewedAt','syncedAt','expiresAt'] loop
      if jsonb_typeof(item->field) is distinct from 'string' or length(btrim(item->>field)) not between 1 and 240 then raise exception 'Missing provenance' using errcode='22023'; end if;
    end loop;
    projection:=item->'projection';
    if jsonb_typeof(projection) is distinct from 'object' then raise exception 'Invalid projection' using errcode='22023'; end if;
    if (select array_agg(k order by k) from jsonb_object_keys(projection) k) is distinct from array['checkpointItems','exceptions','steps','summary','title','unknowns']
      then raise exception 'Unexpected projection fields' using errcode='22023'; end if;
    if jsonb_typeof(projection->'title') is distinct from 'string' or length(btrim(projection->>'title')) not between 1 and 200
      or jsonb_typeof(projection->'summary') is distinct from 'string' or length(btrim(projection->>'summary')) not between 1 and 1500
      then raise exception 'Invalid projection text' using errcode='22023'; end if;
    foreach field in array array['steps','exceptions','unknowns','checkpointItems'] loop
      if jsonb_typeof(projection->field) is distinct from 'array' then raise exception 'Invalid checklist' using errcode='22023'; end if;
      if jsonb_array_length(projection->field)>30 or (field='steps' and jsonb_array_length(projection->field)=0)
         or exists(select 1 from jsonb_array_elements(projection->field) x where jsonb_typeof(x) is distinct from 'string' or length(btrim(x#>>'{}')) not between 1 and 1500)
         then raise exception 'Invalid checklist item' using errcode='22023'; end if;
    end loop;
    reviewed:=(item->>'reviewedAt')::timestamptz; synced:=(item->>'syncedAt')::timestamptz; expiry:=(item->>'expiresAt')::timestamptz;
    if not isfinite(reviewed) or not isfinite(synced) or not isfinite(expiry) or reviewed>synced or synced>publish_at or expiry<=publish_at or expiry>reviewed+interval '30 days'
      then raise exception 'Expired or invalid approval' using errcode='22023'; end if;
    select * into existing from ops_knowledge_private.ops_knowledge_cache where sop_id=id;
    if found then
      if reviewed<existing.reviewed_at or (existing.revoked_at is not null and reviewed<=existing.revoked_at)
        or (reviewed=existing.reviewed_at and (existing.source_commit<>item->>'sourceCommit' or existing.source_hash<>item->>'sourceHash'
          or existing.source_path<>item->>'sourcePath' or existing.version<>item->>'version' or existing.module<>item->>'module'
          or existing.reviewed_by<>item->>'reviewedBy' or existing.projection<>projection or existing.expires_at<>expiry))
        then raise exception 'Fresh review required for changed or revoked guidance' using errcode='40001'; end if;
    end if;
    insert into ops_knowledge_private.ops_knowledge_cache(sop_id,module,source_path,source_commit,source_hash,version,reviewed_by,reviewed_at,synced_at,expires_at,classification,review_status,projection,revoked_at)
    values(id,item->>'module',item->>'sourcePath',item->>'sourceCommit',item->>'sourceHash',item->>'version',item->>'reviewedBy',reviewed,synced,expiry,'staff_workflow','approved',projection,null)
    on conflict(sop_id) do update set module=excluded.module,source_path=excluded.source_path,source_commit=excluded.source_commit,
      source_hash=excluded.source_hash,version=excluded.version,reviewed_by=excluded.reviewed_by,reviewed_at=excluded.reviewed_at,
      synced_at=excluded.synced_at,expires_at=excluded.expires_at,classification=excluded.classification,review_status='approved',
      projection=excluded.projection,revoked_at=null;
  end loop;
  -- A complete reviewed manifest withdraws omitted IDs; never delete them.
  update ops_knowledge_private.ops_knowledge_cache set review_status='revoked',revoked_at=coalesce(revoked_at,publish_at)
    where not(sop_id=any(ids)) and review_status<>'revoked';
  update ops_knowledge_private.publication_state set generation=g+1 where singleton;
  insert into ops_knowledge_private.publication_history(generation,publication_ref,input_hash,expected_generation,published_by,reviewed_projection_snapshot,manifest)
    values(g+1,p_publication_ref,h,p_expected_generation,current_user,
      (select coalesce(jsonb_agg(to_jsonb(k) order by sop_id),'[]'::jsonb) from ops_knowledge_private.ops_knowledge_cache k),p_manifest);
  return jsonb_build_object('generation',g+1,'publication_ref',p_publication_ref,'input_hash',h,'replayed',false);
end;
$$;
revoke all on function ops_knowledge_private.publish_reviewed(bigint,uuid,jsonb,boolean) from public,anon,authenticated;
-- A managed service role may exist; never give it a cache-writer shortcut.
do $$ begin
  if exists(select 1 from pg_roles where rolname='service_role') then
    execute 'revoke all on schema ops_knowledge_private from service_role';
    execute 'revoke all on all tables in schema ops_knowledge_private from service_role';
    execute 'revoke all on all functions in schema ops_knowledge_private from service_role';
  end if;
end $$;
commit;
