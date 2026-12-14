import { createInitialSyntheticDemoState } from '../services/demoData';
import { emailLookup } from '../notices/directory';
import { demoDirectory } from './propertyModel';
import { fingerprint, type Mapping, type Packet, type Facts } from './reconciliation';

export async function fictionalSnapshot(conflicts = false): Promise<Packet> {
  const date = '2026-12-14';
  const at = date + 'T14:00:00.123456Z';
  const directory = demoDirectory();
  const deck = createInitialSyntheticDemoState(new Date(at));
  const rows: Mapping[] = [];
  const add = (system: string, kind: Mapping['kind'], facts: Facts) => {
    const key = kind + '-' + (rows.length + 1);
    const target = 'f0000000-0000-4000-8000-' + String(rows.length + 1).padStart(12, '0');
    rows.push({
      source: { system, owner: 'Fictional ' + system + ' reviewer', hash: '', date },
      externalKey: key,
      kind,
      target,
      expectedVersion: at,
      transformation: 'identity',
      evidence: 'fixture/' + key,
      classification: 'fixture',
      intent: 'compare',
      facts,
    });
    return target;
  };
  const propertyId = add('register', 'property', { street: directory.properties[0].streetAddress });
  const unitId = add('register', 'unit', { propertyId, label: directory.units[0].unitLabel ?? '' });
  add('register', 'alias', { propertyId, unitId, label: 'Fixture alias' });
  const personId = add('leasing', 'person', { name: directory.people![0].display_name });
  const dates = { start: directory.leases![0].term_start!, end: directory.leases![0].term_end! };
  const tenancyId = add('leasing', 'tenancy', { unitId, ...dates, status: 'current' });
  const partyId = add('leasing', 'party', { tenancyId, personId, role: 'tenant', ...dates });
  const leaseId = add('leasing', 'lease', { unitId, tenancyId, ...dates, signed: 'yes' });
  const { emails } = emailLookup(directory, directory.units[0].id, directory.people![0].display_name);
  add('leasing', 'contact', {
    partyId,
    email: emails.length === 1 ? emails[0] : '',
    verified: 'yes',
    consent: 'yes',
  });
  add('leasing', 'rent', { leaseId, ...dates, amount: '925.10' });
  const actorId = add('ops', 'actor', { role: 'editor' });
  const renewalId = add('ops', 'renewal', { propertyId, unitId, status: 'preparing' });
  add('ops', 'renewalEvent', { renewalId, actorId, at, status: 'preparing' });
  add('custodian', 'document', {
    leaseId,
    digest: await fingerprint('Fictional blank'),
    pages: '5',
    acl: 'confirmed',
  });
  const task = deck.tasks[0];
  const status = task.status;
  const code = 'W91';
  const taskId = add('ops', 'task', { propertyId, unitId, title: task.title, status, code, actorId });
  const eventId = add('ops', 'event', { taskId, actorId, performerId: actorId, at, status });
  add('ops', 'sod', { taskId, actorId, at, day: date });
  add('ops', 'eod', { eventId, performerId: actorId, day: date });
  add('backlog', 'backlog', { taskId, code, status });
  add('payments', 'payment', { reference: 'fixture-receipt', amount: '925.10', at, status: 'received' });
  add('ops', 'rule', { label: 'Fictional reminder', period: 'monthly' });
  const targets = rows
    .slice(0, -1)
    .map(({ target: id, kind, facts }) => ({ id, kind, facts: { ...facts }, version: at }));
  rows.at(-1)!.expectedVersion = null;
  rows.at(-1)!.intent = 'create';
  rows[2].facts.label = 'Revised fictional alias';
  if (conflicts) {
    targets[1].version = date + 'T14:00:00.123457Z';
    rows[7].facts.verified = 'unknown';
    rows[8].facts.amount = '925.105';
  }
  for (const system of new Set(rows.map((r) => r.source.system))) {
    const group = rows.filter((r) => r.source.system === system);
    const hash = await fingerprint(group.map((r) => [r.externalKey, r.facts]));
    for (const row of group) row.source.hash = hash;
  }
  return { rows, targets, asOf: date };
}
