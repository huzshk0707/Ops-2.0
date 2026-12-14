import assert from 'node:assert/strict';
export async function testOperations(page, open, click, shot, width) {
  await open('Listings & Leads');
  const frame = page.frameLocator('iframe[title="Workflow tools"]');
  const id = (key) => frame.locator('#' + key);
  const btn = (root, name) => root.getByRole('button', { name, exact: true });
  for (const [area, title, count, key] of [
    ['listings', 'Listings', 5, 'listing-address'],
    ['leads', 'Lead handling', 5, 'lead-thread'],
    ['applications', 'Applications', 7, 'application-property'],
  ]) {
    await btn(frame, title).click();
    const root = id(area + '-workflow');
    await btn(root, 'Reviewed · next').click();
    await root
      .locator('.guide-progress-row')
      .filter({ hasText: '1 of ' + count })
      .waitFor();
    if (area === 'listings') await shot('guides');
    await btn(root, 'View all').click();
    assert.equal(await root.locator('.guide-step-card:visible').count(), count);
    if (area === 'applications') {
      await btn(root, 'Prepare deposit packet').click();
      await page.frameLocator('iframe[title="Lease tools"]').locator('#deposit-address').waitFor();
      await click('Back to application guide');
    }
    await btn(root, 'One step').click();
    await btn(root, 'Build prompt').click();
    await id(key).fill('Fictional test context');
    await btn(root, 'Continue').click();
    await btn(root, 'Back').click();
    assert.equal(await id(key).inputValue(), 'Fictional test context');
  }
  await open('Portfolio');
  await click('Reference library');
  await page.getByText('No files cataloged.').waitFor();
  await click('Bill reminders');
  const record = id('bill-attention').locator('[data-bill-action=update]').first();
  await record.waitFor();
  await shot('bills');
  await id('bill-attention').locator('[data-bill-action=sod]').first().click();
  await id('bill-status').filter({ hasText: 'demo queue' }).waitFor();
  await record.click();
  await id('bill-cancel').click();
  await record.click();
  await id('bill-save').click();
  await id('bill-status').filter({ hasText: 'saved and verified' }).waitFor();
  await record.click();
  await id('bill-action').selectOption('verified');
  await id('bill-note').fill('Fictional confirmation');
  await id('bill-save').click();
  await id('bill-month-summary').filter({ hasText: '1 of 1' }).waitFor();
  const download = page.waitForEvent('download');
  await id('bill-calendar').click();
  assert.match((await download).suggestedFilename(), /\.ics$/);
  await click('Backlog import');
  const manifest = {
    schema_version: 'oaktown.master-backlog.v1',
    batch_ref: 'master-backlog-20991231',
    entries: [
      {
        task_code: 'W93',
        task_title: 'Fictional parent',
        status: 'pending',
        priority: 'normal',
        work_level: 'Renewals',
        source_ref: 'Active Tasks!A9:L9',
      },
      {
        task_code: 'M92',
        task_title: 'Fictional follow-up',
        status: 'waiting',
        priority: 'high',
        work_level: 'Renewals',
        parent_code: 'W93',
        waiting_on: 'Fictional person',
        source_ref: 'Active Tasks!A10:L10',
      },
    ],
  };
  const input = id('backlog-import-input'),
    save = id('backlog-import-save');
  await input.fill(JSON.stringify(manifest));
  await id('backlog-import-preview').click();
  assert.equal(await save.isDisabled(), true);
  await id('cancel-import').click();
  assert.equal(await input.inputValue(), '');
  for (const replay of [false, true]) {
    await input.fill(JSON.stringify(manifest));
    await id('backlog-import-preview').click();
    await id('backlog-import-status').filter({ hasText: 'Preview ready' }).waitFor();
    await id('backlog-import-reviewed').check();
    await id('backlog-import-confirmation').fill('IMPORT ' + manifest.batch_ref);
    await save.click();
    const message = await id('backlog-import-status').innerText();
    assert.match(message, replay ? /already imported/ : /Verified 2/);
  }
  manifest.entries[0].task_title = 'Changed';
  await input.fill(JSON.stringify(manifest));
  await id('backlog-import-preview').click();
  await id('backlog-import-status').filter({ hasText: 'already used' }).waitFor();
  assert.equal(await save.isDisabled(), true);
  console.log(
    '3C guides, application handoff, reminders, calendar, library and controlled import passed',
    width,
  );
}
