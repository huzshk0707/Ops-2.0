-- Review candidate only; no automatic migration, no source records.
begin;
set local lock_timeout='5s';
create schema ops_knowledge_private;
revoke all on schema ops_knowledge_private from public,anon,authenticated;
create table ops_knowledge_private.ops_knowledge_cache(
  sop_id text primary key check(length(sop_id) between 1 and 128),
  module text not null check(module in ('notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting')),
  source_path text not null check(source_path ~ '^workflows/[a-z0-9-]+/[a-zA-Z0-9_-]+[.]md$'),
  source_commit text not null check(source_commit ~ '^[a-f0-9]{40}$'),
  source_hash text not null check(source_hash ~ '^[a-f0-9]{64}$'),
  version text not null,
  reviewed_by text not null,
  reviewed_at timestamptz not null,
  synced_at timestamptz not null,
  expires_at timestamptz not null,
  classification text not null check(classification='staff_workflow'),
  review_status text not null check(review_status in ('approved','revoked','pending')),
  projection jsonb not null check(jsonb_typeof(projection)='object'),
  check(reviewed_at<=synced_at and synced_at<expires_at and expires_at<=reviewed_at+interval '30 days')
);
alter table ops_knowledge_private.ops_knowledge_cache enable row level security;
revoke all on ops_knowledge_private.ops_knowledge_cache from public,anon,authenticated;
create function ops_knowledge_private.read_approved(p_module text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare records jsonb; stale boolean; result jsonb;
begin
  perform ops_managed.identity();
  if p_module is null or p_module not in ('notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting') then
    raise exception 'Unsupported knowledge module' using errcode='22023';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'sopId',k.sop_id,'module',k.module,'title',k.projection->'title','summary',k.projection->'summary',
    'steps',k.projection->'steps','exceptions',k.projection->'exceptions','unknowns',k.projection->'unknowns','checkpointItems',k.projection->'checkpointItems',
    'repoPath',k.source_path,'approvedCommitSha',k.source_commit,'sourceHash',k.source_hash,'version',k.version,'approvedBy',k.reviewed_by,
    'approvedAt',k.reviewed_at,'syncedAt',k.synced_at,'expiresAt',k.expires_at,'classification',k.classification,
    'reviewStatus',k.review_status,'sourceStatus','approved_brain')) filter(where k.synced_at<=statement_timestamp() and k.expires_at>statement_timestamp()),'[]'::jsonb),
    coalesce(bool_or(k.expires_at<=statement_timestamp()),false)
    into records,stale
    from ops_knowledge_private.ops_knowledge_cache k where k.module=p_module and k.review_status='approved';
  if jsonb_array_length(records)>1 then result:=jsonb_build_object('status','ambiguous');
  elsif jsonb_array_length(records)=0 then result:=jsonb_build_object('status',case when stale then 'stale' else 'unavailable' end);
  else result:=jsonb_build_object('status','approved','record',records->0);
  end if;
  return jsonb_build_object('schema_version','oaktown.knowledge-read.v1','module',p_module)||result;
end;
$$;
revoke all on function ops_knowledge_private.read_approved(text) from public,anon,authenticated;
grant execute on function ops_knowledge_private.read_approved(text) to authenticated;
create function public.ops_knowledge_read(p_module text)
returns jsonb language sql security invoker set search_path=''
return ops_knowledge_private.read_approved(p_module);
revoke all on function public.ops_knowledge_read(text) from public,anon;
grant execute on function public.ops_knowledge_read(text) to authenticated;
revoke all on all functions in schema ops_knowledge_private from oaktown_task_agent;
revoke all on function public.ops_knowledge_read(text) from oaktown_task_agent;
commit;
