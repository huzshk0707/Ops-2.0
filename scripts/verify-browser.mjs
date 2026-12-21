import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { verifyAppearance } from './verify-appearance.mjs';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';
const ARTIFACTS_DIR = path.resolve(process.cwd(), process.env.PLAYWRIGHT_ARTIFACTS_DIR || 'playwright-artifacts');

function assert(condition, message) {
  if (!condition) {
    throw new Error(`ASSERTION FAILED: ${message}`);
  }
}

async function main() {
  const launchOptions = { headless: true };
  if (process.env.PLAYWRIGHT_EXECUTABLE_PATH) {
    launchOptions.executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH;
  }

  const browser = await chromium.launch(launchOptions);
  const consoleErrors = [];
  const pageErrors = [];
  let context = null;
  let page = null;
  let failed = false;

  try {
    await verifyAppearance(browser, BASE_URL);
    context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Optional offline rehearsal. Only the external font stylesheet is replaced.
    if(process.env.OAK_OFFLINE==='1')await context.route('https://fonts.googleapis.com/**',route=>route.fulfill({contentType:'text/css',body:''}));
    await context.tracing.start({ screenshots: true, snapshots: true });
    page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // 1. Boot & Scan stages on desktop 1440x900 (fictional Synthetic Demo only)
    await page.goto(`${BASE_URL}/?stage=boot`, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${BASE_URL}/?stage=scan`, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: /Triage tonight’s queue/i }).waitFor({ state: 'visible', timeout: 5000 });

    // 2. Reviewed Capture / Intake modal: consent cannot be bypassed, creates exact task once, survives refresh
    const createdTitle = 'Fictional CI Intake Verification Task';
    await page.locator('[data-testid="open-intake-capture-btn"]').click();
    const intakeDialog = page.getByRole('dialog', { name: 'Reviewed Task Capture and Intake' });
    await intakeDialog.waitFor({ state: 'visible', timeout: 5000 });

    await intakeDialog.getByLabel(/Source Attribution Label/i).fill('Fictional CI Staff Note · 09:30 ET');
    await intakeDialog.getByLabel(/Verbatim Source Evidence Excerpt/i).fill(
      'Staff note: verify fictional hallway light fixture in Maple Court',
    );
    await intakeDialog.getByLabel(/Task Title/i).fill(createdTitle);
    await intakeDialog.getByLabel(/Concrete Next Action/i).fill('Inspect fictional fixture and log status');

    const intakeSubmit = intakeDialog.getByRole('button', { name: /Confirm & Save Reviewed Task/i });
    assert(await intakeSubmit.isDisabled(), 'Intake submit button must stay disabled until review consent is checked.');

    await intakeDialog.getByRole('checkbox', { name: /I reviewed the exact task fields/i }).check();
    assert(!(await intakeSubmit.isDisabled()), 'Intake submit button must enable after review consent is checked.');
    await intakeSubmit.click();

    await intakeDialog.waitFor({ state: 'hidden', timeout: 5000 });
    await page.locator('[data-testid="execution-feedback-banner"]').waitFor({ state: 'visible', timeout: 5000 });

    // Verify actual task record created in Full List (not just a toast), unique (count=1), and capture its task code
    await page.getByRole('button', { name: /^Full List$/ }).click();
    await page.getByRole('heading', { name: /All Operations Tasks/i }).waitFor({ state: 'visible', timeout: 5000 });
    const createdRows = page.locator('tbody tr', { hasText: createdTitle });
    assert((await createdRows.count()) === 1, `Expected exactly 1 row for "${createdTitle}", found ${await createdRows.count()}`);
    const createdTaskCode = (await createdRows.first().locator('td').nth(1).innerText()).trim();
    assert(createdTaskCode.length > 0, 'Created task must display a non-empty task code.');

    // Refresh persistence check: created task with exact code survives full reload
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByRole('button', { name: /^Full List$/ }).click();
    const reloadedRow = page.locator('tbody tr', { hasText: createdTitle });
    assert((await reloadedRow.count()) === 1, 'Created task must persist across browser reload.');
    assert(
      (await reloadedRow.first().locator('td').nth(1).innerText()).trim() === createdTaskCode,
      'Created task code must match across reload.',
    );

    // 3. Reviewed Task Edit in Task Inspector Drawer: consent cannot be bypassed, updates exact task & version
    const editedTitle = 'Fictional CI Intake Verification Task (Edited)';
    await reloadedRow.first().getByRole('button', { name: /^Inspect$/ }).click();
    const inspector = page.getByRole('dialog', { name: 'Reviewed Task Inspector' });
    await inspector.waitFor({ state: 'visible', timeout: 5000 });

    const beforeHeaderMeta = await inspector.locator('p').first().innerText();
    assert(beforeHeaderMeta.includes(createdTaskCode), `Inspector header must match task code ${createdTaskCode}.`);

    await inspector.getByLabel(/Task Title/i).fill(editedTitle);
    await inspector.getByLabel(/^Notes$/i).fill('Fictional CI reviewed edit note');

    const saveEditBtn = inspector.getByRole('button', { name: /Save Reviewed Task Edit/i });
    assert(await saveEditBtn.isDisabled(), 'Task edit submit button must stay disabled until review consent is checked.');
    await inspector.getByRole('checkbox', { name: /I reviewed the exact task changes/i }).check();
    assert(!(await saveEditBtn.isDisabled()), 'Task edit submit button must enable after review consent is checked.');
    await saveEditBtn.click();

    await inspector.getByRole('heading', { name: editedTitle }).waitFor({ state: 'visible', timeout: 5000 });
    const afterHeaderMeta = await inspector.locator('p').first().innerText();
    assert(afterHeaderMeta !== beforeHeaderMeta, 'Task version in inspector header must advance after edit.');

    // 4. Record Work with Performer Attribution: Huzy included in Personal EOD; Leslie & Garry strictly excluded
    await inspector.getByRole('button', { name: /^Record Work$/ }).click();
    const huzyWork = 'Huzy verified fictional deposit receipt in REI Hub';
    const leslieWork = 'Leslie approved fictional owner addendum';
    const garryWork = 'Garry inspected fictional hallway sensor';

    await inspector.getByLabel(/Performer Attribution/i).selectOption('Huzy');
    await inspector.getByLabel(/Work Performed Summary/i).fill(huzyWork);
    await inspector.getByLabel(/Minutes/i).fill('15');
    await inspector.getByRole('button', { name: /Record Work for Huzy/i }).click();

    await inspector.getByLabel(/Performer Attribution/i).selectOption('Leslie');
    await inspector.getByLabel(/Work Performed Summary/i).fill(leslieWork);
    await inspector.getByRole('button', { name: /Record Work for Leslie/i }).click();

    await inspector.getByLabel(/Performer Attribution/i).selectOption('Garry');
    await inspector.getByLabel(/Work Performed Summary/i).fill(garryWork);
    await inspector.getByRole('button', { name: /Record Work for Garry/i }).click();

    // 5. Non-destructive Archive -> Archived filter -> Restore preserving exact saved status
    await inspector.getByRole('button', { name: /History & Archive/i }).click();
    const archiveBtn = inspector.getByRole('button', { name: /Confirm Archive Task/i });
    assert(await archiveBtn.isDisabled(), 'Archive button must stay disabled until a review reason is entered.');
    await inspector.getByLabel(/Archive or restore review reason/i).fill('Fictional CI non-destructive archive check');
    await archiveBtn.click();

    // Header reflects archived state with status preserved, then close drawer
    await inspector.getByText(/ARCHIVED \(STATUS PRESERVED\)/i).waitFor({ state: 'visible', timeout: 5000 });
    await inspector.getByRole('button', { name: /Close task inspector/i }).click();
    await inspector.waitFor({ state: 'hidden', timeout: 5000 });

    // Confirm removed from Active list and visible under Archived filter with Open status preserved
    assert(
      (await page.locator('tbody tr', { hasText: editedTitle }).count()) === 0,
      'Archived task must not appear in Active task filter.',
    );
    await page.getByRole('button', { name: /^Archived \(/i }).click();
    const archivedRow = page.locator('tbody tr', { hasText: editedTitle });
    assert((await archivedRow.count()) === 1, 'Archived task must appear in Archived filter.');
    const archivedRowStatus = (await archivedRow.first().locator('td').nth(4).innerText()).trim();
    assert(archivedRowStatus === 'Open', `Expected archived task status "Open" preserved, got "${archivedRowStatus}".`);

    // Restore via Inspector -> History & Restore and confirm back in Active filter with Open status preserved
    await archivedRow.first().getByRole('button', { name: /^Inspect$/ }).click();
    await inspector.waitFor({ state: 'visible', timeout: 5000 });
    await inspector.getByRole('button', { name: /History & Restore/i }).click();
    await inspector.getByLabel(/Archive or restore review reason/i).fill('Fictional CI restore verification');
    await inspector.getByRole('button', { name: /Confirm Restore from Archive/i }).click();
    await inspector.getByRole('button', { name: /Close task inspector/i }).click();
    await inspector.waitFor({ state: 'hidden', timeout: 5000 });

    await page.getByRole('button', { name: /^Active$/ }).click();
    const restoredRow = page.locator('tbody tr', { hasText: editedTitle });
    assert((await restoredRow.count()) === 1, 'Restored task must reappear in Active filter.');
    assert(
      (await restoredRow.first().locator('td').nth(4).innerText()).trim() === 'Open',
      'Restored task must preserve its prior Open status.',
    );

    // Verify Personal EOD in Debrief includes Huzy and strictly excludes Leslie and Garry
    await page.getByRole('button', { name: /Return to Command Deck/i }).click();
    await page.locator('aside button', { hasText: /Debrief/i }).first().click();
    await page.getByRole('heading', { name: /Review end-of-day handoff/i }).waitFor({ state: 'visible', timeout: 5000 });
    const eodDraft = await page.getByLabel(/Editable end-of-day report draft/i).inputValue();
    assert(eodDraft.includes(huzyWork), 'Personal EOD draft must include Huzy recorded work.');
    assert(!eodDraft.includes(leslieWork), 'Personal EOD draft must strictly exclude Leslie recorded work.');
    assert(!eodDraft.includes(garryWork), 'Personal EOD draft must strictly exclude Garry recorded work.');

    // 6. Reviewed SOD Modal opens on Scan stage, consent cannot be bypassed, approves into Focus
    await page.locator('aside button', { hasText: /Scan/i }).first().click();
    await page.locator('[data-testid="approve-sod-primary-btn"]').click();
    const sodDialog = page.getByRole('dialog', { name: 'Reviewed Start-of-Day Plan Approval' });
    await sodDialog.waitFor({ state: 'visible', timeout: 5000 });

    const sodPreviewText = await sodDialog.locator('[data-testid="sod-draft-preview"]').innerText();
    assert(
      sodPreviewText.includes("Hope you're doing well!"),
      'SOD draft preview must include established greeting wording.',
    );

    const sodApproveBtn = sodDialog.getByRole('button', { name: /Approve SOD & Enter Focus/i });
    assert(await sodApproveBtn.isDisabled(), 'SOD approve button must stay disabled until review consent is checked.');
    await sodDialog.getByRole('checkbox', { name: /I reviewed the exact SOD draft text/i }).check();
    assert(!(await sodApproveBtn.isDisabled()), 'SOD approve button must enable after review consent is checked.');
    await sodApproveBtn.click();

    await sodDialog.waitFor({ state: 'hidden', timeout: 5000 });
    const focusHeading = page.locator('#focus-task-title');
    await focusHeading.waitFor({ state: 'visible', timeout: 5000 });
    const focusBody = await page.locator('body').innerText();
    assert(focusBody.includes('Synthetic Demo'), 'Synthetic Demo operating mode label must be visible.');

    const initialFocusTitle = (await focusHeading.innerText()).trim();
    assert(initialFocusTitle.length > 0, 'Focus stage must display an active task title.');

    // 7. Focus Defer + 120s Undo and Complete + 120s Undo (verify actual before/after task state)
    await page.getByRole('button', { name: /^Defer$/ }).click();
    await page.getByRole('button', { name: /Confirm Defer to/i }).click();
    await page.getByRole('button', { name: /Undo \(/i }).waitFor({ state: 'visible', timeout: 5000 });
    const afterDeferTitle = (await focusHeading.innerText()).trim();
    assert(afterDeferTitle !== initialFocusTitle, 'Deferring active task must advance Focus to the next task.');
    await page.getByRole('button', { name: /Undo \(/i }).click();
    assert(
      (await focusHeading.innerText()).trim() === initialFocusTitle,
      '120s Undo after Defer must restore the exact previous active task.',
    );

    await page.getByRole('button', { name: /Mark Done/i }).click();
    await page.getByLabel(/Completion summary for personal EOD/i).fill('Fictional CI completion check');
    await page.getByRole('button', { name: /Confirm Done & Log to EOD/i }).click();
    await page.getByRole('button', { name: /Undo \(/i }).waitFor({ state: 'visible', timeout: 5000 });
    const afterCompleteTitle = (await focusHeading.innerText()).trim();
    assert(afterCompleteTitle !== initialFocusTitle, 'Completing active task must advance Focus to the next task.');
    await page.getByRole('button', { name: /Undo \(/i }).click();
    assert(
      (await focusHeading.innerText()).trim() === initialFocusTitle,
      '120s Undo after Complete must restore the exact previous active task.',
    );

    // 8. Focus-to-tool return preserves active task without completing it
    await page.locator('aside button', { hasText: 'Notices' }).first().click();
    await page.getByRole('button', { name: /Return to Focus/i }).first().click();
    assert(
      (await focusHeading.innerText()).trim() === initialFocusTitle,
      'Returning from linked operational tool must preserve the exact active Focus task.',
    );

    // 9. Low-Stim reduced-motion toggle & keyboard shortcuts (Ctrl+K, P, Escape)
    const lowStimBtn = page.getByRole('button', { name: /Low-Stim/i }).first();
    await lowStimBtn.click();
    const lowStimAttr = await page.evaluate(() => document.documentElement.dataset.lowStim);
    assert(lowStimAttr === 'true', `Expected data-low-stim="true", got "${lowStimAttr}".`);
    await lowStimBtn.click();

    await page.keyboard.press('Control+k');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'hidden', timeout: 3000 });

    await page.keyboard.press('p');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'hidden', timeout: 3000 });

    // 10. Operating Mode modal: Staging Write-Test locked OFF, Live disabled, Staging Gate zero-fallback
    await page.getByRole('button', { name: /Switch mode/i }).first().click();
    const writeTestCard = page.locator('[data-testid="mode-card-staging-write-test"]');
    assert(await writeTestCard.isDisabled(), 'Staging Write-Test card MUST be disabled by default in CI/preview.');
    const liveCard = page.locator('[data-testid="mode-card-live-operations"]');
    assert(await liveCard.isDisabled(), 'Live Operations card MUST remain hard-disabled.');

    await page.locator('[data-testid="mode-card-staging-readonly"]').click();
    await page.locator('[role="dialog"] button', { hasText: /^Done$/ }).click();
    const gate = page.locator('[data-testid="staging-zero-fallback-gate"]');
    await gate.waitFor({ state: 'visible', timeout: 5000 });
    const gateText = await page.locator('body').innerText();
    assert(!gateText.includes('Morgan Ellis'), 'Fictional demo record leaked into Staging Gate view.');
    assert(
      gateText.includes('plfzlbuoqqxfckslfrev.supabase.co'),
      'Pinned staging host plfzlbuoqqxfckslfrev.supabase.co missing from Staging Gate view.',
    );

    // 11. Roadmap / Parity Audit view references permanent repo Ops-2.0
    await page.getByRole('button', { name: /Inspect V1 Backend Audit/i }).click();
    const roadmapText = await page.locator('body').innerText();
    assert(roadmapText.includes('huzshk0707/Ops-2.0'), 'Permanent repository huzshk0707/Ops-2.0 missing on Roadmap view.');

    // 12. Mobile 390x844 responsive check with <= 4px horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/?stage=focus`, { waitUntil: 'networkidle' });
    await page.locator('#focus-task-title').waitFor({ state: 'visible', timeout: 5000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    assert(overflow <= 4, `Mobile horizontal overflow detected: ${overflow}px`);

    assert(
      consoleErrors.length === 0 && pageErrors.length === 0,
      `Browser runtime errors detected: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)}`,
    );

    console.log(
      'CI browser regression checks passed (desktop 1440x900, mobile 390x844, reviewed Capture/Edit/Work/EOD/Archive/Restore/SOD/Defer/Complete/Undo/Focus-return/Mode-locks/Staging-Gate, 0 errors).',
    );
  } catch (err) {
    failed = true;
    try {
      fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
      if (page && !page.isClosed()) {
        await page.screenshot({
          path: path.join(ARTIFACTS_DIR, 'failure-screenshot.png'),
          fullPage: true,
        });
      }
      if (context) {
        await context.tracing.stop({ path: path.join(ARTIFACTS_DIR, 'trace.zip') });
      }
      console.error(`Saved sanitized failure screenshot and Playwright trace to ${ARTIFACTS_DIR}`);
    } catch (artifactErr) {
      console.error('Could not save failure artifacts:', artifactErr);
    }
    throw err;
  } finally {
    if (!failed && context) {
      await context.tracing.stop().catch(() => {});
    }
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
