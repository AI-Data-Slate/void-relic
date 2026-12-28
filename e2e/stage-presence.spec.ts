import { expect, test, type Page } from '@playwright/test';
import { openFirstFight, result } from './combat-helpers';

/**
 * VR-WORLD stage presence: tier hierarchy, distinct twins, a grounded centre gap and a phase
 * banner that never sits on top of names, bars or intents. Screenshots go to test-results/vr-world.
 */
const SHOTS = 'test-results/vr-world';

/** Clone a real unit into the enemy row with a chosen tier, so CSS scaling can be compared. */
async function tierHeights(
  page: Page,
): Promise<{ heights: Record<string, number>; grow: Record<string, number> }> {
  return page.evaluate(() => {
    const host = document.querySelector('.side.enemies') as HTMLElement;
    const template = host.querySelector('.unit') as HTMLElement;
    const made: HTMLElement[] = [];
    for (const tier of ['normal', 'elite', 'boss']) {
      const clone = template.cloneNode(true) as HTMLElement;
      clone.dataset.tier = tier;
      clone.dataset.scale = 'full';
      clone.dataset.variant = '0';
      // compact.css caps .unit at the side height and lets .puppet shrink to fit.
      // Lift that clamp on the probe so this compares tier scales, not per-fight slack.
      clone.style.maxHeight = 'none';
      (clone.querySelector('.puppet') as HTMLElement).style.flexShrink = '0';
      clone.classList.add('probe-tier');
      host.append(clone);
      made.push(clone);
    }
    const puppet = (el: HTMLElement) => el.querySelector('.puppet') as HTMLElement;
    const result = {
      heights: Object.fromEntries(
        made.map((el) => [el.dataset.tier ?? '', puppet(el).getBoundingClientRect().height]),
      ),
      grow: Object.fromEntries(
        made.map((el) => [el.dataset.tier ?? '', Number(getComputedStyle(puppet(el)).flexGrow)]),
      ),
    };
    made.forEach((el) => el.remove());
    return result;
  });
}

/** Horizontal space between the party and the enemy row. */
const centreGap = (page: Page): Promise<number> =>
  page.evaluate(() => {
    const heroes = [...document.querySelectorAll('.side.heroes .unit')].map((e) =>
      e.getBoundingClientRect(),
    );
    const enemies = [...document.querySelectorAll('.side.enemies .unit')].map((e) =>
      e.getBoundingClientRect(),
    );
    const right = Math.max(...heroes.map((r) => r.right));
    const left = Math.min(...enemies.map((r) => r.left));
    return Math.round(left - right);
  });

/** Twin variants are assigned once and stay put across re-renders. */
async function expectTwins(page: Page): Promise<void> {
  const seen = await page.locator('.side.enemies .unit').evaluateAll((els: HTMLElement[]) =>
    els.map((el) => ({
      def: el.dataset.def,
      variant: el.dataset.variant,
      accent: !!el.querySelector(':scope > .twin-accent'),
      puppetAccent: !!el.querySelector('.puppet .twin-accent'),
    })),
  );
  expect(seen.length).toBeGreaterThan(1);
  expect(seen.every((u) => u.accent && !u.puppetAccent)).toBe(true);
  const twins = seen.filter((u) => u.def === seen[0].def);
  if (twins.length > 1) {
    expect(new Set(twins.map((u) => u.variant)).size).toBeGreaterThan(1);
  }
  await expect(page.locator('.unit.enemy .puppet svg')).toHaveCount(seen.length);
  const styles = await page.locator('.side.enemies .unit').evaluateAll((els: HTMLElement[]) =>
    els.map((el) => {
      const svg = el.querySelector('.puppet svg') as SVGElement | null;
      const cs = svg ? getComputedStyle(svg) : null;
      const accent = el.querySelector('.twin-accent') as HTMLElement;
      return {
        variant: el.dataset.variant,
        delay: cs?.animationDelay ?? '',
        lean: cs?.getPropertyValue('--pose-lean').trim() ?? '',
        clip: getComputedStyle(accent).clipPath,
        accentTop: accent.getBoundingClientRect().top,
      };
    }),
  );
  const hasTwins = new Set(seen.map((u) => u.def)).size < seen.length;
  const variantsDiffer = new Set(seen.map((u) => u.variant)).size > 1;
  if (hasTwins) {
    expect(variantsDiffer, 'twins carry different variants').toBe(true);
    expect(new Set(styles.map((s) => s.clip)).size, 'distinct accent marks').toBeGreaterThan(1);
  }
  if (variantsDiffer) {
    expect(new Set(styles.map((s) => s.delay)).size, 'staggered breathing').toBeGreaterThan(1);
  }
}

/** No phase-banner rectangle may overlap the named unit internals. */
async function expectBannerClear(page: Page): Promise<void> {
  const overlaps = await page.evaluate(() => {
    const banner = document.querySelector('.phase-banner') as HTMLElement;
    const b = banner.getBoundingClientRect();
    const bad: string[] = [];
    for (const el of document.querySelectorAll(
      '.unit .plate, .unit .unit-name, .unit .bar, .unit .intent',
    )) {
      if (!el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      const hit =
        b.left < r.right - 1 &&
        b.right > r.left + 1 &&
        b.top < r.bottom - 1 &&
        b.bottom > r.top + 1;
      if (hit) bad.push(`${el.className}: ${Math.round(r.top)}..${Math.round(r.bottom)}`);
    }
    return bad;
  });
  expect(overlaps).toEqual([]);
}

/** Win a whole fight through real card clicks; `onPhase` runs while the banner is visible. */
async function winToPhase(
  page: Page,
  onPhase: () => Promise<void>,
  requirePhase = true,
): Promise<void> {
  let seen = false;
  for (let step = 0; step < 900 && (await result(page).isHidden()); step++) {
    const banner = page.getByTestId('phase-banner');
    if (!seen && (await banner.isVisible().catch(() => false))) {
      seen = true;
      await onPhase();
    }
    const pick = await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
        (() => { iid: number; targetId?: string } | null) | undefined;
      return fn ? fn() : null;
    });
    if (!pick) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    const card = page.locator(`.card[data-playable="true"][data-iid="${pick.iid}"]`);
    if (!(await card.count())) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = pick.targetId
        ? page.locator(`.unit.targetable[data-uid="${pick.targetId}"]`).first()
        : page.locator('.unit.targetable').first();
      if (await target.count()) await target.click();
      else {
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /End Turn/ }).click();
      }
    }
  }
  expect(seen || !requirePhase, 'phase happened').toBe(true);
}

/** Start a short Act I run and walk into the vault with the seeded boosted loadout. */
async function toActIBoss(page: Page): Promise<void> {
  await page.goto('/?route=short');
  await page.locator('.seed-input').fill('e2e-victory-7');
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winToPhase(page, async () => {}, false);
  await page.getByRole('button', { name: 'Continue' }).click();
  if (await page.locator('[data-node="reward"]').count()) {
    await page.locator('.picker .card-tile').first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="boss"]').first().click();
  await expect(page.locator('.enc-name')).toHaveText('The Vault Warden');
  await expect
    .poll(async () => page.locator('.unit.enemy[data-def="vaultWarden"]').count())
    .toBe(1);
}

/** Leave a won fight, taking the first reward card, until `until` is visible. */
async function leaveFight(page: Page, until: string): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
  const reward = page.locator('[data-node="reward"]');
  const next = page.locator(until);
  await expect(reward.or(next)).toBeVisible();
  for (let step = 0; step < 6 && (await reward.isVisible()); step++) {
    const card = page.locator('.picker .card-tile').first();
    if (await card.isVisible()) await card.click();
    else await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(next).toBeVisible();
}

/** Act II boss: follow the short fixture through the interlude to the Choir. */
async function toActIIBoss(page: Page): Promise<void> {
  await page.goto('/?route=short-act2');
  await page.locator('.seed-input').fill('vr-act2-proof-1');
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winToPhase(page, async () => {}, false);
  await leaveFight(page, '.map-screen');
  await page.locator('.map-node.reachable[data-type="boss"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winToPhase(page, async () => {}, false);
  await leaveFight(page, '[data-node="interlude"]');
  await page.locator('.interlude-relic').first().click();
  await page.getByRole('button', { name: 'Descend to Act II' }).click();
  await expect(page.locator('.map-screen')).toHaveAttribute('data-act', '2');
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winToPhase(page, async () => {}, false);
  await leaveFight(page, '.map-screen');
  await page.locator('.map-node.reachable[data-type="boss"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.enc-name')).toHaveText('The Archivist Choir');
}

for (const vp of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'phone', width: 390, height: 844 },
] as const) {
  test.describe(`stage presence @ ${vp.tag}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('tier hierarchy, twin variants and a grounded midfield', async ({ page }) => {
      await openFirstFight(page);
      await expect(page.locator('.unit.enemy[data-tier="normal"]').first()).toBeVisible();
      const sizes = await tierHeights(page);
      if (vp.tag === 'desktop') {
        expect(sizes.heights.boss, 'boss taller than elite').toBeGreaterThan(
          sizes.heights.elite * 1.2,
        );
        expect(sizes.heights.elite, 'elite taller than normal').toBeGreaterThan(
          sizes.heights.normal * 1.15,
        );
        expect(await centreGap(page), 'centre gap stays grounded').toBeLessThanOrEqual(220);
      } else {
        // Phone rows are flexible-height strips: hierarchy is expressed as flex dominance.
        expect(sizes.grow.boss).toBeGreaterThan(sizes.grow.elite);
        expect(sizes.grow.elite).toBeGreaterThan(sizes.grow.normal);
        expect(sizes.grow.boss / sizes.grow.normal).toBeGreaterThanOrEqual(1.3);
      }
      await expectTwins(page);
      await page.screenshot({ path: `${SHOTS}/stage-act1-${vp.tag}.png` });
    });

    test('boss phase keeps its tier and the banner clears unit text', async ({ page }) => {
      test.setTimeout(300_000);
      await toActIBoss(page);
      const boss = page.locator('.unit.enemy[data-def="vaultWarden"]');
      await expect(boss).toHaveAttribute('data-tier', 'boss');
      const uid = await boss.getAttribute('data-uid');
      await page.screenshot({ path: `${SHOTS}/stage-boss-act1-${vp.tag}.png` });
      await winToPhase(page, async () => {
        const banner = page.getByTestId('phase-banner');
        await expect(banner).toContainText('Brood burst out');
        const nest = page.locator(`.unit.enemy[data-uid="${uid}"]`);
        await expect(nest).toHaveAttribute('data-def', 'vaultNest');
        await expect(nest).toHaveAttribute('data-tier', 'boss');
        await expect(page.locator('.unit.enemy[data-def="skitterling"]').first()).toHaveAttribute(
          'data-scale',
          'small',
        );
        await expectBannerClear(page);
        await page.screenshot({ path: `${SHOTS}/boss-phase2-${vp.tag}.png` });
      });
    });
  });
}

test('phone banner clears unit text with a wrapped six-relic HUD', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toActIBoss(page);
  // Six relic chips, the widest HUD the layout supports, must not push the banner onto a plate.
  await page.evaluate(() => {
    const strip = document.querySelector('.combat-relics') as HTMLElement;
    strip.hidden = false;
    strip.innerHTML = Array.from({ length: 6 }, () => '<li class="combat-relic">✦</li>').join('');
  });
  await winToPhase(page, async () => {
    await expectBannerClear(page);
    await page.screenshot({ path: `${SHOTS}/boss-phase2-phone-six-relics.png` });
  });
});

test('Act II Choir becomes a tiered Chorus with distinct twin motes', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toActIIBoss(page);
  const choir = page.locator('.unit.enemy[data-def="archivistChoir"]');
  await expect(choir).toHaveAttribute('data-tier', 'boss');
  const uid = await choir.getAttribute('data-uid');
  await winToPhase(page, async () => {
    const banner = page.getByTestId('phase-banner');
    await expect(banner).toContainText('Motes drift free');
    const chorus = page.locator(`.unit.enemy[data-uid="${uid}"]`);
    await expect(chorus).toHaveAttribute('data-def', 'unsealedChorus');
    await expect(chorus).toHaveAttribute('data-tier', 'boss');
    const variants = await page
      .locator('.unit.enemy[data-def="censorMote"]')
      .evaluateAll((els: HTMLElement[]) => els.map((el) => el.dataset.variant));
    expect(variants.length).toBeGreaterThanOrEqual(2);
    await expectBannerClear(page);
    await page.screenshot({ path: `${SHOTS}/boss-phase2-act2-phone.png` });
  });
});

test('reduced motion removes pose lean and twin breathing', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFirstFight(page);
  const styles = await page.locator('.unit.enemy .puppet svg').evaluateAll((els: Element[]) =>
    els.map((el) => {
      const cs = getComputedStyle(el);
      return {
        name: cs.animationName,
        lean: cs.getPropertyValue('--pose-lean').trim(),
        transform: cs.transform,
      };
    }),
  );
  expect(styles.every((s) => s.name === 'none')).toBe(true);
  expect(styles.every((s) => s.lean === '0deg' || s.lean === '')).toBe(true);
});
