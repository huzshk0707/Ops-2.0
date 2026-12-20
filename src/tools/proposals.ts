import { isValidIsoDate } from '../domain/v1Parity';
import type { OpsTask, WaitingParty, PriorityLevel } from '../types/ops';
import { buildTaskIntakeCreatePayload } from '../services/v1WriteTransport';

type Base = {
  ref: string;
  kind: 'email' | 'text' | 'voice';
  source: string;
  excerpt: string;
  title: string;
  nextAction: string;
};
export type Proposal = Base &
  (
    | {
        operation: 'create';
        priority: PriorityLevel;
        propertyId?: string;
        unitId?: string;
        tenancyId?: string;
        leaseId?: string;
        description?: string;
        workflow?: 'renewal' | 'listings' | 'maintenance' | 'notices' | 'properties';
        due?: string;
        followUp?: string;
        waiting?: WaitingParty;
        reason?: string;
      }
    | { operation: 'update'; taskId: string; version: string }
  );
export type Packet = { schema: 'oaktown.rentals-proposals.v1'; day: string; items: Proposal[] };
function requireField(ok: unknown, msg = 'Unexpected proposal field. Check the example.'): asserts ok {
  if (!ok) throw Error(msg);
}
const text = (x: unknown, n: number) =>
  typeof x === 'string' &&
  !!x.trim() &&
  x.trim() === x &&
  x.length <= n &&
  !/[\u0000-\u0008\u000b-\u001f\u202a-\u202e\u2066-\u2069]/.test(x);
const key = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
export function parsePacket(raw: string, day: string, native = false): Packet {
  requireField(raw.length <= 64000, 'Use a smaller batch.');
  const packet = JSON.parse(raw);
  requireField(
    packet?.schema === 'oaktown.rentals-proposals.v1' &&
      Object.keys(packet).length === 3 &&
      packet.day === day &&
      isValidIsoDate(day) &&
      Array.isArray(packet.items) &&
      packet.items.length >= 1 &&
      packet.items.length <= 20,
    'Use 1–20 Oaktown Rentals proposals for the current Eastern date.',
  );
  const seen = new Set();
  for (const row of packet.items) {
    requireField(
      row && ['create', 'update'].includes(row.operation) && ['email', 'text', 'voice'].includes(row.kind),
    );
    const create = row.operation === 'create';
    const allowed = [
      'operation',
      'ref',
      'kind',
      'source',
      'excerpt',
      'title',
      'nextAction',
      ...(native && create
        ? ['propertyId', 'unitId', 'tenancyId', 'leaseId', 'description', 'workflow']
        : []),
      ...(create ? ['priority', 'due', 'followUp', 'waiting', 'reason'] : ['taskId', 'version']),
    ];
    requireField(Object.keys(row).every((k) => allowed.includes(k)));
    requireField(
      typeof row.ref === 'string' &&
        /^[A-Za-z0-9][A-Za-z0-9_-]{0,59}$/.test(row.ref) &&
        !seen.has(row.ref.toLowerCase()),
      'Use unique proposal references.',
    );
    seen.add(row.ref.toLowerCase());
    requireField(
      text(row.source, 120) &&
        text(row.excerpt, 1000) &&
        text(row.title, 200) &&
        key(row.title) &&
        text(row.nextAction, 500),
    );
    requireField(
      !/\boaktown\s+(ops|brain)\b|\b(?:github|supabase|pull request)\b/i.test(
        row.title + ' ' + row.nextAction,
      ),
      'Keep development work outside Rentals.',
    );
    if (create) {
      for (const id of [row.propertyId, row.unitId, row.tenancyId, row.leaseId])
        requireField(
          id === undefined ||
            (typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id)),
          'Use confirmed UUIDs only.',
        );
      requireField(!row.unitId || row.propertyId, 'Confirm the parent property.');
      requireField(!(row.tenancyId || row.leaseId) || row.unitId, 'Confirm the unit.');
      requireField(row.description === undefined || text(row.description, 1000));
      requireField(
        row.workflow === undefined ||
          (row.propertyId &&
            ['renewal', 'listings', 'maintenance', 'notices', 'properties'].includes(row.workflow)),
      );
      requireField(
        !row.leaseId || !row.workflow || row.workflow === 'renewal',
        'Lease links use the renewal workflow.',
      );
      requireField([1, 2, 3].includes(row.priority), 'Confirm the priority.');
      for (const d of [row.due, row.followUp])
        requireField(
          d === undefined || (typeof d === 'string' && isValidIsoDate(d)),
          'Invalid Eastern date.',
        );
      requireField(
        row.waiting === undefined
          ? row.reason === undefined
          : ['Tenant', 'Vendor', 'Leslie', 'Garry'].includes(row.waiting) && text(row.reason, 500),
        'Confirm the dependency and reason.',
      );
    } else
      requireField(
        text(row.taskId, 80) && text(row.version, 64),
        'Supply the exact saved task ID and version.',
      );
  }
  return packet;
}
export function lookup(tasks: OpsTask[], query: string) {
  const q = key(query);
  return tasks.filter(
    (t) => q && (t.id === query || t.taskCode === query || t.code === query || key(t.title).includes(q)),
  );
}
export function assess(row: Proposal, tasks: OpsTask[]) {
  if (row.operation === 'create') {
    const matches = tasks.filter((t) => key(t.title) === key(row.title));
    return {
      matches,
      blocked: matches.some((t) => !t.archived && !['completed', 'cancelled'].includes(t.status))
        ? 'Open match. Review the existing task instead.'
        : '',
      repeat: matches.length > 0,
    };
  }
  const matches = tasks.filter((t) => t.id === row.taskId),
    t = matches[0];
  const blocked =
    matches.length !== 1 ||
    t.archived ||
    t.title !== row.title ||
    t.updatedAt !== row.version ||
    ['completed', 'cancelled'].includes(t.status)
      ? 'Missing, closed or changed task. Refresh and prepare a new review.'
      : t.nextAction === row.nextAction
        ? 'Already up to date. No save needed.'
        : '';
  return { matches, blocked, repeat: false };
}
export function proposalPayload(row: Proposal, day: string, sessionId: string, batchRef: string) {
  const payload = buildTaskIntakeCreatePayload({
    sessionId,
    batchRef,
    workDate: day,
    title: row.title,
    nextAction: row.nextAction,
    priorityLevel: row.operation === 'create' ? row.priority : 3,
    ...(row.operation === 'create'
      ? { dueDate: row.due, followUpDate: row.followUp, waitingOn: row.waiting, blockedReason: row.reason }
      : {}),
    sourceKind: row.kind,
    sourceLabel: row.source,
    evidenceExcerpt: row.excerpt,
    ...(row.operation === 'create'
      ? {
          propertyId: row.propertyId,
          unitId: row.unitId,
          workflowKey: row.leaseId ? ('renewal' as const) : row.workflow,
        }
      : {}),
  });
  if (row.operation === 'create' && row.tenancyId)
    payload.export.proposals[0].context.tenancy_id = row.tenancyId;
  if (row.operation === 'update') {
    payload.expected_versions = { [row.taskId]: row.version };
    payload.resolutions = {};
    const item = payload.export.proposals[0];
    Object.assign(item, {
      operation: 'update',
      task_id: row.taskId,
      expected_updated_at: row.version,
      match_reason: 'Exact ID and version reviewed by staff',
      context: {},
      changes: { next_action: row.nextAction },
    });
  }
  return payload;
}
export function example(day: string): Packet {
  return {
    schema: 'oaktown.rentals-proposals.v1',
    day,
    items: [
      {
        ref: 'example-email',
        kind: 'email',
        source: 'Example email · thread 1',
        excerpt: 'Please confirm the inspection window.',
        operation: 'create',
        title: 'Confirm inspection window',
        nextAction: 'Check availability',
        priority: 3,
      },
    ],
  };
}
export function approveRow(
  raw: string,
  day: string,
  ref: string,
  review: string,
  tasks: OpsTask[],
  now = Date.now(),
  native = false,
) {
  const row = parsePacket(raw, day, native).items.find((r) => r.ref === ref);
  requireField(row);
  const proof = JSON.parse(review);
  requireField(
    proof.row === JSON.stringify(row) && proof.day === day && now >= proof.at && now - proof.at < 15 * 60000,
    'Review changed or expired. Check again.',
  );
  const result = assess(row, tasks);
  requireField(!result.blocked, result.blocked);
  requireField(!result.repeat || proof.repeat === true, 'Confirm this is a separate occurrence.');
  return row;
}
