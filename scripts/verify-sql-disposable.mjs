import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const PG_URL = process.env.DISPOSABLE_PG_URL || '';
const SQL_DIR = path.resolve(process.cwd(), 'docs/sql/phase1c-candidate');

function assertDisposableTarget(urlString) {
  // Validate the raw libpq URI, before URL normalization. Never pass through
  // query parameters, multi-host lists, encoded delimiters or ambient PGHOSTADDR.
  if (!/^postgres(?:ql)?:\/\/postgres(?::[a-zA-Z0-9_.-]+)?@(?:127\.0\.0\.1|localhost)(?::[1-9]\d{0,4})?\/oaktown_disposable_ci$/.test(urlString)) {
    throw new Error('Refusing connection outside the local disposable database contract.');
  }
  const parsed = new URL(urlString);
  if (parsed.pathname !== '/oaktown_disposable_ci') throw new Error('Wrong disposable database');
  parsed.hostname = '127.0.0.1';
  return parsed.href;
}

const localUrl = assertDisposableTarget(PG_URL);
const psqlOptions = {
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe'],
  env: { PATH: process.env.PATH, LC_ALL: 'C', PGCONNECT_TIMEOUT: '5' },
};
const psqlArgs = [localUrl, '-X', '-w', '-q', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=verbose'];

function runPsqlFile(fileName, { expectFailureCode } = {}) {
  const fullPath = path.join(SQL_DIR, fileName);
  assert.ok(fs.existsSync(fullPath), `Missing SQL file: ${fileName}`);
  const result = spawnSync('psql', [...psqlArgs, '-f', fullPath], psqlOptions);
  if (result.error) throw result.error;
  if (expectFailureCode) {
    // Exit 3 specifically means a script failed with ON_ERROR_STOP.
    const state = result.stderr.match(/^psql:.*?:\d+: ERROR:  ([A-Z0-9]{5}):/m)?.[1];
    assert.equal(result.status, 3, `Expected a SQL script failure in ${fileName}: ${result.stderr}`);
    assert.equal(state, expectFailureCode, `Wrong SQLSTATE in ${fileName}: ${result.stderr}`);
    return;
  }
  assert.equal(result.status, 0, `psql file ${fileName} failed:\n${result.stderr}`);
  return result.stdout.trim();
}

function sessionSetup(role, claims) {
  assert.ok([null, 'anon', 'authenticated'].includes(role));
  const statements = [];
  if (role) statements.push(`set local role ${role};`);
  if (claims) statements.push(`set local request.jwt.claims = '${JSON.stringify(claims).replaceAll("'", "''")}';`);
  return statements.join('\n');
}

function runSql(sql, { role = null, claims = null } = {}) {
  const fullSql = `begin;\n${sessionSetup(role, claims)}\n${sql};\ncommit;`;
  const out = execFileSync(
    'psql',
    [...psqlArgs, '-t', '-A', '-c', fullSql],
    psqlOptions,
  );
  return out.trim();
}

function expectSqlError(sql, expectedCode, { role = null, claims = null, label = '' } = {}) {
  // Wrap in DO block to capture exact SQLSTATE reliably across psql output formats
  const wrapped = `
begin;
${sessionSetup(role, claims)}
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
    [...psqlArgs, '-c', wrapped],
    psqlOptions,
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

const editorSession = { role: 'authenticated', claims: EDITOR };

// Compare complete ordered row images, including evidence, versions and journal entries.
function snapshot(includePrivate = false) {
  const relations = ['public.ops_tasks', 'public.ops_events'];
  if (includePrivate) relations.push('ops_intake_private.sessions', 'ops_intake_private.items',
    'ops_intake_private.receipts', 'ops_plan_private.plan_requests');
  return relations.map(table => runSql(`select jsonb_agg(to_jsonb(r) order by to_jsonb(r)) from ${table} r;`));
}

function foundationAccess() {
  return runSql(`select c.relname, c.relrowsecurity, c.relacl, p.policyname, p.cmd, p.roles, p.qual
    from pg_class c join pg_policies p on p.tablename=c.relname and p.schemaname='public'
    where c.relnamespace='public'::regnamespace order by c.relname,p.policyname;`);
}

function verifyRpcBoundary() {
  const functions = JSON.parse(runSql(`select jsonb_agg(p.proname order by p.proname)
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','ops_task_private','ops_plan_private','ops_intake_private')
      and has_function_privilege('authenticated',p.oid,'EXECUTE');`));
  assert.deepEqual(functions, ['morning_plan','ops_morning_plan','ops_task_intake','ops_task_set_archived',
    'ops_task_update_v1','run','set_archived','update_v1']);
  assert.equal(runSql(`select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname in ('public','ops_task_private','ops_plan_private','ops_intake_private') and
    (p.proowner <> 'postgres'::regrole or p.proconfig is distinct from array['search_path=""']
     or has_function_privilege('anon',p.oid,'EXECUTE')
     or (n.nspname='public' and p.prosecdef)
     or (n.nspname<>'public' and (has_schema_privilege('authenticated',n.oid,'USAGE')
       or has_schema_privilege('anon',n.oid,'USAGE')
       or (has_function_privilege('authenticated',p.oid,'EXECUTE') and not p.prosecdef))));`), '0');
  for (const table of ['ops_tasks','ops_events']) {
    for (const command of ['insert','update','delete','truncate']) {
      assert.equal(runSql(`select has_table_privilege('authenticated','public.${table}','${command}');`), 'f');
    }
  }
  expectSqlError("perform ops_intake_private.run('new', null, '{}'::jsonb);", '42501', editorSession);
  expectSqlError("perform ops_plan_private.morning_plan('head','{}'::jsonb);", '42501', editorSession);
  expectSqlError("perform ops_task_private.set_archived(null,null,true);", '42501', editorSession);
}

async function main() {
  for (const bad of ['?host=example.invalid', '?hostaddr=1.2.3.4', '?service=test', '#fragment']) {
    assert.throws(() => assertDisposableTarget(PG_URL + bad), /Refusing/);
  }
  for (const host of ['remote.invalid','plfzlbuoqqxfckslfrev.supabase.co','wjdzaexhhjsjtdgxivyw.supabase.co','localhost,example.org','127.0.0.1%2Cremote']) {
    assert.throws(() => assertDisposableTarget(`postgresql://postgres@${host}/oaktown_disposable_ci`), /Refusing/);
  }
  assert.throws(() => JSON.parse(runSql("select '{}'::jsonb union all select '{}'::jsonb;")), SyntaxError);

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
  const baseline = snapshot();
  assert.deepEqual(baseline.map(rows => JSON.parse(rows).length), [4,4]);
  const access = foundationAccess();
  const stub = "select pg_get_functiondef('public.ops_morning_plan(text,jsonb)'::regprocedure), proacl from pg_proc where oid='public.ops_morning_plan(text,jsonb)'::regprocedure;";
  const baselineStub = runSql(stub);
  assert.equal(runSql("select string_agg(relname,',' order by relname) from pg_class where relnamespace='public'::regnamespace and relkind='r';"),
    'ops_events,ops_tasks,properties,renewal_cases,staff_memberships,units');
  const baselineHead = JSON.parse(
    runSql(`select public.ops_morning_plan('head', '{"work_date":"2026-12-12"}'::jsonb);`, {
      role: 'authenticated',
      claims: VIEWER1,
    }),
  );
  assert.equal(baselineHead.schema_version, 'oaktown.daily-plan-head.v1');
  assert.equal(baselineHead.approval_id, null);
  console.log('[2/9] Applied synthetic read-only foundation baseline & verified Viewer head stub.');

  // Simulate a column-level ACL regression in the local fixture only.
  runSql('grant update(task_title) on public.ops_tasks to authenticated;');
  runPsqlFile('01_staging_phase1c_reviewed_execution_candidate.sql', { expectFailureCode: '42501' });
  runSql('revoke update(task_title) on public.ops_tasks from authenticated;');

  // 2. Apply Phase 1C candidate migration
  runPsqlFile('01_staging_phase1c_reviewed_execution_candidate.sql');
  assert.deepEqual(snapshot(), baseline);
  assert.equal(foundationAccess(), access);
  verifyRpcBoundary();
  console.log('[3/9] Applied 01_staging_phase1c_reviewed_execution_candidate.sql cleanly.');
  // Prove the exact connector packet independently of the individual unit tests below.
  // Roll the entire rehearsal back to the Phase 1C checkpoint before continuing.
  const packet = name => fs.readFileSync(path.resolve(SQL_DIR, '../phase5/'+name+'.sql'), 'utf8');
  const install = packet('01_required'), revoke = packet('02_revoke'), inspect = packet('00_catalog');
  const prepare = `create schema supabase_migrations;
    create table supabase_migrations.schema_migrations(version text primary key,name text);
    insert into supabase_migrations.schema_migrations values
      ('20261207193908','v2_staging_readonly_foundation'),('20261213055130','phase1c_reviewed_execution_staging');
    delete from public.staff_memberships where role<>'viewer';`;
  for (const [setup,code] of [
    ["update public.staff_memberships set is_active=false;",'55000'],
    ["create unique index ops_task_code_unique on public.ops_tasks(id);",'42P07'],
    ["grant update(task_title) on public.ops_tasks to authenticated;",'P0001'],
    [install,'55000'],
  ]) {
    const result=spawnSync('psql',[...psqlArgs,'-c','begin;'+prepare+setup+install+'rollback;'],psqlOptions);
    assert.equal(result.status,1,result.stderr);
    assert.ok(result.stderr.includes('ERROR:  '+code+':'),result.stderr.slice(0,550));
    assert.equal(runSql("select to_regnamespace('ops_directory') is null"),'t');
  }
  const checks = runSql(prepare + inspect + install + inspect +
    `set local role authenticated; set local request.jwt.claims='${JSON.stringify(VIEWER1)}';
     select jsonb_array_length(public.ops_directory_snapshot()->'properties');
     select public.ops_lease_references();
     select public.ops_bill_reminders()->'rules';
     select public.ops_renewal_history(null,null);
     reset role;
     insert into public.staff_memberships(user_id,role,is_active) values ('${EDITOR.sub}','editor',true);
     set local role authenticated; set local request.jwt.claims='${JSON.stringify(EDITOR)}';
     select public.ops_tool_review('property','${PROP1}',
       '{"p_id":null,"p_expected_updated_at":null,"p_data":{"street_address":"201 Fictional Road","city":"Example","postal_code":"40001","state":"KY"}}',true)->>'operation';
     reset role;` + revoke +
    `select count(*) from ops_directory.tool_receipts;
     select count(*) from public.ops_events;
     select has_function_privilege('authenticated','public.ops_tool_review(text,uuid,jsonb,boolean)','execute');
     select has_function_privilege('authenticated','public.ops_task_intake(text,uuid,jsonb)','execute');
     rollback; begin;`);
  const [beforeJson, afterJson, ...remaining] = checks.split('\n');
  const beforeCatalog=JSON.parse(beforeJson), afterCatalog=JSON.parse(afterJson);
  assert.deepEqual(afterCatalog.row_checks,beforeCatalog.row_checks);
  assert.equal(Object.keys(afterCatalog.tables).length,Object.keys(beforeCatalog.tables).length+16);
  assert.equal(Object.keys(afterCatalog.routines).length,Object.keys(beforeCatalog.routines).length+12);
  assert.deepEqual(remaining,['2','[]','[]','[]','property','1','5','f','t']);
  assert.deepEqual(snapshot(),baseline);
  console.log('[5B] Atomic packet, role and ACL drift, mid-install failure, replay refusal, readbacks, retained receipt and revocation passed.');

  // 3. Test pre-write rollback while empty -> verify restored stub -> re-apply candidate
  // The real rollback succeeds here. A negative test expecting an error must itself fail.
  const rollbackFile = '02_rollback_pre_writes_restore_stub.sql';
  assert.throws(() => runPsqlFile(rollbackFile, { expectFailureCode: '55000' }), /Expected a SQL script failure/);
  assert.equal(runSql(stub), baselineStub);
  assert.deepEqual(snapshot(), baseline);
  assert.equal(foundationAccess(), access);
  assert.equal(runSql("select count(*) from pg_trigger where tgrelid in ('public.ops_tasks'::regclass,'public.ops_events'::regclass) and not tgisinternal;"), '0');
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

  assert.deepEqual(snapshot(), baseline);
  assert.equal(foundationAccess(), access);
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
    assert.equal(vCount, '4', `Viewer ${idx + 1} must read existing ops_tasks`);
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
  // A real role change in this disposable database exercises the admin path.
  runSql(`update public.staff_memberships set role='admin' where user_id='${EDITOR.sub}';`);
  assert.ok(JSON.parse(runSql("select public.ops_task_intake('new');", editorSession)).session_id);
  runSql(`update public.staff_memberships set role='editor' where user_id='${EDITOR.sub}';`);
  const otherSid = EDITOR_OTHER_SESSION.session_id;
  for (const change of ["not_after=now()-interval '1 minute'", "not_after=null,oauth_client_id=gen_random_uuid()","oauth_client_id=null,user_id='"+VIEWER1.sub+"'"]) {
    runSql(`update auth.sessions set ${change} where id='${otherSid}';`);
    expectSqlError("perform public.ops_task_intake('new');", '42501', {role:'authenticated',claims:EDITOR_OTHER_SESSION});
  }
  runSql(`delete from auth.sessions where id='${otherSid}';`);
  for (const claims of [EDITOR_OTHER_SESSION, {...EDITOR,client_id:'agent'}, {...EDITOR,is_anonymous:true}]) {
    for (const call of ["ops_task_intake('new')","ops_task_update_v1(null,null,null)",
      "ops_task_set_archived(null,null,true)","ops_morning_plan('head','{}')"]) {
      expectSqlError(`perform public.${call};`, '42501', {role:'authenticated',claims});
    }
  }
  runSql(`insert into auth.sessions(id,user_id) values ('${otherSid}','${EDITOR.sub}');`);
  console.log('[5/9] Verified role matrix (anon/inactive/2 Viewers/Editor/Admin), revoked, expired and OAuth sessions & direct table bypass/forgery denials (42501).');

  // 5. ops_task_update_v1 full V1 parity tests
  const initialVer = runSql(`select updated_at from public.ops_tasks where id = '${TASK1}';`);
  const keepDuePayload = JSON.stringify({
    property_id: PROP1,
    unit_id: UNIT1,
    lease_id: null,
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

  for (const changes of [{lease_id:LEASE1},{lease_id:''},{tenancy_id:LEASE1},{property_id:PROP2,unit_id:UNIT2}]) {
    const proposal = JSON.stringify({...JSON.parse(keepDuePayload),...changes});
    expectSqlError(`perform public.ops_task_update_v1('${TASK1}','${initialVer}','${proposal}');`, '22023', editorSession);
  }
  expectSqlError(`perform public.ops_task_update_v1('${TASK1}', '${initialVer}'::timestamptz + interval '1 microsecond', '${keepDuePayload}');`, '40001', editorSession);
  assert.deepEqual(snapshot(), baseline);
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
  assert.equal(rowAfter1.tenancy_id, null, 'Staging tenancy must remain null');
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

  // Changed due_date, changed assigned_label, must clear due_at and assigned_user_id
  const changeDuePayload = JSON.stringify({
    property_id: PROP1,
    unit_id: UNIT1,
    lease_id: null,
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
  assert.equal(rowAfter2.tenancy_id, null, 'Staging tenancy link must be null');
  assert.equal(rowAfter2.assigned_user_id, null, 'Changing assigned_label must clear stale assigned_user_id');
  assert.equal(rowAfter2.workflow_key, 'properties', 'Clearing lease/renewal on property task transitions renewal -> properties');
  console.log('[6/9] Verified ops_task_update_v1 parity (7-key return, unchanged vs changed due_at, null-only links, assignee clears, relational validation, 40001).');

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
  const beforeRejectedIntake = snapshot(true);
  for (const link of ['lease_id','tenancy_id']) {
    for (const target of ['context','resolution']) {
      const invalid = structuredClone(createIntakePayload);
      const fields = target === 'context' ? invalid.export.proposals[0].context : invalid.resolutions.P_ci_create_1;
      fields[link] = LEASE1;
      expectSqlError(`perform public.ops_task_intake('save','${sessionId}','${JSON.stringify(invalid)}');`, '22023', editorSession);
    }
  }
  const wrongRenewal = structuredClone(createIntakePayload);
  wrongRenewal.export.proposals[0].context = { workflow_key: 'renewal', renewal_case_id: RENEWAL1 };
  wrongRenewal.resolutions.P_ci_create_1 = { property_id: PROP2, unit_id: UNIT2 };
  expectSqlError(`perform public.ops_task_intake('save','${sessionId}','${JSON.stringify(wrongRenewal)}');`, '22023', editorSession);
  const unreviewed = JSON.stringify({...createIntakePayload,reviewed:'true'});
  expectSqlError(`perform public.ops_task_intake('save','${sessionId}','${unreviewed}');`, '22023', editorSession);
  assert.deepEqual(snapshot(true), beforeRejectedIntake);
  // The database commits the save, then the client times out before it can
  // use a response. Discard stdout. Recover only via an independent connection.
  const lostResponse = spawnSync('psql', [
    ...psqlArgs, '-c', `begin; ${sessionSetup('authenticated', EDITOR)}
      select public.ops_task_intake('save', '${sessionId}', '${createSqlJson}'::jsonb); commit;`,
    '-c', "set statement_timeout='50ms';", '-c', 'select pg_sleep(2);',
  ], psqlOptions);
  assert.ok([1, 3].includes(lostResponse.status), lostResponse.stderr);
  assert.match(lostResponse.stderr, /ERROR:  57014:.*statement timeout/);
  const savedState = JSON.parse(runSql(`select public.ops_task_intake('state','${sessionId}');`, editorSession));
  assert.equal(savedState.receipts.length, 1);
  const [receipt1] = savedState.receipts;
  assert.equal(receipt1.schema_version, 'oaktown.task-receipt.v1');
  assert.equal(receipt1.batch_ref, createIntakePayload.export.batch_ref);
  assert.equal(receipt1.proposals[0].result, 'imported');
  const createdTaskId = receipt1.proposals[0].task_id;
  assert.equal(savedState.tasks.find(row => row.id === createdTaskId).updated_at, receipt1.tasks[0].updated_at);
  const afterCreate = snapshot(true);
  // Identical batch_ref replay returns identical receipt
  const receiptReplay = JSON.parse(
    runSql(`select public.ops_task_intake('save', '${sessionId}', '${createSqlJson}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.deepEqual(receiptReplay, receipt1, 'Identical batch_ref replay must return identical receipt');

  assert.deepEqual(snapshot(true), afterCreate);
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
  // Missing performer metadata must never bypass the archived-task check.
  const archivedTask = JSON.parse(runSql(
    `select public.ops_task_set_archived('${createdTaskId}', '${receipt1.tasks[0].updated_at}', true);`, editorSession));
  const archivedWork = structuredClone(workPayload);
  archivedWork.export.activities[0].task_id = createdTaskId;
  delete archivedWork.export.activities[0].completed_by;
  expectSqlError(`perform public.ops_task_intake('save','${sessionId}','${JSON.stringify(archivedWork)}');`, '22023', editorSession);
  runSql(`select public.ops_task_set_archived('${createdTaskId}', '${archivedTask.updated_at}', false);`, editorSession);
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
  console.log('[8/9] Verified ops_task_intake (create, post-commit timeout recovery, replay idempotency, mutated batch refusal, completed_by performer, 40001 stale version).');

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
        code: 'M01',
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
        label: 'M01',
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
  const tampered = JSON.stringify({...JSON.parse(approvePayload), review_token:TASK1});
  expectSqlError(`perform public.ops_morning_plan('approve','${tampered}');`, '42501', editorSession);
  const pending = JSON.parse(runSql("select public.ops_morning_plan('pending');",editorSession));
  assert.equal(pending[0].proposal_id, review.proposal_id);
  // Two additional valid reviews are bound to the same initial approval head.
  function anotherReview(ref) {
    const draft = prepPayload.replace('ci_sod_01', ref);
    const { proposal_id } = JSON.parse(runSql(`select public.ops_morning_plan('prepare','${draft}');`, editorSession));
    const { review_token, confirmation } = JSON.parse(runSql(
      `select public.ops_morning_plan('review','{"proposal_id":"${proposal_id}"}');`, editorSession));
    return { proposal_id, review_token, confirmation, reviewed: true };
  }
  const expired = anotherReview('ci_sod_expired');
  runSql(`update ops_plan_private.plan_requests set expires_at = now() - interval '1 second'
          where id = '${expired.proposal_id}';`);
  expectSqlError(`perform public.ops_morning_plan('approve','${JSON.stringify(expired)}');`, '22023', editorSession);
  const competing = anotherReview('ci_sod_prepared_before_approval');
  const approved = JSON.parse(
    runSql(`select public.ops_morning_plan('approve', '${approvePayload}'::jsonb);`, {
      role: 'authenticated',
      claims: EDITOR,
    }),
  );
  assert.equal(approved.replayed, false);
  const afterApproval = snapshot(true);
  expectSqlError(`perform public.ops_morning_plan('approve','${JSON.stringify(competing)}');`, '40001', editorSession);
  assert.deepEqual(snapshot(true), afterApproval);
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

  const approvalReadback = JSON.parse(runSql(`select public.ops_morning_plan('get','{"event_id":"${approved.receipt.event_id}"}');`,editorSession));
  assert.deepEqual(approvalReadback,viewerHeadAfter.event);
  const status = JSON.parse(runSql(`select public.ops_morning_plan('status','{"proposal_id":"${review.proposal_id}"}');`,editorSession));
  assert.deepEqual(status.receipt,approved.receipt);
  const replay = JSON.parse(runSql(`select public.ops_morning_plan('approve','${approvePayload}');`,editorSession));
  assert.equal(replay.replayed,true);
  assert.deepEqual(replay.receipt,approved.receipt);
  const list = JSON.parse(runSql(`select public.ops_morning_plan('list','{"work_date":"2026-12-12"}');`,editorSession));
  assert.deepEqual(list,[viewerHeadAfter.event]);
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
  // Phase 3 runs after all Phase 1C behavior checks, before its emergency revocation.
  const candidate = (name) => runPsqlFile('../phase3-candidate/' + name + '.sql');
  const viewer = { role: 'authenticated', claims: VIEWER1 };
  const directory = () => JSON.parse(runSql('select public.ops_directory_snapshot()', viewer));
  candidate('20261213090000_directory');
  const save = (id = 'null', version = 'null', name = 'Example Resident') =>
    `public.save_property(${id},${version},'{"street_address":" 101 Example Way ","unit":"","state":"ky","city":"Demo","postal_code":"40001","tenant":"${name}"}')`;
  expectSqlError(`perform ${save()};`, '42501', viewer);
  expectSqlError('perform public.ops_directory_snapshot();', '42501', {
    role: 'authenticated',
    claims: INACTIVE,
  });
  expectSqlError('perform public.ops_directory_snapshot();', '42501', { role: 'anon' });
  expectSqlError('perform 1 from ops_directory.people;', '42501', editorSession);
  const saved = JSON.parse(runSql('select ' + save(), editorSession)).property;
  const edit = save(`'${saved.id}'`, `'${saved.updated_at}'`, '');
  runSql('select ' + edit, editorSession);
  expectSqlError('perform ' + edit + ';', '40001', editorSession);
  expectSqlError('perform ' + save() + ';', '23505', editorSession);
  const after = directory();
  const found = after.properties.find((p) => p.id === saved.id);
  assert.notEqual(found.updated_at, saved.updated_at);
  assert.equal(found.street_address, '101 Example Way');
  assert.equal(found.state, 'KY');
  assert.equal(
    after.addressees.find((a) => a.property_id === saved.id).notice_addressee_text,
    'Example Resident',
  );
  assert.equal(
    runSql(
      `select count(*) from public.ops_events where entity_id='${saved.id}' and actor_id='${EDITOR.sub}'`,
    ),
    '2',
  );
  runSql(`insert into ops_directory.unit_aliases(unit_id,alias) select id,'Test alias' from public.units limit 1;
    with t as (insert into ops_directory.tenancies(unit_id,status) select id,'Current' from public.units limit 1 returning *),
    l as (insert into ops_directory.leases(unit_id,tenancy_id) select unit_id,id from t),
    p as (insert into ops_directory.people(display_name) values('Test Resident') returning id)
    insert into ops_directory.tenancy_people(tenancy_id,person_id) select t.id,p.id from t,p`);
  const linked = directory();
  assert.equal(linked.unitAliases[0].alias, 'Test alias');
  assert.equal(linked.parties[0].tenancy_id, linked.leases[0].tenancy_id);
  assert.equal(linked.parties[0].person_id, linked.people[0].id);
  candidate('20261213091000_renewals');
  const renewal = `public.ops_record_renewal('70000000-0000-4000-8000-000000000001',
    '{"version":1,"status":"preparing","next_action":"Verify source","note":null,"message":null,"previous_event_id":null}')`;
  expectSqlError('perform ' + renewal + ';', '42501', viewer);
  const eventId = runSql('select ' + renewal, editorSession);
  expectSqlError('perform ' + renewal + ';', '40001', editorSession);
  assert.equal(
    runSql(`select event_metadata->>'next_action' from public.ops_events where id='${eventId}'`, viewer),
    'Verify source',
  );
  candidate('20261213092000_import');
  candidate('20261213092100_bills');
  candidate('20261213092200_references');
  const importCall = "perform public.ops_master_backlog_import('preview','{}');";
  expectSqlError(importCall, '42501', viewer);
  expectSqlError(importCall, '42501', { role: 'anon' });
  candidate('test_import');
  runSql(`insert into public.lease_reference_documents(source_name,drive_file_id,drive_folder_id,drive_url,sha256,size_bytes,page_count)
    values('Test reference','example','test','https://drive.google.com/file/d/example/view',repeat('a',64),10,10);
    insert into ops_bill_private.rules(id,rule_key,label,recipient,day_from,day_through,kind,instructions,start_month,source_ref)
    values('dddddddd-0000-4000-8000-000000000001','demo','Demo','Example',1,3,'payment','Verify','2025-01-01','demo');`);
  const refs = JSON.parse(runSql('select public.ops_lease_references()', viewer));
  assert.equal(refs[0].source_name, 'Test reference');
  assert.equal(refs[0].drive_url, undefined);
  expectSqlError('perform 1 from public.lease_reference_documents;', '42501', viewer);
  expectSqlError('perform public.ops_lease_references();', '42501', {
    role: 'authenticated',
    claims: INACTIVE,
  });
  const record = (action, revision) =>
    `public.ops_bill_reminder_record('dddddddd-0000-4000-8000-000000000001','2025-01-01','${action}',${revision},'Test note')`;
  const reminder = record('reminded', 0);
  expectSqlError('perform ' + reminder + ';', '42501', viewer);
  expectSqlError('perform 1 from ops_bill_private.rules;', '42501', editorSession);
  const race = (sql) =>
    new Promise((resolve) =>
      execFile(
        'psql',
        [
          ...psqlArgs,
          '-c',
          `begin;${sessionSetup('authenticated', EDITOR)} select ${sql};select pg_sleep(0.1);commit;`,
        ],
        psqlOptions,
        (e, out, err) => resolve(e ? err : 'ok'),
      ),
    );
  const results = await Promise.all([race(reminder), race(reminder)]);
  assert.equal(results.filter((x) => x === 'ok').length, 1);
  assert.match(
    results.find((x) => x !== 'ok'),
    /40001/,
  );
  const receipt = JSON.parse(runSql('select ' + record('verified', 1), editorSession));
  const bills = JSON.parse(runSql('select public.ops_bill_reminders()', viewer));
  assert.equal(bills.can_edit, false);
  assert.equal(bills.occurrences[0].last_event_id, receipt.last_event_id);
  assert.equal(JSON.parse(runSql('select ' + record('reopened', 2), editorSession)).verified_at, null);
  const phase4 = name => runPsqlFile('../phase4-candidate/' + name + '.sql');
  phase4('20261213100000_tools');
  const rpc = (action,ref,input,approved=true) =>
    `public.ops_tool_review('${action}',${ref ? "'"+ref+"'" : 'null'},'${JSON.stringify(input)}',${approved})`;
  const read = expr => JSON.parse(runSql('select '+expr,editorSession));
  const property = {p_id:saved.id,p_expected_updated_at:found.updated_at,p_data:{
    street_address:'101 Example Way',city:'Demo',state:'KY',postal_code:'40001',tenant:'Test'
  }};
  const write = rpc('property',PROP1,property);
  for (const who of [viewer,{role:'anon'},{role:'authenticated',claims:INACTIVE},
    {role:'authenticated',claims:{...EDITOR,client_id:'foreign'}}])
    expectSqlError('perform '+write+';', '42501',who);
  expectSqlError('perform 1 from ops_directory.tool_receipts;', '42501',editorSession);
  expectSqlError('perform '+rpc('property',PROP1,property,false)+';', '22023',editorSession);
  assert.deepEqual(await Promise.all([race(write),race(write)]),['ok','ok']);
  const got=read(write);
  assert.equal(got.actor_id,EDITOR.sub);
  assert.equal(got.result.id,saved.id);
  assert.equal(got.result.updated_at,directory().properties.find(p=>p.id===saved.id).updated_at);
  assert.deepEqual(read(rpc('receipt',PROP1,property,false)),got);
  expectSqlError('perform '+rpc('property',PROP1,{...property,p_id:null})+';', '40001',editorSession);
  expectSqlError('perform '+rpc('property',PROP2,property)+';', '40001',editorSession);
  const journal = read(rpc('renewal',RENEWAL1,{p_case:RENEWAL1,p_metadata:{
    version:1,status:'preparing',next_action:'Check source',note:null,message:null,previous_event_id:eventId
  }}));
  const history4 = read(`public.ops_renewal_history('${RENEWAL1}',null)`);
  assert.equal(history4[0].id,journal.result.id);
  assert.equal(history4[0].actor_id,EDITOR.sub);
  const bill=read(rpc('bill',UNIT1,{p_rule:'dddddddd-0000-4000-8000-000000000001',p_action:'reminded',
    p_period:'2025-01-01',p_expected_revision:3,p_note:null}));
  assert.equal(bill.result.last_event_id,read('public.ops_bill_reminders()').occurrences[0].last_event_id);
  const p_manifest={schema_version:'oaktown.master-backlog.v1',batch_ref:'master-backlog-20991230',
    entries:[{task_code:'W09',task_title:'Verify fictional work',status:'pending',priority:'normal',
      work_level:'Renewals',source_ref:'Active Tasks!A22:L22'}]};
  const preview4=read(rpc('preview',null,{p_manifest},false));
  const apply4=rpc('import',TASK1,{p_manifest,p_mode:'save',p_reviewed:true,p_preview_token:preview4.preview_token});
  const imported4=read(apply4);
  assert.deepEqual(read(apply4),imported4);
  assert.equal(imported4.result.rows[0].id,runSql("select id from public.ops_tasks where task_code='W09'",editorSession));
  assert.equal(runSql("select count(*) from pg_proc where proname in ('ops_tool_review','ops_renewal_history','ops_directory_snapshot','ops_lease_references') and prosecdef and proowner=current_user::regrole and proconfig::text like '%search_path=%'"),'4');
  for (const call of [save(),renewal,reminder,"public.ops_master_backlog_import('preview','{}')"])
    expectSqlError('perform '+call+';', '42501',editorSession);
  phase4('20261213101000_knowledge');
  const knowledge=who=>JSON.parse(runSql("select public.ops_knowledge_read('notices')",who));
  assert.equal(knowledge(viewer).status,'unavailable');
  for(const who of [{role:'anon'},{role:'authenticated',claims:INACTIVE},{role:'authenticated',claims:{...EDITOR,client_id:'foreign'}}])
    expectSqlError("perform public.ops_knowledge_read('notices');",'42501',who);
  const projection=JSON.stringify({title:'Fictional SOP',summary:'Synthetic review',steps:['Check example'],exceptions:[],unknowns:[],checkpointItems:[],privateRaw:'Never project'});
  runSql(`insert into ops_knowledge_private.ops_knowledge_cache values ('fictional-1','notices','workflows/notices/example.md',repeat('a',40),repeat('b',64),'1','Fictional reviewer',now()-interval '2 days',now()-interval '1 day',now()+interval '1 day','staff_workflow','approved','${projection}');`);
  assert.equal(knowledge(viewer).record.sopId,'fictional-1');
  assert.equal(knowledge(editorSession).status,'approved');
  assert.equal(knowledge(viewer).record.privateRaw,undefined);
  expectSqlError('perform 1 from ops_knowledge_private.ops_knowledge_cache;','42501',editorSession);
  expectSqlError("update ops_knowledge_private.ops_knowledge_cache set review_status='approved';",'42501',editorSession);
  runSql("insert into ops_knowledge_private.ops_knowledge_cache select 'fictional-2',module,source_path,source_commit,source_hash,version,reviewed_by,reviewed_at,synced_at,expires_at,classification,review_status,projection from ops_knowledge_private.ops_knowledge_cache;");
  assert.equal(knowledge(viewer).status,'ambiguous');
  runSql("update ops_knowledge_private.ops_knowledge_cache set review_status='revoked' where sop_id='fictional-2';");
  assert.equal(knowledge(viewer).status,'approved');
  runSql("update ops_knowledge_private.ops_knowledge_cache set expires_at=now()-interval '1 hour' where sop_id='fictional-1';");
  assert.equal(knowledge(viewer).status,'stale');
  phase4('20261213101100_knowledge_publication');
  runPsqlFile('../phase5/03_brain_publication_locale.sql');
  assert.equal(runSql(`select (select count(*) from regexp_matches(prosrc,'array_agg\\(k order by k collate "C"\\)','g')) from pg_proc where oid='ops_knowledge_private.publish_reviewed(bigint,uuid,jsonb,boolean)'::regprocedure`),'2');

  const time=JSON.parse(runSql("select jsonb_build_object('reviewedAt',now()-interval '1 hour','syncedAt',now()-interval '1 minute','expiresAt',now()+interval '1 day')"));
  const manifest=[{sopId:'fictional-publication',module:'notices',sourcePath:'workflows/notices/reviewed.md',
    sourceCommit:'c'.repeat(40),sourceHash:'d'.repeat(64),version:'1',reviewedBy:'Fictional reviewer',
    reviewStatus:'approved',classification:'staff_workflow',...time,projection:{title:'Reviewed example',summary:'Fictional approved text',steps:['Check example'],exceptions:[],unknowns:[],checkpointItems:[]}}];
  const publish=(g,ref,m,reviewed=true)=>`ops_knowledge_private.publish_reviewed(${g},'${ref}','${JSON.stringify(m)}',${reviewed})`;
  const publication=publish(0,PROP1,manifest);
  expectSqlError('perform '+publication+';','42501',editorSession);
  expectSqlError('perform '+publication+';','42501',viewer);
  expectSqlError('perform '+publish(0,PROP1,manifest,false)+';','22023');
  expectSqlError('perform '+publish(0,PROP1,[{...manifest[0],extraField:'not approved'}])+';','22023');
  assert.equal(runSql('select generation from ops_knowledge_private.publication_state'),'0');
  const published=JSON.parse(runSql('select '+publication));
  assert.equal(published.generation,1);
  assert.equal(JSON.parse(runSql('select '+publication)).replayed,true);
  assert.equal(knowledge(viewer).record.sopId,'fictional-publication');
  expectSqlError('perform '+publish(0,PROP1,[])+';','40001');
  expectSqlError('perform '+publish(0,PROP2,[])+';','40001');
  expectSqlError('perform '+publish(1,PROP2,[...manifest,{...manifest[0],sopId:'bad',projection:{...manifest[0].projection,privateRaw:'not allowed'}}])+';','22023');
  assert.equal(runSql('select generation from ops_knowledge_private.publication_state'),'1');
  assert.equal(knowledge(viewer).record.sopId,'fictional-publication');
  assert.equal(JSON.parse(runSql('select '+publish(1,PROP2,[]))).generation,2);
  assert.equal(knowledge(viewer).status,'unavailable');
  expectSqlError('perform '+publish(2,TASK1,manifest)+';','40001');
  assert.equal(runSql('select count(*) from ops_knowledge_private.publication_history'),'2');
  expectSqlError('perform 1 from ops_knowledge_private.publication_history;','42501',editorSession);
  phase4('revoke_knowledge');
  expectSqlError("perform public.ops_knowledge_read('notices');",'42501',viewer);
  assert.equal(runSql('select count(*) from ops_knowledge_private.ops_knowledge_cache'),'3');
  assert.equal(runSql('select count(*) from ops_knowledge_private.publication_history'),'2');
  console.log('[4C] Native read, private grants, provenance, expiry, atomic publication, replay, stale generation, withdrawal, immutable history and revocation passed.');
  phase4('revoke_tools');
  expectSqlError('perform '+write+';', '42501',editorSession);
  assert.equal(runSql('select count(*) from ops_directory.tool_receipts'),'4');
  console.log('[4A] Native session, receipt recovery, concurrent replay, stale writes, independent readback and revocation passed.');
  candidate('rollback_directory');
  expectSqlError('perform ' + save() + ';', '42501', editorSession);
  expectSqlError('perform public.ops_directory_snapshot();', '42501', viewer);
  assert.equal(runSql('select count(*) from ops_directory.people'), '1');
  console.log('[3A] Native directory, property CAS, journal, role denials, links and revocation passed.');
  candidate('rollback_renewals');
  expectSqlError('perform ' + renewal + ';', '42501', editorSession);
  console.log('[3B] Renewal role, atomic append, stale version, readback and revocation passed.');
  candidate('rollback_operations');
  for (const call of [
    importCall,
    'perform ' + reminder + ';',
    'perform public.ops_bill_reminders();',
    'perform public.ops_lease_references();',
  ])
    expectSqlError(call, '42501', editorSession);
  assert.equal(runSql('select count(*) from ops_bill_private.events'), '4');
  assert.equal(runSql('select count(*) from ops_intake_private.master_backlog_imports'), '2');
  console.log('[3C] Import, stale/replay, concurrent bills, provenance, denial and revocation passed.');

  // Pre-write rollback MUST REFUSE now that receipts & events exist!
  runPsqlFile('02_rollback_pre_writes_restore_stub.sql', { expectFailureCode: '55000' });

  assert.throws(() => runPsqlFile(rollbackFile, { expectFailureCode: '42501' }), /Wrong SQLSTATE/);
  const history = snapshot(true);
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

  expectSqlError("perform public.ops_task_update_v1(null,null,null);", '42501', editorSession);
  expectSqlError("perform public.ops_task_set_archived(null,null,true);", '42501', editorSession);
  assert.equal(foundationAccess(), access);
  assert.deepEqual(snapshot(true), history);
  console.log('[9/9] Verified native SOD workflow (expiry, competing approval, independent readback), post-write rollback guard (55000), and non-destructive revocation preserving 100% history.');
  console.log('ALL DISPOSABLE POSTGRESQL 16+ PHASE 1C SQL VERIFICATION CHECKS PASSED.');
}

await main();
