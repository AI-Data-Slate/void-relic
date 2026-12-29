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
const NARROW_PHONE = { width: 360, height: 740 };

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
  const info = await page.evaluate((floorCount) => {
    const board = document.querySelector<HTMLElement>('.map-board');
    const cutaway = document.querySelector<SVGSVGElement>('.map-cutaway');
    const ship = document.querySelector<SVGSVGElement>('.map-ship');
    const bossCircle = document.querySelector<SVGCircleElement>('.map-cutaway .boss-chamber');
    if (!board || !cutaway || !ship || !bossCircle) return null;
    const [br, cr, sr, bcr] = [board, cutaway, ship, bossCircle].map((el) =>
      el.getBoundingClientRect(),
    );
    return {
      act: cutaway.getAttribute('data-act'),
      viewBox: cutaway.getAttribute('viewBox'),
      par: cutaway.getAttribute('preserveAspectRatio'),
      filter: cutaway.getAttribute('filter'),
      width: cr.width,
      height: cr.height,
      expectedRatio: 400 / (floorCount * 96),
      actualRatio: cr.width / cr.height,
      boxDrift: Math.max(
        Math.abs(cr.left - sr.left),
        Math.abs(cr.top - sr.top),
        Math.abs(cr.right - sr.right),
        Math.abs(cr.bottom - sr.bottom),
      ),
      bossCenterDx: Math.abs((bcr.left + bcr.right) / 2 - (br.left + br.width * 0.5)),
      bossCenterDy: Math.abs(
        (bcr.top + bcr.bottom) / 2 - (br.top + br.height * (0.5 / floorCount)),
      ),
    };
  }, floors);

  expect(info, 'map board, cutaway, ship overlay, and boss chamber exist').not.toBeNull();
  expect(info!.act).toBe(String(act));
  expect(info!.viewBox).toBe(`0 0 400 ${floors * 96}`);
  expect(info!.par).toBe('xMidYMid meet');
  expect(info!.filter).toBe('url(#grit-ink)');
  expect(info!.width).toBeGreaterThan(200);
  expect(info!.height).toBeGreaterThan(120);
  expect(
    Math.abs(info!.actualRatio - info!.expectedRatio),
    'cutaway aspect ratio stays locked with zero letterboxing',
  ).toBeLessThanOrEqual(0.015);
  expect(info!.boxDrift, '.map-cutaway and .map-ship boxes align').toBeLessThanOrEqual(1.5);
  expect(info!.bossCenterDx, 'boss chamber horizontally centered on grid').toBeLessThanOrEqual(2.5);
  expect(info!.bossCenterDy, 'boss chamber vertically aligned to top floor').toBeLessThanOrEqual(
    2.5,
  );

  // Old plain rectangle & vertical dashed bulkheads must be gone from .map-ship.
  await expect(page.locator('.map-ship .hull')).toHaveCount(0);
  await expect(page.locator('.map-ship .bulkhead')).toHaveCount(0);
  await expect(page.locator('.map-ship')).toHaveAttribute('viewBox', '0 0 100 100');
  await expect(page.locator('.map-ship')).toHaveAttribute('preserveAspectRatio', 'none');
}

async function checkTrailAlignment(page: Page, journey: Journey): Promise<void> {
  const report = await page.evaluate((visitedIds) => {
    const hatch = document.querySelector<SVGCircleElement>('.map-cutaway .entry-hatch-origin');
    const entry = document.querySelector<SVGLineElement>('.map-ship .edge.walked.entry-edge');
    const walkedInter = Array.from(
      document.querySelectorAll<SVGLineElement>('.map-ship .edge.walked:not(.entry-edge)'),
    );
    const openEdges = Array.from(document.querySelectorAll<SVGLineElement>('.map-ship .edge.open'));

    const lineEnds = (line: SVGLineElement) => {
      const ctm = line.getScreenCTM();
      if (!ctm) return null;
      const p1 = new DOMPoint(line.x1.baseVal.value, line.y1.baseVal.value).matrixTransform(ctm);
      const p2 = new DOMPoint(line.x2.baseVal.value, line.y2.baseVal.value).matrixTransform(ctm);
      return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, len: Math.hypot(p2.x - p1.x, p2.y - p1.y) };
    };
    const isLineVisible = (line: SVGLineElement): boolean => {
      const cs = getComputedStyle(line);
      return (
        cs.display !== 'none' &&
        cs.visibility === 'visible' &&
        parseFloat(cs.opacity) > 0.5 &&
        parseFloat(cs.strokeOpacity) > 0.5 &&
        parseFloat(cs.strokeWidth) >= 2 &&
        cs.stroke !== 'none'
      );
    };
    const nodeCenter = (id: string | null) => {
      const r = id
        ? document.querySelector<HTMLElement>(`.map-node[data-id="${id}"]`)?.getBoundingClientRect()
        : null;
      return r ? { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 } : null;
    };

    if (!hatch || !entry) return { ok: false, reason: 'missing hatch or entry-edge' } as const;
    const hr = hatch.getBoundingClientRect();
    const hx = (hr.left + hr.right) / 2;
    const hy = (hr.top + hr.bottom) / 2;
    const entryEnds = lineEnds(entry);
    const firstCenter = nodeCenter(visitedIds[0]);
    if (!entryEnds || !firstCenter) {
      return { ok: false, reason: 'missing entry endpoints or first node' } as const;
    }

    const interChecks = walkedInter.map((line) => {
      const ends = lineEnds(line);
      const fromC = nodeCenter(line.dataset.from ?? null);
      const toC = nodeCenter(line.dataset.to ?? null);
      if (!ends || !fromC || !toC) return { visible: false, len: 0, startGap: 999, endGap: 999 };
      return {
        visible: isLineVisible(line),
        len: ends.len,
        startGap: Math.hypot(ends.x1 - fromC.x, ends.y1 - fromC.y),
        endGap: Math.hypot(ends.x2 - toC.x, ends.y2 - toC.y),
      };
    });

    const openVisibleCount = openEdges.filter((line) => {
      const ends = lineEnds(line);
      return isLineVisible(line) && !!ends && ends.len > 8;
    }).length;

    return {
      ok: true,
      entryVisible: isLineVisible(entry),
      entryLen: entryEnds.len,
      entryFrom: entry.dataset.from,
      entryTo: entry.dataset.to,
      entryAttrX1: entry.getAttribute('x1'),
      entryAttrY1: entry.getAttribute('y1'),
      hatchGap: Math.hypot(entryEnds.x1 - hx, entryEnds.y1 - hy),
      firstNodeGap: Math.hypot(entryEnds.x2 - firstCenter.x, entryEnds.y2 - firstCenter.y),
      interChecks,
      openCount: openEdges.length,
      openVisibleCount,
    } as const;
  }, journey.visited);

  expect(report.ok, report.ok ? '' : report.reason).toBe(true);
  if (!report.ok) return;

  expect(report.entryVisible, 'entry-edge is rendered visibly').toBe(true);
  expect(report.entryLen, 'entry-edge has non-zero rendered length').toBeGreaterThan(8);
  expect(report.entryFrom).toBe('entry');
  expect(report.entryTo).toBe(journey.visited[0]);
  expect(report.entryAttrX1).toBe('50');
  expect(report.entryAttrY1).toBe('99');
  expect(report.hatchGap, 'entry-edge starts at drawn hatch center').toBeLessThanOrEqual(2.5);
  expect(report.firstNodeGap, 'entry-edge ends at first visited node').toBeLessThanOrEqual(2.5);
  expect(report.openCount, 'open route edges present').toBeGreaterThan(0);
  expect(report.openVisibleCount, 'all open route edges rendered visibly').toBe(report.openCount);

  if (journey.visited.length === 1) {
    expect(report.interChecks).toHaveLength(0);
  } else {
    expect(report.interChecks).toHaveLength(journey.visited.length - 1);
    for (const seg of report.interChecks) {
      expect(seg.visible, 'inter-floor walked edge is visible').toBe(true);
      expect(seg.len, 'inter-floor walked edge has non-zero length').toBeGreaterThan(8);
      expect(seg.startGap, 'walked edge starts at source node').toBeLessThanOrEqual(2.5);
      expect(seg.endGap, 'walked edge ends at target node').toBeLessThanOrEqual(2.5);
    }
  }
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

    const hits = (r1: DOMRect, r2: DOMRect): boolean =>
      r1.left < r2.right - 1 &&
      r1.right > r2.left + 1 &&
      r1.top < r2.bottom - 1 &&
      r1.bottom > r2.top + 1;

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
        const lb = b.label ?? b.box;
        if (hits(la, b.box)) overlaps.push(`label(${a.id})->box(${b.id})`);
        if (hits(lb, a.box)) overlaps.push(`label(${b.id})->box(${a.id})`);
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
  expect(report.overlaps, 'zero bidirectional label/neighbor overlaps').toEqual([]);
  expect(report.overflowX, 'zero horizontal overflow').toBeLessThanOrEqual(1);
}

test('Act I & II cutaway SVGs scale cleanly across short (2f) and full (10/15f) maps', async ({
  page,
}) => {
  for (const vp of [DESKTOP, NARROW_PHONE]) {
    await page.setViewportSize(vp);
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
  }
});

for (const vp of [
  { tag: 'desktop', size: DESKTOP },
  { tag: 'narrow-phone', size: NARROW_PHONE },
] as const) {
  test(`entry and inter-floor walked trails align and render visibly in both acts (${vp.tag})`, async ({
    page,
  }) => {
    await page.setViewportSize(vp.size);
    for (const [act, floors] of [
      [1, 12],
      [2, 10],
    ] as const) {
      const f1Journey = buildMapJourney(act, floors, 1);
      await openSavedMap(page, f1Journey);
      await checkCutawayLayer(page, act, floors);
      await checkTrailAlignment(page, f1Journey);

      const f2Journey = buildMapJourney(act, floors, 2);
      await openSavedMap(page, f2Journey);
      await checkCutawayLayer(page, act, floors);
      await checkTrailAlignment(page, f2Journey);
    }
  });
}

for (const vp of [
  { tag: 'desktop', size: DESKTOP, checkTouch: false },
  { tag: 'phone', size: PHONE, checkTouch: true },
] as const) {
  test(`Act I & II screenshots, node framing, and contrast (${vp.tag})`, async ({ page }) => {
    await page.setViewportSize(vp.size);

    // Act I: full 15-floor Derelict with 2 floors cleared.
    const act1 = buildMapJourney(1, 15, 2);
    await openSavedMap(page, act1);
    await checkCutawayLayer(page, 1, 15);
    await checkTrailAlignment(page, act1);
    await checkNodeGeometry(page, vp.checkTouch);
    const act1Walked = await page
      .locator('.map-ship .edge.walked')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke);
    await page.screenshot({ path: `${SHOTS}/map-act1-${vp.tag}.png`, fullPage: false });

    // Act II: 10-floor Reliquary Core with 2 floors cleared.
    const act2 = buildMapJourney(2, 10, 2);
    await openSavedMap(page, act2);
    await checkCutawayLayer(page, 2, 10);
    await checkTrailAlignment(page, act2);
    await checkNodeGeometry(page, vp.checkTouch);
    const act2Walked = await page
      .locator('.map-ship .edge.walked')
      .first()
      .evaluate((el) => getComputedStyle(el).stroke);
    expect(act2Walked, 'Act II walked trail color differs from Act I').not.toBe(act1Walked);
    await page.screenshot({ path: `${SHOTS}/map-act2-${vp.tag}.png`, fullPage: false });
  });
}

test('Act II interaction states keep reachable border, hover lift, and focus ring', async ({
  page,
}) => {
  await page.setViewportSize(DESKTOP);

  // Reachable Archivist Choir boss on a 2-floor Act II map after clearing Floor 1.
  const choirJourney = buildMapJourney(2, 2, 1);
  await openSavedMap(page, choirJourney);
  const choir = page.locator('.map-node.type-boss.reachable');
  await expect(choir).toHaveCount(1);
  const choirBorder = await choir.evaluate((el) => getComputedStyle(el).borderTopColor);
  expect(choirBorder, 'reachable Choir uses gold reachable border').toBe('rgb(232, 184, 90)');

  // Hover background brightens over dormant reachable background.
  const beforeBg = await choir.evaluate((el) => getComputedStyle(el).backgroundImage);
  await choir.hover();
  const hoverBg = await choir.evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(hoverBg, 'Act II reachable hover brightens background').not.toBe(beforeBg);

  // Keyboard navigation triggers :focus-visible double-ring shadow.
  await page.mouse.move(0, 0);
  await choir.focus();
  await page.keyboard.press('ArrowRight');
  await expect(choir).toBeFocused();
  const focusShadow = await choir.evaluate((el) => getComputedStyle(el).boxShadow);
  expect(focusShadow, 'Act II keyboard focus keeps outer ring box-shadow').toContain('0px 0px 0px');
});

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
