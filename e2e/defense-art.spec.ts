import { readdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

/**
 * The four ship defenses are shipped art (`public/art/<defId>.svg`), not the generated
 * fallback. Files are fetched through the page's BASE_URL (so `VITE_BASE=/void-relic/`
 * proves the Pages subpath). The encounters are reached by title-started seeded play with
 * real clicks: the read-only `__vr_ai_pick` hook only *chooses* the card, every action is a
 * real pointer click, and nothing mutates game state. Seed `def-3` walks into Vent Corridor
 * (purgeVent + sentryTurret) and then Pylon Hall (arcPylon + wardenDrone).
 *
 * `ART_LABEL=before` is used once, against a tree with the four files moved away, to capture
 * the stand-in baseline; it skips the shipped-art assertions but keeps the screenshots.
 */
const LABEL = process.env.ART_LABEL ?? 'after';
const SHIPPED = LABEL !== 'before';
const SEED = 'def-3';
const DEFENSES = ['sentryTurret', 'arcPylon', 'purgeVent', 'wardenDrone'] as const;
const GROUPS = ['head', 'arms', 'weapon', 'torso'] as const;
const OUT = `test-results/defense-art-${LABEL}`;

test.use({ reducedMotion: 'reduce' });

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `${OUT}/${name}.png` });

test('four defense files are case-exact SVGs served under BASE_URL', async ({ page }) => {
  test.skip(!SHIPPED, 'baseline capture has no shipped defense art');
  const onDisk = readdirSync('public/art');
  for (const id of DEFENSES) expect(onDisk, `${id}.svg on disk, exact case`).toContain(`${id}.svg`);

  await page.goto('/');
  const markups: string[] = [];
  for (const id of DEFENSES) {
    const res = await page.request.get(`art/${id}.svg`);
    expect(res.status(), `${id}.svg status`).toBe(200);
    expect(res.headers()['content-type']).toMatch(/svg/);
    const text = await res.text();
    markups.push(text);
    expect(text).toMatch(/^\s*<svg[\s>]/);
    expect(text).toContain('viewBox="-10 10 120 150"');
    for (const g of GROUPS) expect(text.match(new RegExp(`id="${g}"`, 'g'))).toHaveLength(1);
    // No executable or external content, no paint-server ids to collide with the page.
    expect(text).not.toMatch(/<script|<image|<foreignObject|xlink:href|href=|@import|<style/i);
    expect(text).not.toMatch(/\burl\(/i);
    expect(text).not.toMatch(/\bid="(?!(head|arms|weapon|torso|legs)")/);
    expect(text).not.toMatch(/<(linearGradient|radialGradient|pattern|filter|mask|clipPath)\b/);
    // Transparent: no root-sized backing rectangle.
    expect(text).not.toMatch(/<rect\b/i);
    // Wrong case is never served as SVG (case-sensitive hosts such as Pages).
    const wrong = await page.request.get(`art/${id[0].toUpperCase()}${id.slice(1)}.svg`);
    expect(wrong.headers()['content-type'] ?? '').not.toMatch(/svg/);
  }

  // Render sheet: all four on the dark stage tone, flipped as enemies are in play.
  const sheet = await page.context().newPage();
  const cell = (m: string): string =>
    `<div style="width:240px;height:300px;background:#2a2420;transform:scaleX(-1)">${m.replace('<svg ', '<svg width="240" height="300" ')}</div>`;
  await sheet.setViewportSize({ width: 1020, height: 320 });
  await sheet.setContent(
    `<body style="margin:0;background:#111;display:flex;gap:10px;padding:10px">${markups.map(cell).join('')}</body>`,
  );
  await sheet.screenshot({ path: `${OUT}/sheet.png` });
});

/** Real-input walk: win fights and take the first lit node until a fight holds `want`. */
async function walkTo(page: Page, want: readonly string[]): Promise<void> {
  for (let guard = 0; guard < 400; guard++) {
    if (await page.locator('.combat').count()) {
      const defs = await page
        .locator('.unit.enemy')
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.def ?? ''));
      if (want.every((d) => defs.includes(d))) return;
      await winFight(page);
      await page.getByRole('button', { name: 'Continue' }).click();
    } else if (await page.locator('.map-screen').count()) {
      const types = await page
        .locator('.map-node.reachable')
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.type ?? ''));
      const type = ['fight', 'shrine', 'shop', 'event', 'elite'].find((t) => types.includes(t));
      await page
        .locator(`.map-node.reachable[data-type="${type ?? types[0]}"]`)
        .first()
        .click();
    } else {
      await resolveNode(page);
    }
  }
  throw new Error(`never reached a fight with ${want.join('+')}`);
}

async function resolveNode(page: Page): Promise<void> {
  const kind = await page.locator('[data-node]').first().getAttribute('data-node');
  if (kind === 'shop') {
    await page.getByRole('button', { name: 'Leave shop' }).click();
  } else if (kind === 'shrine') {
    const rest = page.locator('.choice[data-option="rest"]');
    if (await rest.count()) await rest.click();
    else await page.locator('.choice:not([disabled])').first().click();
    await page.getByRole('button', { name: 'Continue' }).click();
  } else if (kind === 'event') {
    const choice = page.locator('.choice:not([disabled])').first();
    if (await choice.count()) await choice.click();
    await page
      .getByRole('button', { name: 'Continue' })
      .click()
      .catch(() => {});
  } else {
    const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
    if (await pick.count()) await pick.click();
    else await page.getByRole('button', { name: 'Continue' }).click();
  }
  if (await page.locator('.picker .card-tile').count()) {
    await page.locator('.picker .card-tile').first().click();
  }
}

async function winFight(page: Page): Promise<void> {
  for (let step = 0; step < 2000; step++) {
    if (!(await page.getByTestId('result').isHidden())) return;
    const pick = await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
        (() => { iid: number; targetId?: string } | null) | undefined;
      return fn ? fn() : null;
    });
    const card = pick
      ? page.locator(`.card[data-playable="true"][data-iid="${pick.iid}"]`).first()
      : null;
    if (!pick || !card || !(await card.count())) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = pick.targetId
        ? page.locator(`.unit.targetable[data-uid="${pick.targetId}"]`).first()
        : page.locator('.unit.targetable').first();
      if (await target.count()) {
        await target.click();
      } else {
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /End Turn/ }).click();
      }
    } else {
      await card.click();
    }
  }
}

interface Painted {
  top: number;
  bottom: number;
  w: number;
  /** Weapon centre minus puppet centre on screen: negative points at the party. */
  facing: number;
}

/** Painted extent of a unit's puppet in SVG units, and the facing of its weapon group. */
async function inspect(page: Page, id: string): Promise<Painted> {
  return page
    .locator(`.unit.enemy[data-def="${id}"] .puppet svg`)
    .first()
    .evaluate((el) => {
      const svg = el as SVGSVGElement;
      const b = svg.getBBox();
      const pr = svg.getBoundingClientRect();
      const wr = svg.querySelector('#weapon')!.getBoundingClientRect();
      const facing = wr.left + wr.width / 2 - (pr.left + pr.width / 2);
      return { top: b.y, bottom: b.y + b.height, w: b.width, facing };
    });
}

async function checkUnits(
  page: Page,
  ids: readonly string[],
  failures: string[],
  vp: string,
): Promise<void> {
  for (const id of ids) {
    const svg = page.locator(`.unit.enemy[data-def="${id}"] .puppet svg`).first();
    await expect(svg).toBeVisible();
    if (!SHIPPED) continue;
    await expect(svg).not.toHaveClass(/placeholder/);
    await expect(svg).toHaveAttribute('viewBox', '-10 10 120 150');
    for (const g of GROUPS) await expect(svg.locator(`g#${g}`)).toHaveCount(1);
    // Enemy CSS flips right-facing sources so they face the party on the left.
    const flipped = await svg.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);
    expect(flipped, `${id} is flipped to face the party (${vp})`).toBeLessThan(0);
    // Reduced motion: the idle breathe loop is off.
    expect(await svg.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  }
  expect(failures, 'failed art requests').toEqual([]);
}

test('defenses read by contour in seeded battles at desktop and phone size', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const statuses = new Map<string, number>();
  const failures: string[] = [];
  page.on('response', (res) => {
    const m = /\/art\/([A-Za-z]+)\.svg$/.exec(new URL(res.url()).pathname);
    if (m) statuses.set(m[1], res.status());
    if (res.status() >= 400 && /\/art\//.test(res.url())) failures.push(res.url());
  });

  await page.goto('/');
  await page.locator('.seed-input').fill(SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();

  const encounters = [
    { name: 'vent', want: ['purgeVent', 'sentryTurret'] },
    { name: 'pylon', want: ['arcPylon', 'wardenDrone'] },
  ] as const;
  const sizes = new Map<string, Painted>();

  for (const enc of encounters) {
    await walkTo(page, enc.want);
    await expect(page.locator('.card')).not.toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);

    for (const vp of [
      { name: '1440x900', width: 1440, height: 900 },
      { name: '390x844', width: 390, height: 844 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(250);
      await checkUnits(page, enc.want, failures, vp.name);
      await shot(page, `${enc.name}-${vp.name}-idle`);

      // Targeted: select an enemy-target card with real input, then hover a defense.
      const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
      if (await card.count()) {
        await card.click();
        await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');
        const first = page.locator(`.unit.enemy[data-def="${enc.want[0]}"]`);
        if (vp.width > 600) {
          await first.hover();
          await expect(first).toHaveClass(/targeted/);
        }
        await expect(page.locator('.unit.targetable').first()).toBeVisible();
        await shot(page, `${enc.name}-${vp.name}-targeted`);
        await page.keyboard.press('Escape');
      }

      // Silhouette read: nameplates and intent chips hidden (test-side CSS only).
      await page.addStyleTag({ content: '.plate,.intent{visibility:hidden!important}' });
      await shot(page, `${enc.name}-${vp.name}-silhouettes`);
      await page.evaluate(() => {
        for (const s of Array.from(document.querySelectorAll('style'))) {
          if (s.textContent?.includes('visibility:hidden!important')) s.remove();
        }
      });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    for (const id of enc.want) sizes.set(id, await inspect(page, id));
    // Intent stays readable beside the art: each unit shows an intent in words.
    await expect(page.locator('.unit.enemy .intent:not([hidden])').first()).toBeVisible();
    if (enc.name === 'vent') {
      // Win the vent fight so the walk can continue to Pylon Hall.
      await winFight(page);
      await page.getByRole('button', { name: 'Continue' }).click();
    }
  }

  if (SHIPPED) {
    for (const id of DEFENSES) expect(statuses.get(id), `${id}.svg response`).toBe(200);
    expect(failures, 'failed art requests').toEqual([]);
    const s = (id: string): Painted => sizes.get(id)!;
    // Contours differ: low wide vent, tall narrow pylon, hovering drone, grounded turret.
    expect(s('purgeVent').top).toBeGreaterThan(s('sentryTurret').top + 15);
    expect(s('purgeVent').w).toBeGreaterThan(s('arcPylon').w);
    expect(s('arcPylon').top).toBeLessThan(s('sentryTurret').top);
    // Hover gap: the drone floats clear of the baseline the other three stand on.
    for (const id of ['sentryTurret', 'arcPylon', 'purgeVent']) {
      expect(s(id).bottom, `${id} sits on the baseline`).toBeGreaterThan(148);
    }
    expect(s('wardenDrone').bottom).toBeLessThan(s('purgeVent').bottom - 10);
    // Facing: the turret barrel points toward the party (left of its centre after the flip).
    expect(s('sentryTurret').facing, 'barrel faces the party').toBeLessThan(-10);
  }
  if (SHIPPED) {
    const set = new Set(
      [...sizes.values()].map((v) => `${Math.round(v.w)}x${Math.round(v.bottom - v.top)}`),
    );
    expect(set.size, 'four distinct footprints').toBe(4);
  }
});
