import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { directoryItems, emailLookup } from '../../src/notices/directory';
import { buildTaskUpdateV1Changes } from '../../src/services/v1WriteTransport';
import { readV1 } from './read';

const { PGHOST, PGDATABASE, PGPORT, PATH } = process.env;
assert.match(PGHOST ?? '', /^\/.*\/tmp\.[A-Za-z0-9]+$/);
assert.equal(PGDATABASE, 'oaktown_portfolio_ci');
assert.equal(PGPORT, '5489');
function sql(input: string, expectedError?: RegExp) {
  const result = spawnSync('psql', ['-XqAt', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'], {
    input,
    encoding: 'utf8',
    timeout: 15000,
    maxBuffer: 4_000_000,
    env: { PGHOST, PGDATABASE, PGUSER: 'postgres', PGPORT, PATH },
  });
  if (expectedError) {
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, expectedError);
    return '';
  }
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}
assert.equal(sql("select current_setting('listen_addresses')='' and inet_server_addr() is null"), 't');
const staff = (n = 1) => ({
  userId: '00000000-0000-4000-8000-00000000000' + n,
  sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa' + n,
  native: true,
  epoch: 1,
  expiresAt: Date.now() + 60000,
});
function identity(n: number, overrides = {}, role = 'authenticated') {
  const { userId, sessionId } = staff(n);
  const claims = { role, sub: userId, session_id: sessionId, is_anonymous: false, ...overrides };
  return `set local role ${role}; set local request.jwt.claim.sub='${userId}';
    set local request.jwt.claims='${JSON.stringify(claims)}';`;
}
const query =
  (n = 1, overrides = {}) =>
  async (statement: string) => {
    const text = sql(`begin read only; ${identity(n, overrides)} ${statement}; commit;`);
    return text ? JSON.parse(text) : null;
  };
const id = (kind: number, row = 70) => 20000000 + kind + '-0000-4000-8000-' + String(row).padStart(12, '0');
const property = '10000000-0000-4000-8000-000000000010';
const linked = (snapshot: Awaited<ReturnType<typeof readV1>>) => snapshot.tasks.find((t) => t.id === id(12))!;
const versions = () =>
  sql(`select md5(jsonb_agg(p order by id)::text) from public.properties p;
  select md5(jsonb_agg(e order by id)::text) from public.ops_events e;
  select md5(jsonb_agg(t order by id)::text) from public.ops_tasks t;`);
const initial = versions();
let statement = '';
const result = await readV1(staff, async (text) => {
  statement = text;
  assert.doesNotMatch(text, /property_addressees|ops_directory|source_details|phone|email/);
  return query()(text);
});
assert.equal(result.cases.find((c) => c.id === id(11, 71))?.unit_id, null);
assert.equal(result.cases.find((c) => c.id === id(11))?.property_id, null);
assert.deepEqual(
  result.history(id(11)).map((e) => e.id),
  [id(16, 71), id(16)],
);
assert.throws(() => result.history(id(11, 99)));
assert.equal(result.references.find((r) => r.id === id(20))?.drive_file_id, 'synthetic_id');
assert.equal(result.bills.can_edit, false);
assert.equal(result.bills.rules[0].id, id(21));
assert.ok(!JSON.stringify(result).includes('excluded'));
assert.equal(result.directory.addressees?.length, 0);
const recipient = (d: typeof result.directory) => directoryItems(d).find((i) => i.unit.id === id(1))!.tenant;
assert.equal(recipient(result.directory), 'Synthetic Occupant');
assert.deepEqual(emailLookup(result.directory, id(1), 'Synthetic Occupant').emails, []);
assert.equal(recipient((await readV1(staff, query(), 'verified')).directory), 'Synthetic Occupant');
const task = linked(result);
const links = (t: typeof task) => [t.propertyId, t.unitId, t.tenancyId, t.leaseId, t.renewalCaseId];
assert.deepEqual(links(task), [property, id(1), id(5), id(7), id(11)]);
for (const actor of [2, 3]) {
  const read = await readV1(() => staff(actor), query(actor));
  assert.deepEqual(links(linked(read)), links(task));
  assert.equal(read.bills.can_edit, false);
}
assert.equal(versions(), initial);
console.log('[6B] Synthetic native directory, renewal history, references, bills and UUID links passed');

for (const actor of [4, 5]) await assert.rejects(readV1(() => staff(actor), query(actor)));
for (const claims of [
  { client_id: 'synthetic' },
  { role: 'oaktown_task_agent' },
  { is_anonymous: true },
  { session_id: 'other' },
])
  await assert.rejects(readV1(staff, query(1, claims)));
for (const role of ['anon', 'oaktown_task_agent'])
  sql(`begin read only; ${identity(1, {}, role)} ${statement};`, /42501/);
assert.equal(sql(`begin; ${identity(1)} ${statement}; rollback;`), '');
await assert.rejects(readV1(staff, query(2)));
for (const invalid of [{ native: false }, { expiresAt: 0 }]) {
  let called = false;
  await assert.rejects(
    readV1(
      () => ({ ...staff(), ...invalid }),
      async () => {
        called = true;
      },
    ),
  );
  assert.equal(called, false);
}
let epoch = 0;
await assert.rejects(readV1(() => ({ ...staff(), epoch: epoch++ }), query()));
assert.equal(versions(), initial);
console.log('[6B] Native staff, read-only transaction, OAuth isolation and session denials passed');

const sample = await query()(statement);
for (const change of [
  { units: [] },
  { history: Array(1001).fill(sample.history[0]) },
  { tasks: [...sample.tasks, sample.tasks[0]] },
  { leases: [] },
  { cases: [] },
  { references: [{ ...sample.references[0], drive_file_id: 'https://example.invalid' }] },
  { bills: null },
  {
    bills: {
      ...sample.bills,
      occurrences: [{ rule_id: id(21, 99), period: '2026-01-01', revision: 1, last_event_id: id(16) }],
    },
  },
  { tenancies: [] },
  { addressees: [{ property_id: property, notice_addressee_text: 'Unconfirmed' }] },
  {
    cases: sample.cases.map((c: { id: string }) =>
      c.id === id(11) ? { ...c, property_id: property.slice(0, -1) + '2' } : c,
    ),
  },
])
  await assert.rejects(readV1(staff, async () => ({ ...sample, ...change })));
console.log('[6B] Missing, inconsistent, unsafe and over-limit source denials passed');

// A native V1 control, independent of the read-only adapter. Edit one synthetic row.
const changes = buildTaskUpdateV1Changes(task, { title: 'Synthetic revision', nextAction: 'Check example' });
assert.equal(Object.keys(changes).length, 12);
assert.ok(!('tenancy_id' in changes));
const edit = `select public.ops_task_update_v1('${task.id}','${task.updatedAt}','${JSON.stringify(changes)}'::jsonb);`;
sql(`begin; ${identity(3)} ${edit}`, /42501/);
const receipt = JSON.parse(sql(`begin; ${identity(1)} ${edit} commit;`));
sql(`begin; ${identity(1)} ${edit}`, /40001/);
const saved = linked(await readV1(staff, query()));
assert.deepEqual(links(saved), links(task));
assert.equal(saved.updatedAt, receipt.updated_at);
assert.equal(saved.title, changes.task_title);
assert.equal(
  sql(`begin read only; ${identity(1)}
  select count(*)=1 from public.ops_events where event_type='task_updated_from_today'
   and entity_id='${task.id}' and actor_id=auth.uid()
   and (event_metadata->>'reviewed_version')::timestamptz='${task.updatedAt}';commit;`),
  't',
);
assert.equal(versions().split('\n')[0], initial.split('\n')[0]);
assert.deepEqual((await readV1(staff, query())).history(id(11)), result.history(id(11)));
console.log(
  '[6B] Exact V1 edit, independent event/version readback, stale rejection and preservation passed',
);

sql(`update public.tenancy_people set from_date='2999-01-01' where tenancy_id='${id(5)}';`);
assert.equal(recipient((await readV1(staff, query())).directory), '');
sql(`update public.property_addressees set verification_status='verified' where property_id='${property}';`);
assert.equal(
  recipient((await readV1(staff, query(), 'verified')).directory),
  'Fictional Household 10 & All Occupants',
);
const catalog = JSON.parse(
  sql('begin read only;' + readFileSync(new URL('./catalog.sql', import.meta.url), 'utf8') + 'commit;'),
);
assert.ok(catalog.relations['public.property_addressees'].rls);
assert.ok(catalog.relations['public.property_addressees'].access.authenticated.table.includes('SELECT'));
assert.ok(catalog.relations['public.ops_tasks'].constraints.ops_tasks_lease_tenancy_fkey);
assert.ok(catalog.relations['public.ops_events'].triggers.ops_stamp_event_attribution);
for (const routine of [
  'ops_task_intake',
  'ops_task_update_v1',
  'ops_task_set_archived',
  'save_property',
  'save_notice_batch',
  'ops_bill_reminders',
  'ops_bill_reminder_record',
  'ops_master_backlog_import',
  'ops_morning_plan',
]) {
  const matches = catalog.functions.filter(
    (f: { name: string; schema: string }) => f.name === routine && f.schema === 'public',
  );
  assert.equal(matches.length, 1);
  assert.equal(matches[0].access.anon[1], false);
  assert.equal(matches[0].access.authenticated[1], true);
  assert.equal(matches[0].access.oaktown_task_agent[1], routine === 'ops_morning_plan');
}
assert.equal(
  catalog.functions.find((f: { performer_guard: boolean | null }) => f.performer_guard !== null)
    .performer_guard,
  false,
);
assert.ok(!JSON.stringify(catalog).includes('Synthetic Occupant'));
console.log('[6B] Metadata-only planner statement, role grants and pre-performer boundary passed');

sql('revoke select on public.property_addressees from authenticated');
await assert.rejects(readV1(staff, query(), 'verified'), /42501/);
assert.equal(recipient((await readV1(staff, query())).directory), '');
console.log('[6B] Recipient confirmation, future parties and missing permissions passed');
