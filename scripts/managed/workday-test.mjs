import { importTest } from './import-test.mjs';
import { connector } from './connector-test.mjs';
import { chromium } from 'playwright';
import { serve, origin, verifyWork } from './launch.mjs';
import { buildWorkActivityIntakePayload } from '../../src/services/v1WriteTransport.ts';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { today } from '../../src/finance/register.ts';
import { proposalPayload } from '../../src/tools/proposals.ts';
import {
  buildFocusActionIntakePayload,
  buildMorningPlanDraftV1,
} from '../../src/services/v1WriteTransport.ts';
import { native } from './native.mjs';
const { PGHOST, PGPORT, PGDATABASE } = process.env;
assert.match(PGHOST, /^\/.*\/tmp\.[A-Za-z0-9]+$/);
assert.equal(PGPORT, '5489');
assert.equal(PGDATABASE, 'oaktown_portfolio_ci');
async function connect(database = 'workday_ci') {
  const client = new pg.Client({ host: PGHOST, database, port: 5489, user: 'postgres', ssl: false });
  await client.connect();
  return client;
}
const root = await connect('postgres');
assert.ok(
  (await root.query("select current_setting('listen_addresses')='' and inet_server_addr() is null ok"))
    .rows[0].ok,
);
await root.query('create database workday_ci template oaktown_portfolio_ci');
await root.end();
const db = await connect();
const q = async (sql, params) => (await db.query(sql, params)).rows;
const install = async (name) => q(readFileSync('docs/sql/managed/' + name + '.sql', 'utf8'));
const actor = '00000000-0000-4000-8000-000000000001';
const claims = {
  sub: actor,
  session_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
  iss: 'https://wjdzaexhhjsjtdgxivyw.supabase.co/auth/v1',
  aud: 'authenticated',
  role: 'authenticated',
  is_anonymous: false,
  exp: Math.floor(Date.now() / 1000) + 3600,
};
async function rpc(name, values = [], j = claims) {
  const c = await connect();
  try {
    await c.query(
      name === 'ops_proposal_delivery' && j.role === 'oaktown_task_agent'
        ? 'begin;set local role oaktown_task_agent'
        : (name === 'ops_workday' || name === 'ops_personal_debrief' || name === 'ops_morning_plan'
            ? 'begin;'
            : 'begin read only;') + 'set local role authenticated',
    );
    await c.query(
      "select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",
      [JSON.stringify(j), j.sub],
    );
    const result = (
      await c.query(
        'select public.' + name + '(' + values.map((_, i) => '$' + (i + 1)).join(',') + ') result',
        values,
      )
    ).rows[0].result;
    await c.query('commit');
    return result;
  } finally {
    await c.end();
  }
}
const work = (action, p = {}, j = claims) => rpc('ops_workday', [action, p], j);
const prepare = (kind, body = {}) => work('prepare', { kind, body });
const approve = (t, confirmation) => work('confirm', { ticket: t.ticket, approved: true, confirmation });
const archive = (t) => approve(t, t.kind.toUpperCase() + ' ' + t.ticket);
const day = today();
const proposal = {
  operation: 'create',
  ref: 'ExampleRef',
  kind: 'email',
  source: 'Fictional email',
  excerpt: 'Synthetic instruction',
  priority: 2,
  title: 'Synthetic reviewed workday',
  nextAction: 'Review sample',
};
const body = { ref: proposal.ref, payload: proposalPayload(proposal, day, null, 'ReviewedCase') };
try {
  await install('01_native');
  await install('04_workday');
  await install('05_sources');
  await install('06_delivery');
  await install('07_canonical');
  await install('08_debrief');
  const debrief = (revision = null, draft = null, key = day, identity = claims) =>
    rpc('ops_personal_debrief', [key, revision, draft], identity);
  await assert.rejects(debrief());
  await assert.rejects(prepare('open'));
  await q(
    "insert into ops_managed.reviewers(actor,expires,opening,tasks) values($1,now()+interval '30 minutes',true,true)",
    [actor],
  );
  for (const extra of [
    { client_id: 'task' },
    { role: 'oaktown_task_agent' },
    { exp: 0 },
    { sub: actor.slice(0, -1) + '3', session_id: claims.session_id.slice(0, -1) + '3' },
  ])
    await assert.rejects(work('state', {}, { ...claims, ...extra }));
  await assert.rejects(prepare('proposal', body));
  await q("update public.staff_memberships set role='admin' where user_id=$1", [actor]);
  const stale = await prepare('open');
  await q("insert into public.ops_tasks(task_title,workflow_key) values('New after cutoff','general')");
  await assert.rejects(archive(stale), { code: '40001' });
  // A V1 approval from earlier on the same day is history after opening.
  const oldTask = (await rpc('ops_managed_snapshot')).tasks.find((t) => t.task_title === 'New after cutoff');
  const priorPlan = buildMorningPlanDraftV1({
    workDate: day,
    revision: 1,
    text: 'Prior V1 work',
    selectedTasks: [
      {
        id: oldTask.id,
        title: oldTask.task_title,
        updatedAt: oldTask.updated_at,
        nextAction: 'Review sample',
        priorityLevel: 3,
        status: 'pending',
        workflowModule: 'portfolio',
      },
    ],
    greeting: 'normal',
  });
  const morning = (operation, body) => rpc('ops_morning_plan', [operation, body]);
  const pending = await morning('prepare', {
    request_ref: crypto.randomUUID(),
    expected_approval_id: null,
    plan: priorPlan,
  });
  const prior = await morning('review', { proposal_id: pending.proposal_id });
  const oldProof = await morning('approve', {
    proposal_id: pending.proposal_id,
    review_token: prior.review_token,
    confirmation: prior.confirmation,
    reviewed: true,
  });
  const start = await prepare('open');
  assert.equal(start.body.head, oldProof.receipt.event_id);
  const original = () =>
    q(
      "select to_jsonb(t)-array['updated_at','archived_at','archived_by'] row from public.ops_tasks t order by id",
    );
  const before = await original();
  const count = async () =>
    Number((await q('select count(*) n from public.ops_tasks where archived_at is null'))[0].n);
  assert.equal(await count(), start.body.board.length);
  await assert.rejects(approve(start, 'wrong'));
  await q(
    "create function ci.stop_archive() returns trigger language plpgsql as $$begin if new.id=ci.id(12,70) then raise exception 'simulated interruption';end if;return new;end$$;create trigger fail before update on public.ops_tasks for each row execute function ci.stop_archive()",
  );
  await assert.rejects(archive(start), /simulated interruption/);
  assert.equal(await count(), start.body.board.length);
  await q('drop trigger fail on public.ops_tasks');
  const final = await archive(start);
  assert.equal(final.rows.length, start.body.board.length);
  assert.equal(await count(), 0);
  assert.deepEqual(await original(), before);
  assert.equal((await work('state')).head, null);
  assert.equal((await rpc('ops_managed_snapshot')).tasks.filter((t) => !t.archived_at).length, 0);
  assert.equal((await morning('head', { work_date: day })).approval_id, oldProof.receipt.event_id);
  await assert.rejects(archive(start));
  console.log(
    '[workday] Frozen cutoff, partial failure rollback, intact links and empty native board passed',
  );
  const fake = native(
    'sb_publishable_' + 't'.repeat(25),
    async (url, options) => {
      const path = new URL(url).pathname;
      if (path === '/auth/v1/token')
        return Response.json({
          access_token: 'test.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.test',
        });
      if (path === '/auth/v1/user') return Response.json({ id: actor, email: 'example@example.invalid' });
      if (path === '/auth/v1/logout') return new Response(null, { status: 204 });
      const name = path.split('/').at(-1);
      assert.ok(
        [
          'ops_managed_snapshot',
          'ops_managed_status',
          'ops_managed_stamp',
          'ops_workday',
          'ops_personal_debrief',
        ].includes(name),
      );
      return Response.json(await rpc(name, Object.values(JSON.parse(options.body))));
    },
    true,
  );
  const stop = await serve(fake, null);
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  const page = await browser.newPage({ viewport: { width: 1440, height: 920 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  page.setDefaultTimeout(6500);
  await page.route('**/*', (r) => (new URL(r.request().url()).origin === origin ? r.continue() : r.abort()));
  const button = (name) => page.getByRole('button', { name, exact: true });
  let send;
  const items = ['First', 'Second', 'Third'].map((v, i) => ({
    ...proposal,
    ref: 'Browser' + i,
    title: v + ' private review',
    priority: i + 1,
  }));
  try {
    await page.goto(origin);
    await page.getByLabel('Staff email').fill('example@example.invalid');
    await page.getByLabel('Password').fill('test');
    await button('Sign in').click();
    await page.getByTestId('task-access').filter({hasText:'Task editing on'}).waitFor();
    const discard = { ...proposal, ref: 'Reject1', title: 'Fictional rejected instruction' };
    const direct = {
      ...proposal,
      kind: 'voice',
      priority: 1,
      ref: 'Direct1',
      title: 'Fictional voice instruction',
    };
    send = await connector(q, rpc, claims, discard);
    const pair = await Promise.all([send(direct), send(direct)]);
    assert.deepEqual(pair[0], pair[1]);
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.getByText(/ChatGPT · 2 pending approval/).click();
    await button('New task · ' + discard.title + ' · ' + discard.ref).click();
    const staleProposal = await prepare('proposal', {
      delivery: (await send(discard, true)).id,
      ref: discard.ref,
      payload: proposalPayload(discard, day, null, 'RejectedCase'),
    });
    await button('Reject delivery').click();
    await page.getByText(/ChatGPT · 1 pending approval/).waitFor();
    assert.equal((await send(discard)).status, 'rejected');
    await assert.rejects(approve(staleProposal), { code: '42501' });
    await assert.rejects(prepare('proposal', { ...body, ref: discard.ref }));
    assert.equal(await count(), 0);
    await button('New task · ' + direct.title + ' · ' + direct.ref).click();
    await page.getByLabel('Proposed title').fill(items[0].title);
    await button('Review for approval').click();
    await button('Approve proposal').click();
    await page.getByText('Saved · View receipt').click();
    await page
      .getByText(/Verified ·/)
      .first()
      .waitFor();
    assert.equal((await send(direct)).status, 'approved');
    assert.equal(await count(), 1);
    await page.getByTestId('open-intake-capture-btn').click();
    await button('Review ChatGPT proposals').click();
    assert.equal(await button('Load fictional example').count(), 0);
    await page
      .getByLabel('Paste proposal JSON')
      .fill(JSON.stringify({ schema: 'oaktown.rentals-proposals.v1', day, items: items.slice(1) }));
    await page.getByText(/New task · Third private review/).click();
    await button('Reject proposal').click();
    assert.equal(await count(), 1);
    for (const [i, item] of items.slice(1, 2).entries()) {
      await page.getByText('New task · ' + item.title).click();
      await page.locator('fieldset.ns input[type=checkbox]:visible').check();
      await button('Save this proposal').click();
      await button('Approve proposal').click();
      await page.getByText('Saved and verified · ' + item.ref).waitFor();
      assert.equal(await count(), i + 2);
    }
    await button('Close capture intake dialog').click();
    await page.getByTestId('approve-sod-primary-btn').click();
    await button('Prepare Server Review').click();
    const field = page.locator('#sod-confirmation-input');
    await field.fill(await field.getAttribute('placeholder'));
    await button('Approve SOD & Verify Head Readback').click();
    await page.locator('#focus-task-title').filter({ hasText: items[0].title }).waitFor();
    assert.ok(await button('Completion held · verify performer').isDisabled());
    await button('Start task timer').click();
    await page.getByRole('button', { name: /Second private review/ }).click();
    await button('Resume previous task').click();
    await page.locator('#focus-task-title').filter({ hasText: items[0].title }).waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId('focus-timer-readout').waitFor();
    assert.equal(await page.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.deepEqual(errors, []);
    console.log(
      '[workday] Private browser · empty board, reject, sequential approved creates, server SOD, Focus switch/resume and mobile passed',
    );
  } catch (error) {
    console.error(errors, (await page.locator('body').innerText()).slice(-1000));
    throw error;
  } finally {
    await browser.close();
    await stop();
  }
  const uiIds = (await rpc('ops_managed_snapshot')).tasks.filter((t) => !t.archived_at).map((t) => t.id);
  const expired = await prepare('proposal', body);
  await q("update ops_managed.tickets set issued=now()-interval '11 minutes' where id=$1", [expired.ticket]);
  await assert.rejects(approve(expired));
  const cancelled = await prepare('proposal', body);
  await work('cancel', { ticket: cancelled.ticket });
  await assert.rejects(approve(cancelled));
  const ticket = await prepare('proposal', body);
  assert.equal(await count(), 2);
  const saved = await approve(ticket);
  assert.equal(saved.native, 'oaktown.task-receipt.v1');
  assert.deepEqual(await work('receipt', { ticket: ticket.ticket }), saved);
  await assert.rejects(prepare('proposal', body));
  await assert.rejects(approve(await prepare('proposal', { ...body, ref: 'DuplicateTitle' })));
  assert.equal(await count(), 3);
  const task = {
    id: saved.id,
    updatedAt: saved.version,
    title: proposal.title,
    nextAction: proposal.nextAction,
    status: 'pending',
    priorityLevel: 2,
    workflowModule: 'portfolio',
  };
  const plan = buildMorningPlanDraftV1({
    workDate: day,
    revision: 1,
    text: 'Synthetic priorities',
    selectedTasks: [task],
    greeting: 'normal',
  });
  const sod = await prepare('sod', { plan, previous: (await work('state')).previous });
  await assert.rejects(approve(sod, 'incorrect'));
  const proof = await approve(sod, sod.body.confirmation);
  assert.equal((await work('state')).head.approval_id, proof.event_id);
  const act = (actionKind, opts = {}) => ({
    payload: buildFocusActionIntakePayload({
      sessionId: null,
      batchRef: crypto.randomUUID(),
      workDate: day,
      task,
      actionKind,
      ...opts,
    }),
  });
  const hold = await prepare('focus', act('complete', { performer: 'Example', completionSummary: 'Done' }));
  await assert.rejects(approve(hold));
  const wait = await prepare(
    'focus',
    act('waiting', { waitingOn: 'Vendor', blockedReason: 'Synthetic dependency' }),
  );
  const deferred = await approve(await prepare('focus', act('defer', { deferDate: '2099-12-31' })));
  await assert.rejects(approve(wait));
  task.updatedAt = deferred.version;
  const waiting = await approve(
    await prepare('focus', act('waiting', { waitingOn: 'Vendor', blockedReason: 'Synthetic dependency' })),
  );
  assert.equal(
    (await q('select status from public.ops_tasks where id=$1', [waiting.id]))[0].status,
    'waiting',
  );
  console.log(
    '[workday] Approval, native receipt recovery, cancelled and stale proposals, SOD, defer, waiting and performer hold passed',
  );
  await q(
    readFileSync(
      (process.env.NOTICE_V1_DIR || 'v1-reference') +
        '/supabase/migrations/20261123030000_reviewed_activity_performer.sql',
      'utf8',
    ),
  );
  await q("update ops_managed.reviewers set performer='Example' where actor=$1", [actor]);
  assert.equal((await work('state')).performer, 'Example');
  const empty = { notes: '', comments: {}, plans: [] };
  assert.deepEqual(await debrief(), { day, revision: 0, content: empty });
  await assert.rejects(debrief(null, null, '1999-01-01'));
  await assert.rejects(debrief(null, null, day, { ...claims, client_id: 'other' }));
  await assert.rejects(debrief(0, { ...empty, comments: { foreign: 'outside scope' } }));
  await assert.rejects(debrief(0, { ...empty, plans: [{ kind: 'other' }] }));
  const template = { id: crypto.randomUUID(), title: 'Repeat fixture', kind: 'weekly', date: day };
  const priorDraft = {
    notes: 'Earlier day only',
    comments: {},
    plans: [template, { ...template, id: crypto.randomUUID(), kind: 'once', date: '1999-01-01' }],
  };
  await q("insert into ops_managed.debriefs values($1,'Example',$2::date-1,1,$3)", [actor, day, priorDraft]);
  assert.deepEqual((await debrief()).content, { ...empty, plans: [template] });
  assert.equal((await debrief(1, empty)).revision, 2);
  await assert.rejects(debrief(1, priorDraft), { code: '40001' });
  console.log(
    '[workday] Debrief rollover, staff gates, foreign activity, invalid plans and stale save passed',
  );
  task.updatedAt = waiting.version;
  task.status = 'waiting';
  task.waitingOn = 'Vendor';
  task.blockedReason = 'Synthetic dependency';
  const completed = await approve(
    await prepare(
      'focus',
      act('complete', { performer: 'Example', completionSummary: 'Verified fictional work' }),
    ),
  );
  assert.ok(completed.activity);
  assert.equal((await work('state')).activities[0].id, completed.activity);
  const propertyId = '10000000-0000-4000-8000-000000000010';
  const links = (
    await q(
      'select ci.id(1,70) "unitId",ci.id(4,70) "personId",ci.id(5,70) "tenancyId",ci.id(7,70) "leaseId"',
    )
  )[0];
  const linked = {
    ...proposal,
    ref: 'Link',
    propertyId,
    unitId: links.unitId,
    tenancyId: links.tenancyId,
    leaseId: links.leaseId,
    title: 'Synthetic unit review',
    due: day,
    followUp: day,
  };
  const created = await approve(
    await prepare('proposal', {
      ref: linked.ref,
      payload: proposalPayload(linked, day, null, 'LinkedCase'),
      lease: links.leaseId,
      description: 'Reviewed sample',
    }),
  );
  const savedRow = (await q('select * from public.ops_tasks where id=$1', [created.id]))[0];
  assert.equal(savedRow.tenancy_id, links.tenancyId);
  assert.equal((await work('state')).links[created.id], links.leaseId);
  assert.equal(savedRow.notes, 'Reviewed sample');
  const activity = buildWorkActivityIntakePayload({
    sessionId: null,
    batchRef: crypto.randomUUID(),
    workDate: day,
    task: { ...task, id: created.id, updatedAt: created.version, status: 'pending' },
    performer: 'Example',
    summary: 'Fictional work',
    minutes: 12,
    durationBasis: 'reported',
    evidenceExcerpt: 'Reviewed sample',
  });
  const log = await approve(
    await prepare('work', { payload: activity, id: created.id, version: created.version }),
  );
  assert.ok(log.activity);
  assert.equal((await work('state')).activities.length, 2);
  await assert.rejects(work('context', { property: propertyId }));
  await assert.rejects(prepare('sources', { rows: [] }));
  await q(
    'update ops_managed.reviewers set sources=true,operations=true,context_read=true,context_properties=array[$1::uuid]',
    [propertyId],
  );
  await assert.rejects(work('context', { property: actor }), { code: '42501' });
  const rows = [
    'property',
    'unit',
    'room',
    'tenant',
    'lease',
    'renewal',
    'signature',
    'rent',
    'deposit',
    'rule',
    'charge',
    'listing',
    'lead',
    'application',
    'maintenance',
  ].map((kind, i) => ({
    kind,
    ref:
      {
        property: propertyId,
        unit: links.unitId,
        tenant: links.tenancyId + '_' + links.personId,
        lease: links.leaseId,
      }[kind] || 'test' + i,
    propertyId,
    ...links,
    verified: true,
    digest: 'a'.repeat(64),
    row: i + 1,
    asOf: day,
    expected: 0,
    facts: { status: 'active', amountCents: 23456, start: day, end: day, summary: 'Private sample' },
  }));
  const source = await prepare('sources', {
    rows: [
      ...rows,
      { ...rows[2], unitId: actor, row: 18, ref: 'unknown' },
      { ...rows[1], ref: 'pending', row: 19, verified: false },
    ],
  });
  assert.equal(source.body.rows.length, rows.length);
  assert.equal(source.body.pending.length, 2);
  const conflict = await prepare('sources', { rows: [rows[0]] });
  const record = await approve(source);
  assert.deepEqual(await work('receipt', { ticket: source.ticket }), record);
  await assert.rejects(approve(conflict), { code: '40001' });
  const current = await work('register', { property: propertyId });
  assert.equal(current.length, rows.length);
  assert.equal((await prepare('sources', { rows })).body.rows.length, 0);
  const correction = {
    ...rows.at(-1),
    digest: 'b'.repeat(64),
    expected: 1,
    facts: { status: 'closed', closed: day },
  };
  await approve(await prepare('sources', { rows: [correction] }));
  assert.equal((await work('register', { property: propertyId, history: 'yes' })).length, rows.length + 1);
  await q('update ops_managed.reviewers set sources=false');
  assert.equal((await work('register', { property: propertyId })).length, 4);
  await assert.rejects(prepare('sources', { rows: [rows[0]] }));
  await q('update ops_managed.reviewers set sources=true');
  const context = await work('context', { property: propertyId });
  assert.ok(context.tasks.some((x) => x.id === created.id && x.lease === links.leaseId));
  assert.ok(context.sources.some((x) => x.kind === 'maintenance' && x.facts.status === 'closed'));
  assert.doesNotMatch(JSON.stringify(context), /Private sample|amountCents|23456|personId/);
  const prop = (await rpc('ops_managed_snapshot')).properties.find((p) => p.id === propertyId);
  const change = {
    p_id: prop.id,
    p_expected_updated_at: prop.updated_at,
    p_data: {
      street_address: prop.street_address,
      unit: prop.unit || '',
      city: prop.city,
      state: prop.state,
      postal_code: prop.postal_code,
      landlord_entity: 'Synthetic Owner',
      tenant: '',
    },
  };
  const property = await approve(await prepare('property', change));
  await assert.rejects(approve(await prepare('property', change)));
  const reminder = {
    p_rule: (await q('select ci.id(21,70) id'))[0].id,
    p_period: day.slice(0, 7) + '-01',
    p_action: 'reminded',
    p_expected_revision: 0,
    p_note: 'Synthetic check',
  };
  const bill = await approve(await prepare('bill', reminder));
  await assert.rejects(approve(await prepare('bill', reminder)));
  const meta = {
    p_case: (await q('select ci.id(11,70) id'))[0].id,
    p_metadata: {
      version: 1,
      status: 'preparing',
      previous_event_id: (await q('select ci.id(16,71) id'))[0].id,
      message: 'Synthetic renewal',
      note: null,
      next_action: 'Review',
    },
  };
  const renewal = await approve(await prepare('renewal', meta));
  await assert.rejects(approve(await prepare('renewal', meta)));
  const session = await fake({ email: 'example@example.invalid', password: 'synthetic' });
  const snap = await session.snapshot();
  for (const receipt of [record, completed, log, property, bill, renewal, proof]) verifyWork(snap, receipt);
  assert.equal(snap.snapshot.activities.length, 2);
  assert.deepEqual(snap.snapshot.sodApproval.approvedQueueIds, [task.id]);
  console.log(
    '[workday] Performer-verified completion, work log, EOD, dual links, 15 source families, exceptions, history, context, property, bill and renewal passed',
  );
  // Same task IDs survive edits and reversible archive, including sidecar link.
  const linkedTask = snap.snapshot.tasks.find((t) => t.id === created.id);
  const update = {
    ...proposal,
    operation: 'update',
    ref: 'NextStep',
    title: linkedTask.title,
    taskId: linkedTask.id,
    version: linkedTask.updatedAt,
    nextAction: 'Confirm sample',
  };
  const updateBody = { ref: update.ref, payload: proposalPayload(update, day, null, 'UpdateCase') };
  const { priority: omitted, ...instruction } = update;
  const delivery = (await send(instruction)).id;
  const request = { ...updateBody, delivery };
  const altered = structuredClone(request);
  altered.payload.export.sources[0].label = 'Replaced evidence';
  await assert.rejects(prepare('proposal', altered), { code: '42501' });
  const ready = await prepare('proposal', request);
  await q("update ops_managed.delivery_grants set expires=now()-interval '1 minute'");
  await assert.rejects(approve(ready), { code: '42501' });
  await q("update ops_managed.delivery_grants set expires=now()+interval '10 minutes'");
  const changeTask = await approve(ready);
  assert.equal((await send(instruction, true)).status, 'approved');
  await assert.rejects(approve(await prepare('proposal', { ...updateBody, ref: 'ChangedRef' })));
  const archiveBody = {
    id: changeTask.id,
    version: changeTask.version,
    archive: true,
    reason: 'Synthetic archive',
  };
  const archived = await approve(await prepare('archive', archiveBody));
  verifyWork(await session.snapshot(), archived);
  const restored = await approve(
    await prepare('archive', { ...archiveBody, archive: false, version: archived.updated_at }),
  );
  verifyWork(await session.snapshot(), restored);
  assert.equal((await work('state')).links[created.id], links.leaseId);
  const after = await serve(fake, null);
  const auditBrowser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
  try {
    const view = await auditBrowser.newPage({ viewport: { width: 1920, height: 1080 } });
    view.setDefaultTimeout(9000);
    view.on('pageerror', (e) => errors.push(e.message));
    await view.route('**/*', (r) =>
      new URL(r.request().url()).origin === origin ? r.continue() : r.abort(),
    );
    await view.goto(origin);
    await view.getByLabel('Staff email').fill('example@example.invalid');
    await view.getByLabel('Password').fill('test');
    await view.getByRole('button', { name: 'Sign in' }).click();
    await view.getByTestId('task-access').filter({hasText:'Task editing on'}).waitFor();
    await view.locator('aside button:visible', { hasText: 'Focus' }).first().click();
    const done = view.getByRole('button', { name: 'Mark Done', exact: true });
    await done.click();
    await view.getByLabel('Completion summary for personal EOD').fill('Completed in browser');
    await view.getByRole('button', { name: 'Confirm Done & Log to EOD' }).click();
    await view.getByRole('button', { name: 'Approve focus' }).click();
    await view.getByText('Saved and verified against current records.').waitFor();
    await view.locator('aside button:visible', { hasText: 'Debrief' }).first().click();
    await view.getByText('Personal EOD · Example', { exact: false }).waitFor();
    await view.getByText('Completed in browser', { exact: false }).first().waitFor();
    await view.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    await view.getByRole('button', { name: 'Edit comment' }).last().click();
    await view.getByLabel(/Comment for/).fill('Check this again');
    await view.getByLabel('Closing notes').fill('Fictional closing note');
    await view.getByPlaceholder('What needs doing?').fill('Daily fictional check');
    await view.getByLabel('Repeat', { exact: true }).selectOption('daily');
    await view.getByRole('button', { name: 'Add to plan' }).click();
    await view.getByRole('button', { name: 'Copy EOD' }).click();
    const copied = await view.evaluate(() => navigator.clipboard.readText());
    assert.ok(
      copied.includes('Check this again') &&
        copied.includes('Fictional closing note') &&
        !copied.includes('Daily fictional check'),
    );
    await view.getByRole('button', { name: 'Copy for ChatGPT' }).click();
    assert.ok((await view.evaluate(() => navigator.clipboard.readText())).includes('Daily fictional check'));
    await view.getByRole('button', { name: 'Save debrief & plan' }).click();
    await view.getByText('Saved', { exact: true }).first().waitFor();
    const savedDraft = await debrief();
    assert.equal(savedDraft.content.plans[0].kind, 'daily');
    assert.ok(
      (await work('state')).activities.some((a) =>
        a.event_metadata.activity.summary.includes('Completed in browser'),
      ),
    );
    assert.ok(Object.values(savedDraft.content.comments).includes('Check this again'));
    view.once('dialog', (d) => d.accept());
    await view.getByRole('button', { name: 'Refresh records' }).last().click();
    await view.locator('aside button:visible', { hasText: 'Debrief' }).first().click();
    await view.getByText('Check this again', { exact: true }).waitFor();
    await view.getByText(/Daily fictional check/).first().waitFor();
    assert.equal(await view.evaluate(() => localStorage.length + sessionStorage.length), 0);
    assert.match(await view.locator('aside:visible').innerText(), /Task editing on/);
    await view.locator('aside button:visible', {hasText:'Listings & Leads'}).click();
    await view.getByLabel('Property for records').selectOption(propertyId);
    for(const label of ['listing · test11','lead · test12','application · test13']) {
      await view.locator('article strong').filter({hasText:label}).first().waitFor();
    }
    assert.equal(await view.locator('article strong').filter({hasText:'maintenance · test14'}).count(),0);
    await view.getByRole('button', {name: 'Board settings'}).click();
    await view.getByText('Private reviews', { exact: false }).click();
    await view.getByLabel('Property for private review').selectOption(propertyId);
    await view.getByRole('button', { name: 'Review Brain context' }).click();
    await view.locator('pre').filter({ hasText: links.leaseId }).first().waitFor();
    assert.deepEqual(errors, []);
    console.log(
      '[workday] Browser 1920 · reviewed completion, personal EOD and allowlisted Brain context passed',
    );
  } finally {
    await auditBrowser.close();
    await after();
  }
  await importTest({ q, work, prepare, approve, day, session });
  await archive(await prepare('restore'));
  assert.equal(await count(), start.body.board.length + 4);
  assert.deepEqual(
    (await original()).filter(
      (t) => !uiIds.includes(t.row.id) && t.row.id !== saved.id && t.row.id !== created.id,
    ),
    before,
  );
  assert.equal((await work('state')).tasks, false);
  await install('90_contain');
  await assert.rejects(work('state'), { code: '42501' });
  assert.ok((await q('select count(*) n from ops_managed.tickets where receipt is not null'))[0].n > 0);
  console.log('[workday] Recovery restores only opening rows, preserving post-cutoff work');
} finally {
  await db.end();
}
