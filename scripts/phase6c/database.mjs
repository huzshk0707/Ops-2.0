import pg from 'pg';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { approvedExport, commit } from './transaction.ts';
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
    await q('insert into ops_finance.assets values($1,$2)', [id, p.entity]);
  }
  const baselineAfterFixtures = await baseline();
  for (const l of book.loan) {
    await q('insert into ops_finance.groups values($1,$2)', [l.group, l.entity]);
    await q('insert into ops_finance.facilities values($1,$2,$3)', [l.id, l.entity, l.group]);
  }
  await q(
    "insert into ops_finance.receipts(revision,actor,request_ref,fingerprint,review) values(1,$1,'opening','fixture','{}')",
    [actor],
  );
  for (const link of book.links)
    await q('insert into ops_finance.collateral values($1,$2,$3,$4,null,$5,1,true)', [
      link.property,
      link.loan,
      book.loan[0].entity,
      link.collateral,
      link.proof,
    ]);
  for (const r of [...book.property, ...book.loan])
    await q('insert into ops_finance.snapshot values(1,$1,$2,$3,$4)', [
      r.group ? null : r.id,
      r.group ? r.id : null,
      r.values,
      r.proof,
    ]);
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
    "insert into ops_finance.permissions values($1,now()+interval '1 hour',false,true,false,$2,$3,now()+interval '10 minutes')",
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
  assert.doesNotMatch(
    JSON.stringify(response),
    /Example|email|contact|bank|actor|receipt|reason|account_number/i,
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
  await q('update ops_finance.permissions set brain_until=now(),portfolio=true');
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
  await q(file('contain.sql'));
  await assert.rejects(lookup(), { code: '42501' });
  await assert.rejects(commit(db, identity, review), /disabled/);
  assert.equal((await q('select count(*) n from ops_finance.receipts'))[0].n, '2');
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
