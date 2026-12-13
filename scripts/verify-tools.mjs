import { verifyBoundaries } from './verify-tool-boundaries.mjs';
import { testOperations } from './operations-browser.mjs';
import { compareLeases } from './compare-leases.mjs';
import { leaseFlow } from './lease-browser.mjs';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const dir = 'playwright-artifacts/phase3';
fs.mkdirSync(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
const base = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const errors = [];
try {
  await verifyBoundaries(browser, base);
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.route('https://fonts.googleapis.com/**', (route) =>
      route.fulfill({ contentType: 'text/css', body: '' }),
    );
    page.setDefaultTimeout(6000);
    page.on('pageerror', (e) => (console.error(e.message), errors.push(e.message)));
    page.on('dialog', (d) => d.accept());
    const click = (name) => page.getByRole('button', { name, exact: true }).first().click();
    const shot = (name) => page.screenshot({ path: dir + '/' + name + '-' + width + '.png' });
    await page.goto(base + '/?stage=focus', { waitUntil: 'networkidle' });
    const original = await page.locator('#focus-task-title').innerText();
    const open = async (name) => {
      if (width === 390) await page.locator('button[aria-label*="navigation" i]').first().click();
      await page.locator('aside button:visible', { hasText: name }).first().click();
    };
    await open('Portfolio');
    await page.getByRole('searchbox').fill('maple 3b');
    await page.getByRole('button', { name: /210 Maple Crest/ }).click();
    await shot('property');
    await click('Edit property');
    await page.getByLabel('Notice addressee').fill('Alex Example');
    await click('Review & save');
    await page.getByText('Saved and verified', { exact: false }).waitFor();
    await click('Review in Notices');
    await click('Create drafts');
    assert.equal(
      await page.locator('input,textarea').evaluateAll((els) => els.some((e) => e.value === 'Alex Example')),
      true,
    );
    await click('Return to Focus');
    assert.equal(await page.locator('#focus-task-title').innerText(), original);
    console.log('3A portfolio → Notices → Focus passed', width);
    await open('Leases & Renewals');
    await page
      .frameLocator('iframe[title="Lease tools"]')
      .locator('#ops-renewals-list button')
      .first()
      .waitFor();
    await shot('renewals');
    if (width === 1440) await leaseFlow(page, dir, 'v2');
    await click('Return to Focus');
    assert.equal(await page.locator('#focus-task-title').innerText(), original);
    await testOperations(page, open, click, shot, width);
    await click('Return to Focus');
    assert.equal(await page.locator('#focus-task-title').innerText(), original);
    if (width === 1440) {
      await page.goto(base + '/?stage=scan', { waitUntil: 'networkidle' });
      await page
        .getByRole('tab', { name: /Renewal Watch/ })
        .first()
        .click();
      await click('Open in Renewals');
      await page
        .frameLocator('iframe[title="Lease tools"]')
        .locator('#ops-renewals-detail')
        .filter({ hasText: 'ren-1' })
        .waitFor();
      await click('Return to Focus');
      assert.equal(await page.locator('#focus-task-title').innerText(), original);
    }
    await page.close();
  }
  await compareLeases(browser, base, dir);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
