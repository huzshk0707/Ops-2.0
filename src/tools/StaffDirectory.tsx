import { useState } from 'react';
import type { NoticeSource } from '../notices/NoticeStudio';
import type { Directory } from '../notices/directory';

// Join only through existing IDs. A lease end is not a renewal case or a due date.
export function leaseRows(directory: Directory, cases: NoticeSource['cases']) {
  const properties = new Map(directory.properties.map((p) => [p.id, p]));
  const units = new Map(directory.units.map((u) => [u.id, u]));
  const linked = new Set(cases?.map((c) => c.lease_id).filter(Boolean));
  return (directory.leases ?? [])
    .map((lease) => {
      const unit = units.get(lease.unit_id);
      const property = unit && properties.get(unit.propertyId);
      const label = [property?.streetAddress, unit?.unitLabel || unit?.unitCode].filter(Boolean).join(' · ');
      return {
        lease,
        label: label || lease.lease_label || 'Address unavailable',
        linked: !!lease.id && linked.has(lease.id),
      };
    })
    .sort(
      (a, b) =>
        (a.lease.term_end || '9999').localeCompare(b.lease.term_end || '9999') ||
        a.label.localeCompare(b.label),
    );
}

export function LeaseDirectory({ directory, cases }: { directory: Directory; cases: NoticeSource['cases'] }) {
  const [search, setSearch] = useState('');
  const leases = leaseRows(directory, cases);
  const filtered = leases.filter(({ label, lease }) =>
    [label, lease.lease_label, lease.lease_status, lease.term_end]
      .join(' ')
      .toLowerCase()
      .includes(search.trim().toLowerCase()),
  );
  if (!leases.length)
    return <p role="status">{cases?.length ?? 0} renewal cases · No leases in this directory.</p>;
  return (
    <details className="hud-panel ns-box" open={!cases?.length}>
      <summary>
        {leases.length} leases · {cases?.length ?? 0} renewal cases
      </summary>
      <input
        aria-label="Find a lease"
        placeholder="Address, unit, status or end date"
        type="search"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className="max-h-72 overflow-auto divide-y divide-slate-800">
        {!filtered.length && <p>No matching leases.</p>}
        {filtered.map(({ lease, label, linked }, i) => (
          <div key={lease.id ?? i} className="flex flex-wrap justify-between gap-2 py-2">
            <div>
              <strong>{label}</strong>
              <small>
                {[lease.lease_status, lease.verification_status, linked && 'Linked case']
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            </div>
            <span>{lease.term_end ? 'End · ' + lease.term_end : 'No end date recorded'}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

export function LinkedWork({
  source,
  module,
  inspect,
}: {
  source: NoticeSource;
  module: 'renewals' | 'leasing';
  inspect?: (id: string) => void;
}) {
  const tasks =
    source.tasks?.filter((t) => !t.archived && t.status !== 'completed' && t.workflowModule === module) ?? [];
  if (!tasks.length) return null;
  return (
    <details open={tasks.length <= 3} className="hud-panel ns-box">
      <summary>Related tasks · {tasks.length}</summary>
      <div className="ns-stack max-h-56 overflow-auto">
        {tasks.map((t) => (
          <button
            key={t.id}
            disabled={!inspect}
            className="!justify-start text-left"
            onClick={() => inspect?.(t.id)}
          >
            {t.title} · {t.status.replace('_', ' ')}
          </button>
        ))}
      </div>
    </details>
  );
}
