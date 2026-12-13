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
declare r ops_knowledge_private.ops_knowledge_cache%rowtype; n integer; result jsonb;
begin
  perform ops_plan_private.plan_context();
  if p_module is null or p_module not in ('notices','renewals','new-lease','leasing','portfolio','maintenance','inspections','accounting') then
    raise exception 'Unsupported knowledge module' using errcode='22023';
  end if;
  select count(*) into n from ops_knowledge_private.ops_knowledge_cache k
  where k.module=p_module and k.review_status='approved' and k.synced_at<=statement_timestamp() and k.expires_at>statement_timestamp();
  if n>1 then result:=jsonb_build_object('status','ambiguous');
  elsif n=0 then
    result:=jsonb_build_object('status',case when exists(select 1 from ops_knowledge_private.ops_knowledge_cache k where k.module=p_module and k.review_status='approved' and k.expires_at<=statement_timestamp()) then 'stale' else 'unavailable' end);
  else
    select * into r from ops_knowledge_private.ops_knowledge_cache k
    where k.module=p_module and k.review_status='approved' and k.synced_at<=statement_timestamp() and k.expires_at>statement_timestamp();
    if not found then result:=jsonb_build_object('status','unavailable');
    else
      result:=jsonb_build_object('status','approved','record',jsonb_build_object(
        'sopId',r.sop_id,'module',r.module,'title',r.projection->'title','summary',r.projection->'summary',
        'steps',r.projection->'steps','exceptions',r.projection->'exceptions','unknowns',r.projection->'unknowns','checkpointItems',r.projection->'checkpointItems',
        'repoPath',r.source_path,'approvedCommitSha',r.source_commit,'sourceHash',r.source_hash,'version',r.version,'approvedBy',r.reviewed_by,
        'approvedAt',r.reviewed_at,'syncedAt',r.synced_at,'expiresAt',r.expires_at,'classification',r.classification,
        'reviewStatus',r.review_status,'sourceStatus','approved_brain'));
    end if;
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
commit;
