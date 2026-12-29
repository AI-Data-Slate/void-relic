import { expect, test, type Locator, type Page } from '@playwright/test';

/** Seed whose first floor-1 fight is Spitter in the Vents with Siege Fist in the opening hand. */
const SEED = 'intent-29';

/**
 * Enemy intent rules and Bastion's costs, proved with real input on the seeded
 * fight below (Skitterling Bite x2 + Spitter Acid Spit, Siege Fist in the opening hand). Nothing mutates game state. PNGs land in test-results/intent-hud/.
 */
const OUT = 'test-results/intent-hud';
const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `${OUT}/${name}.png` });

async function startFight(page: Page, touch = false): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(SEED);
  const click = async (loc: Locator): Promise<void> => {
    if (!touch) return loc.click();
    const box = (await loc.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  };
  await click(page.getByRole('button', { name: 'New Run' }));
  await expect(page.locator('.map-screen')).toBeVisible();
  await click(page.locator('.map-node.reachable[data-type="fight"]').first());
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.card')).toHaveCount(5);
  await page.waitForTimeout(500); // let puppets settle for screenshots
}

const siege = (page: Page): Locator => page.locator('.card[data-card="siegeFist"]');
const panel = (page: Page): Locator => page.locator('.hud-detail');

async function tap(page: Page, loc: Locator): Promise<void> {
  const ok = await loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight && !!top && el.contains(top);
  });
  expect(ok, 'centre must be on-screen and hit-testable before tap').toBe(true);
  const box = (await loc.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** No card description is clipped: every card-text fits its box. */
async function expectCardTextUnclipped(page: Page): Promise<void> {
  const clipped = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>('.card-text'))
      .filter((e) => e.scrollHeight > e.clientHeight + 1)
      .map((e) => e.closest<HTMLElement>('.card')?.dataset.card),
  );
  expect(clipped, 'cards whose text is clipped').toEqual([]);
}

/** Intent text is read from the DOM, in words, per enemy. */
async function expectIntentWords(page: Page): Promise<void> {
  const rows = await page.$$eval('.unit.enemy', (els) =>
    els.map((e) => ({
      def: (e as HTMLElement).dataset.def,
      name: e.querySelector('.intent-name')?.textContent,
      rule: e.querySelector('.intent-rule')?.textContent,
      chips: Array.from(e.querySelectorAll('.chip .num')).map((n) => n.textContent),
    })),
  );
  const bites = rows.filter((r) => r.def === 'skitterling');
  expect(bites).toHaveLength(2);
  for (const b of bites) {
    expect(b).toMatchObject({ name: 'Bite', rule: 'Front hero', chips: ['4 dmg'] });
  }
  const spit = rows.find((r) => r.def === 'spitter');
  expect(spit).toMatchObject({
    name: 'Acid Spit',
    rule: 'Random hero',
    chips: ['4 dmg', 'Corrode 2'],
  });
}

async function expectDreadText(page: Page): Promise<void> {
  await expect(page.locator('.dread-num')).toHaveText('0/100');
  await expect(page.locator('.dread-note')).toContainText('Calm');
  await expect(page.locator('.dread-note')).toContainText('100 more');
  await expect(page.locator('.dread-note')).toContainText('Affliction');
  await expect(page.locator('.dread')).toHaveAttribute('aria-valuetext', '0 of 100, Calm');
}

async function expectSiegeCopy(page: Page): Promise<void> {
  const p = panel(page);
  await expect(p).toBeVisible();
  await expect(p).toContainText('Recoil 5: Bastion loses 5 INT. Block does not stop it');
  await expect(p).toContainText('Heat 0/5 \u2192 1/5.');
  await expect(p).toContainText('overheat (reset to 0, 6 damage, skip next turn)');
}

async function expectInViewport(page: Page, sel: string): Promise<void> {
  const m = await page.locator(sel).first().boundingBox();
  const vp = page.viewportSize()!;
  expect(m, sel).not.toBeNull();
  expect(m!.x).toBeGreaterThanOrEqual(-0.5);
  expect(m!.y).toBeGreaterThanOrEqual(-0.5);
  expect(m!.x + m!.width).toBeLessThanOrEqual(vp.width + 0.5);
  expect(m!.y + m!.height).toBeLessThanOrEqual(vp.height + 0.5);
}

/** Every intent sits fully below the header (nothing clipped at the top of the stage). */
async function expectIntentsClear(page: Page): Promise<void> {
  const hud = (await page.locator('.hud').boundingBox())!;
  for (const b of await page.locator('.unit.enemy .intent-btn').all()) {
    const r = (await b.boundingBox())!;
    expect(r.y, 'intent top is below the header').toBeGreaterThanOrEqual(hud.y + hud.height - 1);
  }
}

async function expectNoOverflow(page: Page): Promise<void> {
  const vw = page.viewportSize()!.width;
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(vw);
}

test.describe('desktop 1440x900', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('intent words, Siege Fist costs before play, changed Heat after', async ({ page }) => {
    await startFight(page);
    await expectIntentWords(page);
    await expectDreadText(page);
    await expectCardTextUnclipped(page);
    await expect(panel(page)).toBeHidden();
    await shot(page, 'desktop-1440x900-1-before-bite-vs-acid-spit');

    // Select Siege Fist with the number key: costs appear, nothing is spent or played.
    const idx = Number(await siege(page).getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expect(page.locator('.card.selected')).toHaveAttribute('data-card', 'siegeFist');
    await expectSiegeCopy(page);
    await expect(page.locator('.energy-now')).toHaveText('3');
    await expect(page.locator('.card')).toHaveCount(5);
    await expect(siege(page).locator('.card-flag.warn')).toHaveText('\u26A0 Recoil + Heat');
    await expectCardTextUnclipped(page);
    await shot(page, 'desktop-1440x900-2-siege-fist-selected');

    // Real click on the first legal target plays it.
    await page.locator('.unit.targetable').first().click();
    await expect(page.locator('.hero[data-def="bastion"] .b-heat')).toHaveText('Heat 1/5');
    await expect(page.locator('.energy-now')).toHaveText('1');
    await expect(panel(page)).toBeHidden();
    await page.waitForTimeout(900); // let hit effects finish
    await shot(page, 'desktop-1440x900-3-after-heat-1-of-5');
  });

  async function aimSiege(page: Page): Promise<void> {
    await startFight(page);
    const idx = Number(await siege(page).getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expectSiegeCopy(page);
    await expect(page.locator('.unit.targeted')).toHaveCount(1);
  }

  test('Tab and Shift+Tab reach Close details and preserve aim', async ({ page }) => {
    await aimSiege(page);
    const close = page.getByRole('button', { name: 'Close details' });
    const targets = page.locator('.unit.targetable');
    const first = targets.first();
    const last = targets.last();
    await expect(first).toHaveClass(/targeted/);
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    // The keyboard stop needs an outline even before another key refreshes the panel.
    const outline = await close.evaluate((el) => getComputedStyle(el).outlineWidth);
    expect(parseFloat(outline)).toBeGreaterThanOrEqual(2);
    await expect(first).toHaveClass(/targeted/);
    await page.keyboard.press('Shift+Tab');
    await expect(last).toHaveClass(/targeted/);
    await expect(close).not.toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(first).toHaveClass(/targeted/);
    await expect(close).not.toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Space');
    await expect(panel(page)).toBeHidden();
    await expect(first).toHaveClass(/targeted/);
    await expect(page.locator('.energy-now')).toHaveText('3');
  });

  test('Close details keeps focus when I updates the panel', async ({ page }) => {
    await aimSiege(page);
    const close = page.locator('.detail-close');
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('i');
    await expect(panel(page).locator('.detail-intent')).toHaveCount(3);
    await expect(close).toBeFocused();
    await page.keyboard.press('i');
    await expect(panel(page).locator('.detail-intent')).toHaveCount(0);
    await expect(close).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(panel(page)).toBeHidden();
    await expect(siege(page)).toHaveClass(/selected/);
    await expect(page.locator('.energy-now')).toHaveText('3');
  });

  for (const arrow of ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp']) {
    test(`${arrow} moves aim without taking focus from Close details`, async ({ page }) => {
      await aimSiege(page);
      const close = page.locator('.detail-close');
      const targets = page.locator('.unit.targetable');
      const forward = arrow === 'ArrowRight' || arrow === 'ArrowDown';
      const next = forward ? targets.nth(1) : targets.last();
      await expect(targets.first()).toHaveClass(/targeted/);
      await page.keyboard.press('Shift+Tab');
      await expect(close).toBeFocused();
      await page.keyboard.press(arrow);
      await expect(next).toHaveClass(/targeted/);
      await expect(close).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(panel(page)).toBeHidden();
      await expect(siege(page)).toBeFocused();
      await expect(siege(page)).toHaveClass(/selected/);
      await expect(next).toHaveClass(/targeted/);
      await expect(page.locator('.energy-now')).toHaveText('3');
    });
  }

  test('holding Enter on Close details cannot confirm the pending attack', async ({ page }) => {
    await aimSiege(page);
    await page.keyboard.press('ArrowRight');
    const cursor = page.locator('.unit.targeted');
    const uid = (await cursor.getAttribute('data-uid'))!;
    await page.locator('.detail-close').focus();
    await page.keyboard.down('Enter');
    await expect(panel(page)).toBeHidden();
    await page.keyboard.down('Enter'); // auto-repeat, not a new press
    await page.keyboard.up('Enter');
    await expect(siege(page)).toBeFocused();
    await expect(siege(page)).toHaveClass(/selected/);
    await expect(cursor).toHaveAttribute('data-uid', uid);
    await expect(page.locator('.energy-now')).toHaveText('3');
    await page.keyboard.press('Enter');
    await expect(page.locator('.energy-now')).toHaveText('1');
  });

  test('every Intent.mode is stated as a rule across the real content', async ({ page }) => {
    await startFight(page);
    // Open every enemy's detail with the I key: the panel carries the full rule sentences.
    await page.keyboard.press('i');
    await expect(panel(page)).toBeVisible();
    await expect(panel(page).locator('.detail-intent')).toHaveCount(3);
    const text = (await panel(page).innerText()).replace(/\s+/g, ' ');
    expect(text).toContain('Targets the hero in rank 1');
    expect(text).toContain(
      'Melee: Os Capitis Nine hovers and cannot be hit while a grounded hero stands.',
    );
    expect(text).toContain('Targets one standing hero at random when it acts');
    expect(text).toContain('The victim is not decided yet');
    expect(text).toContain('Applies Corrode 2 to each target it hits.');
    // The panel never names a rolled victim for the random pick.
    const spit = await panel(page).locator('section', { hasText: 'Acid Spit' }).innerText();
    expect(spit).not.toMatch(/Bastion|Ferrum|Nine\b(?! hovers)/);
    await shot(page, 'desktop-1440x900-4-all-intent-details');
    await page.keyboard.press('i');
    await expect(panel(page)).toBeHidden();
  });

  test('keyboard: a focused intent button opens detail and never plays the selected card', async ({
    page,
  }) => {
    await startFight(page);
    const idx = Number(await siege(page).getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expect(page.locator('.card.selected')).toHaveCount(1);
    const btn = page.locator('.unit.enemy .intent-btn').first();
    await btn.focus();
    await expect(btn).toBeFocused();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(btn).toBeFocused(); // re-render must not drop focus
    await expect(page.locator('.card')).toHaveCount(5); // nothing was played
    await expect(page.locator('.energy-now')).toHaveText('3');
    await expect(panel(page).locator('.detail-intent')).toHaveCount(1);
    await page.keyboard.press('Space');
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.card')).toHaveCount(5);
    // The accessible name carries the whole sentence, not just the chip.
    await expect(btn).toHaveAccessibleName(/Bite.*4 per target|Damage 4 per target/);
    // Escape closes details and cancels the selection in one step.
    await page.keyboard.press('i');
    await expect(panel(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel(page)).toBeHidden();
    await expect(page.locator('.card.selected')).toHaveCount(0);
  });

  test('reduced motion: same information, no running animation on the HUD', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await startFight(page);
    await expectIntentWords(page);
    const idx = Number(await siege(page).getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expectSiegeCopy(page);
    const running = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => {
          const t = (a.effect as KeyframeEffect | null)?.target as HTMLElement | null;
          return !!t?.closest?.('.hud-detail, .intent, .dread-note');
        })
        .map((a) => (a as CSSAnimation).animationName ?? 'transition'),
    );
    expect(running).toEqual([]);
    await shot(page, 'desktop-1440x900-5-reduced-motion-siege-fist');
  });

  test('1024x640 layout keeps intents, panel and hand on screen', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 640 });
    await startFight(page);
    await expectNoOverflow(page);
    const idx = Number(await siege(page).getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expectSiegeCopy(page);
    for (const s of ['.hud-detail', '.hand-wrap', '.end-turn', '.dread-note']) {
      await expectInViewport(page, s);
    }
    await shot(page, 'desktop-1024x640-siege-fist-selected');
  });
});

test.describe('phone 390x844 (touch)', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('tap intent opens detail without a play; Siege Fist costs; Heat changes', async ({
    page,
  }) => {
    await startFight(page, true);
    await expectIntentWords(page);
    await expectDreadText(page);
    await expectCardTextUnclipped(page);
    await expectNoOverflow(page);
    await expectIntentsClear(page);
    await shot(page, 'phone-390x844-1-before-bite-vs-acid-spit');

    // Tap an intent: detail opens, nothing is selected or played.
    const btn = page.locator('.unit.enemy .intent-btn').first();
    await tap(page, btn);
    await expect(btn).toHaveAttribute('aria-expanded', 'true');
    await expect(panel(page)).toBeVisible();
    await expect(page.locator('.card')).toHaveCount(5);
    await expect(page.locator('.energy-now')).toHaveText('3');
    await expectInViewport(page, '.hud-detail');
    await shot(page, 'phone-390x844-2-intent-detail-open');
    await tap(page, page.locator('.detail-close'));
    await expect(panel(page)).toBeHidden();

    // Select Siege Fist; the selected-card detail is already readable before any target is picked.
    await tap(page, siege(page));
    await expect(page.locator('.card.selected')).toHaveAttribute('data-card', 'siegeFist');
    await expectSiegeCopy(page);
    await expectIntentsClear(page);
    await expect(page.locator('.status-line')).toContainText('tap a glowing target.');
    const statusClip = await page
      .locator('.status-line')
      .evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
    expect(statusClip, 'status line text is not clipped sideways').toBe(true);
    await shot(page, 'phone-390x844-3-siege-fist-selected');
    await expect(panel(page)).toBeVisible();

    // With a target pending, any tap on a legal enemy (its intent included) picks it.
    const target = page.locator('.unit.enemy.targetable .intent-btn').first();
    await tap(page, target);
    await expect(page.locator('.hero[data-def="bastion"] .b-heat')).toHaveText('Heat 1/5');
    await expect(page.locator('.energy-now')).toHaveText('1');
    await page.waitForTimeout(900);
    await shot(page, 'phone-390x844-4-after-heat-1-of-5');
  });
});

test.describe('short landscape 844x390 (touch)', () => {
  test.use({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });

  test('rule text, Dread words and Siege Fist costs fit without clipping', async ({ page }) => {
    await startFight(page, true);
    await expectNoOverflow(page);
    for (const s of ['.intent-rule', '.hand-wrap', '.end-turn']) {
      await expectInViewport(page, s);
    }
    await expectIntentWords(page);
    await expectIntentsClear(page);
    await expectCardTextUnclipped(page);
    await shot(page, 'landscape-844x390-1-before');
    await tap(page, siege(page));
    await expectSiegeCopy(page);
    await expectInViewport(page, '.hud-detail');
    await expectInViewport(page, '.hand-wrap');
    await expectIntentsClear(page);
    await expect(panel(page)).toContainText('Dread 0/100: Calm');
    const stage = await page.locator('.stage').boundingBox();
    expect(stage!.height).toBeGreaterThan(80); // art keeps room while the panel is open
    await shot(page, 'landscape-844x390-2-siege-fist-selected');
  });

  test('Close details uncovers the target without spending or cancelling the card', async ({
    page,
  }) => {
    await startFight(page, true);
    await tap(page, siege(page));
    await expectSiegeCopy(page);
    await tap(page, page.locator('.detail-close'));
    await expect(panel(page)).toBeHidden();
    await expect(siege(page)).toHaveClass(/selected/);
    await expect(page.locator('.energy-now')).toHaveText('3');

    // Opening and closing enemy details must not bring the dismissed notes back.
    await page.keyboard.press('i');
    await expect(panel(page).locator('.detail-intent')).toHaveCount(3);
    await expect(panel(page).locator('.detail-card')).toHaveCount(0);
    await page.keyboard.press('i');
    await expect(panel(page)).toBeHidden();

    // A fresh selection must still warn about Recoil and Heat.
    await tap(page, siege(page));
    await expect(page.locator('.card.selected')).toHaveCount(0);
    await tap(page, siege(page));
    await expectSiegeCopy(page);
    await tap(page, page.locator('.detail-close'));
    await expect(panel(page)).toBeHidden();
    await tap(page, page.locator('.unit.enemy.targetable .plate').first());
    await expect(page.locator('.hero[data-def="bastion"] .b-heat')).toHaveText('Heat 1/5');
    await expect(page.locator('.energy-now')).toHaveText('1');
  });
});
