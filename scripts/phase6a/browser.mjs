import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { secureEndpoint } from '../../server/secure/service.mjs';
import { scope } from './fictional.mjs';

// Only this test build connects to the isolated database. Playwright supplies
// the simulated native header outside page JavaScript and blocks external I/O.
export async function browserExercise(service, credential, reviewer) {
  for (const name of Object.keys(process.env)) if (name.startsWith('VITE_')) delete process.env[name];
  const outDir = mkdtempSync(join(tmpdir(), 'ops-vault-ui-'));
  const origin = 'http://127.0.0.1:4197';
  const options = {
    mode: 'fictional-vault',
    envDir: false,
    logLevel: 'error',
    define: { __DISPOSABLE_VAULT__: 'true' },
    build: { outDir, emptyOutDir: true },
    preview: { host: '127.0.0.1', port: 4197, strictPort: true, cors: false },
  };
  let browser, server;
  try {
    await build(options);
    const endpoint = secureEndpoint(service, origin);
    server = await preview({
      ...options,
      plugins: [
        {
          name: 'disposable-vault',
          configurePreviewServer(app) {
            app.middlewares.use((req, res, next) =>
              req.url.startsWith('/private/') ? endpoint(req, res) : next(),
            );
          },
        },
      ],
    });
    const denied = await fetch(origin + '/private/records');
    assert.equal(denied.status, 403);
    assert.equal(denied.headers.get('cache-control'), 'no-store');
    const interactive = !!reviewer && !process.env.CI && process.env.OPS_VAULT_REHEARSE === '1';
    browser = await chromium.launch({
      headless: !interactive,
      executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH,
    });
    let requests = 0;
    let leaked = false;
    async function signedPage(header) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 920 }, serviceWorkers: 'block' });
      page.setDefaultTimeout(7000);
      const inspect = (text) => {
        if (text.includes('FICT-')) leaked = true;
      };
      page.on('console', (m) => inspect(m.text()));
      page.on('pageerror', (e) => inspect(e.message));
      await page.route('**/*', (route) => {
        const req = route.request();
        inspect(req.url());
        inspect(req.postData() ?? '');
        if (!req.url().startsWith(origin + '/')) return route.abort();
        if (req.url() === origin + '/private/records') {
          requests++;
          return route.continue({ headers: { ...req.headers(), authorization: header } });
        }
        return route.continue();
      });
      await page.goto(origin + '/?stage=scan');
      return page;
    }
    const page = await signedPage(credential);
    if (reviewer) {
      const second = await signedPage(reviewer);
      const pages = [page, second];
      for (const current of pages) {
        await current.locator('aside button:visible', { hasText: 'Portfolio' }).first().click();
        await current
          .getByRole('button', { name: /EX-204/ })
          .first()
          .click();
        await current.getByRole('button', { name: 'Secure records', exact: true }).click();
        await current.evaluate(
          (title) => {
            document.title = title;
          },
          current === page ? 'Fictional creator' : 'Fictional reviewer',
        );
        await current.getByRole('button', { name: 'Search records' }).click();
        await current.getByRole('button', { name: /lockbox · reserved/ }).waitFor();
      }
      await page.bringToFront();
      if (interactive) {
        await Promise.all(pages.map((p) => p.waitForEvent('close', { timeout: 300000 })));
      } else {
        const click = (p, name) => p.getByRole('button', { name }).click();
        await click(page, /lockbox · reserved/);
        await click(page, 'Create unverified example');
        await click(page, 'Confirm create');
        await page.getByText(/Receipt .*Search again/).waitFor();
        await click(page, 'Search records');
        await click(page, /lockbox · unverified/);
        await click(page, 'Verify independently');
        await click(page, 'Confirm verify');
        await page.getByText(/Access denied/).waitFor();
        await click(second, 'Search records');
        await click(second, /lockbox · unverified/);
        await click(second, 'Verify independently');
        await click(second, 'Confirm verify');
        await second.getByText(/Receipt .*Search again/).waitFor();
        await click(page, 'Search records');
        await page.getByRole('button', { name: /lockbox · verified/ }).waitFor();
      }
      assert.equal(leaked, false);
      return;
    }
    const nav = (name) => page.locator('aside button:visible', { hasText: name }).first().click();
    const button = (name) => page.getByRole('button', { name, exact: true });
    await nav('Portfolio');
    await button('Reconcile sources').click();
    await button('Review conflict example').click();
    await page.getByText(/20 mappings/).waitFor();
    assert.ok(await button('Mark dry run reviewed').isDisabled());
    await page.getByRole('checkbox', { name: /I reviewed this snapshot/ }).check();
    await button('Mark dry run reviewed').click();
    await page.getByText(/0 writes/).waitFor();
    assert.equal(requests, 0);
    await button('Properties').click();
    await page
      .getByRole('button', { name: /EX-204/ })
      .first()
      .click();
    await button('Secure records').click();
    assert.equal(await page.getByLabel('Exact ID').inputValue(), scope.unitId);
    await button('Search records').click();
    await page.getByRole('button', { name: /lockbox · verified/ }).click();
    assert.ok(await button('Reveal for 10 seconds').isDisabled());
    await page.getByLabel('Access reason').selectOption('property_access');
    const reveal = page.waitForResponse((response) => response.url() === origin + '/private/records');
    await button('Reveal for 10 seconds').click();
    assert.equal((await reveal).status(), 200);
    const visible = () => page.evaluate(() => document.body.innerText.includes('FICT-'));
    await page.waitForFunction(() => document.body.innerText.includes('FICT-'));
    assert.ok(await visible());
    assert.equal(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]).includes('FICT-')),
      false,
    );
    await page.waitForFunction(() => !document.body.innerText.includes('FICT-'), null, { timeout: 13000 });
    await button('Reveal for 10 seconds').click();
    await page.waitForFunction(() => document.body.innerText.includes('FICT-'));
    await button('Return to Focus').click();
    assert.equal(await visible(), false);
    assert.equal(leaked, false);
    assert.equal(requests, 3);
  } finally {
    await browser?.close();
    await server?.close();
    rmSync(outDir, { recursive: true, force: true });
  }
}
