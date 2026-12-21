import { LeaseDirectory } from './StaffDirectory';
import type { NoticeSource } from '../notices/NoticeStudio';
import type { OpsTask, RenewalWatchItem } from '../types/ops';
const actor = '10000000-0000-4000-8000-000000000003';
// Only the first Watch fixture has a matching unit in the Phase 2 demo directory.
export function demoCases(watch: RenewalWatchItem[]) {
  return [
    ...watch.map((r, index) => ({
      id: '10000000-1111-4000-8000-' + String(index + 101).padStart(12, '0'),
      watchId: r.id,
      linkedTask: r.linkedTaskId,
      display: [r.propertyLabel, r.unitLabel].join(' '),
      unit_id: r.id === 'ren-1' ? 'demo-u2' : null,
      property_id: r.id === 'ren-1' ? 'demo-p1' : null,
      oak_record_id: r.id,
      category: 'Renewal Watch',
      current_status: r.status,
      recorded_end: r.leaseEndDate,
    })),
    {
      id: '10000000-1111-4000-8000-000000000001',
      unit_id: 'demo-u0',
      property_id: 'demo-p0',
      oak_record_id: 'EX-001',
      category: 'Fixed term',
      action_status: 'Pending',
      recorded_start: '2026-01-01',
      recorded_end: '2026-12-31',
      fixed_offer_raw: '1200 USD',
      next_action: 'Verify signed lease',
    },
    {
      id: '10000000-1111-4000-8000-000000000002',
      unit_id: null,
      property_id: 'demo-p1',
      oak_record_id: 'EX-002',
      category: 'Whole property',
      action_status: 'Pending',
      next_action: 'Confirm terms',
    },
  ];
}
export function LeaseTools({
  source,
  task,
  initial,
}: {
  source: NoticeSource;
  task: OpsTask | null;
  initial: string;
}) {
  const d = source.directory;
  if (!d || source.partial || !source.storageKey)
    return <p role="alert">Refresh the complete directory before preparing documents.</p>;
  const cases = source.cases ?? [];
  const linkedCase = (taskId?: string) => cases.find((r) => taskId && r.linkedTask === taskId)?.id;
  const snapshot = {
    demo: !!source.demo,
    native: !!source.native,
    actor: source.demo ? actor : source.storageKey.split('.').at(-1),
    properties: d.properties.map((p) => ({
      id: p.id,
      street_address: p.streetAddress,
      city: p.city,
      state: p.state,
      postal_code: p.postalCode,
    })),
    units: d.units.map((u) => ({
      id: u.id,
      unit_code: u.unitCode,
      unit_label: u.unitLabel,
      property_id: u.propertyId,
    })),
    people: d.people ?? [],
    parties: d.parties ?? [],
    leases: d.leases ?? [],
    bookings: d.bookings ?? [],
    renewals: source.cases ?? [],
    caseId:
      cases.find((r) => source.watchId && (r.watchId === source.watchId || r.id === source.watchId))?.id ??
      task?.renewalCaseId ??
      linkedCase(task?.id),
    tasks: (source.tasks ?? [])
      .filter((t) => !t.archived && (t.renewalCaseId || linkedCase(t.id)))
      .map((t) => ({
        renewal_case_id: t.renewalCaseId ?? linkedCase(t.id),
        assigned_label: t.assignedLabel,
        status: t.status,
        task_title: t.title,
        workflow_key: 'renewal',
      })),
  };
  return (
    <div className="ns">
      <h1 id="linked-module-heading">{initial === 'lease' ? 'Prepare New Lease' : 'Leases & Renewals'}</h1>
      {source.native && initial === 'watch' && <LeaseDirectory directory={d} cases={source.cases} />}
      <iframe
        title="Lease tools"
        className="w-full min-h-96"
        src="./operations/leases.html"
        onLoad={(e) => {
          const frame = e.currentTarget.contentWindow as Window & {
            openWorkspace: (
              d: unknown,
              tab: string,
              events: unknown[],
              bridge?: NoticeSource['bridge'],
            ) => void;
          };
          frame.openWorkspace(snapshot, initial, source.journal ?? [], source.managed?.bridge ?? (source.native ? source.bridge : undefined));
        }}
      />
    </div>
  );
}
