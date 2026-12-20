import { isDeepStrictEqual } from 'node:util';
import { sameVersion } from '../../src/domain/v1Contracts.ts';
import { requireOk } from './native.mjs';

export function verifyWork({ snapshot, directory, journal, bills, work }, receipt) {
  const { tasks, archivedTasks, sodApproval, activities } = snapshot;
  const all = new Map([...tasks, ...archivedTasks].map((t) => [t.id, t]));
  const changed = (id, v) => requireOk(sameVersion(all.get(id)?.updatedAt, v));
  if (receipt.rows) {
    if (work.opened) requireOk(!tasks.length && !sodApproval);
    for (const row of receipt.rows) {
      changed(row.id, row.version);
      requireOk(!!all.get(row.id).archived === work.opened);
    }
  } else if (receipt.native) {
    changed(receipt.id, receipt.version);
    if (receipt.lease) requireOk((all.get(receipt.id).leaseId ?? work.links[receipt.id]) === receipt.lease);
    if (receipt.activity) requireOk(activities.some((a) => a.id === receipt.activity));
  } else if (receipt.task_id) {
    changed(receipt.task_id, receipt.updated_at);
    if ('archived_at' in receipt) requireOk(!!all.get(receipt.task_id).archived === !!receipt.archived_at);
  } else if (receipt.event_id) requireOk(sodApproval?.eventId === receipt.event_id);
  else if (receipt.rule_id)
    requireOk(
      bills.occurrences.some(
        (o) => o.last_event_id === receipt.last_event_id && o.revision === receipt.revision,
      ),
    );
  else if (receipt.saved) requireOk(receipt.saved === receipt.verified);
  else if (receipt.updated_at)
    requireOk(
      directory.properties.some((r) => r.id === receipt.id && sameVersion(r.updatedAt, receipt.updated_at)),
    );
  else requireOk(journal.some((r) => r.id === receipt.id));
}

export function workScope(work) {
  if (!work) return null;
  const { tasks, opening, operations, sources, context, performer, permissions } = work;
  return { tasks, opening, operations, sources, context, performer, permissions };
}

export async function handleWork(here, data) {
  const { session } = here;
  const { action, p } = data;
  requireOk(
    session.work &&
      here.stamp &&
      !here.saving &&
      ['context', 'register', 'prepare', 'confirm', 'cancel', 'recover', 'reject', 'decision'].includes(
        action,
      ),
  );
  if (action === 'prepare' || action === 'confirm') requireOk(await session.fresh(here.stamp));
  if (action !== 'confirm' && action !== 'recover') {
    return session.work(action, p);
  }
  requireOk(!here.saving);
  here.saving = true;
  try {
    const saved = action === 'confirm' ? await session.work('confirm', p) : undefined;
    // Never replay a write on a dropped connection. Both independent
    // requests use the original staff identity and native RLS snapshot.
    const receipt = await session.work('receipt', { ticket: p.ticket });
    requireOk(receipt && (!saved || isDeepStrictEqual(saved, receipt)));
    const next = await session.snapshot();
    verifyWork(next, receipt);
    here.stamp = next.stamp;
    here.scope = workScope(next.work);
    return { receipt, next };
  } finally {
    here.saving = false;
  }
}
