import { chromium } from 'playwright';

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:4173';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const consoleErrors = [];
  const pageErrors = [];

  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(String(err));
    });

    // 1. Boot & Scan stages on desktop 1440x900
    await page.goto(`${BASE_URL}/?stage=boot`, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${BASE_URL}/?stage=scan`, { waitUntil: 'networkidle' });

    // 2. Reviewed Capture / Intake modal opens & creates a reviewed task
    await page.locator('[data-testid="open-intake-capture-btn"]').click();
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.getByLabel(/Task Title/i).fill('Fictional CI Intake Verification Task');
    await page.getByLabel(/Evidence Excerpt/i).fill('Staff note: verify fictional hallway light fixture');
    await page.getByLabel(/I have reviewed/i).check();
    await page.getByRole('button', { name: /Save Reviewed Task/i }).click();
    await page.locator('[data-testid="execution-feedback-banner"]').waitFor({ state: 'visible', timeout: 3000 });

    // 3. Reviewed SOD Modal opens & approves into Focus
    await page.locator('[data-testid="approve-sod-primary-btn"]').click();
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.getByLabel(/I have reviewed this exact SOD plan text/i).check();
    await page.getByRole('button', { name: /Approve SOD & Enter Focus/i }).click();

    const focusBody = await page.locator('body').innerText();
    if (!focusBody.includes('Focus') || !focusBody.includes('Synthetic Demo')) {
      throw new Error('Preserved Command Deck Focus stage or Synthetic Demo indicator missing.');
    }

    // 4. Task Inspector Drawer: Edit & Record Work (Huzy + Leslie attribution)
    await page.locator('[data-testid="focus-inspect-edit-btn"]').click();
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.getByRole('tab', { name: /Record Work/i }).click();
    await page.getByLabel(/Work Summary/i).fill('Verified fictional balance sheet in REI Hub');
    await page.getByRole('button', { name: /Save Work Activity/i }).click();
    await page.keyboard.press('Escape');

    // 5. Low-Stim reduced-motion toggle
    const lowStimBtn = page.getByRole('button', { name: /Low-Stim/i }).first();
    await lowStimBtn.click();
    const lowStimAttr = await page.evaluate(() => document.documentElement.dataset.lowStim);
    if (lowStimAttr !== 'true') {
      throw new Error(`Expected data-low-stim="true", got "${lowStimAttr}"`);
    }
    await lowStimBtn.click();

    // 6. Keyboard shortcuts: Ctrl+K Command Palette and P Park It
    await page.keyboard.press('Control+k');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');

    await page.keyboard.press('p');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');

    // 7. Focus-to-tool return preserves active task without completing it
    const noticesBtn = page.locator('aside button', { hasText: 'Notices' }).first();
    await noticesBtn.click();
    const returnBtn = page.getByRole('button', { name: /Return to Focus/i }).first();
    await returnBtn.click();

    // 8. Operating Mode modal: Staging Write-Test locked OFF by default + Live Operations disabled + Staging Gate zero-fallback
    await page.getByRole('button', { name: /Switch mode/i }).first().click();
    const writeTestCard = page.locator('[data-testid="mode-card-staging-write-test"]');
    if (!(await writeTestCard.isDisabled())) {
      throw new Error('Staging Write-Test card MUST be disabled by default in CI/preview!');
    }
    const liveCard = page.locator('[data-testid="mode-card-live-operations"]');
    if (!(await liveCard.isDisabled())) {
      throw new Error('Live Operations card MUST remain hard-disabled!');
    }
    await page.locator('[data-testid="mode-card-staging-readonly"]').click();
    await page.locator('[role="dialog"] button', { hasText: /^Done$/ }).click();
    const gate = page.locator('[data-testid="staging-zero-fallback-gate"]');
    await gate.waitFor({ state: 'visible', timeout: 3000 });
    const gateText = await page.locator('body').innerText();
    if (gateText.includes('Morgan Ellis')) {
      throw new Error('Fictional demo record leaked into Staging Gate view!');
    }
    if (!gateText.includes('plfzlbuoqqxfckslfrev.supabase.co')) {
      throw new Error('Pinned staging host plfzlbuoqqxfckslfrev.supabase.co missing from Staging Gate view.');
    }

    // 9. Roadmap / Parity Audit view references Ops-2.0
    await page.getByRole('button', { name: /Inspect V1 Backend Audit/i }).click();
    const roadmapText = await page.locator('body').innerText();
    if (!roadmapText.includes('huzshk0707/Ops-2.0')) {
      throw new Error('Permanent repository huzshk0707/Ops-2.0 missing on Roadmap view.');
    }

    // 10. Mobile 390x844 responsive check with zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(`${BASE_URL}/?stage=focus`, { waitUntil: 'networkidle' });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    if (overflow > 4) {
      throw new Error(`Mobile horizontal overflow detected: ${overflow}px`);
    }

    if (consoleErrors.length > 0 || pageErrors.length > 0) {
      throw new Error(
        `Browser runtime errors detected: console=${JSON.stringify(consoleErrors)} page=${JSON.stringify(pageErrors)}`,
      );
    }

    console.log('CI browser regression checks passed (desktop 1440x900, mobile 390x844, Phase 1C-A Capture/SOD/Work, Write-Test OFF default, Staging Gate zero-fallback, 0 errors).');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
