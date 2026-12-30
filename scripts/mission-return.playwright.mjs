// Run with a Playwright Browser against a preview or production URL.
// Each case plays from a fresh profile. No unlocks or injected save data.
export async function checkMissionReturn(browser, url, skip, width = 1024, height = 768) {
  const ctx = await browser.newContext({ viewport: { width, height }, hasTouch: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(7500);
  const tap = selector => page.locator(selector).tap();
  const check = (ok, message) => { if (!ok) throw Error(message); };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.getByRole('button', { name: '시작하기', exact: true }).tap();
    await page.locator('.story-layer').getByText('건너뛰기', { exact: true }).tap();
    await page.locator('.village-building-label[data-stage="cargo"]').waitFor({ timeout: 22000 });
    await tap('#village-action');
    await tap('#mission-start');
    for (const selector of ['[data-compare="push"]', '[data-compare="pull"]', '.cargo-compare-next',
      '[data-finding="light"]', '#cargo-open-orders', '#request-letter-accept']) await tap(selector);
    for (let n = 0; n < 3; n++) {
      // Wait for the next crate to settle before sending a new tap.
      await page.waitForTimeout(820);
      const parts = Number((await page.locator('.cargo-delivery-load').innerText()).match(/\d+/)[0]);
      await tap('[data-force="' + (parts + 1) / 2 + '"]');
      if (n < 2) await tap('#cargo-next-order');
    }
    await tap('.stage-finish-go');
    await tap('[data-review-choice="force-time"]');
    await page.locator('.concept-layer').waitFor();
    if (skip) await tap('[data-concept-action="close"]');
    await page.locator('.concept-layer').waitFor({ state: 'detached', timeout: 30000 });
    check(!await page.locator('#world-next-stage').count(), 'Completion still offers a map bypass');
    await page.locator('#app:not([inert]) .village-building-label[data-stage="balance"][data-state="open"]').waitFor();
    await page.locator('#village-attack[aria-disabled="false"]').waitFor();
    const save = await page.evaluate(() => JSON.parse(localStorage.getItem('udangtang-force-lab-save-v1')));
    check(save.currentPage === 'map' && save.completed.join() === 'cargo' && !save.pendingStage, 'Expected 1/5 on map');
    await tap('#mission-recap');
    await tap('.world-concept button');
    await tap('[data-concept-action="close"]');
    await tap('#world-continue');
    await page.locator('#app:not([inert]) .village-canvas').waitFor();
    check(!await page.locator('.modal-layer, #mission-start').count(), 'Map controls still blocked');
    await tap('#village-action');
    await page.locator('#mission-start').waitFor({ timeout: 12000 });
    check((await page.locator('#mission-title').innerText()).includes('균형 다리'), 'Wrong destination');
    check(!errors.length, errors.join('\n'));
    return { width, height, skip, completed: save.completed, page: save.currentPage, next: 'balance' };
  } finally {
    await ctx.close();
  }
}
