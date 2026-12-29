import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA } from '../src/data';
import { generateMap } from '../src/engine/map';
import { newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
import type { Journey } from '../src/game/types';

const SHOTS = 'test-results/vr-world';
const SEED = 'vr-ship-map-1';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

function buildMapJourney(act: 1 | 2, floors: number, visitedCount: number): Journey {
  const j = newJourney(GAME_DATA, SEED, floors, { maxAct: 2 });
  j.act = act;
  j.map = generateMap(SEED, floors, act);
  j.totalFloorsCleared = act === 2 ? 12 : 0;
  const visited: string[] = [];
  if (visitedCount >= 1) {
    const f1 = j.map.floors[0][1] ?? j.map.floors[0][0];
    visited.push(f1.id);
    if (visitedCount >= 2 && j.map.floors.length >= 2) {
      const nextLane = f1.next[0];
      const f2 = j.map.floors[1].find((m) => m.lane === nextLane) ?? j.map.floors[1][0];
      visited.push(f2.id);
    }
  }
  j.visited = visited;
  j.at = visited.length ? visited[visited.length - 1] : null;
  j.node = null;
  return j;
}

async function openSavedMap(page: Page, journey: Journey): Promise<void> {
  await page.goto('./');
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [
    SAVE_KEY,
    JSON.stringify(journey),
  ] as const);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-cutaway')).toBeVisible();
}

async function checkCutawayLayer(page: Page, act: 1 | 2, floors: number): Promise<void> {
  const info = await page.locator('.map-cutaway').evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      act: el.getAttribute('data-act'),
      viewBox: el.getAttribute('viewBox'),
      par: el.getAttribute('preserveAspectRatio'),
      filter: el.getAttribute('filter'),
      width: r.width,
      height: r.height,
    };
  });
  expect(info.act).toBe(String(act));
  expect(info.viewBox).toBe(`0 0 400 ${floors * 96}`);
  expect(info.par).toBe('xMidYMid meet');
  expect(info.filter).toBe('url(#grit-ink)');
  expect(info.width).toBeGreaterThan(200);
  expect(info.height).toBeGreaterThan(120);

  // Old plain rectangle & vertical dashed bulkheads must be gone from .map-ship.
  await expect(page.locator('.map-ship .hull')).toHaveCount(0);
  await expect(page.locator('.map-ship .bulkhead')).toHaveCount(0);
  await expect(page.locator('.map-ship')).toHaveAttribute('viewBox', '0 0 100 100');
  await expect(page.locator('.map-ship')).toHaveAttribute('preserveAspectRatio', 'none');
}

async function checkNodeGeometry(page: Page, requireTouchTarget: boolean): Promise<void> {
  const report = await page.evaluate((checkTouch) => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('.map-node'));
    const smallText: string[] = [];
    const smallTouch: string[] = [];
    const overlaps: string[] = [];

    const rects = nodes.map((el) => ({
      id: el.dataset.id ?? '',
      box: el.getBoundingClientRect(),
      label: el.querySelector<HTMLElement>('.node-name')?.getBoundingClientRect() ?? null,
    }));

    for (const el of nodes) {
      const lbl = el.querySelector<HTMLElement>('.node-name');
      if (lbl) {
        const size = parseFloat(getComputedStyle(lbl).fontSize);
        if (size < 12) smallText.push(`${el.dataset.id}:${size}px`);
      }
      if (checkTouch) {
        const r = el.getBoundingClientRect();
        if (r.width < 44 || r.height < 44) {
          smallTouch.push(`${el.dataset.id}:${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
    }

    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const la = a.label ?? a.box;
        const hit =
          la.left < b.box.right - 1 &&
          la.right > b.box.left + 1 &&
          la.top < b.box.bottom - 1 &&
          la.bottom > b.box.top + 1;
        if (hit) overlaps.push(`${a.id}<->${b.id}`);
      }
    }
    return {
      count: nodes.length,
      smallText,
      smallTouch,
      overlaps,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  }, requireTouchTarget);

  expect(report.count).toBeGreaterThan(2);
  expect(report.smallText, 'node label font >= 12px').toEqual([]);
  expect(report.smallTouch, 'touch targets >= 44x44px').toEqual([]);
  expect(report.overlaps, 'zero label/neighbor overlaps').toEqual([]);
  expect(report.overflowX, 'zero horizontal overflow').toBeLessThanOrEqual(1);
}

test('Act I & II cutaway SVGs scale cleanly across short (2f) and full (10/15f) maps', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);
  for (const [act, floors] of [
    [1, 2],
    [1, 15],
    [2, 2],
    [2, 10],
  ] as const) {
    await openSavedMap(page, buildMapJourney(act, floors, 0));
    await checkCutawayLayer(page, act, floors);
    await expect(page.locator('.map-ship .edge.entry-edge')).toHaveCount(0);
    await expect(page.locator('.map-ship .edge.walked')).toHaveCount(0);
  }
});

test('entry walked edge lights up after Floor 1 and inter-floor trail after Floor 2', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);

  // Floor 1 cleared: entry-edge lit from (50, 99) to visited[0], zero inter-floor walked edges yet.
  const f1Journey = buildMapJourney(1, 12, 1);
  await openSavedMap(page, f1Journey);
  const entry = page.locator('.map-ship .edge.walked.entry-edge');
  await expect(entry).toHaveCount(1);
  await expect(entry).toHaveAttribute('data-from', 'entry');
  await expect(entry).toHaveAttribute('data-to', f1Journey.visited[0]);
  await expect(entry).toHaveAttribute('x1', '50');
  await expect(entry).toHaveAttribute('y1', '99');
  await expect(page.locator('.map-ship .edge.walked:not(.entry-edge)')).toHaveCount(0);
  await expect(page.locator('.map-ship .edge.open').first()).toBeAttached();

  // Floor 2 cleared: both entry-edge AND inter-floor walked corridor are lit.
  const f2Journey = buildMapJourney(1, 12, 2);
  await openSavedMap(page, f2Journey);
  await expect(page.locator('.map-ship .edge.walked.entry-edge')).toHaveCount(1);
  await expect(page.locator('.map-ship .edge.walked:not(.entry-edge)')).toHaveCount(1);
});

for (const vp of [
  { tag: 'desktop', size: DESKTOP, checkTouch: false },
  { tag: 'phone', size: PHONE, checkTouch: true },
] as const) {
  test(`Act I & II screenshots, node framing, and contrast (${vp.tag})`, async ({ page }) => {
    await page.setViewportSize(vp.size);

    // Act I: full 15-floor Derelict with 2 floors cleared.
    await openSavedMap(page, buildMapJourney(1, 15, 2));
    await checkCutawayLayer(page, 1, 15);
    await checkNodeGeometry(page, vp.checkTouch);
    const act1Walked = await page
      .locator('.map-ship .edge.walked')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke);
    await page.screenshot({ path: `${SHOTS}/map-act1-${vp.tag}.png`, fullPage: false });

    // Act II: 10-floor Reliquary Core with 2 floors cleared.
    await openSavedMap(page, buildMapJourney(2, 10, 2));
    await checkCutawayLayer(page, 2, 10);
    await checkNodeGeometry(page, vp.checkTouch);
    const act2Walked = await page
      .locator('.map-ship .edge.walked')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke);
    expect(act2Walked, 'Act II walked trail color differs from Act I').not.toBe(act1Walked);
    await page.screenshot({ path: `${SHOTS}/map-act2-${vp.tag}.png`, fullPage: false });
  });
}

test('keyboard arrow/Enter navigation and prefers-reduced-motion compliance', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(PHONE);
  await openSavedMap(page, buildMapJourney(1, 12, 1));

  // Reduced motion: zero animation on open edges, zero hover scale on reachable nodes.
  const openAnim = await page
    .locator('.map-ship .edge.open')
    .first()
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(openAnim).toBe('none');

  const firstLit = page.locator('.map-node.reachable').first();
  await firstLit.hover();
  const matrix = await firstLit.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform));
  expect(matrix.a).toBe(1);
  expect(matrix.d).toBe(1);

  // Keyboard arrows cycle reachable nodes, Enter enters the focused one.
  const count = await page.locator('.map-node.reachable').count();
  expect(count).toBeGreaterThanOrEqual(2);
  await expect(firstLit).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.map-node.reachable').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toHaveCount(0);
});
