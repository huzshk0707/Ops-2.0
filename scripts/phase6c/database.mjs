import pg from 'pg';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { approvedExport, commit, rehearseOpening } from './transaction.ts';
import { exampleBook, exampleAccess } from '../../src/finance/example.ts';
import { demoDirectory } from '../../src/tools/propertyModel.ts';
import { exportLatest, preview } from '../../src/finance/workbook.ts';
import ExcelJS from 'exceljs';

const { PGHOST, PGDATABASE, PGPORT } = process.env;
assert.match(PGHOST, /^\/.*\/tmp\.[A-Za-z0-9]+$/);
assert.equal(PGDATABASE, 'oaktown_portfolio_ci');
assert.equal(PGPORT, '5489');
const db = new pg.Client({ host: PGHOST, database: PGDATABASE, port: 5489, user: 'postgres', ssl: false });
await db.connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const file = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const actor = '00000000-0000-4000-8000-000000000001';
const sessionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const identity = { actor, sessionId, expires: Date.now() + 60000, native: true };
const access = exampleAccess(true);
try {
  assert.ok(
    (await q("select current_setting('listen_addresses')='' and inet_server_addr() is null ok"))[0].ok,
  );
  const baseline = () =>
    q(`select md5(jsonb_agg(p order by id)::text) properties from public.properties p
 union all select md5(jsonb_agg(e order by id)::text) from public.ops_events e`);
  const before = await baseline();
  await q(file('candidate.sql'));
  const directory = demoDirectory(),
    book = exampleBook(directory);
  const canonical = await q(
    "select id,street_address,landlord_entity from public.properties where id::text like '10000000-%' order by id limit 4",
  );
  // Fixture properties already have different synthetic owners. Use separate same-entity fixtures for collateral.
  for (let i = 0; i < book.property.length; i++) {
    const p = book.property[i],
      d = directory.properties[i];
    const [{ id }] = await q(
      `insert into public.properties(street_address,city,state,postal_code,landlord_entity)
 values($1,'Example','KY','00000',$2) returning id`,
      [d.streetAddress, p.entity],
    );
    book.links.filter((x) => x.property === p.id).forEach((x) => (x.property = id));
    d.id = p.id = id;
  }
  const baselineAfterFixtures = await baseline();
  const original = new Uint8Array((await exportLatest(book, directory, access)).bytes);
  const hash = (data) => createHash('sha256').update(data).digest('hex');
  const propertyVersions = Object.fromEntries(
    (
      await q('select id,updated_at::text version from public.properties where id=any($1::uuid[])', [
        book.property.map((p) => p.id),
      ])
    ).map((p) => [p.id, p.version]),
  );
  const opening = {
    actor,
    request: 'fixture-opening',
    expectedRevision: 0,
    digest: hash(original),
    propertyVersions,
    book,
  };
  const approve = (plan) => hash(JSON.stringify(plan));
  const submit = (plan = opening, bytes = original, fingerprint = approve(plan)) =>
    rehearseOpening(db, identity, plan, bytes, fingerprint);
  await q(
    "insert into ops_finance.permissions(actor,expires,portfolio,can_review) values($1,now()+interval '1 hour',true,true)",
    [actor],
  );
  await assert.rejects(submit(), /disabled/);
  await q('update ops_finance.permissions set can_initialize=true');
  await assert.rejects(submit({ ...opening, expectedRevision: 1 }), /mismatch/);
  await assert.rejects(submit(opening, original.slice(1)), /mismatch/);
  await assert.rejects(submit({ ...opening, actor: sessionId }), /mismatch/);
  await assert.rejects(
    submit({ ...opening, request: 'fixture-edited' }, original, approve(opening)),
    /mismatch/,
  );
  await assert.rejects(submit({ ...opening, propertyVersions: {} }), /property changed/);
  const crossed = structuredClone(opening);
  crossed.book.property[0].entity = 'Fictional other owner';
  await assert.rejects(submit(crossed), /cross-entity/);
  const changed = structuredClone(opening);
  changed.book.loan[0].values.balance = '1.00';
  await assert.rejects(submit(changed), /evidence mismatch/);
  const blank = new ExcelJS.Workbook();
  await blank.xlsx.load(original);
  blank.worksheets[0].eachRow((r) => {
    if (r.getCell('B').value === 'Example Mutual') r.getCell('G').value = null;
  });
  const incomplete = new Uint8Array(await blank.xlsx.writeBuffer());
  await assert.rejects(submit({ ...opening, digest: hash(incomplete) }, incomplete), /Missing opening field/);
  await q('alter table ops_finance.snapshot add constraint opening_failure check(loan_id is null)');
  await assert.rejects(submit(), { code: '23514' });
  for (const table of ['receipts', 'assets', 'groups', 'facilities', 'collateral', 'snapshot']) {
    assert.equal((await q('select count(*) n from ops_finance.' + table))[0].n, '0');
  }
  await q('alter table ops_finance.snapshot drop constraint opening_failure');
  assert.deepEqual(await submit(), { revision: 1, replayed: false });
  assert.deepEqual(await submit(), { revision: 1, replayed: true });
  await assert.rejects(submit(changed), /conflict/);
  await assert.rejects(submit({ ...opening, request: 'fixture-repeat' }), /already initialized/);
  const [saved] = await q('select * from ops_finance.receipts where revision=1');
  assert.equal(saved.actor, actor);
  assert.equal(saved.fingerprint, approve(opening));
  assert.equal(saved.digest, hash(saved.original));
  assert.equal(saved.review.sourceRows.length, 6);
  const shared = saved.review.sourceRows.filter((r) => r.loan === 'facility-a');
  assert.equal(shared.length, 2);
  assert.equal(shared.filter((r) => r.loanFields.includes('payment')).length, 1);
  assert.ok(shared.some((r) => r.property === book.property[1].id));
  assert.equal((await q('select count(*) n from ops_finance.snapshot'))[0].n, '7');
  assert.equal((await q('select count(*) n from ops_finance.collateral'))[0].n, '3');
  assert.equal(
    (
      await q("select proof#>>'{balance,actor}' actor from ops_finance.snapshot where loan_id='facility-a'")
    )[0].actor,
    actor,
  );
  assert.equal((await q('select enabled from ops_finance.gate'))[0].enabled, false);
  assert.deepEqual(await baseline(), baselineAfterFixtures);
  console.log(
    '[6C] Reviewed opening, canonical versions, grants, archive, replay and forced rollback passed',
  );
  const id = book.property[0].id;
  const claims = {
    sub: actor,
    role: 'authenticated',
    session_id: sessionId,
    is_anonymous: false,
    exp: Math.floor(Date.now() / 1000) + 60,
  };
  const lookup = async (overrides = {}, target = id) => {
    await q("select set_config('request.jwt.claim.sub',$1,false),set_config('request.jwt.claims',$2,false)", [
      actor,
      JSON.stringify({ ...claims, ...overrides }),
    ]);
    return (await q('select ops_finance.lookup($1) item', [target]))[0].item;
  };
  await assert.rejects(lookup(), { code: '42501' });
  await q(
    "update ops_finance.permissions set portfolio=false, can_initialize=false, property_ids=$2,loan_groups=$3,brain_until=now()+interval '10 minutes' where actor=$1",
    [actor, [id], ['River pair']],
  );
  await q('update ops_finance.gate set enabled=true');
  await assert.rejects(lookup(), { code: '42501' });
  const review = {
    version: 1,
    request: 'example-transaction',
    source: 'Synthetic lender A',
    reason: 'Statement review',
    changes: [
      {
        kind: 'loan',
        id: 'facility-a',
        field: 'balance',
        before: '143500.75',
        after: '143400.15',
        asOf: '2026-12-08',
      },
    ],
  };
  await assert.rejects(commit(db, identity, review), /whole group/);
  await q("update ops_finance.permissions set loan_groups=array['River pair','Terrace line']");
  const response = await lookup();
  assert.equal(response.loans.length, 2);
  assert.equal(response.loans[0].outstanding, '143500.75');
  assert.equal(response.loans[0].allocation, null);
  assert.match(response.loans[0].sourceRef, /^ref-/);
  const first = response.loans[0];
  assert.equal(first.lender, 'Example Mutual');
  assert.equal(first.scheduledPayment, '950.00');
  assert.equal(first.frequency, 'Monthly');
  assert.equal(first.evidence.outstanding.sourceRef, first.sourceRef);
  assert.equal(response.accounting, 'unavailable');
  for (const field of ['lender', 'scheduledPayment', 'frequency', 'outstanding']) {
    assert.match(first.evidence[field].sourceRef, /^ref-[a-f0-9]{16}$/);
    assert.equal(first.evidence[field].asOf, '2026-12-01');
  }
  assert.equal(JSON.stringify(response).includes(book.property[1].id), false);
  assert.equal(response.loans.filter((l) => l.group === 'River pair').length, 1);
  assert.doesNotMatch(
    JSON.stringify(response),
    /Lender snapshot|Schedule ·|email|contact|actor|receipt|reason|account_number|Synthetic opening/i,
  );
  for (const overrides of [
    { client_id: 'other' },
    { role: 'oaktown_task_agent' },
    { exp: 1 },
    { is_anonymous: true },
    { session_id: 'other' },
  ])
    await assert.rejects(lookup(overrides), { code: '42501' });
  await assert.rejects(lookup({}, book.property[1].id), { code: '42501' });
  await q('update ops_finance.permissions set property_ids=$1', [[id, book.property[1].id]]);
  const other = await lookup({}, book.property[1].id);
  assert.deepEqual(other.loans, [first]);
  assert.ok(!JSON.stringify(other).includes(id));
  await q('update ops_finance.permissions set property_ids=$1', [[id]]);
  // Temporarily append a synthetic revision and discard it, leaving immutable history intact.
  async function variant(update) {
    await q('begin');
    try {
      const draft = structuredClone(book.loan[0]);
      draft.values.reviewDue = '2099-01-01';
      update(draft);
      await q(
        "insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review) values(2,$1,'test','test','{}')",
        [actor],
      );
      await q('insert into ops_finance.snapshot values(2,null,$1,$2,$3)', [
        draft.id,
        draft.values,
        draft.proof,
      ]);
      return await lookup();
    } finally {
      await q('rollback');
    }
  }
  const fresh = await variant((l) => {
    l.proof.payment = { ...l.proof.payment, asOf: '2026-12-07', source: 'Fictional payment evidence' };
  });
  assert.equal(fresh.loans[0].pending, false);
  assert.equal(fresh.loans[0].evidence.scheduledPayment.asOf, '2026-12-07');
  assert.equal(fresh.loans[0].evidence.outstanding.asOf, '2026-12-01');
  assert.notEqual(fresh.loans[0].evidence.scheduledPayment.sourceRef, first.sourceRef);
  assert.ok(!JSON.stringify(fresh).includes('Fictional payment evidence'));
  for (const [key, label] of [
    ['payment', 'scheduledPayment'],
    ['bank', 'lender'],
    ['balance', 'outstanding'],
    ['frequency', 'frequency'],
  ]) {
    for (const missing of ['asOf', 'source']) {
      const item = await variant((l) => {
        delete l.proof[key][missing];
      });
      assert.equal(item.loans[0].evidence[label].state, 'pending');
      assert.equal(item.loans[0].evidence[label][missing === 'source' ? 'sourceRef' : 'asOf'], null);
      assert.ok(item.pending && item.loans[0].pending);
    }
    const item = await variant((l) => {
      delete l.values[key];
      delete l.proof[key];
    });
    assert.equal(item.loans[0][label], null);
    assert.equal(item.loans[0].evidence[label].state, 'unknown');
    assert.ok(item.pending && item.loans[0].pending);
  }
  const pending = await variant((l) => {
    delete l.values.payment;
    l.proof.payment = { pending: true };
  });
  assert.equal(pending.loans[0].scheduledPayment, null);
  assert.equal(pending.loans[0].evidence.scheduledPayment.state, 'pending');
  const stale = await variant((l) => {
    l.values.reviewDue = '2001-01-01';
  });
  assert.equal(stale.loans[0].evidence.scheduledPayment.state, 'stale');
  assert.ok(stale.pending && stale.loans[0].pending);
  const masked = await variant((l) => {
    l.values.bank = 'Account #123456789';
    l.values.payment = 'account detail';
  });
  assert.equal(masked.loans[0].lender, null);
  assert.doesNotMatch(JSON.stringify(masked), /123456789|account detail/);
  await q('update ops_finance.permissions set expires=now()');
  await assert.rejects(lookup(), { code: '42501' });
  await q(
    "update ops_finance.permissions set expires=now()+interval '1 hour',brain_until=now(),portfolio=true",
  );
  await assert.rejects(lookup(), { code: '42501' });
  for (const role of ['anon', 'authenticated', 'oaktown_task_agent']) {
    await q('set role ' + role);
    await assert.rejects(q('select * from ops_finance.receipts'), { code: '42501' });
    await assert.rejects(q('select ops_finance.lookup($1)', [id]), { code: '42501' });
    await q('reset role');
  }
  console.log('[6C] Scoped Brain property lookup, grants, cross-group denials and expiry passed');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load((await exportLatest(book, directory, access)).bytes);
  const sheet = workbook.worksheets[0];
  sheet.eachRow((r) => {
    if (r.getCell('N').value === 'facility-a' && r.getCell('G').value) {
      r.getCell('G').value = 143400.15;
      r.getCell('C').value = 1500;
      r.getCell('O').value = '2026-12-08';
    }
  });
  const upload = { bytes: new Uint8Array(await workbook.xlsx.writeBuffer()), asOf: '2026-12-08' };
  const scan = await preview(upload.bytes, book, directory, access, upload.asOf);
  const changes = scan.rows.flatMap((r) => r.changes);
  assert.equal(changes.length, 2);
  const submission = { ...review, digest: scan.digest, changes };
  await assert.rejects(
    commit(db, identity, { ...submission, changes: changes.slice(0, 1) }, upload),
    /entire source row/,
  );
  await q(
    'alter table ops_finance.snapshot add constraint simulated_failure check(revision<>2 or loan_id is null)',
  );
  await assert.rejects(commit(db, identity, submission, upload), { code: '23514' });
  assert.equal((await q('select count(*) n from ops_finance.receipts'))[0].n, '1');
  assert.equal((await q('select count(*) n from ops_finance.snapshot where revision=2'))[0].n, '0');
  await q('alter table ops_finance.snapshot drop constraint simulated_failure');
  assert.deepEqual(await commit(db, identity, submission, upload), { revision: 2, replayed: false });
  assert.equal((await commit(db, identity, submission, upload)).replayed, true);
  await assert.rejects(
    commit(db, identity, { ...submission, source: 'Changed' }, upload),
    /Request conflict/,
  );
  await assert.rejects(commit(db, identity, { ...review, request: 'other' }), /Stale/);
  await q("update ops_finance.permissions set brain_until=now()+interval '1 hour'");
  assert.equal((await lookup()).loans[0].outstanding, '143400.15');
  assert.equal((await lookup()).loans[0].asOf, '2026-12-08');
  assert.equal((await q('select digest from ops_finance.receipts where revision=2'))[0].digest, scan.digest);
  await assert.rejects(q('delete from ops_finance.snapshot'), /append-only/);
  await assert.rejects(approvedExport(db, identity, 2), /disabled/);
  await q('update ops_finance.permissions set can_export=true');
  await assert.rejects(approvedExport(db, identity, 1), /Stale preview/);
  const approved = new ExcelJS.Workbook();
  await approved.xlsx.load((await approvedExport(db, identity, 2)).bytes);
  assert.equal(approved.worksheets[0].lastRow.getCell('G').result, 155800.15);
  await assert.rejects(approvedExport(db, { ...identity, expires: 1 }, 2), /Native session/);
  console.log('[6C] Explicit portfolio export permission and approved revision readback passed');
  const legacy = new ExcelJS.Workbook(),
    sheetLegacy = legacy.addWorksheet('Fictional');
  sheetLegacy.addRow([
    'ADDRESS',
    'BANK',
    'RENT',
    'PAYMENT',
    'VALUE',
    'ZILLOW',
    'BALANCE',
    'INSURANCE',
    'TAXES',
    'UPDATE NOTES',
  ]);
  sheetLegacy.addRow([
    directory.properties[0].streetAddress,
    'Example Mutual',
    null,
    'Pending',
    null,
    null,
    'Pending',
  ]);
  sheetLegacy.addRow([
    directory.properties[1].streetAddress,
    'Example Mutual',
    2210,
    'Above',
    null,
    null,
    'Above',
    null,
    null,
    'Fictional annotation only',
  ]);
  const legacyUpload = { bytes: new Uint8Array(await legacy.xlsx.writeBuffer()), asOf: '2026-12-10' };
  const crosswalk = {
    2: { property: id, loan: 'facility-a' },
    3: { property: book.property[1].id, loan: 'facility-a' },
  };
  const legacyScan = await preview(
    legacyUpload.bytes,
    { ...book, version: 2 },
    directory,
    access,
    legacyUpload.asOf,
    crosswalk,
  );
  const legacyRequest = {
    ...review,
    request: 'legacy-crosswalk',
    version: 2,
    digest: legacyScan.digest,
    mapping: crosswalk,
    changes: legacyScan.rows.flatMap((r) => r.changes),
  };
  assert.deepEqual(
    legacyRequest.changes.map((c) => [c.sourceRow, c.field]),
    [[3, 'rent']],
  );
  await assert.rejects(
    commit(db, identity, { ...legacyRequest, mapping: { ...crosswalk, 3: crosswalk[2] } }, legacyUpload),
    /does not match/,
  );
  assert.equal((await commit(db, identity, legacyRequest, legacyUpload)).revision, 3);
  const [rowReceipt] = await q('select review, original from ops_finance.receipts where revision=3');
  assert.deepEqual(rowReceipt.review.mapping, crosswalk);
  assert.ok(!JSON.stringify(rowReceipt.review).includes('Fictional annotation'));
  assert.ok(rowReceipt.original.equals(legacyUpload.bytes));
  assert.deepEqual(await q('select property_id,loan_id from ops_finance.snapshot where revision=3'), [
    { property_id: book.property[1].id, loan_id: null },
  ]);
  assert.equal((await lookup()).loans[0].outstanding, '143400.15');
  console.log('[6C] Legacy source row mappings, pending amounts and shared loan preservation passed');
  await q(file('contain.sql'));
  await assert.rejects(lookup(), { code: '42501' });
  await assert.rejects(commit(db, identity, review), /disabled/);
  assert.equal((await q('select count(*) n from ops_finance.receipts'))[0].n, '3');
  assert.deepEqual(await baseline(), baselineAfterFixtures);
  assert.deepEqual((await baseline())[1], before[1]);
  assert.deepEqual(
    await q(
      "select id,street_address,landlord_entity from public.properties where id::text like '10000000-%' order by id limit 4",
    ),
    canonical,
  );
  console.log(
    '[6C] Atomic XLSX import, independent lookup, replay, immutable history and containment passed',
  );
} finally {
  await db.end();
}
