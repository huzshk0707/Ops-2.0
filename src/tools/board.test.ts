import { test } from 'node:test';
import assert from 'node:assert/strict';
import { boardAction, taskAccess } from '../managed/board';
import type { Work } from '../managed/Workday';
import { leaseRows } from './StaffDirectory';
import { fictionalDirectory } from '../notices/directory';

const day = '2026-12-20';
const work: Work = {
  opening: true,
  opened: true,
  cutoff: 'launch',
  tasks: true,
  day,
  performer: null,
  previous: null,
  operations: false,
  context: false,
  sources: false,
  launchMode: 'keep',
};

test('Task status uses actual task permission, independent of performer and operation access', () => {
  assert.equal(taskAccess(work, false, day), 'Task editing on');
  assert.equal(taskAccess({ ...work, tasks: false, operations: true }, false, day), 'Tasks read-only');
  assert.equal(taskAccess(undefined, false, day), 'Tasks read-only');
  assert.equal(taskAccess(work, false, '2026-12-21'), 'Refresh required');
  assert.equal(taskAccess(work, true, day), 'Refresh required');
});
test('Preserve-board sessions never offer archive or reversal in place of pause or resume', () => {
  assert.equal(boardAction(work), 'close');
  const paused = { ...work, opened: false, tasks: false, closedBy: 'fixture' };
  assert.equal(taskAccess(paused, false, day), 'Task editing paused');
  assert.equal(boardAction(paused), 'resume');
  assert.equal(boardAction({ ...paused, opening: false }), undefined);
  assert.equal(boardAction({ ...work, launchMode: 'open' }), 'restore');
  assert.equal(boardAction({ ...paused, launchMode: null, cutoff: null }), 'keep');
});
test('Lease dates remain available without renewal cases and link only by lease ID', () => {
  const unit_id = fictionalDirectory.units[0].id;
  const directory = {
    ...fictionalDirectory,
    leases: [
      { id: 'a', unit_id, tenancy_id: null },
      { id: 'b', unit_id, tenancy_id: null, term_end: day },
    ],
  };
  const rows = leaseRows(directory, [{ id: 'x', lease_id: 'b', unit_id }]);
  assert.deepEqual(
    rows.map((r) => [r.lease.id, r.linked]),
    [
      ['b', true],
      ['a', false],
    ],
  );
  assert.equal(leaseRows(directory, []).length, 2);
});
