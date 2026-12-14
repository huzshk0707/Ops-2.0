import test from 'node:test';
import assert from 'node:assert/strict';
import { dryRun, fingerprint, reviewSnapshot, type Packet } from './reconciliation';
import { fictionalSnapshot } from './reconciliationFixtures';

async function reseal(packet: Packet) {
  for (const row of packet.rows) {
    row.source.hash = await fingerprint(
      packet.rows.filter((r) => r.source.system === row.source.system).map((r) => [r.externalKey, r.facts]),
    );
  }
}

test('dry run preserves exact history and counts, re-review is snapshot-bound', async () => {
  const packet = await fictionalSnapshot();
  const before = structuredClone(packet);
  const report = await dryRun(packet);
  assert.deepEqual(packet, before);
  assert.equal(report.report.length, 20);
  assert.deepEqual(
    report.report.filter((r) => r.issues.length),
    [],
  );
  assert.equal(report.report.filter((r) => r.copyEligible).length, 1);
  assert.equal(report.counts.get('alias · update candidate'), 1);
  assert.equal(report.counts.get('rule · create candidate'), 1);
  assert.equal((await dryRun(packet)).snapshot, report.snapshot);
  assert.throws(() => reviewSnapshot(report, report.snapshot, false));
  assert.throws(() => reviewSnapshot(report, 'other', true));
  assert.equal(reviewSnapshot(report, report.snapshot, true)[0].reviewStatus, 'reviewed');
});

test('snapshot hash, stale microseconds, cents, consent and dependent quarantine', async () => {
  const packet = await fictionalSnapshot(true);
  packet.rows[0].facts.street = 'Changed';
  const result = await dryRun(packet);
  assert.ok(result.report[0].issues.includes('Snapshot drift'));
  assert.ok(result.report[1].issues.includes('Missing target or changed version'));
  assert.ok(result.report[4].issues.includes('Quarantined dependency'));
  assert.ok(result.report[8].issues.includes('Invalid amount'));
  assert.ok(!result.report.some((r) => r.copyEligible));
  assert.equal(reviewSnapshot(result, result.snapshot, true)[7].reviewStatus, 'quarantined');
});

test('unknown links, overlap, duplicate external identities, historical facts, actor and null-only constraints', async () => {
  const packet = await fictionalSnapshot();
  const rows = packet.rows;
  rows[13].facts.parentId = rows[13].target;
  rows[13].facts.tenancyId = rows[4].target;
  rows[10].facts.leaseId = rows[6].target;
  rows[6].facts.unitId = rows[0].target;
  rows[16].facts.performerId = rows[0].target;
  rows[2].classification = 'historical';
  rows.push(structuredClone(rows[8]));
  await reseal(packet);
  const result = (await dryRun(packet)).report;
  for (const [index, issue] of [
    [13, 'Task cycle'],
    [13, 'Unsupported field or restricted link'],
    [10, 'Unsupported field or restricted link'],
    [6, 'Orphan unitId'],
    [16, 'Performer or Eastern date mismatch'],
    [2, 'Historical evidence'],
    [8, 'Duplicate mapping'],
    [8, 'Overlapping intervals'],
  ] as const)
    assert.ok(result[index].issues.includes(issue), issue);
});

test('posting evidence never replaces a received payment, missing canonical targets remain visible', async () => {
  const packet = await fictionalSnapshot();
  packet.rows[18].facts.status = 'posted';
  packet.rows[19].intent = 'exclude';
  packet.targets.push({ ...packet.targets[0], id: crypto.randomUUID() });
  await reseal(packet);
  const result = await dryRun(packet);
  assert.equal(result.report[18].disposition, 'conflict');
  assert.equal(result.report[19].disposition, 'excluded');
  assert.equal(result.unmapped.length, 1);
  packet.targets.push(packet.targets[0]);
  await assert.rejects(dryRun(packet), /Duplicate canonical/);
});

test('changed terms, staff role and renewal history stay quarantined with their dependents', async () => {
  const packet = await fictionalSnapshot();
  packet.rows[8].facts.amount = '925.11';
  packet.rows[9].facts.role = 'admin';
  packet.rows[11].facts.status = 'signed';
  await reseal(packet);
  const { report } = await dryRun(packet);
  assert.ok(report[8].issues.includes('Conflicting evidence requires independent review'));
  assert.ok(report[9].issues.includes('Staff access requires independent review'));
  assert.ok(report[10].issues.includes('Renewal history mismatch'));
  assert.ok(report[13].issues.includes('Quarantined dependency'));
  assert.equal(report[8].previous?.amount, '925.10');
});
