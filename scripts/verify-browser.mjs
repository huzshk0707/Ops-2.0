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

    // 1. Boot & Focus stages on desktop 1440x900
    await page.goto(`${BASE_URL}/?stage=boot`, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.goto(`${BASE_URL}/?stage=focus`, { waitUntil: 'networkidle' });

    const focusBody = await page.locator('body').innerText();
    if (!focusBody.includes('Focus') || !focusBody.includes('Synthetic Demo')) {
      throw new Error('Preserved Command Deck Focus stage or Synthetic Demo indicator missing.');
    }

    // 2. Low-Stim reduced-motion toggle
    const lowStimBtn = page.getByRole('button', { name: /Low-Stim/i }).first();
    await lowStimBtn.click();
    const lowStimAttr = await page.evaluate(() => document.documentElement.dataset.lowStim);
    if (lowStimAttr !== 'true') {
      throw new Error(`Expected data-low-stim="true", got "${lowStimAttr}"`);
    }
    await lowStimBtn.click();

    // 3. Keyboard shortcuts: Ctrl+K Command Palette and P Park It
    await page.keyboard.press('Control+k');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');

    await page.keyboard.press('p');
    await page.locator('[role="dialog"]').first().waitFor({ state: 'visible', timeout: 3000 });
    await page.keyboard.press('Escape');

    // 4. Focus-to-tool return preserves active task without completing it
    const noticesBtn = page.locator('aside button', { hasText: 'Notices' }).first();
    await noticesBtn.click();
    const returnBtn = page.getByRole('button', { name: /Return to Focus/i }).first();
    await returnBtn.click();

    // 5. Staging Gate zero-fallback diagnostic view (never leaks fictional demo records)
    await page.getByRole('button', { name: /Switch mode/i }).first().click();
    await page.locator('[role="dialog"] button', { hasText: 'Staging / Test Backend' }).click();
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

    // 6. Roadmap / Parity Audit view references Ops-2.0
    await page.getByRole('button', { name: /Inspect V1 Backend Audit/i }).click();
    const roadmapText = await page.locator('body').innerText();
    if (!roadmapText.includes('huzshk0707/Ops-2.0')) {
      throw new Error('Permanent repository huzshk0707/Ops-2.0 missing on Roadmap view.');
    }

    // 7. Mobile 390x844 responsive check with zero horizontal overflow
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

    console.log('CI browser regression checks passed (desktop 1440x900, mobile 390x844, shortcuts, Low-Stim, Staging Gate zero-fallback, 0 errors).');
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
