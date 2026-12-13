import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const base = process.env.BASE_URL ?? 'http://127.0.0.1:4173';
assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'notice-parity-'));
const shots = 'playwright-artifacts/notices';
fs.mkdirSync(shots, { recursive: true });
const hash = (data) => createHash('sha256').update(data).digest('hex');
const pin = 'd1c01a334e3c0a2b2c272cedc602569ef5002522';
const reference = {};
// Test only. Fetch pinned public source before starting the isolated browser.
// No V1 app, staff connection, external asset request or saved records are loaded.
for (const [file, digest] of Object.entries({
  'generator.html': '760823d4d602e0e79a833eee423b51be825acf43872ef2b0885750104a414824',
  'notice-statement.js': '728dbdc94e76feaf3d579266fff9658f2cd7c4d30042b35c5f03fa1d3dab360e',
  'editor-command.css': 'd3785f0f09965fad3cdaf6067aa31d60574e582dd46cdbc31892607bae9948a1',
  'editor-polish.css': '1a217ed13a0262c80bf183952ade88054513252bee5b2bf4e1df2e36abd69c37',
  'notice-readiness.css': '5ec925a3547430245506a4dfb2824a552f1f6464fcb32587248acd84ab8d9f99',
  'vendor/html2canvas-1.4.1.min.js': 'e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb',
  'vendor/jspdf-2.5.1.umd.min.js': '98ccf17aa10c20bb1301762618fcc9b6ab3a4e7f26b6071d64d0b41154df3875',
  'vendor/jszip-3.10.1.min.js': 'acc7e41455a80765b5fd9c7ee1b8078a6d160bbbca455aeae854de65c947d59e',
})) {
  const bytes = file.startsWith('vendor/')
    ? fs.readFileSync('dist/notices/' + file)
    : process.env.NOTICE_V1_DIR
      ? fs.readFileSync(path.join(process.env.NOTICE_V1_DIR, file))
      : execFileSync('curl', [
          '--retry',
          '3',
          '-fsS',
          `https://raw.githubusercontent.com/huzshk0707/Oaktown-ops/${pin}/${file}`,
        ]);
  assert.equal(hash(bytes), digest, file);
  reference[file] = bytes.toString();
}

const fixture = {
  selected: 'n0',
  properties: [],
  notices: Array.from({ length: 9 }, (_, i) => ({
    id: 'n' + i,
    tenant: `Resident ${i + 1} Example`,
    street: `${101 + Math.max(0, i - 1)} Fictional Way`,
    cityline: 'Example City, KY 40001',
    owner: 'Fictional Owner dba Test Rentals',
    firmSender: i === 0 ? 'Override LLC' : '',
    noticeDate: '2026-12-13',
    charges: Array.from({ length: i === 0 ? 19 : 1 }, (_, j) => ({
      id: 'r' + j,
      dueDate: '2026-12-01',
      category: 'RENT',
      description: 'Example rent',
      status: 'PAST DUE',
      amount: '105.00',
      amountDue: '100.25',
    })),
  })),
};
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 960 },
  permissions: ['clipboard-read', 'clipboard-write'],
});
await context.route('**/*', (route) => {
  const url = new URL(route.request().url());
  if (url.origin !== base) return route.abort();
  if (url.pathname.startsWith('/reference/')) {
    const file = url.pathname.slice(11);
    return route.fulfill({
      body: reference[file],
      contentType: file.endsWith('html') ? 'text/html' : file.endsWith('js') ? 'text/javascript' : 'text/css',
    });
  }
  return route.continue();
});
const errors = [];
const button = (page, name) => page.getByRole('button', { name, exact: true });
const screen = await context.newPage();
screen.setDefaultTimeout(7000);
screen.on('pageerror', (e) => errors.push(e.message));
screen.on('dialog', (dialog) => dialog.accept());
const step = (i) => screen.locator('.ns nav button').nth(i);
const shot = async (name) => {
  await screen.waitForTimeout(300);
  await screen.screenshot({ path: `${shots}/${name}.png` });
};
const jsonFile = async (obj) =>
  screen.getByLabel('Import batch file').setInputFiles({
    name: 'fictional.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(obj)),
  });
async function file(page, locator, name) {
  const pending = page.waitForEvent('download', { timeout: 120000 });
  await locator.click();
  const download = await pending;
  const dest = path.join(tmp, name);
  await download.saveAs(dest);
  return { filename: download.suggestedFilename(), dest };
}

async function documents() {
  const v1 = await context.newPage();
  v1.on('pageerror', (e) => errors.push(e.message));
  v1.on('dialog', (d) => d.accept());
  await v1.addInitScript(
    (value) => localStorage.setItem('oaktown_7day_notice_generator_v1', JSON.stringify(value)),
    fixture,
  );
  await v1.goto(base + '/reference/generator.html');
  await v1.locator('#tenant').waitFor();
  await v1.screenshot({ path: path.join(tmp, 'v1.png') });
  await jsonFile(fixture);
  await screen.getByLabel('Recipient name(s)', { exact: true }).waitFor();
  await step(2).click();
  const doc = screen.frameLocator('iframe[title="Document preview"]');
  await doc.locator('.sheet').first().waitFor();
  const text = async (frame) => frame.locator('.sheet').allTextContents();
  assert.deepEqual(await text(doc), await text(v1));
  assert.equal((await text(doc)).length, 3);
  assert.match((await text(doc))[0], /\$1,904\.75/);
  await shot('letter-review');
  let unapproved = false;
  screen.once('download', () => {
    unapproved = true;
  });
  screen.removeAllListeners('dialog');
  screen.once('dialog', (d) => d.dismiss());
  await button(screen, 'Download property PDF').click();
  assert.ok(!unapproved && (await button(screen, 'Download property PDF').isEnabled()));
  screen.on('dialog', (d) => d.accept());
  console.log('V1/V2 notice markup, three pages, recipient, balance, date and six ledger columns match.');
  const before = await file(v1, v1.locator('#downloadOne'), 'old.pdf');
  const after = await file(screen, button(screen, 'Download property PDF'), 'new.pdf');
  assert.equal(after.filename, '101 Fictional Way.pdf');
  assert.equal(after.filename, before.filename);
  compare(before.dest, after.dest, 3, '612 x 792', true);

  await button(screen, 'Firm Book').click();
  await v1.locator('#viewFirm').click();
  await doc.locator('.firm-entry').first().waitFor();
  for (const selector of ['.firm-sender', '.firm-address span', '.firm-piece-count']) {
    assert.deepEqual(
      await doc.locator(selector).allTextContents(),
      await v1.locator(selector).allTextContents(),
    );
  }
  assert.deepEqual(await doc.locator('.firm-piece-count').allTextContents(), ['8', '1']);
  assert.match(await doc.locator('.firm-sender').first().innerText(), /^Override LLC/);
  assert.match(await doc.locator('.firm-sender').nth(1).innerText(), /^Fictional Owner\n/);
  assert.deepEqual(
    await doc.locator('.firm-address span').allTextContents(),
    fixture.notices.flatMap((n) => [n.tenant, n.street, n.cityline]),
  );
  await shot('firm-book');
  const oldFirm = await file(v1, v1.locator('#downloadFirm'), 'old-firm.pdf');
  const newFirm = await file(screen, button(screen, 'Download Firm Book PDF'), 'new-firm.pdf');
  assert.equal(oldFirm.filename, newFirm.filename);
  compare(oldFirm.dest, newFirm.dest, 2, '792 x 612', true);

  await button(screen, 'Batch ZIP').click();
  const oldZip = await file(v1, v1.locator('#downloadBatch'), 'old.zip');
  const newZip = await file(screen, button(screen, 'Download batch ZIP'), 'new.zip');
  assert.equal(oldZip.filename, newZip.filename);
  const list = (f) => execFileSync('unzip', ['-Z1', f.dest], { encoding: 'utf8' }).trim().split('\n');
  const names = list(newZip);
  assert.deepEqual(names, list(oldZip));
  assert.equal(names.length, 9);
  assert.equal(names[1], '101 Fictional Way (2).pdf');
  for (const [i, name] of names.entries()) {
    const extract = (zip) => {
      const out = zip.dest + i + '.pdf';
      fs.writeFileSync(out, execFileSync('unzip', ['-p', zip.dest, name], { maxBuffer: 8e6 }));
      return out;
    };
    compare(extract(oldZip), extract(newZip), i === 0 ? 3 : 1, '612 x 792', false);
  }
  console.log('Both ZIPs contain the same 9 property filenames and 11 rendered pages.');
  await v1.close();
}

function compare(a, b, pages, size, ocr) {
  const info = (f) => execFileSync('pdfinfo', ['-f', '1', '-l', String(pages), f], { encoding: 'utf8' });
  for (const input of [a, b]) {
    const meta = info(input);
    assert.equal(Number(meta.match(/Pages:\s+(\d+)/)?.[1]), pages);
    assert.equal(meta.split(size + ' pts').length - 1, pages);
  }
  // V1 embeds JPEGs, so native text extraction alone is insufficient.
  const text = (f) => execFileSync('pdftotext', [f, '-']).toString();
  assert.equal(text(a), text(b));
  for (const input of [a, b]) execFileSync('pdftoppm', ['-r', '96', '-png', input, input]);
  for (let i = 1; i <= pages; i++) {
    const image = (f) => f + '-' + i + '.png';
    const digest = (f) => hash(fs.readFileSync(image(f)));
    assert.equal(digest(a), digest(b), `${path.basename(b)} page ${i} rendered pixels differ`);
    if (ocr) {
      const extract = (f) =>
        execFileSync('tesseract', [image(f), 'stdout', '--psm', '6'], {
          encoding: 'utf8',
          env: { ...process.env, OMP_THREAD_LIMIT: '1' },
        });
      const value = extract(a);
      assert.ok(value.trim());
      assert.equal(extract(b), value);
      console.log(path.basename(b), 'page', i, size, 'render', digest(b), 'OCR chars', value.length);
    }
  }
}
async function workflow() {
  const field = (name) => screen.getByLabel(name, { exact: true });
  const click = (name) => button(screen, name).click();
  const disabled = async (name) => assert.equal(await button(screen, name).isDisabled(), true, name);
  const csv =
    'Due Date,Category,Description,Status,Amount,Amount Due,Lease Title\n' +
    '12/01/2026,RENT,Private test memo,DUE,900,700,Other Street\n' +
    '12/03/2026,LATE_FEE,Source fee,DUE,15,15,Other Street';
  const shown = (value) => screen.getByText(value).first().waitFor();
  await field('Search properties and units').fill('Unit 204');
  await button(screen, 'Select matching').press('Enter');
  await field('Search properties and units').fill('Maple');
  await shown('1 outside this search');
  await click('Clear');
  await click('Paste list');
  const list = screen.getByLabel(/One property or unit/);
  await list.fill('Oakview\nEX-204\nEX-204\nUnmatched example');
  await click('Match list');
  await shown(/2 unresolved · 1 duplicates/);
  await disabled('Create drafts');
  await list.fill('Oakview\nEX-204');
  await click('Match list');
  await field('Match Oakview').selectOption('demo-u1');
  await click('Create drafts');
  await field('Recipient name(s)').waitFor();
  assert.equal(await field('Recipient name(s)').inputValue(), '');
  await screen.locator('.ns-issue').first().press('Enter');
  assert.equal(await screen.evaluate(() => document.activeElement.id), 'ns-tenant');
  await step(2).click();
  await disabled('Download property PDF');
  await click('Firm Book');
  await shown(/Entry 1 of 2/);
  await disabled('Download Firm Book PDF');
  await field('Recipient name(s)').fill('Example Occupant');
  await click('Apply and continue');
  await click('Edit selected draft');
  assert.equal(await field('Recipient name(s)').inputValue(), 'Example Occupant');
  await field('Selected draft').selectOption({ index: 1 });
  assert.equal(await field('Recipient name(s)').inputValue(), 'Morgan Ellis (Fictional)');
  await field('Notice date').fill('2026-12-13');
  await screen.getByText('Import statement CSV', { exact: true }).click();
  const raw = screen.getByLabel('Or paste statement rows');
  await raw.fill('not,a,ledger');
  await click('Preview statement');
  await shown(/CSV must contain/);
  await raw.fill(csv + '\n' + csv.split('\n')[2]);
  await click('Preview statement');
  await shown(/Possible duplicate/);
  await disabled('Apply reviewed charges');
  await field('Mailing street address').fill('100 Oakview Terrace Unit 204A');
  await shown(/Draft changed/);
  await field('Mailing street address').fill('100 Oakview Terrace Unit 204');
  await field('Statement file').setInputFiles({
    name: 'fixture.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  });
  await screen.waitForFunction((text) => document.querySelector('.ns-import textarea').value === text, csv);
  await click('Preview statement');
  await shown(/Lease title does not match/);
  await screen.getByLabel(/I verified the unit/).check();
  await click('Apply reviewed charges');
  await shown('$715.00 due');
  assert.equal(await raw.inputValue(), '');
  assert.ok(!JSON.stringify(await screen.evaluate(() => localStorage)).includes('Private test memo'));
  await screen.getByText('Import statement CSV', { exact: true }).click();
  await screen.locator('.ns h1').scrollIntoViewIfNeeded();
  await shot('edit-draft');
  await step(2).click();
  await click('Tenant message');
  const message = await field('Message from selected notice').inputValue();
  assert.match(message, /Morgan Ellis \(Fictional\) & All Occupants/);
  assert.match(message, /\$715\.00/);
  assert.doesNotMatch(message, /Current statement|PO Box 7/i);
  await click('Copy message');
  assert.equal(await screen.evaluate(() => navigator.clipboard.readText()), message);
  await click('Copy tenant email');
  assert.equal(await screen.evaluate(() => navigator.clipboard.readText()), 'morgan@example.invalid');
  await click('Batch ZIP');
  await disabled('Download batch ZIP');
  await screen.locator('summary', { hasText: 'Batch files' }).click();
  const saved = await file(screen, button(screen, 'Export JSON'), 'saved.json');
  const imported = JSON.parse(fs.readFileSync(saved.dest, 'utf8'));
  assert.equal(imported.notices.length, 2);
  assert.ok(!JSON.stringify(imported).includes('example.invalid'));
  const csvFile = await file(screen, button(screen, 'Mailing list CSV'), 'mailing.csv');
  assert.match(fs.readFileSync(csvFile.dest, 'utf8'), /\$715\.00/);
  await jsonFile({ notices: [imported.notices[0], imported.notices[0]] });
  await shown(/Import refused/);
  await screen.reload({ waitUntil: 'networkidle' });
  if (!(await screen.locator('.ns').count()))
    await screen.locator('aside button', { hasText: 'Notices' }).first().click();
  await shown('$715.00 due');
  await click('Duplicate draft');
  await click('Remove draft');
  await jsonFile(imported);
  await shown('$715.00 due');
  await screen.setViewportSize({ width: 390, height: 844 });
  await step(0).click();
  await shot('mobile-picker');
  await step(1).click();
  await shot('mobile-edit');
  await step(2).click();
  await click('Firm Book');
  await screen.frameLocator('iframe[title="Document preview"]').locator('.firm-entry').first().waitFor();
  await shot('mobile-firm');
  assert.ok(await screen.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const needsReview = structuredClone(fixture);
  Object.assign(needsReview.notices[0], { tenant: '', cityline: '', firmSender: '', owner: '' });
  await jsonFile(needsReview);
  await field('Recipient name(s)').waitFor();
  await step(2).click();
  await click('Firm Book');
  for (const [label, value, save] of [
    ['Recipient name(s)', 'First Example & Second Example', 'Apply and continue'],
    ['Mailing city, state and ZIP', 'Example City, KY 40001', 'Apply and continue'],
    ['Firm Book sender name', 'Explicit Example LLC', 'Confirm sender and continue'],
  ]) {
    await disabled('Download Firm Book PDF');
    await field(label).fill(value);
    await click(save);
  }
  const doc = screen.frameLocator('iframe[title="Document preview"]');
  await doc.locator('.firm-entry').first().waitFor();
  assert.match(await doc.locator('.firm-sender').first().innerText(), /^Explicit Example LLC/);
  assert.equal(
    await doc.locator('.firm-address span').first().textContent(),
    'First Example & Second Example',
  );
  const corrected = await file(screen, button(screen, 'Download Firm Book PDF'), 'corrected.pdf');
  assert.match(corrected.filename, /Oaktown_Firm_Book/);
  assert.ok(fs.statSync(corrected.dest).size > 10000);
  await screen.setViewportSize({ width: 1440, height: 960 });
  console.log(
    'Passed desktop/mobile search, ordered bulk resolution, guarded CSV, drafts, JSON, copy, missing recipients and corrected Firm Book download.',
  );
}

async function open() {
  await screen.goto(base + '/?stage=focus', { waitUntil: 'networkidle' });
  const original = await screen.locator('#focus-task-title').innerText();
  await screen.locator('aside button', { hasText: 'Notices' }).first().click();
  await screen.locator('.ns').waitFor();
  return original;
}
try {
  const original = await open();
  await shot('select-units');
  await workflow();
  await documents();
  await button(screen, 'Return to Focus').click();
  assert.equal(await screen.locator('#focus-task-title').innerText(), original);
  assert.deepEqual(errors, []);
  fs.rmSync(tmp, { recursive: true });
} catch (e) {
  console.error('Fictional comparison files:', tmp, errors);
  await shot('failure');
  throw e;
} finally {
  await browser.close();
}
