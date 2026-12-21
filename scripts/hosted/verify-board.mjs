import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { fictionalDirectory as d } from '../../src/notices/directory.ts';
import { createInitialSyntheticDemoState } from '../../src/services/demoData.ts';
const b = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const day = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/New_York' }).format(new Date());
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
p.setDefaultTimeout(10000);
const work = {
  opening: true,
  opened: true,
  launchMode: 'keep',
  day,
  tasks: true,
  sources: true,
  operations: true,
  inbox: [],
  performer: null,
};
const snapshot = {
  tasks: createInitialSyntheticDemoState(new Date()).tasks.filter((t) => !t.archived),
  archivedTasks: [],
  properties: d.properties,
  units: d.units,
  activities: [],
  auditEvents: [],
  renewals: [],
  cases: [],
  sodApproval: null,
  sodHeadStatus: 'empty',
  fetchedAt: new Date().toISOString(),
  diagnostics: {},
};
const session = {
  userId: crypto.randomUUID(),
  isActive: true,
  email: 'staff@example.invalid',
  staffRole: 'admin',
  verifiedAt: snapshot.fetchedAt,
  mode: 'staging_readonly',
};
const data = {
  directory: d,
  journal: [],
  snapshot,
  work,
  session,
  financeState: 'disconnected',
  vaultConnected: false,
  deadline: Date.now() + 900000,
  references: [],
  bills: [],
};
const calls = [];
const errors = [];
p.on('pageerror', (e) => errors.push(e.message));
// Serve only the built staff assets and fictional responses. No network or real login.
const origin = 'https://board.example.invalid';
await p.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== origin || !/^\/[a-zA-Z0-9_./-]*$/.test(url.pathname) || url.pathname.includes('..'))
    return route.abort();
  return route.fulfill({ path: 'build/ops-assets' + (url.pathname === '/' ? '/index.html' : url.pathname) });
});
await p.route('**/native-api/*', async (r) => {
  const path = new URL(r.request().url()).pathname.split('/').pop();
  const { action, p } = r.request().postDataJSON();
  let json = { login: { key: 'mock' }, snapshot: data, check: { stale: false } }[path] ?? {};
  if (path === 'work') {
    calls.push(action);
    if (action === 'prepare') json = { kind: p.kind, ticket: crypto.randomUUID(), body: { board: [] } };
  }
  await r.fulfill({ json });
});
const button = (name) => p.getByRole('button', { name, exact: true });
async function login() {
  await p.goto(origin);
  await p.getByLabel('Staff email').fill(session.email);
  await p.getByLabel('Password').fill('mock');
  await button('Sign in').click();
  await button('Board settings').waitFor();
}
try {
  await login();
  assert.equal(await p.getByText('Private · Task editing on', { exact: true }).count(), 2);
  assert.equal(await p.locator('#native-board-settings').isVisible(), false);
  await button('Board settings').click();
  await p.getByText('Pause task editing', { exact: true }).click();
  assert.equal(await p.locator('#native-board-settings dialog').isVisible(), false);
  await button('Preview pause task editing').click();
  assert(await button('Confirm · Pause task editing').isDisabled());
  await button('Cancel').click();
  assert.deepEqual(calls, ['prepare', 'cancel']);
  assert.match(await p.getByTestId('task-access').innerText(), /Task editing on/);
  Object.assign(work, { opened: false, tasks: false, closedBy: 'example' });
  await login();
  assert.match(await p.getByTestId('task-access').innerText(), /Task editing paused/);
  await button('Board settings').click();
  await p.getByText('Resume task editing', { exact: true }).click();
  await button('Preview resume task editing').click();
  assert(await button('Confirm · Resume task editing').isEnabled());
  await button('Cancel').click();
  assert.deepEqual(calls, ['prepare', 'cancel', 'prepare', 'cancel']);
  assert.deepEqual(errors, []);
  console.log('Pause and resume previews canceled. Zero confirmations.');
} finally {
  await b.close();
}
