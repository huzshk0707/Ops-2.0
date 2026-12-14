// Exercise managed-mode component boundaries without auth, a managed host or a test-only app route.
import { build } from 'esbuild';
import assert from 'node:assert/strict';
export async function verifyBoundaries(browser, base) {
  const { outputFiles } = await build({
    stdin: {
      contents: `
 import {createRoot} from 'react-dom/client';
 import {NoticeStudio} from './src/notices/NoticeStudio';
 import {Workspace} from './src/tools/Workspace';
 import {LeaseTools} from './src/tools/LeaseTools';
 import {purgeDraft} from './src/notices/drafts';
 const root=createRoot(document.querySelector('main'));
 const directory={properties:[{id:'x',streetAddress:'Example Avenue'}],units:[{id:'y',propertyId:'x'}]};
 window.render=(type,account,partial)=>{
 const source={storageKey:'ops.notices.staging.'+account,directory,partial};
 const props={key:type+account,source};
 root.render(type==='notice'?<NoticeStudio {...props}/>:type==='lease'?<LeaseTools {...props} initial="watch"/>:<Workspace {...props}/>);
 };
 window.logout=()=>{purgeDraft();root.render(null)};
 `,
      loader: 'tsx',
      resolveDir: process.cwd(),
    },
    loader: { '.css': 'empty' },
    define: { 'import.meta.env.MODE': '"private-staging"', 'import.meta.env.BASE_URL': '"/"', 'process.env.NODE_ENV': '"production"' },
    write: false,
    jsx: 'automatic',
    bundle: true,
  });
  const page = await browser.newPage();
  const errors = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('dialog', (dialog) => dialog.accept());
  await page.route('**/*', (r) => {
    const url = new URL(r.request().url());
    if (url.origin !== new URL(base).origin || r.request().method() !== 'GET') {
      errors.push('Unexpected connection');
      return r.abort();
    }
    if (url.pathname === '/test-boundaries')
      return r.fulfill({ contentType: 'text/html', body: '<main></main>' });
    return r.continue();
  });
  await page.goto(base + '/test-boundaries');
  await page.addScriptTag({ content: outputFiles[0].text });
  const render = (type, user = 'a', partial = false) =>
    page.evaluate((args) => window.render(...args), [type, user, partial]);
  const button = (name) => page.getByRole('button', { name, exact: true });
  await render('portfolio', 'a', true);
  await page.getByRole('alert').waitFor();
  await render('portfolio');
  await page.getByRole('button', { name: /Example Avenue/ }).click();
  assert.equal(await button('Edit property').count(), 0);
  await button('Secure records').click();
  await page.getByText(/Vault locked/).waitFor();
  assert.equal(await button('Search records').count(), 0);
  await button('Backlog import').click();
  await page.getByText(/Managed reminders and imports unavailable/).waitFor();
  await render('lease');
  const frame = page.frameLocator('iframe[title="Lease tools"]');
  await frame
    .locator('#mode')
    .filter({ hasText: /Read only/ })
    .waitFor();
  assert.equal(await frame.locator('[data-tab=renew]').isDisabled(), true);
  assert.equal(await frame.locator('#newlease-download').isDisabled(), true);
  assert.equal(await frame.locator('#newlease-rehearsal-start').isVisible(), false);
  await page.evaluate(() => localStorage.setItem('ops.notices.staging.a', 'legacy example'));
  await render('notice');
  await button('Download earlier copy').waitFor();
  await button('Manual notice').click();
  await page.locator('#ns-tenant').fill('Transient example');
  assert.equal(await page.evaluate(() => localStorage.getItem('ops.notices.staging.a')), 'legacy example');
  await render('notice', 'b');
  await button('Manual notice').waitFor();
  assert.equal(await button('Download earlier copy').count(), 0);
  await render('notice');
  await page.locator('#ns-tenant').waitFor();
  assert.equal(await page.locator('#ns-tenant').inputValue(), 'Transient example');
  await button('Remove earlier copy').click();
  await page.evaluate(() => window.logout());
  await page.locator('main:empty').waitFor({ state: 'attached' });
  await render('notice');
  await button('Manual notice').waitFor();
  assert.equal(await page.evaluate(() => localStorage.length), 0);
  assert.deepEqual(errors, []);
  await page.close();
  console.log('Partial snapshot, managed gates, account isolation, legacy backup, purge and logout passed.');
}
