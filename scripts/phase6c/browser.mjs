import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { readFileSync } from 'node:fs';
const base = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH });
try {
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 }, acceptDownloads: true });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.setDefaultTimeout(9000);
    await page.goto(base + '/?stage=focus');
    const original = await page.locator('#focus-task-title').innerText();
    if (width === 390) await page.locator('button[aria-label*="navigation" i]').first().click();
    await page.locator('aside button:visible', { hasText: 'Financial Schedule' }).first().click();
    const ui = page.locator('.finance');
    const button = (name) => ui.getByRole('button', { name, exact: true }).first();
    const click = async (name) => button(name).click();
    const field = (name) => ui.getByLabel(name, { exact: true });
    const fit = async () => assert.ok(await ui.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    await ui.waitFor();
    await fit();
    assert.ok(await button('Export latest Excel').isDisabled());
    await field('Search financial schedule').fill('river pair');
    assert.equal(await ui.locator('tbody tr').count(), 2);
    await field('Search financial schedule').fill('');
    await field('Lifecycle').selectOption('Sold');
    assert.equal(await ui.locator('tbody tr').count(), 1);
    await field('Lifecycle').selectOption('');
    await field('Fictional session role').selectOption('editor');
    await click('100 Oakview Terrace');
    for (const tab of ['Lease/Tenant', 'Maintenance', 'Activity', 'Finance']) await click(tab);
    await fit();
    await click('Update financial detail');
    await field('Balance').fill('140000.12');
    await field('Effective date').fill('2026-12-10');
    await field('Source reference').fill('Example statement');
    await field('Reason').fill('Fictional review');
    await click('Review changes');
    const review = await ui.innerText();
    for (const included of ['100 Oakview Terrace', '210 Maple Crest', '143500.75', '140000.12'])
      assert.ok(review.includes(included), included);
    await click('Approve 1 change');
    await ui.getByRole('status').filter({ hasText: 'Approved' }).waitFor();
    await click('Schedule');
    await click('Export latest Excel');
    const event = page.waitForEvent('download');
    await click('Download XLSX');
    const download = await event;
    assert.match(download.suggestedFilename(), /v2\.xlsx$/);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(await download.path()));
    const s = wb.worksheets[0];
    assert.equal(s.lastRow.getCell('G').result, 152400.12);
    s.eachRow((r) => {
      if (r.getCell('B').value === 'Example Mutual') r.getCell('D').value = 990.25;
    });
    await click('Schedule');
    await click('Import reviewed Excel');
    await field('Effective date').fill('2026-12-10');
    await field('Source reference').fill('Example schedule');
    await field('Reason').fill('Payment test');
    await ui.locator('[type=file]').setInputFiles({
      name: 'Example.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await wb.xlsx.writeBuffer(),
    });
    await ui.getByRole('checkbox').check();
    await click('Review changes');
    assert.match(await ui.innerText(), /990.25/);
    await click('Approve 1 change');
    await ui.getByRole('status').filter({ hasText: 'Approved' }).waitFor();
    assert.match(await ui.innerText(), /1,165.75/);
    // A continuation may propose a property correction only after both exact mappings.
    const legacy = new ExcelJS.Workbook(),
      source = legacy.addWorksheet('Legacy fixture');
    source.addRow([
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
    source.addRow([
      '210 Maple Crest',
      'Example Mutual',
      2221,
      'Above',
      'Pending',
      null,
      'ABOVE',
      null,
      'Escrowed',
      'Annotation must remain private',
    ]);
    await click('Import reviewed Excel');
    await field('Effective date').fill('2026-12-10');
    await ui.locator('[type=file]').setInputFiles({
      name: 'Legacy.xlsx',
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      buffer: await legacy.xlsx.writeBuffer(),
    });
    await ui.getByLabel(/Row 2 · 210 Maple Crest/).selectOption('demo-p1');
    await ui.getByLabel(/Confirm obligation/).selectOption('facility-a');
    await ui.getByText(/Shared facility · property fields only/).waitFor();
    assert.match(await ui.innerText(), /VALUE pending/);
    assert.doesNotMatch(await ui.innerText(), /Annotation must remain private/);
    assert.equal(await ui.getByRole('checkbox').count(), 1);
    await fit();
    await click('Discard draft');
    await page.getByRole('button', { name: 'Return to Focus', exact: true }).first().click();
    assert.equal(await page.locator('#focus-task-title').innerText(), original);
    assert.deepEqual(errors, []);
    assert.ok(
      await page.evaluate(
        () =>
          ![...Object.values(localStorage), ...Object.values(sessionStorage)].some(
            (s) => s.includes('140000.12') || s.includes('Example statement'),
          ),
      ),
    );
    console.log(
      '[6C] Browser ' +
        width +
        ' · role, filters, shared edit, XLSX open, selective import, legacy mapping and Focus return passed',
    );
    await page.close();
  }
} finally {
  await browser.close();
}
