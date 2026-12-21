import assert from 'node:assert/strict';

export async function verifyAppearance(browser, base) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ contentType: 'text/css', body: '' }),
  );
  try {
    await page.goto(base + '/?stage=boot');
    const picker = page.getByLabel('Appearance theme');
    const begin = page.getByRole('button', { name: 'Begin Scan' });
    const lowStim = page.getByRole('button', { name: /Low-Stim/ });
    assert.equal(await picker.inputValue(), 'doom');
    const hero = page.locator('.doom-hero');
    await hero.waitFor();
    await page.evaluate(() => document.fonts.ready);

    for (const [width, height] of [
      [390, 844],
      [1024, 768],
      [1440, 900],
      [1920, 1080],
    ]) {
      await page.setViewportSize({ width, height });
      const fits = await page.evaluate(() =>
        ['body', '.ops-header', 'main', '.doom-hero', '.doom-metrics'].every((selector) => {
          const node = document.querySelector(selector);
          return node.scrollWidth <= node.clientWidth + 1;
        }),
      );
      assert.ok(fits, 'No clipped Boot controls at ' + width);
      const box = await begin.boundingBox();
      assert.ok(box && box.y >= 0 && box.y + box.height < height, 'Begin Scan visible at ' + width);
    }

    const art = () => hero.evaluate((el) => getComputedStyle(el, '::before').backgroundImage);
    assert.match(await art(), /citadel/);
    await lowStim.click();
    await page.locator('html[data-low-stim=true]').waitFor();
    assert.equal(await art(), 'none');
    const lowStimColors = await page.evaluate(() => {
      const theme = getComputedStyle(document.documentElement);
      return ['--accent', '--color-action'].map((name) => theme.getPropertyValue(name).trim());
    });
    assert.equal(lowStimColors[0], lowStimColors[1], 'Low-Stim uses the current theme accent');
    await lowStim.click();
    await begin.click();
    const waiting = page.getByRole('tab', { name: /Waiting On/ });
    await waiting.click();
    await picker.selectOption('classic');
    assert.equal(await waiting.getAttribute('aria-selected'), 'true');
    await page.reload();
    assert.equal(await picker.inputValue(), 'classic');
    await page.locator('aside button:visible', { hasText: 'Focus' }).first().click();
    const timer = page.getByTestId('focus-timer-readout');
    await timer.waitFor();
    const clock = page.locator('.focus-clock');
    await clock.getByRole('button', { name: 'Start task timer', exact: true }).click();
    await picker.selectOption('doom');
    assert.ok(await clock.getByRole('button', { name: 'Pause task timer', exact: true }).isVisible());
    assert.match(await clock.evaluate((el) => getComputedStyle(el, '::before').backgroundImage), /bezel/);
    await lowStim.click();
    await page.locator('html[data-low-stim=true]').waitFor();
    assert.equal(await clock.evaluate((el) => getComputedStyle(el, '::before').backgroundImage), 'none');
    assert.deepEqual(errors, []);
    console.log(
      'Appearance passed · responsive Boot, Low-Stim, retained Scan tab, preference and running Focus timer',
    );
  } finally {
    await page.close();
  }
}
