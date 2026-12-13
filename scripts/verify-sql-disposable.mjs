import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PG_URL = process.env.DISPOSABLE_PG_URL || '';
const SQL_DIR = path.resolve(process.cwd(), 'docs/sql/phase1c-candidate');

function assertDisposableTarget(urlString) {
  if (!urlString) {
    throw new Error(
      'DISPOSABLE_PG_URL is required (e.g. postgresql://postgres:postgres@127.0.0.1:5432/oaktown_disposable_ci). Refusing to run.',
    );
  }
  const lower = urlString.toLowerCase();
  if (
    lower.includes('supabase.co') ||
    lower.includes('plfzlbuoqqxfckslfrev') ||
    lower.includes('wjdzaexhhjsjtdgxivyw')
  ) {
    throw new Error('SECURITY BLOCK: Refusing to run disposable SQL harness against any Supabase host!');
  }
  const parsed = new URL(urlString);
  if (parsed.protocol !== 'postgres:' && parsed.protocol !== 'postgresql:') {
    throw new Error(`Invalid protocol "${parsed.protocol}" for DISPOSABLE_PG_URL.`);
  }
  if (!['127.0.0.1', 'localhost'].includes(parsed.hostname)) {
    throw new Error(`Refusing non-local host "${parsed.hostname}" for disposable SQL harness.`);
  }
  if (parsed.pathname !== '/oaktown_disposable_ci') {
    throw new Error(
      `Refusing database "${parsed.pathname}" — disposable harness requires "/oaktown_disposable_ci".`,
    );
  }
}

function runPsqlFile(fileName, { expectFailureCode } = {}) {
  const fullPath = path.join(SQL_DIR, fileName);
  assert.ok(fs.existsSync(fullPath), `Missing SQL file: ${fileName}`);
  try {
    const out = execFileSync(
      'psql',
      [PG_URL, '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-f', fullPath],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    if (expectFailureCode) {
      throw new Error(`Expected ${fileName} to fail with ${expectFailureCode}, but it succeeded.`);
    }
    return out.trim();
  } catch (err) {
    if (expectFailureCode) {
      const stderr = String(err.stderr || err.message || '');
      if (stderr.includes(expectFailureCode) || err.status !== 0) {
        return stderr;
      }
      throw new Error(`Expected failure (${expectFailureCode}) for ${fileName}, got: ${stderr}`);
    }
    throw new Error(`psql file ${fileName} failed:\n${err.stderr || err.message}`);
  }
}

function runSql(sql, { role = null, claims = null } = {}) {
  const prefixLines = [];
  if (claims) {
    const claimsJson = JSON.stringify(claims).replace(/'/g, "''");
    prefixLines.push(`select set_config('request.jwt.claims', '${claimsJson}', true);`);
  }
  if (role) {
    prefixLines.push(`set local role ${role};`);
  }
  const fullSql = `begin;\n${prefixLines.join('\n')}\n${sql}\ncommit;`;
  const out = execFileSync(
    'psql',
    [PG_URL, '-v', 'ON_ERROR_STOP=1', '-X', '-t', '-A', '-q', '-c', fullSql],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  return out.trim();
}

function expectSqlError(sql, expectedCode, { role = null, claims = null, label = '' } = {}) {
  const prefixLines = [];
  if (claims) {
    const claimsJson = JSON.stringify(claims).replace(/'/g, "''");
    prefixLines.push(`select set_config('request.jwt.claims', '${claimsJson}', true);`);
  }
  if (role) {
    prefixLines.push(`set local role ${role};`);
  }
  // Wrap in DO block to capture exact SQLSTATE reliably across psql output formats
  const wrapped = `
begin;
${prefixLines.join('\n')}
do $test$
declare
  got_state text;
  got_msg text;
begin
  begin
    ${sql}
    raise exception 'TEST_EXPECTED_ERROR_BUT_SUCCEEDED';
  exception when others then
    get stacked diagnostics got_state = returned_sqlstate, got_msg = message_text;
    if got_msg = 'TEST_EXPECTED_ERROR_BUT_SUCCEEDED' then
      raise exception 'Expected SQLSTATE %, but statement succeeded (%)', '${expectedCode}', '${label.replace(/'/g, "''")}';
    end if;
    if got_state is distinct from '${expectedCode}' then
      raise exception 'Expected SQLSTATE % for %, got % (%)', '${expectedCode}', '${label.replace(/'/g, "''")}', got_state, got_msg;
    end if;
  end;
end;
$test$;
rollback;
`;
  execFileSync(
    'psql',
    [PG_URL, '-v', 'ON_ERROR_STOP=1', '-X', '-q', '-c', wrapped],
    { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
}

const VIEWER1 = {
  sub: '10000000-0000-4000-8000-000000000001',
  role: 'authenticated',
  is_anonymous: 'false',
  session_id: '20000000-0000-4000-8000-000000000001',
};
const VIEWER2 = {
  sub: '10000000-0000-4000-8000-000000000002',
  role: 'authenticated',
  is_anonymous: 'false',
  session_id: '20000000-0000-4000-8000-000000000002',
};
const EDITOR = {
  sub: '10000000-0000-4000-8000-000000000003',
  role: 'authenticated',
  is_anonymous: 'false',
  session_id: '20000000-0000-4000-8000-000000000003',
};
const EDITOR_OTHER_SESSION = {
  sub: '10000000-0000-4000-8000-000000000003',
  role: 'authenticated',
  is_anonymous: 'false',
  session_id: '20000000-0000-4000-8000-000000000005',
};
const INACTIVE = {
  sub: '10000000-0000-4000-8000-000000000004',
  role: 'authenticated',
  is_anonymous: 'false',
  session_id: '20000000-0000-4000-8000-000000000004',
};

const PROP1 = '30000000-0000-4000-8000-000000000001';
const PROP2 = '30000000-0000-4000-8000-000000000002';
const UNIT1 = '40000000-0000-4000-8000-000000000001';
const UNIT2 = '40000000-0000-4000-8000-000000000002';
const LEASE1 = '60000000-0000-4000-8000-000000000001';
const RENEWAL1 = '70000000-0000-4000-8000-000000000001';
const TASK1 = '80000000-0000-4000-8000-000000000001';

function main() {
  assertDisposableTarget(PG_URL);

  // 0. Verify disposable PostgreSQL 16+ identity
  const identity = runSql(
    "select current_database() || '|' || current_setting('server_version_num');",
  );
  const [dbName, verStr] = identity.split('|');
  assert.equal(dbName, 'oaktown_disposable_ci', `Expected oaktown_disposable_ci, got ${dbName}`);
  assert.ok(Number(verStr) >= 160000, `Expected PostgreSQL 16+, got server_version_num=${verStr}`);
  console.log(`[1/9] Verified disposable PostgreSQL ${verStr} (${dbName}).`);

  // 1. Apply synthetic read-only baseline
  runPsqlFile('99_disposable_ci_baseline_readonly_foundation.sql');
  const baselineHead = JSON.parse(
    runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
      role: 'authenticated',
      claims: VIEWER1,
    }),
  );
  assert.equal(baselineHead.schema_version, 'oaktown.daily-plan-head.v1');
  assert.equal(baselineHead.approval_id, null);
  console.log('[2/9] Applied synthetic read-only foundation baseline & verified Viewer head stub.');

  // 2. Apply Phase 1C candidate migration
  runPsqlFile('01_staging_phase1c_reviewed_execution_candidate.sql');
  console.log('[3/9] Applied 01_staging_phase1c_reviewed_execution_candidate.sql cleanly.');

  // 3. Test pre-write rollback while empty -> verify restored stub -> re-apply candidate
  runPsqlFile('02_rollback_pre_writes_restore_stub.sql');
  const stubAfterRollback = JSON.parse(
    runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
      role: 'authenticated',
      claims: VIEWER2,
    }),
  );
  assert.equal(stubAfterRollback.schema_version, 'oaktown.daily-plan-head.v1');
  expectSqlError(`perform public.ops_morning_plan('prepare', '{}'::jsonb);`, '42501', {
    role: 'authenticated',
    claims: EDITOR,
    label: 'restored stub blocks prepare',
  });
  runPsqlFile('01_staging_phase1c_reviewed_execution_candidate.sql');
  console.log('[4/9] Verified pre-write rollback restores prior read-only stub & re-applied candidate cleanly.');

  // 4. Role matrix & direct table bypass / forgery refusal tests
  expectSqlError(`perform * from public.ops_tasks;`, '42501', { role: 'anon', label: 'anon select ops_tasks' });
  expectSqlError(`perform public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, '42501', {
    role: 'anon',
    label: 'anon ops_morning_plan',
  });
  expectSqlError(`perform public.ops_task_intake('new', null, '{}'::jsonb);`, '42501', {
    role: 'anon',
    label: 'anon ops_task_intake',
  });

  // Inactive staff sees 0 rows & refused on all RPCs
  const inactiveCount = runSql(`select count(*) from public.ops_tasks;`, {
    role: 'authenticated',
    claims: INACTIVE,
  });
  assert.equal(inactiveCount, '0', 'Inactive staff must see 0 rows in ops_tasks');
  expectSqlError(`perform public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, '42501', {
    role: 'authenticated',
    claims: INACTIVE,
    label: 'inactive ops_morning_plan head',
  });
  expectSqlError(`perform public.ops_task_intake('new', null, '{}'::jsonb);`, '42501', {
    role: 'authenticated',
    claims: INACTIVE,
    label: 'inactive ops_task_intake',
  });

  // Both Viewers can read tables + head, and are refused (42501) on ALL write RPCs
  for (const [idx, viewer] of [VIEWER1, VIEWER2].entries()) {
    const vCount = runSql(`select count(*) from public.ops_tasks;`, {
      role: 'authenticated',
      claims: viewer,
    });
    assert.equal(vCount, '1', `Viewer ${idx + 1} must read existing ops_tasks`);
    const vHead = JSON.parse(
      runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
        role: 'authenticated',
        claims: viewer,
      }),
    );
    assert.equal(vHead.schema_version, 'oaktown.daily-plan-head.v1');
    expectSqlError(`perform public.ops_task_intake('new', null, '{}'::jsonb);`, '42501', {
      role: 'authenticated',
      claims: viewer,
      label: `viewer${idx + 1} ops_task_intake`,
    });
    expectSqlError(
      `perform public.ops_task_set_archived('${TASK1}', '2026-12-12T18:00:00.123456Z'::timestamptz, true);`,
      '42501',
      { role: 'authenticated', claims: viewer, label: `viewer${idx + 1} ops_task_set_archived` },
    );
    expectSqlError(
      `perform public.ops_task_update_v1('${TASK1}', '2026-12-12T18:00:00.123456Z'::timestamptz, '{}'::jsonb);`,
      '42501',
      { role: 'authenticated', claims: viewer, label: `viewer${idx + 1} ops_task_update_v1` },
    );
    expectSqlError(`perform public.ops_morning_plan('prepare', '{}'::jsonb);`, '42501', {
      role: 'authenticated',
      claims: viewer,
      label: `viewer${idx + 1} ops_morning_plan prepare`,
    });
  }

  // Active Editor direct table bypass & forgery MUST fail with 42501!
  expectSqlError(
    `insert into public.ops_tasks (task_title) values ('Direct bypass attempt');`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'editor direct insert ops_tasks' },
  );
  expectSqlError(
    `update public.ops_tasks set task_title = 'Bypassed' where id = '${TASK1}';`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'editor direct update ops_tasks' },
  );
  expectSqlError(
    `insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary) values ('task', '${TASK1}', 'task_work_recorded', '${VIEWER1.sub}', 'Forged event');`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'editor direct insert ops_events' },
  );
  expectSqlError(
    `perform * from ops_intake_private.receipts;`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'editor direct read ops_intake_private' },
  );
  expectSqlError(
    `perform * from ops_plan_private.plan_requests;`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'editor direct read ops_plan_private' },
  );

  // Defense-in-depth trigger check (even as table owner): forged morning_plan_approved_v1 blocked by ops_plan_approval_guard
  expectSqlError(
    `insert into public.ops_events (entity_type, entity_id, event_type, actor_id, summary) values ('morning_plan', gen_random_uuid(), 'morning_plan_approved_v1', '${EDITOR.sub}', 'Forged SOD');`,
    '42501',
    { claims: EDITOR, label: 'ops_plan_approval_guard blocks forged SOD event' },
  );
  console.log('[5/9] Verified role matrix (anon/inactive/2 Viewers/Editor) & direct table bypass/forgery denials (42501).');

  // 5. ops_task_update_v1 full V1 parity tests
  const initialVer = runSql(`select updated_at from public.ops_tasks where id = '${TASK1}';`);
  const keepDuePayload = JSON.stringify({
    property_id: PROP1,
    unit_id: UNIT1,
    lease_id: LEASE1,
    renewal_case_id: RENEWAL1,
    task_title: 'Fictional Maple Court Unit 2B deposit verified',
    status: 'in_progress',
    priority: 'urgent',
    assigned_label: 'Huzy',
    due_date: '2026-12-15', // UNCHANGED Eastern date -> due_at MUST be preserved!
    follow_up_date: '2026-12-16',
    next_action: 'Prepare clean ledger confirmation',
    notes: 'Updated with unchanged due date',
  }).replace(/'/g, "''");

  const update1 = JSON.parse(
    runSql(
      `select public.ops_task_update_v1('${TASK1}', '${initialVer}'::timestamptz, '${keepDuePayload}'::jsonb);`,
      { role: 'authenticated', claims: EDITOR },
    ),
  );
  assert.deepEqual(
    Object.keys(update1).sort(),
    ['lease_id', 'property_id', 'renewal_case_id', 'status', 'task_id', 'unit_id', 'updated_at'],
    'ops_task_update_v1 must return exact 7 V1 keys',
  );
  const rowAfter1 = JSON.parse(
    runSql(
      `select jsonb_build_object('due_at', due_at, 'tenancy_id', tenancy_id, 'assigned_user_id', assigned_user_id, 'workflow_key', workflow_key) from public.ops_tasks where id = '${TASK1}';`,
    ),
  );
  assert.ok(rowAfter1.due_at !== null, 'Unchanged Eastern due_date must preserve existing due_at timestamp');
  assert.equal(rowAfter1.tenancy_id, '50000000-0000-4000-8000-000000000001', 'Unchanged unit/lease must preserve tenancy_id');
  assert.equal(rowAfter1.assigned_user_id, EDITOR.sub, 'Unchanged assigned_label must preserve assigned_user_id');

  // Stale microsecond version must fail with 40001
  expectSqlError(
    `perform public.ops_task_update_v1('${TASK1}', '${initialVer}'::timestamptz, '${keepDuePayload}'::jsonb);`,
    '40001',
    { role: 'authenticated', claims: EDITOR, label: 'stale version ops_task_update_v1' },
  );

  // Invalid unit/property mismatch must fail with 22023
  const badRelPayload = JSON.stringify({
    property_id: PROP1,
    unit_id: UNIT2, // belongs to PROP2!
    lease_id: null,
    renewal_case_id: null,
    task_title: 'Mismatched unit test',
    status: 'in_progress',
    priority: 'high',
    assigned_label: 'Huzy',
    due_date: null,
    follow_up_date: null,
    next_action: null,
    notes: null,
  }).replace(/'/g, "''");
  expectSqlError(
    `perform public.ops_task_update_v1('${TASK1}', '${update1.updated_at}'::timestamptz, '${badRelPayload}'::jsonb);`,
    '22023',
    { role: 'authenticated', claims: EDITOR, label: 'mismatched unit/property' },
  );

  // Changed due_date, changed assigned_label, and cleared lease_id must clear due_at, assigned_user_id, and tenancy_id
  const changeDuePayload = JSON.stringify({
    property_id: PROP1,
    unit_id: UNIT1,
    lease_id: null, // changed from LEASE1 -> must clear tenancy_id!
    renewal_case_id: null,
    task_title: 'Fictional Maple Court Unit 2B rescheduled',
    status: 'in_progress',
    priority: 'high',
    assigned_label: 'Leslie', // changed from Huzy -> must clear assigned_user_id!
    due_date: '2026-12-20', // changed from 2026-12-15 -> must clear stale due_at!
    follow_up_date: null, // explicit clear
    next_action: null, // explicit clear
    notes: null, // explicit clear
  }).replace(/'/g, "''");

  const update2 = JSON.parse(
    runSql(
      `select public.ops_task_update_v1('${TASK1}', '${update1.updated_at}'::timestamptz, '${changeDuePayload}'::jsonb);`,
      { role: 'authenticated', claims: EDITOR },
    ),
  );
  const rowAfter2 = JSON.parse(
    runSql(
      `select jsonb_build_object('due_at', due_at, 'tenancy_id', tenancy_id, 'assigned_user_id', assigned_user_id, 'workflow_key', workflow_key, 'intake_details', intake_details) from public.ops_tasks where id = '${TASK1}';`,
    ),
  );
  assert.equal(rowAfter2.due_at, null, 'Changed due_date must clear stale due_at to null');
  assert.equal(rowAfter2.intake_details.due.date, '2026-12-20', 'Changed due_date must update intake_details.due.date');
  assert.equal(rowAfter2.intake_details.follow_up, undefined, 'Explicit null follow_up_date must remove intake_details.follow_up');
  assert.equal(rowAfter2.intake_details.next_action, undefined, 'Explicit null next_action must remove intake_details.next_action');
  assert.equal(rowAfter2.tenancy_id, null, 'Changing lease_id must clear stale tenancy_id');
  assert.equal(rowAfter2.assigned_user_id, null, 'Changing assigned_label must clear stale assigned_user_id');
  assert.equal(rowAfter2.workflow_key, 'properties', 'Clearing lease/renewal on property task transitions renewal -> properties');
  console.log('[6/9] Verified ops_task_update_v1 parity (7-key return, unchanged vs changed due_at, tenancy/assignee clears, relational validation, 40001).');

  // 6. Archive / Restore preserving status + archived edit denial
  const archivedRes = JSON.parse(
    runSql(
      `select public.ops_task_set_archived('${TASK1}', '${update2.updated_at}'::timestamptz, true);`,
      { role: 'authenticated', claims: EDITOR },
    ),
  );
  assert.deepEqual(Object.keys(archivedRes).sort(), ['archived_at', 'task_id', 'updated_at']);
  assert.ok(archivedRes.archived_at !== null);
  assert.equal(
    runSql(`select status from public.ops_tasks where id = '${TASK1}';`),
    'in_progress',
    'Archive must preserve saved status',
  );
  expectSqlError(
    `perform public.ops_task_update_v1('${TASK1}', '${archivedRes.updated_at}'::timestamptz, '${changeDuePayload}'::jsonb);`,
    '22023',
    { role: 'authenticated', claims: EDITOR, label: 'archived task edit rejected' },
  );
  expectSqlError(
    `perform public.ops_task_set_archived('${TASK1}', '${update2.updated_at}'::timestamptz, false);`,
    '40001',
    { role: 'authenticated', claims: EDITOR, label: 'stale version restore rejected' },
  );
  const restoredRes = JSON.parse(
    runSql(
      `select public.ops_task_set_archived('${TASK1}', '${archivedRes.updated_at}'::timestamptz, false);`,
      { role: 'authenticated', claims: EDITOR },
    ),
  );
  assert.equal(restoredRes.archived_at, null);
  assert.equal(
    runSql(`select status from public.ops_tasks where id = '${TASK1}';`),
    'in_progress',
    'Restore must preserve saved status',
  );
  console.log('[7/9] Verified ops_task_set_archived (status preserved, archived edit denied, 40001 stale version, restore).');

  // 7. ops_task_intake: new, create, replay idempotency, mutated batch rejection, work activity completed_by
  const sessionObj = JSON.parse(
    runSql(`select public.ops_task_intake('new', null, '{}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  const sessionId = sessionObj.session_id;
  assert.ok(sessionId, 'ops_task_intake(new) must return session_id');

  const createIntakePayload = {
    reviewed: true,
    resolutions: { P_ci_create_1: { property_id: null, unit_id: null } },
    expected_versions: {},
    accept_clears: [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: sessionId,
      batch_ref: 'ci_create_1',
      work_date: '2026-12-12',
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: 'S_ci_create_1',
          kind: 'text',
          label: 'Fictional CI staff note',
          occurred_at: null,
          evidence_excerpt: 'Verify fictional common hallway LED fixture',
        },
      ],
      proposals: [
        {
          proposal_ref: 'P_ci_create_1',
          operation: 'create',
          task_id: null,
          expected_updated_at: null,
          match_reason: 'Fictional CI reviewed intake creation',
          context: { workflow_key: 'general' },
          changes: {
            task_title: 'Verify fictional hallway LED fixture',
            status: 'pending',
            priority: 'high',
            next_action: 'Check fixture switch on next walkthrough',
          },
          suggestions: {},
          source_refs: ['S_ci_create_1'],
          needs_clarification: false,
          proposed_clear_fields: [],
        },
      ],
      activities: [],
      questions: [],
    },
  };
  const createSqlJson = JSON.stringify(createIntakePayload).replace(/'/g, "''");
  const receipt1 = JSON.parse(
    runSql(`select public.ops_task_intake('save', '${sessionId}', '${createSqlJson}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.equal(receipt1.schema_version, 'oaktown.task-receipt.v1');
  assert.equal(receipt1.proposals[0].result, 'imported');
  const createdTaskId = receipt1.proposals[0].task_id;

  // Identical batch_ref replay returns identical receipt
  const receiptReplay = JSON.parse(
    runSql(`select public.ops_task_intake('save', '${sessionId}', '${createSqlJson}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.deepEqual(receiptReplay, receipt1, 'Identical batch_ref replay must return identical receipt');

  // Mutated payload with same batch_ref rejected (22023)
  const mutatedCreate = structuredClone(createIntakePayload);
  mutatedCreate.export.proposals[0].changes.task_title = 'Mutated title on reused batch_ref';
  expectSqlError(
    `perform public.ops_task_intake('save', '${sessionId}', '${JSON.stringify(mutatedCreate).replace(/'/g, "''")}'::jsonb);`,
    '22023',
    { role: 'authenticated', claims: EDITOR, label: 'mutated batch_ref replay rejected' },
  );

  // Record work activity with completed_by performer attribution (Huzy & Leslie)
  const workPayload = {
    reviewed: true,
    resolutions: {},
    expected_versions: {},
    accept_clears: [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: sessionId,
      batch_ref: 'ci_work_1',
      work_date: '2026-12-12',
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: 'S_ci_work_1',
          kind: 'text',
          label: 'Staff work log (Huzy)',
          occurred_at: null,
          evidence_excerpt: 'Checked fictional REI Hub ledger',
        },
      ],
      proposals: [],
      activities: [
        {
          activity_ref: 'A_ci_work_1',
          task_id: TASK1,
          proposal_ref: null,
          work_date: '2026-12-12',
          summary: 'Checked fictional REI Hub ledger balance',
          minutes: 15,
          duration_basis: 'reported',
          source_refs: ['S_ci_work_1'],
          completed_by: 'Huzy',
        },
      ],
      questions: [],
    },
  };
  const workReceipt = JSON.parse(
    runSql(`select public.ops_task_intake('save', '${sessionId}', '${JSON.stringify(workPayload).replace(/'/g, "''")}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.equal(workReceipt.activities[0].result, 'imported');
  const recordedPerformer = runSql(
    `select event_metadata -> 'activity' ->> 'completed_by' from public.ops_events where event_type = 'task_work_recorded' and entity_id = '${TASK1}' order by occurred_at desc limit 1;`,
  );
  assert.equal(recordedPerformer, 'Huzy');

  // Stale expected_versions on update rejected with 40001
  const staleUpdatePayload = {
    reviewed: true,
    resolutions: {},
    expected_versions: { [createdTaskId]: '2026-01-01T00:00:00.000000Z' },
    accept_clears: [],
    accept_suggestions: [],
    export: {
      schema_version: 'oaktown.task-intake.v1',
      session_id: sessionId,
      batch_ref: 'ci_stale_upd',
      work_date: '2026-12-12',
      timezone: 'America/New_York',
      snapshot_ref: null,
      sources: [
        {
          source_ref: 'S_ci_stale',
          kind: 'text',
          label: 'Stale test',
          occurred_at: null,
          evidence_excerpt: 'Stale version test',
        },
      ],
      proposals: [
        {
          proposal_ref: 'P_ci_stale',
          operation: 'update',
          task_id: createdTaskId,
          expected_updated_at: '2026-01-01T00:00:00.000000Z',
          match_reason: 'Stale test',
          context: {},
          changes: { priority: 'urgent' },
          suggestions: {},
          source_refs: ['S_ci_stale'],
          needs_clarification: false,
          proposed_clear_fields: [],
        },
      ],
      activities: [],
      questions: [],
    },
  };
  expectSqlError(
    `perform public.ops_task_intake('save', '${sessionId}', '${JSON.stringify(staleUpdatePayload).replace(/'/g, "''")}'::jsonb);`,
    '40001',
    { role: 'authenticated', claims: EDITOR, label: 'ops_task_intake stale version' },
  );
  console.log('[8/9] Verified ops_task_intake (create, replay idempotency, mutated batch refusal, completed_by performer, 40001 stale version).');

  // 8. Native staff-only ops_morning_plan: reject agent channels, prepare -> review -> approve -> head, negative tests
  for (const agentAction of ['submit', 'configure', 'capabilities', 'consent']) {
    expectSqlError(`perform public.ops_morning_plan('${agentAction}', '{}'::jsonb);`, '42501', {
      role: 'authenticated',
      claims: EDITOR,
      label: `agent action ${agentAction} rejected`,
    });
  }

  const latestTask1Ver = runSql(`select updated_at from public.ops_tasks where id = '${TASK1}';`);
  const planId = '90000000-0000-4000-8000-000000000001';
  const planDraft = {
    schema_version: 'oaktown.sod-draft.v1',
    planId,
    revision: 1,
    workDate: '2026-12-12',
    text: "Good morning!\nHope you're doing well!\n1. Fictional Maple Court Unit 2B rescheduled",
    rows: [
      {
        id: TASK1,
        type: 'task',
        code: 'OAK-CI-01',
        subject: 'Fictional Maple Court Unit 2B rescheduled',
        action: 'Verify deposit status',
        section: 'Immediate priorities',
        updatedAt: latestTask1Ver,
        sourceId: `task:${TASK1}`,
      },
    ],
    sources: {
      [`task:${TASK1}`]: {
        id: `task:${TASK1}`,
        label: 'OAK-CI-01',
        kind: 'saved_task',
        taskId: TASK1,
        version: latestTask1Ver,
        verification: 'Saved task record; source facts reviewed by staff',
      },
    },
    stale: [],
    greeting: 'normal',
    extras: '',
    constants: [],
  };

  const prepPayload = JSON.stringify({
    request_ref: 'ci_sod_01',
    expected_approval_id: null,
    plan: planDraft,
  }).replace(/'/g, "''");

  const submission = JSON.parse(
    runSql(`select public.ops_morning_plan('prepare', '${prepPayload}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.equal(submission.schema_version, 'oaktown.plan-submission.v1');
  assert.equal(submission.state, 'pending_staff_review');
  assert.equal(submission.content_hash.length, 64);

  const review = JSON.parse(
    runSql(
      `select public.ops_morning_plan('review', '{"proposal_id":"${submission.proposal_id}"}'::jsonb);`,
      { role: 'authenticated', claims: EDITOR },
    ),
  );
  assert.equal(review.schema_version, 'oaktown.plan-review.v1');
  assert.equal(review.confirmation, `APPROVE ${submission.proposal_id}`);
  assert.equal(review.content_hash, submission.content_hash);

  // Wrong confirmation rejected (42501)
  expectSqlError(
    `perform public.ops_morning_plan('approve', '${JSON.stringify({
      proposal_id: review.proposal_id,
      review_token: review.review_token,
      reviewed: true,
      confirmation: 'WRONG CONFIRMATION',
    })}'::jsonb);`,
    '42501',
    { role: 'authenticated', claims: EDITOR, label: 'SOD wrong confirmation' },
  );

  // Different session_id rejected (42501)
  expectSqlError(
    `perform public.ops_morning_plan('approve', '${JSON.stringify({
      proposal_id: review.proposal_id,
      review_token: review.review_token,
      reviewed: true,
      confirmation: review.confirmation,
    })}'::jsonb);`,
    '42501',
    { role: 'authenticated', claims: EDITOR_OTHER_SESSION, label: 'SOD wrong session binding' },
  );

  // Valid approve succeeds & writes verified head readable by Viewer
  const approvePayload = JSON.stringify({
    proposal_id: review.proposal_id,
    review_token: review.review_token,
    reviewed: true,
    confirmation: review.confirmation,
  });
  const approved = JSON.parse(
    runSql(`select public.ops_morning_plan('approve', '${approvePayload}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.equal(approved.replayed, false);
  assert.equal(approved.receipt.schema_version, 'oaktown.plan-approval-receipt.v1');
  assert.equal(approved.receipt.content_hash, review.content_hash);

  const viewerHeadAfter = JSON.parse(
    runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
      role: 'authenticated',
      claims: VIEWER1,
    }),
  );
  assert.equal(viewerHeadAfter.approval_id, approved.receipt.event_id);
  assert.equal(viewerHeadAfter.event.review_proof.content_hash, review.content_hash);

  // Competing-head prepare with stale expected_approval_id: null MUST fail with 40001
  const competingPayload = JSON.stringify({
    request_ref: 'ci_sod_competing',
    expected_approval_id: null,
    plan: { ...planDraft, planId: '90000000-0000-4000-8000-000000000002' },
  }).replace(/'/g, "''");
  expectSqlError(`perform public.ops_morning_plan('prepare', '${competingPayload}'::jsonb);`, '40001', {
    role: 'authenticated',
    claims: EDITOR,
    label: 'SOD competing head rejected',
  });

  // 9. Post-write rollback safety & non-destructive emergency revocation
  // Pre-write rollback MUST REFUSE now that receipts & events exist!
  runPsqlFile('02_rollback_pre_writes_restore_stub.sql', { expectFailureCode: '55000' });

  const countsBeforeRevoke = runSql(
    `select (select count(*) from public.ops_tasks) || '|' || (select count(*) from public.ops_events) || '|' || (select count(*) from ops_intake_private.receipts) || '|' || (select count(*) from ops_plan_private.plan_requests);`,
  );

  // Post-write emergency revocation succeeds, blocks writes, preserves ALL history & read-only head
  runPsqlFile('03_revoke_post_writes_preserve_history.sql');

  expectSqlError(`perform public.ops_task_intake('new', null, '{}'::jsonb);`, '42501', {
    role: 'authenticated',
    claims: EDITOR,
    label: 'revoked ops_task_intake denied',
  });
  expectSqlError(`perform public.ops_morning_plan('prepare', '{}'::jsonb);`, '42501', {
    role: 'authenticated',
    claims: EDITOR,
    label: 'revoked ops_morning_plan prepare denied',
  });

  const headAfterRevoke = JSON.parse(
    runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
      role: 'authenticated',
      claims: VIEWER2,
    }),
  );
  assert.equal(headAfterRevoke.approval_id, approved.receipt.event_id, 'Read-only head must remain intact after revocation');

  const countsAfterRevoke = runSql(
    `select (select count(*) from public.ops_tasks) || '|' || (select count(*) from public.ops_events) || '|' || (select count(*) from ops_intake_private.receipts) || '|' || (select count(*) from ops_plan_private.plan_requests);`,
  );
  assert.equal(countsAfterRevoke, countsBeforeRevoke, 'Post-write revocation must preserve 100% of tasks, events, and receipts');
  console.log('[9/9] Verified native SOD workflow, post-write rollback guard (55000), and non-destructive revocation preserving 100% history.');
  console.log('ALL DISPOSABLE POSTGRESQL 16+ PHASE 1C SQL VERIFICATION CHECKS PASSED.');
}

main();
