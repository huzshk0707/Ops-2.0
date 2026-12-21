import test from 'node:test';
import assert from 'node:assert/strict';
import {
  amount,
  decodeBatch,
  duplicate,
  emptyBatch,
  firmIssue,
  issues,
  mailingCsv,
  newNotice,
  reviewStatement,
  total,
  type Notice,
} from './batch';
import {
  directoryItems,
  search,
  addUnits,
  fictionalDirectory,
  emailLookup,
  staffNoticeDirectory,
  linkedUnit,
  type Directory,
} from './directory';
import { safeFirmSender, safePropertyFilename } from './v1/batch';

function letter(): Notice {
  const n = newNotice();
  Object.assign(n, {
    tenant: 'Fictional Resident',
    street: '101 Fictional Way',
    cityline: 'Example City, KY 40001',
    owner: 'Example LLC dba Test Rentals',
    noticeDate: '2026-12-13',
  });
  Object.assign(n.charges[0], {
    dueDate: '2026-12-01',
    description: 'Rent',
    amount: '$1,001.35',
    amountDue: '0.01',
  });
  return n;
}
test('Valid statement review uses cents and rejects impossible dates and balances', () => {
  const n = letter();
  assert.deepEqual(issues(n), {});
  assert.equal(total(n), 1);
  for (const bad of ['-9', '0.001', '3e2', '3,0', '', 'Infinity']) assert.equal(amount(bad), null);
  n.charges[0].dueDate = '2026-02-29';
  n.charges[0].amountDue = '1002';
  assert.ok(issues(n)['0-amountDue']);
  assert.ok(issues(n)['0-dueDate']);
  n.charges[0].amountDue = '0';
  assert.match(issues(n)['0-amountDue'], /positive/);
});
test('PR #98 sender precedence, missing fields and mailing-only Firm Book readiness', () => {
  const n = letter();
  n.charges = [];
  assert.equal(safeFirmSender(n), 'Example LLC');
  n.firmSender = 'Custom Return LLC';
  assert.equal(safeFirmSender(n), 'Custom Return LLC');
  assert.equal(firmIssue(n), undefined);
  assert.ok(issues(n).add);
  for (const invalid of ['', '   ', 'All Occupants', 'UNKNOWN', '123', 'TENANT NAME REQUIRED'])
    assert.equal(firmIssue({ ...n, tenant: invalid }), 'tenant');
  assert.equal(firmIssue({ ...n, cityline: 'Example City, KY' }), 'cityline');
  assert.equal(firmIssue({ ...n, street: ' ' }), 'street');
  assert.equal(firmIssue({ ...n, firmSender: '', owner: '' }), 'firmSender');
});
test('V1 files preserve verbatim mailing lines, property links and archived court fields', () => {
  const n = {
    ...letter(),
    tenant: 'Alex  Example and  Morgan Example',
    sourcePropertyId: 'u',
    court: { notes: 'Fixture only' },
  };
  const json = { properties: [], selected: n.id, notices: [n] };
  const batch = decodeBatch(JSON.stringify(json));
  assert.equal(batch.notices[0].tenant, n.tenant);
  assert.equal(batch.notices[0].court?.notes, 'Fixture only');
  assert.equal(batch.notices[0].sourcePropertyId, 'u');
  const cloned = duplicate(n);
  assert.notEqual(cloned.id, n.id);
  assert.notEqual(cloned.charges[0].id, n.charges[0].id);
  assert.ok(!cloned.sourcePropertyId && !cloned.court);
  assert.deepEqual(decodeBatch(JSON.stringify(batch)), batch);
  for (const notices of [
    [],
    [n, n],
    [{ ...n, charges: [...n.charges, ...n.charges] }],
    [{ ...n, tenant: {} }],
  ])
    assert.throws(() => decodeBatch(JSON.stringify({ ...json, notices })));
});
test('Unit selection preserves order and edits, handles legacy sole-unit IDs and rejects duplicates', () => {
  const directory = directoryItems(fictionalDirectory);
  const [a] = search(directory, 'EX-204'),
    [b] = search(directory, 'Maple');
  assert.equal(a.unitDisplay, 'Unit 204');
  assert.equal(search(directory, 'Unit 20').length, 0);
  assert.equal(search(directory, 'Oakview').length, 2);
  assert.throws(() => addUnits(emptyBatch(), [a, a]));
  const first = addUnits(emptyBatch(), [a, b]);
  first.notices[1].sourcePropertyId = b.prop.id;
  Object.assign(first.notices[1], {
    tenant: 'Verified Example',
    street: 'Mail Stop 123',
    owner: 'Verified LLC',
  });
  const ordered = addUnits(first, [b, a]);
  assert.equal(ordered.notices.length, 2);
  assert.equal(ordered.selected, first.notices[1].id);
  assert.equal(ordered.notices[0].street, 'Mail Stop 123');
  assert.equal(ordered.notices[0].tenant, 'Verified Example');
  assert.equal(ordered.notices[0].sourcePropertyId, b.unit.id);
  assert.equal(ordered.notices[0].owner, 'Verified LLC');
});
test('Snapshot without lease data never fills names or emails from fixtures', () => {
  const { units, properties } = fictionalDirectory;
  const data = {
    units,
    properties,
    addressees: [{ property_id: properties[0].id, notice_addressee_text: 'Wrong unit' }],
  };
  assert.ok(directoryItems(data).every((u) => !u.tenant));
  assert.deepEqual(emailLookup(data, units[0].id, 'Morgan Ellis (Fictional)').emails, []);
  assert.equal(emailLookup(fictionalDirectory, units[0].id, 'Morgan Ellis (Fictional)').emails.length, 1);
});
test('Statement duplicate warnings preserve source totals and do not synthesize late fees', () => {
  const head = 'Due Date,Category,Description,Status,Amount,Amount Due,Lease Title\n';
  const row = '2026-12-10,RENT,December,DUE,100,50,Wrong example';
  const review = reviewStatement(head + row + '\n' + row, letter());
  assert.deepEqual(review.repeats, [3]);
  assert.equal(review.totalDue, '100.00');
  assert.equal(review.charges.length, 1);
  assert.equal(review.propertyMatch, false);
  assert.throws(() => reviewStatement(head + row.replace('December', '"December"oops'), letter()));
});
test('Property filenames and offline CSV protect identity, control characters and spreadsheet cells', () => {
  const n = letter();
  assert.equal(safePropertyFilename({ ...n, street: 'CON' }), 'Property CON');
  assert.equal(safePropertyFilename({ ...n, street: 'A/B: C..' }), 'A B C');
  const contents = mailingCsv({ ...emptyBatch(), notices: [{ ...n, tenant: '=1+1' }] });
  assert.ok(contents.includes("'=1+1"));
  assert.ok(contents.includes('$0.01'));
});

function roster(): Directory {
  const d = structuredClone(fictionalDirectory);
  d.tenancies = [
    { id: 'present', unit_id: 'demo-u0', status: 'Active', move_in_date: '2026-12-01' },
    { id: 'neighbor', unit_id: 'demo-u1', status: 'Current - month to month' },
    { id: 'upcoming', unit_id: 'demo-u0', status: 'Current', move_in_date: '2027-01-01' },
    { id: 'past', unit_id: 'demo-u0', status: 'Current', move_out_date: '2026-12-20' },
    { id: 'old', unit_id: 'demo-u0', status: 'Past' },
  ];
  d.parties = [
    { tenancy_id: 'present', person_id: 'a', party_role: 'Tenant' },
    { tenancy_id: 'present', person_id: 'b', party_role: 'tenant', to_date: '2026-12-21' },
    { tenancy_id: 'present', person_id: 'former', party_role: 'tenant', to_date: '2026-12-20' },
    { tenancy_id: 'present', person_id: 'future', party_role: 'tenant', from_date: '2026-12-21' },
    { tenancy_id: 'present', person_id: 'other', party_role: 'Guarantor' },
    { tenancy_id: 'neighbor', person_id: 'c', party_role: 'tenant' },
    ...['old', 'past', 'upcoming'].map((tenancy_id) => ({
      tenancy_id,
      person_id: 'former',
      party_role: 'tenant',
    })),
  ];
  d.people = [
    { id: 'a', display_name: 'Morgan  Example', phone: 'excluded', email: 'excluded@example.invalid' },
    { id: 'b', display_name: 'J. O’Example-Smith' },
    { id: 'c', display_name: 'Casey Example' },
    ...['former', 'future', 'other'].map((id) => ({ id, display_name: 'Excluded name' })),
  ];
  return d;
}
const project = (d: Directory) => staffNoticeDirectory(d, '2026-12-20');
test('staff notices select the exact unit and current named tenants without other personal data', () => {
  const d = project(roster());
  assert.doesNotMatch(
    JSON.stringify(d),
    /excluded|avery|contact_verification|phone|email|leases|bookings|rents/i,
  );
  const items = directoryItems(d);
  const a = linkedUnit(items, 'demo-u0')!,
    b = linkedUnit(items, 'demo-u1')!;
  assert.equal(linkedUnit(items, 'demo-p0'), undefined);
  assert.equal(linkedUnit(items, 'demo-p1')?.tenant, '');
  assert.equal(a.tenant, 'Morgan  Example and J. O’Example-Smith');
  assert.equal(b.tenant, 'Casey Example');
  const first = addUnits(emptyBatch(), [b, a]);
  assert.deepEqual(
    first.notices.map((n) => n.tenant),
    [b.tenant, a.tenant],
  );
  assert.ok(first.notices.every((n) => !n.charges[0].amountDue));
  assert.doesNotMatch(JSON.stringify(first), /excluded|tenancy_id|party_role|phone|email/i);
  const revised = structuredClone(first);
  revised.notices[1].tenant = 'Corrected  mailing name';
  revised.notices[1].street = 'Alternate  mailing address';
  const updated = addUnits(revised, [a]);
  assert.equal(updated.notices[0].tenant, 'Corrected  mailing name');
  assert.equal(updated.notices[0].street, 'Alternate  mailing address');
  assert.equal(updated.notices.length, 2);
});
test('staff notices leave ambiguous or incomplete households for review, with no stale property fallback', () => {
  for (const broken of ['ambiguous', 'missing', 'placeholder', 'same name', 'past only', 'missing links']) {
    const d = roster();
    if (broken === 'ambiguous')
      d.tenancies!.push({ id: 'second', unit_id: 'demo-u0', status: 'Ending soon' });
    if (broken === 'missing') d.people = d.people!.filter((p) => p.id !== 'a');
    if (broken === 'placeholder') d.people![1].display_name = 'Unknown';
    if (broken === 'same name') d.people![1].display_name = 'MORGAN example';
    if (broken === 'past only') d.tenancies![0].status = 'Moved out';
    if (broken === 'missing links') d.parties = undefined;
    const item = linkedUnit(directoryItems(project(d)), 'demo-u0')!;
    assert.equal(item.tenant, '', broken);
    assert.match(item.source, /incomplete|ambiguous|more than one|no current|no tenant/i);
  }
});
