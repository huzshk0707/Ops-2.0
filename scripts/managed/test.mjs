import pg from 'pg';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const { PGHOST, PGDATABASE, PGPORT } = process.env;
assert.match(PGHOST, /^\/.*\/tmp\.[A-Za-z0-9]+$/);
assert.equal(PGDATABASE, 'oaktown_portfolio_ci');
assert.equal(PGPORT, '5489');
const connect = async (user = 'postgres', database = 'oaktown_managed_ci') => {
  const c = new pg.Client({ host: PGHOST, database, port: 5489, user, ssl: false });
  await c.connect();
  return c;
};
const root = await connect('postgres', 'postgres');
assert.ok(
  (await root.query("select current_setting('listen_addresses')='' and inet_server_addr() is null ok"))
    .rows[0].ok,
);
await root.query('create database oaktown_managed_ci template oaktown_portfolio_ci');
await root.end();
const db = await connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const file = (name) => readFileSync(name, 'utf8');
await q(
  'create role ops_register login noinherit; create role ops_opening login noinherit;create role ops_lookup login noinherit;create role ops_reviewer login noinherit;create role ops_export login noinherit',
);
for (const path of [
  'docs/sql/managed/01_native.sql',
  'scripts/phase6c/candidate.sql',
  'docs/sql/managed/02_register.sql',
  'docs/sql/managed/03_guidance.sql',
])
  await q(file(path));
const claims = (i = 1) => ({
  sub: '00000000-0000-4000-8000-00000000000' + i,
  session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa' + i,
  iss: 'https://wjdzaexhhjsjtdgxivyw.supabase.co/auth/v1',
  role: 'authenticated',
  aud: 'authenticated',
  exp: Math.floor(Date.now() / 1000) + 3600,
  is_anonymous: false,
});
async function rpc(j, name = 'ops_managed_snapshot', params = []) {
  const c = await connect();
  try {
    await c.query('begin read only;set local role authenticated');
    await c.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",
      [JSON.stringify(j), j.sub],
    );
    return (await c.query('select public.' + name + '(' + (params.length ? '$1' : '') + ') result', params))
      .rows[0].result;
  } finally {
    await c.end();
  }
}
const data = await rpc(claims());
assert.ok(data.bills.rules.some((r) => r.recipient === 'Synthetic team'));
import { native } from './native.mjs';
import { prepare, initialize, bound } from './opening.mjs';
import { hostedSchedule, scheduleVersion } from '../hosted/reads.mjs';
import { register, hash, loginFor } from './register.mjs';
import { statement } from '../phase6b/read.ts';
import { exampleBook, exampleAccess } from '../../src/finance/example.ts';
import { demoDirectory } from '../../src/tools/propertyModel.ts';
import { exportLatest } from '../../src/finance/workbook.ts';
import { today } from '../../src/finance/register.ts';
assert.ok(file('docs/sql/managed/01_native.sql').includes(statement(false, true)));
const actor = claims().sub;
const key = 'sb_publishable_fictional_offline_test_only';
const credentials = { email: 'staff@example.invalid', password: 'fixture' };
const fake = (j = claims()) =>
  native(key, async (url, options) => {
    assert.equal(new URL(url).origin, 'https://wjdzaexhhjsjtdgxivyw.supabase.co');
    assert.equal(options.redirect, 'error');
    const token = 'test.' + Buffer.from(JSON.stringify(j)).toString('base64url') + '.offline';
    const path = new URL(url).pathname;
    if (path === '/auth/v1/token') return Response.json({ access_token: token });
    assert.equal(options.headers.authorization, 'Bearer ' + token);
    if (path === '/auth/v1/user') return Response.json({ id: j.sub, email: credentials.email });
    if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
    const name = path.split('/').at(-1);
    assert.ok(
      ['ops_managed_snapshot', 'ops_managed_status', 'ops_managed_stamp', 'ops_knowledge_read'].includes(
        name,
      ),
    );
    return Response.json(await rpc(j, name, Object.values(JSON.parse(options.body))));
  });
assert.throws(() => native('sb_secret_bad'));
for (const bad of [
  { iss: 'https://other.invalid/auth/v1' },
  { aud: 'else' },
  { client_id: 'test' },
  { oauth_client_id: 'test' },
  { role: 'oaktown_task_agent' },
  { is_anonymous: true },
  { exp: 1 },
  { session_id: claims(2).session_id },
  claims(4),
]) {
  const j = { ...claims(), ...bad };
  await assert.rejects(fake(j)(credentials));
  await assert.rejects(rpc(j));
}
for (const i of [1, 2, 3]) {
  const session = await fake(claims(i))(credentials);
  const { snapshot, directory, session: s } = await session.snapshot();
  assert.equal(s.staffRole, ['', 'editor', 'admin', 'viewer'][i]);
  assert.equal(snapshot.auditEvents.length, data.events.length);
  assert.equal(snapshot.activities.length, 0);
  assert.equal(directory.addressees.length, 0);
  assert.equal(
    snapshot.tasks.find((t) => t.id === '20000012-0000-4000-8000-000000000070').leaseId,
    '20000007-0000-4000-8000-000000000070',
  );
  await session.logout();
  await assert.rejects(session.verify());
}
await q(
  "create policy block_one on public.properties as restrictive for select to authenticated using(id<>'10000000-0000-4000-8000-000000000010')",
);
await assert.rejects(rpc(claims()), /Incomplete/);
await q('drop policy block_one on public.properties;grant select(id) on public.units to anon');
await assert.rejects(rpc(claims()));
await q('revoke select(id) on public.units from anon');
const session = await fake()(credentials);
assert.equal((await session.guidance('notices')).status, 'unavailable');
await q(`insert into ops_knowledge_private.ops_knowledge_cache values(
 'fixture','notices','workflows/notices/test.md',repeat('a',40),repeat('b',64),'1','Reviewer',now()-interval '1 day',now()-interval '1 minute',now()+interval '1 day',
 'staff_workflow','approved','{"title":"Fixture SOP","summary":"Review first","steps":["Check"],"exceptions":[],"unknowns":[],"checkpointItems":[],"hidden":"secret"}')`);
assert.equal((await session.guidance('notices')).record.title, 'Fixture SOP');
assert.equal((await session.guidance('notices')).record.hidden, undefined);
await q("update ops_knowledge_private.ops_knowledge_cache set review_status='revoked'");
assert.equal((await session.guidance('notices')).status, 'unavailable');
console.log(
  '[managed] Native staff roles, OAuth isolation, RLS completeness, linked history, guidance revocation passed',
);
const access = exampleAccess(true);
const directory = demoDirectory(),
  book = exampleBook(directory);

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
const original = new Uint8Array((await exportLatest(book, directory, access)).bytes);
const propertyVersions = Object.fromEntries(
  (
    await q('select id,updated_at::text version from public.properties where id=any($1::uuid[])', [
      book.property.map((p) => p.id),
    ])
  ).map((p) => [p.id, p.version]),
);
const opening = {
  actor,
  request: crypto.randomUUID(),
  expectedRevision: 0,
  digest: hash(original),
  propertyVersions,
  book,
};
const before = async () =>
  q(
    'select md5(jsonb_agg(p order by id)::text) h from public.properties p union all select md5(jsonb_agg(e order by id)::text) from public.ops_events e union all select md5(jsonb_agg(t order by id)::text) from public.ops_tasks t',
  );
const initial = await before();
for (const role of ['anon', 'oaktown_task_agent']) {
  for (const fn of [
    'public.ops_managed_status()',
    'public.ops_managed_snapshot()',
    'public.ops_knowledge_read(text)',
  ])
    assert.equal((await q("select has_function_privilege($1,$2,'EXECUTE') ok", [role, fn]))[0].ok, false);
}
assert.equal(await session.fresh(data.stamp), false);
assert.equal(await session.fresh((await session.snapshot()).stamp), true);
const init = () => connect('ops_opening'),
  runtime = (action) => connect(loginFor(action));
const { fingerprint } = await prepare(session, opening, original);
const forged = Buffer.from(original);
forged.writeUInt32LE(1, forged.readUInt32LE(forged.length - 6) + 24);
assert.throws(() => bound(forged));
const submit = (p = opening, f = fingerprint, only = false) =>
  initialize(init, session, p, original, f, only);
await assert.rejects(submit());
await q(
  "insert into ops_finance.permissions(actor,expires,portfolio,can_review,can_initialize) values($1,now()+interval '1 hour',true,true,true)",
  [actor],
);
const grant = (f) =>
  q(
    "insert into ops_finance.opening_ticket(actor,fingerprint,expires) values($1,$2,now()+interval '10 minutes') on conflict(actor) do update set fingerprint=excluded.fingerprint",
    [actor, f],
  );
await grant(fingerprint);
const o = await init();
await o.query(
  "select set_config('request.jwt.claims',$1,false),set_config('request.jwt.claim.sub',$2,false)",
  [JSON.stringify(claims()), actor],
);
await assert.rejects(
  o.query('select ops_finance.initialize($1,$2,$3)', [
    JSON.stringify({ ...opening, request: crypto.randomUUID() }),
    fingerprint,
    original,
  ]),
  { code: '42501' },
);
await o.end();
await assert.rejects(submit(opening, 'wrong'));
await assert.rejects(prepare(session, opening, original.slice(1)));
const changed = structuredClone(opening);
changed.book.loan[0].values.balance = '1.00';
await assert.rejects(prepare(session, changed, original));
const stale = structuredClone(opening);
stale.propertyVersions[book.property[0].id] = '2025-01-01T00:00:00Z';
const attempt = await prepare(session, stale, original);
await grant(attempt.fingerprint);
await assert.rejects(submit(stale, attempt.fingerprint), /Canonical property changed/);
await grant(fingerprint);
await q('alter table ops_finance.snapshot add constraint fail_test check(loan_id is null)');
await assert.rejects(submit(), { code: '23514' });
assert.equal((await q('select * from ops_finance.receipts')).length, 0);
assert.equal((await q('select * from ops_finance.opening_ticket')).length, 1);
await q('alter table ops_finance.snapshot drop constraint fail_test');
assert.equal((await submit()).revision, 1);
await assert.rejects(submit());
assert.equal((await submit(opening, fingerprint, true)).revision, 1);
assert.equal((await q('select * from ops_finance.opening_ticket')).length, 0);
assert.equal((await q('select can_initialize from ops_finance.permissions'))[0].can_initialize, false);
const finance = register(runtime, session, directory, true);
const hostedEnv = { OAKTOWN_FINANCE_READ: 'approved', OAKTOWN_REGISTER_PASSWORD: 'fixture' };
assert.equal((await hostedSchedule(hostedEnv, session, directory, runtime)).financeState, 'unavailable');
await assert.rejects(finance.load());
await q('update ops_finance.gate set enabled=true');
assert.equal((await finance.load()).access.edit, false);
await assert.rejects(finance.download(1));
await assert.rejects(finance.lookup(book.property[0].id));
console.log(
  '[managed] Opening source, stale versions, rollback, one-time permission, closed gate and independent recovery passed',
);
await q(
  "update ops_finance.permissions set can_export=true,brain_until=now()+interval '1 hour',property_ids=array[$1::uuid],loan_groups=array['River pair']",
  [book.property[0].id],
);
await assert.rejects(finance.lookup(book.property[0].id));
await q("update ops_finance.permissions set loan_groups=array['River pair','Terrace line']");
const target = book.property[0].id;
await q("update ops_finance.permissions set brain_until=now()-interval '1 minute'");
await assert.rejects(finance.lookup(target));
await q("update ops_finance.permissions set brain_until=now()+interval '1 hour'");
const found = await finance.lookup(target);
assert.equal(found.result.loans.length, 2);
assert.equal(found.result.loans[0].lender, 'Example Mutual');
assert.equal(found.result.loans[0].evidence.scheduledPayment.asOf, '2026-12-01');
await assert.rejects(finance.lookup(book.property[1].id));
await q('update ops_finance.gate set reviews=true');
{
  const { schedule } = await hostedSchedule(hostedEnv, session, directory, runtime);
  assert.equal(schedule.access.edit, false);
  assert.equal(schedule.access.export, false);
  assert.equal(schedule.book.property.length, book.property.length);
  assert.equal(await scheduleVersion(hostedEnv, session, schedule.access.expires, runtime), 1);
  await assert.rejects(scheduleVersion(hostedEnv, session, 0, runtime));
  assert.equal((await hostedSchedule(hostedEnv, session, { properties: [] }, runtime)).financeState, 'unavailable');
  console.log('[managed] Hosted financial reads, permissions, directory match and expiry passed');
}
const review = {
  version: 1,
  request: crypto.randomUUID(),
  source: 'Fictional evidence',
  reason: 'Review',
  changes: [
    {
      kind: 'loan',
      id: 'facility-a',
      field: 'balance',
      before: '143500.75',
      after: '140100.00',
      asOf: today(),
    },
  ],
};
await assert.rejects(register(runtime, session, directory).confirm(review));
await assert.rejects(finance.confirm({ ...review, actor: claims(2).sub }));
await q('alter table ops_finance.snapshot add constraint fail_test check(revision=1)');
await assert.rejects(finance.confirm(review), { code: '23514' });
await q('alter table ops_finance.snapshot drop constraint fail_test');
const race = await Promise.allSettled([
  finance.confirm(review),
  finance.confirm({ ...review, request: crypto.randomUUID() }),
]);
assert.equal(race.filter((r) => r.status === 'fulfilled').length, 1);
const success = race.find((r) => r.status === 'fulfilled').value;
review.request = success.saved.request;
assert.equal(success.book.version, 2);
assert.equal((await finance.confirm(review)).book.version, 2);
assert.equal((await finance.receipt(review.request)).saved.actor, actor);
await assert.rejects(finance.confirm({ ...review, reason: 'Changed' }));
await assert.rejects(finance.confirm({ ...review, request: crypto.randomUUID() }));
await assert.rejects(finance.download(1));
bound(Buffer.from((await finance.download(2)).bytes, 'base64'));
for (const i of [2, 3]) {
  await q(
    "insert into ops_finance.permissions(actor,expires,portfolio,can_review) values($1,now()+interval '1 hour',true,true)",
    [claims(i).sub],
  );
  const user = await fake(claims(i))(credentials),
    r = register(runtime, user, directory, true);
  assert.equal((await r.load()).access.edit, i === 2);
  await assert.rejects(r.receipt(review.request));
  await assert.rejects(r.download(2));
  await assert.rejects(r.lookup(target));
}
await q('update ops_finance.permissions set portfolio=false where actor=$1', [actor]);
await assert.rejects(finance.load());
await assert.rejects(finance.confirm(review));
await assert.rejects(finance.download(2));
assert.equal((await finance.lookup(target)).result.loans[0].outstanding, '140100.00');
await q('update ops_finance.permissions set portfolio=true where actor=$1', [actor]);
for (const user of ['ops_register', 'ops_opening', 'ops_lookup', 'ops_export', 'ops_reviewer']) {
  const c = await connect(user);
  assert.equal(
    (
      await c.query(
        "select has_function_privilege(current_user,'ops_finance.append_review(jsonb,text)','EXECUTE') ok",
      )
    ).rows[0].ok,
    user === 'ops_reviewer',
  );
  assert.equal(
    (await c.query("select has_function_privilege(current_user,'ops_finance.brain(uuid)','EXECUTE') ok"))
      .rows[0].ok,
    user === 'ops_lookup',
  );
  await assert.rejects(c.query('select * from ops_finance.receipts'));
  await assert.rejects(c.query('select * from public.ops_tasks'));
  await assert.rejects(c.query('select ops_finance.lookup(null)'));
  await c.end();
}
console.log(
  '[managed] Narrow login rights, isolated lookup, export, rollback, race, exact replay and independent receipt passed',
);
import { origin, serve } from './launch.mjs';
import { chromium } from 'playwright';
const stop = await serve(fake(), runtime, true);
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
try {
  for (const headers of [{ 'X-Forwarded-Host': 'evil' }, { Origin: 'https://other.invalid' }])
    assert.equal((await fetch(origin, { headers })).status, 403);
  assert.equal((await fetch(origin + '/scripts/managed/register.mjs')).status, 403);
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  const external = [];
  await page.route('**/*', (route) => {
    if (new URL(route.request().url()).origin === origin) return route.continue();
    external.push(true);
    return route.abort();
  });
  const login = async () => {
    await page.goto(origin);
    await page.getByLabel('Staff email').fill(credentials.email);
    await page.getByLabel('Password').fill(credentials.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByTestId('task-access').filter({hasText: 'Tasks read-only'}).waitFor();
  };
  await login();
  assert.equal(await page.getByText('Test Interruption').count(), 0);
  assert.equal(await page.getByText('Switch mode').count(), 0);
  await page.locator('aside button:visible', { hasText: 'Portfolio' }).first().click();
  await page.getByText(/Legal landlord/).first().waitFor();
  await page.locator('aside button:visible', { hasText: 'Secure Vault' }).first().click();
  await page.getByText(/Vault service disconnected/).waitFor();
  await page.locator('aside button:visible', { hasText: 'Notices' }).first().click();
  const notice = page.locator('.ns').filter({ has: page.locator('#ns-tenant') });
  const choose = async () => {
    await page.getByLabel('Search properties and units').fill('110 Fictional Lane');
    await page
      .locator('label.ns-unit')
      .filter({ hasText: '110 Fictional Lane' })
      .getByRole('checkbox')
      .check();
    await page.getByRole('button', { name: 'Create drafts' }).click();
  };
  await choose();
  const recipient = page.getByLabel('Recipient name(s)', { exact: true });
  assert.equal(await recipient.inputValue(), 'Synthetic Occupant');
  assert.equal(await page.locator('#ns-owner').inputValue(), 'Fictional Owner 10');
  assert.equal(await page.locator('#ns-street').inputValue(), '110 Fictional Lane');
  await recipient.fill('Reviewed  Name');
  await page.locator('#ns-street').fill('Separate mail stop');
  await page.getByRole('button', { name: /Select units/ }).click();
  await choose();
  assert.equal(await recipient.inputValue(), 'Reviewed  Name');
  assert.equal(await page.locator('#ns-street').inputValue(), 'Separate mail stop');
  await notice.getByRole('button', { name: /Use current tenant/ }).click();
  assert.equal(await recipient.inputValue(), 'Synthetic Occupant');
  assert.equal(await page.locator('#ns-street').inputValue(), 'Separate mail stop');
  await page.getByRole('button', { name: 'New', exact: true }).click();
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByLabel('Use saved mailing address').selectOption({ index: 1 });
  assert.equal(await recipient.inputValue(), 'Synthetic Occupant');
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  console.log(
    '[managed] Staff notice auto-fill, corrected name and address retention, and explicit name restore passed',
  );
  await page.locator('aside button:visible', { hasText: 'Leases & Renewals' }).first().click();
  await page.getByText(/leases · .*renewal cases/i).first().waitFor();
  const frame = page.frameLocator('iframe[title="Lease tools"]');
  await frame.locator('#mode').filter({ hasText: 'Private · Read only' }).waitFor();
  await frame.locator('#ops-renewals-list button').first().waitFor();
  for (const name of [
    'lease-assets/page8-original-blank.pdf',
    'assets/deposit/holding-template.docx',
    'assets/deposit/move-in-vendors.pdf',
    'vendor/lease-pdf/pdfjs/pdf.worker.mjs',
    'vendor/lease-pdf/pdfjs/wasm/openjpeg.wasm',
  ]) {
    const response = await fetch(origin + '/operations/' + name);
    assert.equal(response.status, 200);
    assert.equal(
      hash(Buffer.from(await response.arrayBuffer())),
      hash(readFileSync('public/operations/' + name)),
    );
  }
  await page.locator('aside button:visible', { hasText: 'Financial Schedule' }).first().click();
  const ui = page.locator('.finance');
  await ui.waitFor();
  assert.equal(await ui.getByLabel('Fictional session role').count(), 0);
  const click = (name) => ui.getByRole('button', { name, exact: true }).first().click();
  await click('100 Oakview Terrace');
  await click('Finance');
  await click('Update financial detail');
  await ui.getByLabel('Balance', { exact: true }).fill('140000.12');
  await ui.getByLabel('Effective date').fill(today());
  await ui.getByLabel('Source reference').fill('Fixture statement');
  await ui.getByLabel('Reason').fill('Review');
  await click('Review changes');
  // Drop the HTTP acknowledgement after the commit, then recover without a second write.
  let confirms = 0;
  await page.route('**/native-api/confirm', async (route) => {
    const response = await route.fetch();
    assert.equal(response.status(), 200);
    confirms++;
    await route.abort();
  });
  await click('Approve 1 change');
  await ui.getByText(/Save unverified/).waitFor();
  await click('Check receipt');
  assert.equal(confirms, 1);
  await ui.getByText(/Receipt verified/).waitFor();
  assert.equal((await finance.load()).book.version, 3);
  assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByLabel('Staff email').waitFor();
  await login();
  await q('update public.staff_memberships set is_active=false where user_id=$1', [actor]);
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByLabel('Staff email').waitFor();
  await assert.rejects(finance.load());
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  await q(file('docs/sql/managed/90_contain.sql'));
  await assert.rejects(rpc(claims(2)));
  await assert.rejects(rpc(claims(2), 'ops_knowledge_read', ['notices']));
  assert.equal((await q('select enabled or reviews live from ops_finance.gate'))[0].live, false);
  assert.equal((await q('select count(*)::int n from ops_finance.receipts'))[0].n, 3);
  assert.deepEqual(await before(), initial);
  console.log(
    '[managed] Browser sign-in, origin, reviewed save, no persistence, logout, membership loss, V1 preservation passed',
  );
} finally {
  await browser.close();
  await stop();
  await db.end();
}
