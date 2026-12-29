import { expect, test, type Page } from '@playwright/test';
import { openFirstFight, result } from './combat-helpers';

/**
 * VR-WORLD stage presence: tier hierarchy, distinct twins, a grounded centre gap and a phase
 * banner that never sits on top of names, bars or intents. Screenshots go to test-results/vr-world.
 */
const SHOTS = 'test-results/vr-world';

/**
 * `breathe` scales/rotates each art SVG continuously, so raw getBoundingClientRect() heights
 * oscillate with the animation phase. Freeze the animation only while taking geometric readings;
 * pose-lean checks read the live transform separately and must keep animation enabled.
 */
async function withStaticArt<T>(page: Page, read: () => Promise<T>): Promise<T> {
  const style = await page.addStyleTag({ content: '.puppet svg { animation: none !important; }' });
  try {
    return await read();
  } finally {
    await style.evaluate((el) => (el as HTMLElement).remove());
  }
}

/** Rendered figure heights of every live enemy. On phones the SVG is the art box (the puppet is
 * kept at its compact.css flex size so text geometry never moves), so measure the SVG itself. */
const liveHeights = (page: Page): Promise<HeightRow[]> =>
  withStaticArt(page, () =>
    page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.side.enemies .unit:not(.dead)')]
        .map((el) => {
          const svg = el.querySelector('.puppet svg') ?? el.querySelector<HTMLElement>('.puppet');
          return svg
            ? {
                def: el.dataset.def ?? '',
                height: svg.getBoundingClientRect().height,
                scale: el.dataset.scale ?? '',
                variant: el.dataset.variant ?? '',
              }
            : null;
        })
        .filter((row): row is HeightRow => !!row),
    ),
  );

type HeightRow = { def: string; height: number; scale: string; variant: string };

/** Height of one enemy def; duplicate defs report the smallest rendered puppet. */
const heightOf = (rows: HeightRow[], def: string): number => {
  const found = rows.filter((r) => r.def === def);
  return found.length ? Math.min(...found.map((r) => r.height)) : 0;
};

/** Effective SVG rotation (degrees) with motion enabled: the lean must survive `breathe`. */
const svgRotation = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => {
    const out: Record<string, number> = {};
    for (const el of document.querySelectorAll<HTMLElement>('.side.enemies .unit')) {
      const svg = el.querySelector<SVGElement>('.puppet svg');
      if (!svg) continue;
      const m = new DOMMatrixReadOnly(getComputedStyle(svg).transform);
      out[el.dataset.variant ?? ''] = Math.round((Math.atan2(m.b, m.a) * 1800) / Math.PI) / 10;
    }
    return out;
  });

/** Twin variants must occupy distinct slots, including after a summon replaces a death. */
async function expectDistinctVariants(page: Page, defId: string): Promise<void> {
  const variants = await page
    .locator(`.unit.enemy[data-def="${defId}"]:not(.dead)`)
    .evaluateAll((els: HTMLElement[]) => els.map((el) => el.dataset.variant ?? ''));
  expect(variants.length, `${defId} twins present`).toBeGreaterThan(1);
  expect(new Set(variants).size, `${defId} variants are distinct`).toBe(variants.length);
}

/** Clone a real unit into the enemy row with a chosen tier, so CSS scaling can be compared. */
async function tierHeights(
  page: Page,
): Promise<{ heights: Record<string, number>; grow: Record<string, number> }> {
  return withStaticArt(page, () =>
    page.evaluate(() => {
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
      const art = (el: HTMLElement) =>
        el.querySelector('.puppet svg') ?? (el.querySelector('.puppet') as HTMLElement);
      const result = {
        heights: Object.fromEntries(
          made.map((el) => [el.dataset.tier ?? '', art(el).getBoundingClientRect().height]),
        ),
        grow: Object.fromEntries(
          made.map((el) => [el.dataset.tier ?? '', Number(getComputedStyle(puppet(el)).flexGrow)]),
        ),
      };
      made.forEach((el) => el.remove());
      return result;
    }),
  );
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
async function bannerOverlaps(page: Page): Promise<string[]> {
  return page.evaluate(() => {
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
}

async function expectBannerClear(page: Page): Promise<void> {
  expect(await bannerOverlaps(page)).toEqual([]);
}

/**
 * Poll for the banner to be clear rather than sleeping a fixed interval: placement is
 * re-measured on a timer, but a viewport change still takes a frame or two to settle.
 */
async function expectBannerClearAfterResize(page: Page): Promise<void> {
  await expect.poll(() => bannerOverlaps(page), { timeout: 2_000 }).toEqual([]);
}

/** The short-viewport cap must leave the banner fully above every unit text row. */
async function expectBannerAboveUnits(page: Page): Promise<void> {
  const gap = await page.evaluate(() => {
    const banner = document.querySelector('.phase-banner') as HTMLElement;
    const bottom = banner.getBoundingClientRect().bottom;
    const tops = [...document.querySelectorAll('.unit .plate, .unit .intent')]
      .filter((el) => el.getClientRects().length)
      .map((el) => el.getBoundingClientRect().top);
    return Math.min(...tops) - bottom;
  });
  expect(gap, 'banner bottom stays at least 4px above the first unit text').toBeGreaterThanOrEqual(
    4,
  );
}

/** Tier art must stay inside the stage: an enlarged puppet must not paint over the HUD. */
async function expectArtContained(page: Page): Promise<void> {
  const offenders = await withStaticArt(page, () =>
    page.evaluate(() => {
      const stage = document.querySelector('.stage')!.getBoundingClientRect();
      const bad: string[] = [];
      for (const unit of document.querySelectorAll('.side.enemies .unit')) {
        const svg = unit.querySelector('.puppet svg');
        if (!svg || !svg.getClientRects().length) continue;
        const art = svg.getBoundingClientRect();
        if (art.top < stage.top - 1 || art.bottom > stage.bottom + 1) {
          bad.push(
            `${(unit as HTMLElement).dataset.def}: ${Math.round(art.top)}..${Math.round(art.bottom)} vs stage ${Math.round(stage.top)}..${Math.round(stage.bottom)}`,
          );
        }
      }
      return bad;
    }),
  );
  expect(offenders).toEqual([]);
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
        // Phone art heights are explicit now (the boss intent is much taller than a minion's),
        // so compare the rendered tier scales rather than flex-grow metadata.
        expect(sizes.heights.boss, 'boss taller than elite').toBeGreaterThan(
          sizes.heights.elite * 1.15,
        );
        expect(sizes.heights.elite, 'elite taller than normal').toBeGreaterThan(
          sizes.heights.normal * 1.15,
        );
        expect(sizes.heights.boss / sizes.heights.normal, 'boss dominance').toBeGreaterThanOrEqual(
          1.3,
        );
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
        const heights = await liveHeights(page);

        const bossHeight = heightOf(heights, 'vaultNest');
        expect(heightOf(heights, 'skitterling'), 'phase-II summons present').toBeGreaterThan(0);
        expect(bossHeight, 'phase-II boss towers over its summons in a live fight').toBeGreaterThan(
          heightOf(heights, 'skitterling') * (vp.tag === 'phone' ? 1.3 : 1.2),
        );
        await expectDistinctVariants(page, 'skitterling');
        const lean = await svgRotation(page);
        expect(
          Object.values(lean).some((deg) => Math.abs(deg) > 0.5),
          'pose lean is effective',
        ).toBe(true);
        await expectBannerClear(page);
        if (vp.tag === 'phone') await expectArtContained(page);
        await page.screenshot({ path: `${SHOTS}/boss-phase2-${vp.tag}.png` });
        // A live viewport change while the banner is still up must re-place it, not keep the
        // desktop offset that would cover the Nest's intent on a phone.
        if (vp.tag === 'desktop') {
          await page.setViewportSize({ width: 390, height: 844 });
          await page.waitForTimeout(120);
          await expectBannerClear(page);
        }
      });
    });
  });
}

test('phone banner clears unit text with a wrapped six-relic HUD and a live resize', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await toActIBoss(page);
  // Six relic chips in two rows, the tallest HUD the layout supports. compact.css sets
  // `flex-wrap: nowrap`, so force wrapping to actually exercise the multi-row case.
  const rows = await page.evaluate(() => {
    const strip = document.querySelector('.combat-relics') as HTMLElement;
    strip.hidden = false;
    strip.style.width = '92px';
    strip.style.flexWrap = 'wrap';
    // Fixed test fixture markup, no external input: six identical decorative chips.
    strip.innerHTML = Array.from({ length: 6 }, () => '<li class="combat-relic">✦</li>').join('');
    strip.querySelectorAll('.combat-relic').forEach((el) => {
      (el as HTMLElement).style.width = '28px';
      (el as HTMLElement).style.flex = '0 0 28px';
    });
    return new Set(
      [...strip.querySelectorAll('.combat-relic')].map((el) =>
        Math.round(el.getBoundingClientRect().top),
      ),
    ).size;
  });
  expect(rows, 'six relics wrap into more than one row').toBeGreaterThan(1);
  await winToPhase(page, async () => {
    await expectBannerClear(page);
    await expectBannerAboveUnits(page);
    // Resize while the banner is still visible: the compact placement must be recomputed.
    await page.setViewportSize({ width: 390, height: 844 });
    // Poll rather than sleep a fixed span: placement is re-measured off-frame too, but a
    // viewport change still takes a frame or two to settle.
    await expectBannerClearAfterResize(page);
    await expect
      .poll(
        () =>
          page.evaluate(
            () =>
              new Set(
                [...document.querySelectorAll('.combat-relic')].map((el) =>
                  Math.round(el.getBoundingClientRect().top),
                ),
              ).size,
          ),
        { timeout: 2_000 },
      )
      .toBeGreaterThan(1);
    await expectBannerAboveUnits(page);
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
      .locator('.unit.enemy[data-def="censorMote"]:not(.dead)')
      .evaluateAll((els: HTMLElement[]) => els.map((el) => el.dataset.variant));
    expect(variants.length).toBeGreaterThanOrEqual(2);
    expect(new Set(variants).size, 'mote variants stay distinct').toBe(variants.length);
    const heights = await liveHeights(page);
    expect(
      heightOf(heights, 'unsealedChorus'),
      'Chorus towers over its motes in a live fight',
    ).toBeGreaterThan(heightOf(heights, 'censorMote') * 1.3);
    await expectBannerClear(page);
    await expectArtContained(page);
    await page.screenshot({ path: `${SHOTS}/boss-phase2-act2-phone.png` });
  });
});

/** Every live enemy intent button must accept a real tap: enlarged phone art must not cover it. */
async function expectIntentsTappable(page: Page): Promise<void> {
  const buttons = page.locator('.side.enemies .intent-btn');
  const count = await buttons.count();
  expect(count, 'enemy intents are present').toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const btn = buttons.nth(i);
    // Real click (no force): Playwright fails if another element intercepts the hit point.
    await btn.click();
    await expect(btn, `intent ${i} opens its detail`).toHaveAttribute('aria-expanded', 'true');
    await expect(page.locator('.hud-detail')).toBeVisible();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-expanded', 'false');
  }
}

/** Play with the bot to the end of the fight, asserting twin variants stay distinct after every move. */
async function playGuardingVariants(page: Page, defId: string): Promise<void> {
  for (let step = 0; step < 900 && (await result(page).isHidden()); step++) {
    const variants = await page
      .locator(`.unit.enemy[data-def="${defId}"]:not(.dead)`)
      .evaluateAll((els: HTMLElement[]) => els.map((el) => el.dataset.variant ?? ''));
    if (variants.length > 1) {
      expect(new Set(variants).size, `live ${defId} variants stay distinct`).toBe(variants.length);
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
  await expect(result(page)).toBeVisible();
}

test('phone intent buttons stay tappable under enlarged art', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openFirstFight(page);
  await expect(page.locator('.side.enemies .intent-btn').first()).toBeVisible();
  await expectIntentsTappable(page);
});

test('replacement summons keep distinct variants through a whole boss fight', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await toActIBoss(page);
  await playGuardingVariants(page, 'skitterling');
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
