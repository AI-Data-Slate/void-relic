import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA } from '../src/data';
import { generateMap } from '../src/engine/map';
import { newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
import { makeShop } from '../src/game/shop';
import type { Journey, NodeState } from '../src/game/types';
import type { SceneId } from '../src/ui/scenes/loader';

const SHOTS = 'test-results/vr-world';
const SEED = 'vr-places-1';
const BASE_PREFIX = process.env.VITE_BASE || '/';

function buildJourney(opts: {
  act?: 1 | 2;
  tileType: 'event' | 'shop' | 'shrine' | 'fight' | 'boss';
  setup: (j: Journey, nodeId: string) => NodeState;
  scrap?: number;
}): Journey {
  const act = opts.act ?? 1;
  const j = newJourney(GAME_DATA, SEED, 2, { maxAct: 2 });
  j.act = act;
  j.totalFloorsCleared = act === 2 ? 2 : 0;
  j.map = generateMap(SEED, 2, act);
  const first = j.map.floors[0][0];
  if (opts.tileType === 'boss') {
    const boss = j.map.floors[j.map.floors.length - 1][0];
    first.type = 'fight';
    first.next = [boss.lane];
    boss.type = 'boss';
    j.visited = [first.id, boss.id];
    j.at = boss.id;
    j.run.fights = 2;
    j.totalFloorsCleared = j.map.floors.length;
    j.node = opts.setup(j, boss.id);
  } else {
    first.type = opts.tileType;
    j.visited = [first.id];
    j.at = first.id;
    j.node = opts.setup(j, first.id);
  }
  if (opts.scrap !== undefined) j.scrap = opts.scrap;
  return j;
}

async function openSaved(page: Page, journey: Journey): Promise<string[]> {
  const sceneResponses: string[] = [];
  const onResp = (r: { url(): string; status(): number }) => {
    if (r.url().includes('/scenes/')) {
      expect(r.status(), r.url()).toBe(200);
      expect(r.url(), 'scene served under configured base path').toContain(`${BASE_PREFIX}scenes/`);
      sceneResponses.push(r.url());
    }
  };
  page.on('response', onResp);
  await page.goto('./');
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [
    SAVE_KEY,
    JSON.stringify(journey),
  ] as const);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.node-panel.has-scene')).toBeVisible();
  await expect(page.locator('.node-scene img.scene-img')).toBeVisible();
  page.off('response', onResp);
  return sceneResponses;
}

async function expectSceneMounted(page: Page, id: SceneId): Promise<void> {
  const figure = page.locator(`.node-scene[data-scene="${id}"]`);
  await expect(figure).toBeVisible();
  await expect(figure.locator('svg')).toHaveCount(0);
  const img = figure.locator('img.scene-img');
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate((el) => {
        const image = el as HTMLImageElement;
        return image.complete && image.naturalWidth > 0;
      }),
    )
    .toBe(true);
  const box = await img.boundingBox();
  expect(box && box.width > 80 && box.height > 60, `${id} image bounds`).toBe(true);
}

async function expectCleanReadability(page: Page, primarySelector: string): Promise<void> {
  const vp = page.viewportSize()!;
  const stats = await page.evaluate(() => {
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('.node-screen *')) {
      const text = el.textContent?.trim();
      if (el.childElementCount || !text || !el.getClientRects().length) continue;
      if (el.closest('svg')) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (el.getBoundingClientRect().width > 1 && size < 12) {
        small.push(`${el.className}:${size}`);
      }
    }
    return {
      small,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(stats.small, 'minimum 12px font size').toEqual([]);
  expect(stats.overflowX, 'no horizontal overflow').toBeLessThanOrEqual(1);
  if (vp.width <= 420) {
    const box = await page.locator(primarySelector).first().boundingBox();
    expect(box, `primary control ${primarySelector}`).not.toBeNull();
    expect(
      box!.y + box!.height,
      `${primarySelector} bottom within ${vp.height}px`,
    ).toBeLessThanOrEqual(vp.height);
  }
}

test('title screen issues zero requests to scenes/', async ({ page }) => {
  const sceneRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('scenes/')) sceneRequests.push(req.url());
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Void Relic' })).toBeVisible();
  await page.waitForTimeout(250);
  expect(sceneRequests).toEqual([]);
});

for (const vp of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'phone', width: 390, height: 844 },
] as const) {
  test(`events, shop, shrine, reward, and interlude render scenes (${vp.tag})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // Act I event: scumMasterStash
    const stash = buildJourney({
      act: 1,
      tileType: 'event',
      scrap: 120,
      setup: (_j, nodeId) => ({ kind: 'event', nodeId, eventId: 'scumMasterStash', picks: [] }),
    });
    const stashRes = await openSaved(page, stash);
    expect(stashRes.some((u) => u.includes('scumMasterStash.svg'))).toBe(true);
    await expectSceneMounted(page, 'scumMasterStash');
    await expectCleanReadability(page, '.choices .choice');

    // Act II event: dreadMirror
    const mirror = buildJourney({
      act: 2,
      tileType: 'event',
      setup: (_j, nodeId) => ({ kind: 'event', nodeId, eventId: 'dreadMirror', picks: [] }),
    });
    const mirrorRes = await openSaved(page, mirror);
    expect(mirrorRes.some((u) => u.includes('dreadMirror.svg'))).toBe(true);
    await expectSceneMounted(page, 'dreadMirror');
    await expectCleanReadability(page, '.choices .choice');
    await page.screenshot({ path: `${SHOTS}/places-events-${vp.tag}.png`, fullPage: false });

    if (vp.tag === 'desktop') {
      const cols = await page.evaluate(() => {
        const s = document.querySelector('.node-scene')!.getBoundingClientRect();
        const t = document.querySelector('.node-title')!.getBoundingClientRect();
        return { sceneRight: s.right, titleLeft: t.left };
      });
      expect(cols.titleLeft).toBeGreaterThanOrEqual(cols.sceneRight);
    }

    // Shop: cold-fetch deal delay -> full shown duration -> picker mid-window & after idle -> relic -> removal -> leave
    const shop = buildJourney({
      act: 1,
      tileType: 'shop',
      scrap: 800,
      setup: (j, nodeId) => ({ kind: 'shop', nodeId, shop: makeShop(GAME_DATA, j), picks: [] }),
    });
    const shopRes = await openSaved(page, shop);
    expect(shopRes.some((u) => u.includes('shop-idle.svg'))).toBe(true);
    await expectSceneMounted(page, 'shop-idle');
    await expectCleanReadability(page, '.tile-row.shelf .card-tile');

    if (vp.tag === 'desktop') {
      const widthCheck = await page.evaluate(() => {
        const panel = document.querySelector('.node-panel')!.getBoundingClientRect();
        const shelf = document.querySelector('.tile-row.shelf')!.getBoundingClientRect();
        return { panelW: panel.width, shelfW: shelf.width };
      });
      expect(widthCheck.shelfW).toBeGreaterThan(widthCheck.panelW * 0.8);
    }

    // Hold the cold shop-deal.svg response past the 2.2s display window.
    let releaseDeal!: () => void;
    const heldDeal = new Promise<void>((resolve) => {
      releaseDeal = resolve;
    });
    let delayedOnce = false;
    await page.route('**/scenes/shop-deal.svg', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true;
        await heldDeal;
      }
      await route.continue();
    });

    const dealResp = page.waitForResponse(
      (r) => r.url().includes(`${BASE_PREFIX}scenes/shop-deal.svg`) && r.status() === 200,
    );
    await page.locator('.tile-row.shelf .card-tile:not(:disabled)').first().click();
    await page.waitForTimeout(2350);
    // Still shows shop-idle (never blank) while cold fetch is pending past 2.2s.
    await expectSceneMounted(page, 'shop-idle');
    await expect(page.locator('.node-scene')).not.toHaveClass(/shop-deal-active/);

    releaseDeal();
    await dealResp;
    await expectSceneMounted(page, 'shop-deal');
    const slot = page.locator('.node-scene');
    await expect(slot).toHaveClass(/shop-deal-active/);
    await page.screenshot({ path: `${SHOTS}/places-shop-${vp.tag}.png`, fullPage: false });

    // Opening and cancelling the removal picker after the pulse ends must not restart it.
    await expect(slot).not.toHaveClass(/shop-deal-pulse/, { timeout: 2500 });
    if ((await slot.getAttribute('data-scene')) === 'shop-deal') {
      await page.locator('.remove-card').click();
      await expect(page.locator('.picker[data-pick="remove"]')).toBeVisible();
      await expect(slot).not.toHaveClass(/shop-deal-pulse/);
      expect(await slot.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect(page.locator('.tile-row.shelf')).toBeVisible();
      await expect(slot).not.toHaveClass(/shop-deal-pulse/);
      expect(await slot.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    }

    // Revert back to shop-idle automatically
    await expect(slot).toHaveAttribute('data-scene', 'shop-idle', { timeout: 4500 });
    await expect(slot).not.toHaveClass(/shop-deal-active/);

    // Open removal picker & Cancel after idle -> MUST stay shop-idle
    await page.locator('.remove-card').click();
    await expect(page.locator('.picker[data-pick="remove"]')).toBeVisible();
    await expect(slot).toHaveAttribute('data-scene', 'shop-idle');
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(page.locator('.tile-row.shelf')).toBeVisible();
    await expect(slot).toHaveAttribute('data-scene', 'shop-idle');

    // Buy a relic -> triggers shop-deal
    await page.locator('.relic-row.shelf .relic-item:not(:disabled)').first().click();
    await expectSceneMounted(page, 'shop-deal');
    await expect(slot).toHaveAttribute('data-scene', 'shop-idle', { timeout: 4500 });

    // Complete a card removal -> MUST trigger shop-deal
    await page.locator('.remove-card').click();
    await page.locator('.picker[data-pick="remove"] .card-tile').first().click();
    await expectSceneMounted(page, 'shop-deal');
    await expect(slot).toHaveClass(/shop-deal-active/);

    // Leave shop -> clean reset on map
    await page.getByRole('button', { name: 'Leave shop' }).click();
    await expect(page.locator('.map-screen')).toBeVisible();

    // Shrine
    const shrine = buildJourney({
      act: 1,
      tileType: 'shrine',
      setup: (_j, nodeId) => ({ kind: 'shrine', nodeId, picks: [] }),
    });
    await openSaved(page, shrine);
    await expectSceneMounted(page, 'shrine');
    await expectCleanReadability(page, '.choices .choice');

    // Reward
    const cardIds = Object.keys(GAME_DATA.content.cards).slice(0, 3);
    const reward = buildJourney({
      act: 1,
      tileType: 'fight',
      setup: (_j, nodeId) => ({
        kind: 'reward',
        nodeId,
        reward: { scrap: 35, relic: 'emberLantern' },
        picks: [{ kind: 'offer', cards: cardIds }],
      }),
    });
    await openSaved(page, reward);
    await expectSceneMounted(page, 'reward');
    await expectCleanReadability(page, '.picker .card-tile');

    // Interlude (preserves [data-node="interlude"] on panel)
    const interlude = buildJourney({
      act: 1,
      tileType: 'boss',
      setup: (_j, nodeId) => ({
        kind: 'interlude',
        nodeId,
        interlude: {
          relicChoices: GAME_DATA.relics.slice(0, 3).map((r) => r.id),
          healedPct: 40,
          dreadReduced: 30,
        },
        picks: [],
      }),
    });
    await openSaved(page, interlude);
    await expect(page.locator('[data-node="interlude"]')).toBeVisible();
    await expectSceneMounted(page, 'interlude');
    await expectCleanReadability(page, '.interlude-relic');
    await page.screenshot({
      path: `${SHOTS}/places-shrine-interlude-${vp.tag}.png`,
      fullPage: false,
    });
  });
}

test('shop-deal respects prefers-reduced-motion: reduce across delayed cold fetch', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const shop = buildJourney({
    act: 1,
    tileType: 'shop',
    scrap: 500,
    setup: (j, nodeId) => ({ kind: 'shop', nodeId, shop: makeShop(GAME_DATA, j), picks: [] }),
  });
  await openSaved(page, shop);
  await expectSceneMounted(page, 'shop-idle');

  let releaseDeal!: () => void;
  const heldDeal = new Promise<void>((resolve) => {
    releaseDeal = resolve;
  });
  await page.route('**/scenes/shop-deal.svg', async (route) => {
    await heldDeal;
    await route.continue();
  });

  await page.locator('.tile-row.shelf .card-tile:not(:disabled)').first().click();
  await page.waitForTimeout(1600);
  // Delayed past 1.4s reduced-motion duration: portrait stays visible on shop-idle.
  await expectSceneMounted(page, 'shop-idle');
  await expect(page.locator('.node-scene')).not.toHaveClass(/shop-deal-active/);

  releaseDeal();
  await expectSceneMounted(page, 'shop-deal');
  const slot = page.locator('.node-scene');
  expect(await slot.evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
  await page.waitForTimeout(700);
  await expect(slot).toHaveAttribute('data-scene', 'shop-deal');
  await expect(slot).toHaveAttribute('data-scene', 'shop-idle', { timeout: 3000 });
});
