import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { leaseFlow } from './lease-browser.mjs';
const run = (command, ...args) => execFileSync(command, args, { maxBuffer: 64 * 1024 * 1024 });
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function comparePdf(a, b, count) {
  const info = (file) =>
    run('pdfinfo', '-box', file)
      .toString()
      .split('\n')
      .filter((x) => /^(Pages|Page size|Page rot|MediaBox|CropBox)/.test(x));
  assert.deepEqual(info(a), info(b));
  assert.equal(+info(a)[0].split(':')[1], count);
  const bbox = (file) => run('pdftotext', '-bbox-layout', file, '-').toString().split('<body>')[1];
  assert.ok(bbox(a) && bbox(a) === bbox(b), 'Text and positions ' + b);
  for (let i = 1; i <= count; i++) {
    const render = (file) =>
      digest(run('pdftoppm', '-f', String(i), '-l', String(i), '-singlefile', '-r', '110', file));
    const hash = render(a);
    assert.equal(hash, render(b));
    console.log('Matched text, bounds and render', path.basename(b), i, hash);
  }
}
export async function compareLeases(browser, base, dir) {
  const pin = process.env.NOTICE_V1_DIR || 'v1-reference';
  const manifest = JSON.parse(fs.readFileSync('scripts/v1-documents.json'));
  for (const [name, hash] of Object.entries(manifest))
    assert.equal(digest(fs.readFileSync(path.join(pin, name))), hash, name);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('dialog', (d) => d.accept());
  await page.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.origin !== new URL(base).origin) return route.abort();
    const name = u.pathname.replace(/^\/(operations|notices)\//, '');
    if (Object.hasOwn(manifest, name)) return route.fulfill({ path: path.join(pin, name) });
    return route.continue();
  });
  await page.goto(base + '/?stage=focus');
  await page.locator('aside button:visible', { hasText: 'Leases & Renewals' }).first().click();
  await leaseFlow(page, dir, 'v1');
  await page.close();
  for (const [file, n] of [
    ['renewal', 5],
    ['condition', 1],
    ['page8', 1],
  ])
    comparePdf(dir + '/v1-' + file + '.pdf', dir + '/v2-' + file + '.pdf', n);
  const entries = (file) => run('unzip', '-Z1', file).toString().trim().split('\n').sort();
  function match(a, b) {
    const names = entries(a);
    assert.deepEqual(names, entries(b));
    for (const name of names) {
      const extract = (file) => run('unzip', '-p', file, name.replaceAll('[', '[[]'));
      if (name.endsWith('.docx')) {
        for (const version of ['v1', 'v2'])
          fs.writeFileSync(dir + '/' + version + '.docx', extract(version === 'v1' ? a : b));
        match(dir + '/v1.docx', dir + '/v2.docx');
      } else assert.equal(digest(extract(a)), digest(extract(b)), name);
    }
    console.log('Matched all uncompressed members', b, names.length);
  }
  match(dir + '/v1-packet.zip', dir + '/v2-packet.zip');
  assert.match(run('unzip', '-p', dir + '/v2.docx', 'word/document.xml').toString(), /Example Applicant/);
  if (spawnSync('libreoffice', ['--version']).status === 0) {
    run(
      'libreoffice',
      '-env:UserInstallation=file://' + path.resolve(dir, 'office'),
      '--headless',
      '--convert-to',
      'pdf',
      '--outdir',
      dir,
      dir + '/v1.docx',
      dir + '/v2.docx',
    );
    const pages = Number(
      run('pdfinfo', dir + '/v1.pdf')
        .toString()
        .match(/Pages:\s+(\d+)/)[1],
    );
    comparePdf(dir + '/v1.pdf', dir + '/v2.pdf', pages);
  } else if (process.env.CI) throw Error('Install LibreOffice Writer for visual comparison');
}
