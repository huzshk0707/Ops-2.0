import assert from 'node:assert/strict';
import test from 'node:test';
import { blank, due, handoff, matches, needsDate, report, shift, type Plan } from './debrief';
import type { WorkActivityEvent } from '../types/ops';

const item: Plan = { id: 'r1', title: 'Check sample inbox', kind: 'daily', date: '2026-12-20' };
const work: WorkActivityEvent = {
  id: 'a',
  taskId: null,
  taskCode: 'OPS',
  performer: 'Example',
  workDate: '2026-12-20',
  label: 'Sample call',
  summary: 'Original comment',
  minutes: 12,
  durationBasis: 'user_estimate',
  occurredAt: '2026-12-20T12:00:00Z',
};

test('personal copy preserves verified work, ignores other dates and performers and restores blank edits', () => {
  const draft = { ...blank(), comments: { a: 'New comment' }, notes: 'End note' };
  const text = report(
    [
      work,
      { ...work, id: 'b', performer: 'Other', summary: 'Wrong person' },
      { ...work, id: 'c', workDate: '2026-12-19', summary: 'Wrong day' },
    ],
    'Example',
    item.date,
    draft,
  );
  assert.equal(
    text,
    'Personal EOD · Example · 2026-12-20 ET\n\n- Sample call · 12 min estimated\n  New comment\n\nEnd note',
  );
  draft.comments.a = '  ';
  assert.ok(report([work], 'Example', item.date, draft).includes('Original comment'));
  assert.equal(work.summary, 'Original comment');
});
test('next Eastern date handles year boundaries, DST and leap days', () => {
  assert.equal(shift('2026-12-31', 1), '2027-01-01');
  assert.equal(shift('2026-11-01', 1), '2026-11-02');
  assert.equal(shift('2028-02-28', 1), '2028-02-29');
});
test('fixed schedules never backdate or move a missing month day', () => {
  assert.ok(!matches(item, '2026-12-19'));
  assert.ok(matches(item, '2027-01-01'));
  assert.ok(matches({ ...item, kind: 'weekly' }, '2026-12-27'));
  assert.ok(!matches({ ...item, kind: 'weekly' }, '2026-12-28'));
  const monthly = { ...item, kind: 'monthly' as const, date: '2027-01-31' };
  assert.ok(!matches(monthly, '2027-02-28'));
  assert.ok(!matches(monthly, '2027-03-01'));
  assert.ok(matches(monthly, '2027-03-31'));
});
test('flexible routines need a new date for each Monday week', () => {
  const flexible = { ...item, kind: 'flexible' as const };
  assert.ok(needsDate(flexible, '2026-12-21'));
  assert.ok(!matches(flexible, '2026-12-27'));
  const planned = { ...flexible, next: '2026-12-23' };
  assert.ok(!needsDate(planned, '2026-12-21'));
  assert.ok(matches(planned, '2026-12-23'));
  assert.ok(needsDate(planned, '2026-12-28'));
});
test('tomorrow prompts put repeats before one-time priorities and omit expired priorities', () => {
  const plans: Plan[] = [
    { ...item, title: 'Priority', kind: 'once', date: '2026-12-21' },
    item,
    { ...item, title: 'Old', kind: 'once' },
  ];
  assert.deepEqual(
    due(plans, '2026-12-21').map((p) => p.title),
    [item.title, 'Priority'],
  );
  const text = handoff('Example report', item.date, plans);
  assert.ok(text.startsWith('Example report\n\nPlan for 2026-12-21 ET'));
  assert.ok(text.includes(item.title) && text.indexOf(item.title) < text.indexOf('Priority'));
  assert.ok(!text.includes('Old'));
  assert.ok(text.includes('Search existing tasks first'));
});
