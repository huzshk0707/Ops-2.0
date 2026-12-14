import { isValidIsoDate } from '../domain/v1Parity';

// The first entry is the evidence authority. An asterisk marks optional links.
const contracts = {
  property: ['register', 'street'],
  unit: ['register', 'propertyId', 'label'],
  alias: ['register', 'propertyId', 'unitId*', 'label'],
  person: ['leasing', 'name'],
  tenancy: ['leasing', 'unitId', 'start', 'end', 'status'],
  party: ['leasing', 'tenancyId', 'personId', 'role', 'start', 'end'],
  lease: ['leasing', 'unitId', 'tenancyId', 'start', 'end', 'signed'],
  contact: ['leasing', 'partyId', 'email', 'verified', 'consent'],
  rent: ['leasing', 'leaseId', 'start', 'end', 'amount'],
  renewal: ['ops', 'propertyId', 'unitId', 'status'],
  renewalEvent: ['ops', 'renewalId', 'actorId', 'at', 'status'],
  document: ['custodian', 'leaseId', 'digest', 'pages', 'acl'],
  actor: ['ops', 'role'],
  task: ['ops', 'propertyId*', 'unitId*', 'parentId*', 'actorId*', 'title', 'status', 'code'],
  event: ['ops', 'taskId', 'actorId', 'performerId', 'at', 'status'],
  sod: ['ops', 'taskId', 'actorId', 'at', 'day'],
  eod: ['ops', 'eventId', 'performerId', 'day'],
  rule: ['ops', 'label', 'period'],
  backlog: ['backlog', 'taskId', 'parentId*', 'code', 'status'],
  payment: ['payments', 'reference', 'amount', 'at', 'status'],
} as const;
type Kind = keyof typeof contracts;
export type Facts = Record<string, string>;
type Snapshot = { system: string; owner: string; date: string; hash: string };
export type Mapping = {
  source: Snapshot;
  externalKey: string;
  kind: Kind;
  target: string;
  expectedVersion: string | null;
  transformation: 'identity';
  evidence: string;
  classification: 'fixture' | 'historical';
  facts: Facts;
  intent: 'compare' | 'create' | 'exclude';
};
export type Target = { kind: Kind; id: string; version: string; facts: Facts };
export type Packet = { asOf: string; rows: Mapping[]; targets: Target[] };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
const digest = /^[a-f0-9]{64}$/;
const timestamp = (value: string) =>
  /^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d\.\d{6}Z$/.test(value) &&
  isValidIsoDate(value.slice(0, 10));
const links: Record<string, Kind> = {
  propertyId: 'property',
  unitId: 'unit',
  tenancyId: 'tenancy',
  leaseId: 'lease',
  partyId: 'party',
  personId: 'person',
  renewalId: 'renewal',
  actorId: 'actor',
  performerId: 'actor',
  parentId: 'task',
  taskId: 'task',
  eventId: 'event',
};
const journal = new Set<Kind>(['event', 'renewalEvent', 'sod', 'eod', 'payment']);
function canonical(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.entries(value)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, v]) => JSON.stringify(k) + ':' + canonical(v))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}
export async function fingerprint(value: unknown) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}

function fieldIssues(row: Mapping) {
  const { source, facts, kind } = row;
  const [system, ...fields] = contracts[kind];
  const issues: string[] = [];
  if (
    source.system !== system ||
    !source.owner?.trim() ||
    !digest.test(source.hash) ||
    !isValidIsoDate(source.date) ||
    !row.evidence?.trim() ||
    !row.externalKey?.trim() ||
    row.transformation !== 'identity' ||
    !uuid.test(row.target)
  )
    issues.push('Invalid provenance or identity');
  const allowed = fields.map((field) => field.replace('*', ''));
  if (Object.keys(facts).some((key) => !allowed.includes(key)))
    issues.push('Unsupported field or restricted link');
  for (const field of fields) {
    const key = field.replace('*', '');
    const value = facts[key];
    if (field.endsWith('*') && value === undefined) continue;
    if (typeof value !== 'string' || !value.trim() || value !== value.trim()) {
      issues.push('Missing or invalid ' + key);
      continue;
    }
    if (
      (links[key] && !uuid.test(value)) ||
      (['start', 'end', 'day'].includes(key) && !isValidIsoDate(value)) ||
      (key === 'at' && !timestamp(value)) ||
      (key === 'amount' && !/^(0|[1-9]\d{0,9})\.\d{2}$/.test(value)) ||
      (key === 'digest' && !digest.test(value)) ||
      (key === 'pages' && !/^[1-9]\d*$/.test(value)) ||
      (key === 'email' && !/^[^@\s]+@example\.invalid$/.test(value))
    )
      issues.push('Invalid ' + key);
  }
  if (
    !['fixture', 'historical'].includes(row.classification) ||
    !['compare', 'create', 'exclude'].includes(row.intent)
  )
    issues.push('Unknown input class');
  if (facts.start > facts.end) issues.push('Reversed interval');
  if (kind === 'actor' && !['editor', 'viewer', 'admin'].includes(facts.role))
    issues.push('Unknown staff role');
  if (kind === 'tenancy' && !['current', 'historical', 'scheduled'].includes(facts.status))
    issues.push('Unknown tenancy status');
  if (kind === 'lease' && facts.signed !== 'yes') issues.push('Missing signed evidence');
  if (kind === 'contact' && (facts.verified !== 'yes' || facts.consent !== 'yes'))
    issues.push('Unverified contact');
  if (kind === 'document' && facts.acl !== 'confirmed') issues.push('Document permission unresolved');
  if (
    ['renewal', 'renewalEvent'].includes(kind) &&
    ![
      'unreviewed',
      'not_started',
      'preparing',
      'ready_to_send',
      'sent_for_signature',
      'awaiting_signatures',
      'partially_signed',
      'signed',
      'completed',
      'follow_up_needed',
      'on_hold',
      'month_to_month',
      'declined',
    ].includes(facts.status)
  )
    issues.push('Unknown renewal status');
  if (kind === 'payment' && !['received', 'deposited', 'posted'].includes(facts.status))
    issues.push('Unknown payment evidence');
  if (
    ['task', 'backlog', 'event'].includes(kind) &&
    !['pending', 'in_progress', 'waiting', 'blocked', 'completed', 'cancelled'].includes(facts.status)
  )
    issues.push('Unknown task status');
  return issues;
}

export async function dryRun(packet: Packet) {
  const { rows, targets, asOf } = structuredClone(packet);
  if (!isValidIsoDate(asOf) || !rows.length || rows.length > 500 || targets.length > 500)
    throw Error('Use a complete fictional snapshot of 1–500 mappings.');
  const targetIndex = new Map(targets.map((t) => [t.id, t]));
  if (targetIndex.size !== targets.length) throw Error('Duplicate canonical IDs. Quarantine this snapshot.');
  const snapshot = await fingerprint({ rows, targets, asOf });
  const sources = new Map<string, Set<string>>();
  for (const r of rows) {
    const versions = sources.get(r.source.system) ?? new Set<string>();
    versions.add(canonical(r.source));
    sources.set(r.source.system, versions);
  }
  for (const [system, versions] of sources) {
    const group = rows.filter((r) => r.source.system === system);
    const hash = await fingerprint(group.map((r) => [r.externalKey, r.facts]));
    if (group.some((r) => r.source.hash !== hash)) versions.add('changed');
  }
  const results = await Promise.all(
    rows.map(async (row) => {
      const { kind, target, facts, intent } = row;
      const old = targetIndex.get(target);
      const issues = fieldIssues(row);
      if (row.source.date > asOf || sources.get(row.source.system)?.size !== 1) issues.push('Snapshot drift');
      if (
        rows.some(
          (other) =>
            other !== row &&
            (other.target === target ||
              (other.source.system === row.source.system &&
                other.kind === kind &&
                other.externalKey === row.externalKey)),
        )
      )
        issues.push('Duplicate mapping');
      if (
        intent === 'create'
          ? old || row.expectedVersion !== null
          : !old || old.kind !== kind || old.version !== row.expectedVersion || !timestamp(old.version)
      )
        issues.push('Missing target or changed version');
      const before = old ? await fingerprint(old.facts) : null;
      const after = await fingerprint(facts);
      const changed = [...new Set([...Object.keys(old?.facts ?? {}), ...Object.keys(facts)])].filter(
        (k) => old?.facts[k] !== facts[k],
      );
      if (
        old &&
        changed.length &&
        (journal.has(kind) || changed.some((k) => links[k] || ['status', 'code'].includes(k)))
      )
        issues.push('Preserve journal, assignment and relationship history');
      if (changed.length && kind === 'actor') issues.push('Staff access requires independent review');
      if (
        old &&
        changed.length &&
        ['rent', 'lease', 'contact', 'party', 'tenancy', 'document'].includes(kind)
      )
        issues.push('Conflicting evidence requires independent review');
      if (old && changed.some((k) => !(k in facts))) issues.push('Missing previously saved field');
      if (row.classification === 'historical' && changed.length && intent !== 'exclude')
        issues.push('Historical evidence');
      return { row, before, after, changed, issues };
    }),
  );
  const byId = new Map(results.map((report) => [report.row.target, report]));
  const get = (id?: string) => (id ? byId.get(id)?.row.facts : undefined);
  for (const { row, issues } of results) {
    const { facts: f, kind } = row;
    for (const [field, id] of Object.entries(f)) {
      const reference = byId.get(id)?.row;
      if (links[field] && (!reference || reference.kind !== links[field] || reference.intent === 'exclude'))
        issues.push('Orphan ' + field);
    }
    if (f.unitId && f.propertyId && get(f.unitId)?.propertyId !== f.propertyId)
      issues.push('Unit belongs elsewhere');
    if (kind === 'task' && f.unitId && !f.propertyId) issues.push('Missing property');
    if (kind === 'lease' && get(f.tenancyId)?.unitId !== f.unitId) issues.push('Tenancy belongs elsewhere');
    if (kind === 'party' || kind === 'lease') {
      const tenancy = get(f.tenancyId);
      if (!tenancy || f.start < tenancy.start || f.end > tenancy.end) issues.push('Outside tenancy interval');
    }
    if (kind === 'rent') {
      const lease = get(f.leaseId);
      if (!lease || f.start < lease.start || f.end > lease.end) issues.push('Rent outside lease');
    }
    if (kind === 'contact') {
      const party = get(f.partyId);
      const tenancy = get(party?.tenancyId);
      if (
        !party ||
        party.start > asOf ||
        party.end < asOf ||
        !tenancy ||
        tenancy.status !== 'current' ||
        tenancy.start > asOf ||
        tenancy.end < asOf ||
        get(f.partyId)?.role !== 'tenant' ||
        row.classification !== 'fixture'
      )
        issues.push('No current tenant');
    }
    if (kind === 'renewal') {
      const history = rows
        .filter(
          (r) => r.kind === 'renewalEvent' && r.intent !== 'exclude' && r.facts.renewalId === row.target,
        )
        .sort((a, b) => b.facts.at?.localeCompare(a.facts.at));
      if (
        !history.length ||
        history[0].facts.status !== f.status ||
        history[0].facts.at === history[1]?.facts.at
      )
        issues.push('Renewal history mismatch');
    }
    if (
      kind === 'task' &&
      f.status === 'completed' &&
      !rows.some(
        (event) =>
          event.kind === 'event' &&
          event.facts.taskId === row.target &&
          event.intent !== 'exclude' &&
          event.facts.status === 'completed',
      )
    )
      issues.push('Missing completion event');
    if (kind === 'eod') {
      const event = get(f.eventId);
      if (
        !event ||
        get(event.taskId)?.status === undefined ||
        event.performerId !== f.performerId ||
        !timestamp(event.at) ||
        new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date(event.at)) !==
          f.day
      )
        issues.push('Performer or Eastern date mismatch');
    }
    if (kind === 'backlog') {
      const task = get(f.taskId);
      if (!task || task.parentId !== f.parentId || task.code !== f.code || task.status !== f.status)
        issues.push('Backlog differs from saved task');
    }
    const ancestors = new Set([row.target]);
    for (let parent: string | undefined = f.parentId; parent; parent = get(parent)?.parentId) {
      if (ancestors.has(parent)) {
        issues.push('Task cycle');
        break;
      }
      ancestors.add(parent);
    }
    for (const other of rows) {
      if (other === row || other.kind !== kind || other.intent === 'exclude') continue;
      const g = other.facts;
      if (
        ['tenancy', 'lease', 'rent'].includes(kind) &&
        (f.unitId ?? f.leaseId) === (g.unitId ?? g.leaseId) &&
        f.start <= g.end &&
        g.start <= f.end
      )
        issues.push('Overlapping intervals');
      if (kind === 'payment' && f.reference === g.reference && f.amount !== g.amount)
        issues.push('Conflicting payment amount');
      if (
        (kind === 'contact' &&
          (f.partyId === g.partyId || f.email?.toLowerCase() === g.email?.toLowerCase())) ||
        (kind === 'alias' && f.label?.toLowerCase() === g.label?.toLowerCase()) ||
        (kind === 'payment' && f.reference === g.reference && f.status === g.status) ||
        (['backlog', 'task'].includes(kind) && f.code === g.code)
      )
        issues.push('Ambiguous identity');
    }
  }
  // A quarantined dependency blocks all of its descendants, regardless of input order.
  let pending = true;
  while (pending) {
    pending = false;
    for (const { row, issues } of results) {
      if (
        !issues.length &&
        ((row.kind === 'task' &&
          row.facts.status === 'completed' &&
          results.some(
            (e) => e.row.kind === 'event' && e.row.facts.taskId === row.target && e.issues.length,
          )) ||
          (row.kind === 'renewal' &&
            results.some(
              (e) => e.row.kind === 'renewalEvent' && e.row.facts.renewalId === row.target && e.issues.length,
            )))
      ) {
        issues.push('Quarantined history');
        pending = true;
      }
      if (
        !issues.length &&
        Object.entries(row.facts).some(([k, id]) => links[k] && byId.get(id)?.issues.length)
      ) {
        issues.push('Quarantined dependency');
        pending = true;
      }
    }
  }
  const report = results.map((item) => {
    const { row, issues, before, after } = item;
    const disposition =
      row.intent === 'exclude'
        ? 'excluded'
        : issues.length
          ? issues.some((issue) => issue.startsWith('Missing') || issue.startsWith('Unknown'))
            ? 'unknown'
            : 'conflict'
          : before === null
            ? 'create candidate'
            : before === after
              ? 'match'
              : 'update candidate';
    const party = get(row.facts.partyId);
    const contactRelations = [
      row.facts.partyId,
      party?.personId,
      party?.tenancyId,
      get(party?.tenancyId)?.unitId,
    ];
    const copyEligible =
      row.kind === 'contact' &&
      disposition === 'match' &&
      contactRelations.every((id) => {
        const relation = id && byId.get(id);
        return relation && relation.row.classification === 'fixture' && !relation.changed.length;
      });
    return { ...item, disposition, copyEligible, previous: targetIndex.get(row.target)?.facts };
  });
  const counts = new Map<string, number>();
  for (const item of report) {
    const key = item.row.kind + ' · ' + item.disposition;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const unmapped = targets.filter((t) => !byId.has(t.id)).map((t) => t.id);
  return { snapshot, report, counts, unmapped };
}

export function reviewSnapshot(
  result: Awaited<ReturnType<typeof dryRun>>,
  expected: string,
  authorized: boolean,
) {
  if (!authorized || result.snapshot !== expected) throw Error('Refresh the review.');
  return result.report.map(({ row, disposition, issues }) => ({
    ...row,
    disposition,
    snapshot: expected,
    reviewStatus: row.intent === 'exclude' ? 'excluded' : issues.length ? 'quarantined' : 'reviewed',
  }));
}
