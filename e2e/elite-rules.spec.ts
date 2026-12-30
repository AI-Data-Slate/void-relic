import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED } from './combat-helpers';

const SHOTS = 'test-results/vr-world';
const SAVE_KEY = 'void-relic.save.v1';

type SaveShape = {
  map: { floors: { id: string; type: string }[][] };
  run: { deck: { cardId: string; owner: string }[] };
  [field: string]: unknown;
};

/** Park the seeded run at floor 1 as an elite tile with `encounter` and an optional deck filter. */
async function enterElite(page: Page, encounter: string, deckCardId?: string): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.evaluate(
    ([key, enc, deckCard]) => {
      const save = JSON.parse(localStorage.getItem(key) ?? '') as SaveShape;
      const tile = save.map.floors[0]![0]!;
      tile.type = 'elite';
      if (deckCard) save.run.deck = save.run.deck.filter((c) => c.cardId === deckCard);
      Object.assign(save, {
        at: tile.id,
        visited: [tile.id],
        node: { nodeId: tile.id, kind: 'elite', encounter: enc, picks: [] },
        act: 1,
      });
      localStorage.setItem(key, JSON.stringify(save));
    },
    [SAVE_KEY, encounter, deckCardId ?? null] as const,
  );
  await page.reload();
  await page.locator('.continue-button').click();
  await expect(page.locator('.combat')).toBeVisible();
}

/** True when two rectangles overlap. */
function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) >= 0 &&
    Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) >= 0
  );
}

async function boxOf(page: Page, selector: string) {
  const box = await page.locator(selector).first().boundingBox();
  expect(box, selector).not.toBeNull();
  return box!;
}

/** Banner text must fit inside its own box (no ellipsis clipping) and be on screen. */
async function bannerClipped(page: Page, width: number): Promise<string | null> {
  return page.evaluate(
    ([sel, w]) => {
      const el = document.querySelector<HTMLElement>(sel)!;
      if (!el) return 'missing banner';
      const box = el.getBoundingClientRect();
      if (box.left < 0 || box.right > w + 1) return `banner x ${box.left}..${box.right} off screen`;
      if (box.top < 0 || box.bottom > window.innerHeight + 1)
        return `banner y ${box.top}..${box.bottom} off screen`;
      if (el.scrollWidth > el.clientWidth + 1)
        return `banner clipped (${el.scrollWidth} > ${el.clientWidth})`;
      return null;
    },
    ['[data-testid="elite-rule-banner"]', width] as const,
  );
}

test('elite rule is telegraphed before Turn 1 play (desktop)', async ({ page }) => {
  const width = 1440;
  await page.setViewportSize({ width, height: 900 });
  await enterElite(page, 'bruteAndKin');
  const banner = page.getByTestId('elite-rule-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Reactive Plating');
  expect(await bannerClipped(page, width)).toBeNull();

  const bannerBox = await boxOf(page, '[data-testid="elite-rule-banner"]');
  const stageBox = await boxOf(page, '.stage');
  expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(stageBox.y + 1);

  const pill = page.getByTestId('elite-rule-pill').first();
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute('aria-label', /Reactive Plating/);
  const pillBox = await boxOf(page, '[data-testid="elite-rule-pill"]');
  expect(pillBox.x).toBeGreaterThanOrEqual(0);
  expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(width + 1);
  for (const intent of await page.locator('.intent-btn').all()) {
    const iBox = await intent.boundingBox();
    if (iBox) expect(overlaps(pillBox, iBox)).toBe(false);
  }
  for (const plate of await page.locator('.unit > .plate').all()) {
    const pBox = await plate.boundingBox();
    if (pBox) expect(overlaps(bannerBox, pBox)).toBe(false);
  }

  const hand = page.locator('.hand .card');
  const before = await hand.count();
  await pill.click();
  await expect(page.locator('.detail-body')).toBeVisible();
  await expect(page.locator('.detail-body')).toContainText('Reactive Plating');
  await expect(hand).toHaveCount(before);
  await page.screenshot({ path: `${SHOTS}/stage-elite-details.png` });
  const close = page.getByRole('button', { name: 'Close details' });
  await expect(close).toBeInViewport({ ratio: 1 });
  await close.click();
  await expect(page.locator('.hud-detail')).toBeHidden();
  await expect(hand).toHaveCount(before);
  await expect(page.locator('.end-turn')).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: `${SHOTS}/stage-elite-desktop.png` });
  // Returning from the rule panel must restore an unobstructed, playable hand.
  await page.locator('.card[data-playable="true"]').first().click({ trial: true });
});

test('elite rule pill targets like the intent button while picking', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterElite(page, 'bruteAndKin', 'pistonStrike');
  const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
  await expect(card).toBeVisible();
  const hand = page.locator('.hand .card');
  const before = await hand.count();
  await card.click();
  await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');

  const pill = page.getByTestId('elite-rule-pill').first();
  await expect(pill).toBeVisible();
  await pill.click();
  await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'false');
  await expect(hand).toHaveCount(before - 1);
  await expect(page.locator('.detail-body')).toBeHidden();
});

test('elite rule shows visible trigger feedback and float stays clear of plates', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterElite(page, 'bruteAndKin', 'pistonStrike');
  const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
  await card.click();
  const brute = page.locator('.unit[data-def="carapaceBrute"]');
  await expect(brute).toHaveAttribute('class', /targetable/);
  await brute.click();
  // Reactive Plating logs an eliteRule event through fx.ts: a float with the rule name.
  const float = page.locator('.float', { hasText: 'Reactive Plating' });
  await expect(float).toBeVisible();
  await expect(float).toBeInViewport();
  await expect(page.getByTestId('elite-rule-banner')).toContainText('Spent (reaction used)');

  const fBox = await float.boundingBox();
  expect(fBox !== null).toBe(true);
  for (const plate of await page.locator('.unit > .plate').all()) {
    const pBox = await plate.boundingBox();
    if (pBox && fBox) expect(overlaps(fBox, pBox)).toBe(false);
  }
  const bannerBox = await boxOf(page, '[data-testid="elite-rule-banner"]');
  for (const plate of await page.locator('.unit > .plate').all()) {
    const pBox = await plate.boundingBox();
    if (pBox) expect(overlaps(bannerBox, pBox)).toBe(false);
  }
});

test('elite rule is telegraphed before Turn 1 play (phone)', async ({ page }) => {
  const width = 390;
  await page.setViewportSize({ width, height: 844 });
  await enterElite(page, 'bruteAndKin');
  const banner = page.getByTestId('elite-rule-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Reactive Plating');
  // `toBeVisible` passes for off-screen boxes: assert the banner is actually inside the viewport.
  expect(await bannerClipped(page, width)).toBeNull();
  const bannerBox = await boxOf(page, '[data-testid="elite-rule-banner"]');
  expect(bannerBox.x).toBeGreaterThanOrEqual(0);
  expect(bannerBox.x + bannerBox.width).toBeLessThanOrEqual(width + 1);
  const stageBox = await boxOf(page, '.stage');
  expect(bannerBox.y + bannerBox.height).toBeLessThanOrEqual(stageBox.y + 1);

  const pill = page.getByTestId('elite-rule-pill').first();
  await expect(pill).toBeVisible();
  const pillBox = await boxOf(page, '[data-testid="elite-rule-pill"]');
  expect(pillBox.x).toBeGreaterThanOrEqual(0);
  expect(pillBox.x + pillBox.width).toBeLessThanOrEqual(width + 1);
  await page.screenshot({ path: `${SHOTS}/stage-elite-phone.png` });
});

test('elite rule banner survives narrow laptop frames and hides at the 430px floor', async ({
  page,
}) => {
  await page.setViewportSize({ width: 640, height: 550 });
  await enterElite(page, 'bruteAndKin');
  await expect(page.getByTestId('elite-rule-banner')).toBeVisible();
  expect(await bannerClipped(page, 640)).toBeNull();

  await page.setViewportSize({ width: 750, height: 430 });
  await expect(page.getByTestId('elite-rule-banner')).toBeHidden();
});

test('stacked elite headers keep Sound tappable without pushing allies under the message', async ({
  page,
}) => {
  await enterElite(page, 'motherCourt');
  for (const [width, height] of [
    [390, 844],
    [320, 701],
    [320, 801],
    [360, 640],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => document.fonts.ready);
    const banner = page.getByTestId('elite-rule-banner');
    await expect(banner).toBeInViewport({ ratio: 1 });
    await expect(banner).toContainText('Brood Frenzy');
    expect(await bannerClipped(page, width)).toBeNull();
    const sound = page.locator('.hud-title .sound-toggle');
    await expect(sound).toBeInViewport({ ratio: 1 });
    const toggle = await boxOf(page, '.hud-title .sound-toggle');
    expect(
      Math.min(toggle.width, toggle.height),
      `${width}×${height}: Sound`,
    ).toBeGreaterThanOrEqual(44);
    const stage = await boxOf(page, '.stage');
    const status = await boxOf(page, '.status-line');
    const announcement = await boxOf(page, '[data-testid="elite-rule-banner"]');
    expect(announcement.y + announcement.height).toBeLessThanOrEqual(stage.y + 1);
    const plates = page.locator('.unit > .plate');
    expect(await plates.count()).toBeGreaterThan(3);
    for (const plate of await plates.all()) {
      const box = await plate.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.y + box!.height).toBeLessThanOrEqual(
        Math.min(status.y, stage.y + stage.height) + 1,
      );
    }
  }
});
