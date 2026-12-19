import { expect, test, type Page } from '@playwright/test';
import { winWithMouse } from './combat-helpers';

const SEED = 'e2e-run-1';
const PRIORITY = ['event', 'shop', 'fight', 'shrine', 'elite'];

async function deckCount(page: Page): Promise<number> {
  const text = (await page.getByTestId('deck-count').textContent()) ?? '';
  return Number(/\((\d+)\)/.exec(text)?.[1]);
}

/** Click the best reachable node, preferring event, then shop, then fights. */
async function walkOnce(page: Page, want: string[]): Promise<string> {
  const lit = page.locator('.map-node.reachable');
  const types = await lit.evaluateAll((els) =>
    els.map((e) => (e as HTMLElement).dataset.type ?? ''),
  );
  const order = [...want, ...PRIORITY];
  const type = order.find((t) => types.includes(t)) ?? types[0];
  await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
  return type;
}

/** Route lines by state: walked (both ends visited), open (leaving here), future. */
async function edgeCounts(page: Page): Promise<Record<'walked' | 'open' | 'future', number>> {
  return page.locator('.map-ship .edge').evaluateAll((els) => ({
    walked: els.filter((e) => e.classList.contains('walked')).length,
    open: els.filter((e) => e.classList.contains('open')).length,
    future: els.filter((e) => e.classList.contains('future')).length,
  }));
}

/** Per-edge identity: which node pair each route joins and its state class. */
async function edgeStates(page: Page): Promise<string[]> {
  const rows = await page.locator('.map-ship .edge').evaluateAll((els) =>
    els.map((e) => {
      const d = (e as SVGElement).dataset;
      const cls = ['walked', 'open', 'future'].find((c) => e.classList.contains(c)) ?? 'none';
      return `${d.from}>${d.to}:${cls}`;
    }),
  );
  return rows.sort();
}

/** Drive whatever node screen is open to its end, with real clicks. */
async function playNode(page: Page, seen: Set<string>): Promise<void> {
  for (let guard = 0; guard < 60; guard++) {
    if (await page.locator('.map-screen').count()) return;
    if (await page.locator('.combat').count()) {
      await winWithMouse(page);
      await page.screenshot({ path: 'test-results/run-fight-won.png' });
      await page.getByRole('button', { name: 'Continue' }).click();
      seen.add('fight');
      continue;
    }
    const kind = await page.locator('[data-node]').first().getAttribute('data-node');
    if (kind === 'shop') {
      seen.add('shop');
      const before = await deckCount(page);
      const buy = page.locator('[data-shelf="card"]:not([disabled])').first();
      if (await buy.count()) {
        await page.screenshot({ path: 'test-results/run-shop.png' });
        await buy.click();
        await expect.poll(() => deckCount(page)).toBe(before + 1);
        seen.add('bought');
      }
      await page.getByRole('button', { name: 'Leave shop' }).click();
    } else if (kind === 'event') {
      seen.add('event');
      await page.screenshot({ path: 'test-results/run-event.png' });
      const choice = page.locator('.choice:not([disabled])').first();
      if (await choice.count()) await choice.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else if (kind === 'reward') {
      seen.add('reward');
      await page.screenshot({ path: 'test-results/run-reward.png' });
      const card = page.locator('.picker .card-tile').first();
      if (await card.count()) await card.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else if (kind === 'shrine') {
      await page.locator('.choice[data-option="rest"]').click();
    } else {
      // Result text with an outstanding picker or a Continue button.
      const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
      if (await pick.count()) await pick.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    }
  }
  throw new Error('node did not resolve');
}

test('new run: map -> event -> shop buy -> fight -> reward, then reload resumes the same run', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.locator('.seed-input').fill(SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/run-map-start.png', fullPage: true });

  const seen = new Set<string>();
  for (let step = 0; step < 14; step++) {
    const want = [seen.has('event') ? '' : 'event', seen.has('shop') ? '' : 'shop'].filter(Boolean);
    await walkOnce(page, step === 0 ? ['fight'] : want);
    await playNode(page, seen);
    if (['event', 'shop', 'bought', 'fight', 'reward'].every((s) => seen.has(s))) break;
  }
  for (const s of ['event', 'shop', 'bought', 'fight', 'reward']) expect(seen).toContain(s);

  await expect(page.locator('.map-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/run-map-after.png', fullPage: true });
  const at = await page.locator('.map-screen').getAttribute('data-at');
  const floor = await page.getByTestId('floor').textContent();
  const deck = await deckCount(page);
  const scrap = await page.getByTestId('scrap').textContent();
  const lit = await page
    .locator('.map-node.reachable')
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));
  const edges = await edgeCounts(page);
  expect(edges.walked).toBeGreaterThan(0);
  expect(edges.open).toBeGreaterThan(0);

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Void Relic' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);
  expect(await page.getByTestId('floor').textContent()).toBe(floor);
  expect(await deckCount(page)).toBe(deck);
  expect(await page.getByTestId('scrap').textContent()).toBe(scrap);
  expect(
    await page
      .locator('.map-node.reachable')
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id)),
  ).toEqual(lit);
  expect(await edgeCounts(page)).toEqual(edges);
  await page.screenshot({ path: 'test-results/run-map-resumed.png', fullPage: true });
});

test('reload in the middle of a shop visit keeps the shelves and purchases', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.locator('.seed-input').fill('e2e-shop-2');
  await page.getByRole('button', { name: 'New Run' }).click();
  const seen = new Set<string>();
  for (let step = 0; step < 14 && !seen.has('shop'); step++) {
    await walkOnce(page, step === 0 ? ['fight'] : ['shop']);
    if (await page.locator('[data-node="shop"]').count()) {
      seen.add('shop');
      break;
    }
    await playNode(page, seen);
  }
  expect(seen).toContain('shop');
  const shelves = await page.locator('[data-shelf="card"]').allTextContents();
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-node="shop"]')).toBeVisible();
  expect(await page.locator('[data-shelf="card"]').allTextContents()).toEqual(shelves);
});

test('keyboard: arrow keys move between lit map nodes and Enter enters one', async ({ page }) => {
  await page.goto('/');
  await page.locator('.seed-input').fill('e2e-keys-3');
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
  const first = page.locator('.map-node.reachable').first();
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.map-node.reachable').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.combat')).toBeVisible();
});

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };

/** Start a seeded run from the title with real input. */
async function startRun(page: Page, seed: string): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(seed);
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
}

/** True when the element lies fully inside the map scrollport and clear of the sticky cues. */
async function actuallyVisible(page: Page, selector: string): Promise<boolean> {
  return page
    .locator(selector)
    .first()
    .evaluate((el) => {
      const view = el.closest('.map-scroll')!.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const inside =
        r.top >= view.top - 1 &&
        r.bottom <= view.bottom + 1 &&
        r.left >= view.left - 1 &&
        r.right <= view.right + 1 &&
        r.bottom <= innerHeight + 1 &&
        r.right <= innerWidth + 1;
      const cues = Array.from(el.closest('.map-scroll')!.querySelectorAll('.map-cue'))
        .filter((c) => getComputedStyle(c).visibility !== 'hidden')
        .map((c) => c.getBoundingClientRect());
      const covered = cues.some(
        (c) => r.top < c.bottom && r.bottom > c.top && r.left < c.right && r.right > c.left,
      );
      return inside && !covered;
    });
}

async function scrollTop(page: Page): Promise<number> {
  return page.locator('.map-scroll').evaluate((el) => el.scrollTop);
}

test.describe('map legibility at phone size', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('labels are >=13px, routes differ, focus is a distinct visible shape in the scrollport', async ({
    page,
  }) => {
    await startRun(page, 'e2e-keys-3');
    const sizes = await page
      .locator('.map-node .node-name')
      .evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)));
    expect(sizes.length).toBeGreaterThan(10);
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(13);

    // Open, walked and future routes differ by dash pattern and width, not only colour.
    const edge = async (cls: string) =>
      page
        .locator(`.map-ship .edge.${cls}`)
        .first()
        .evaluate((e) => {
          const s = getComputedStyle(e);
          return { dash: s.strokeDasharray, width: parseFloat(s.strokeWidth), stroke: s.stroke };
        });
    const future = await edge('future');
    expect(future.dash).not.toBe('none');
    expect(await edgeCounts(page)).toMatchObject({ walked: 0, open: 0 });

    // Real arrow keys: focus lands on each lit node, visibly, inside the scrollport.
    const lit = page.locator('.map-node.reachable');
    const count = await lit.count();
    expect(count).toBeGreaterThan(1);
    await page.keyboard.press('ArrowRight');
    for (let i = 0; i < count; i++) {
      const focused = page.locator('.map-node.reachable:focus');
      await expect(focused).toHaveCount(1);
      expect(await focused.evaluate((e) => e.matches(':focus-visible'))).toBe(true);
      expect(await actuallyVisible(page, '.map-node.reachable:focus')).toBe(true);
      const shape = await focused.evaluate((e) => ({
        outline: getComputedStyle(e).outlineStyle,
        chevron: getComputedStyle(e, '::before').content,
      }));
      expect(shape.outline).not.toBe('none');
      expect(shape.chevron).not.toBe('none');
      await page.keyboard.press('ArrowRight');
    }

    // Hover is a different cue: lit nodes show no chevron and no outline on a plain hover.
    await lit.first().hover();
    await page.mouse.move(2, 2);
    const unfocused = await lit.nth(count - 1).evaluate((e) => ({
      outline: getComputedStyle(e).outlineStyle,
      chevron: getComputedStyle(e, '::before').content,
    }));
    expect(unfocused.chevron === 'none' || unfocused.chevron === 'normal').toBe(true);
    expect(unfocused.outline).toBe('none');
  });

  test('touch scroll reaches the vault preview and back; dim nodes never enter', async ({
    page,
  }) => {
    await startRun(page, 'e2e-keys-3');
    const at = await page.locator('.map-screen').getAttribute('data-at');
    const cdp = await page.context().newCDPSession(page);
    const box = (await page.locator('.map-scroll').boundingBox())!;
    /** Real touch drag on the board margin; positive dy drags down (scrolls up the map). */
    const swipe = async (dy: number): Promise<void> => {
      const x = box.x + 20;
      let y = box.y + box.height / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
      for (let i = 0; i < 10; i++) {
        y += dy / 10;
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await page.waitForTimeout(16);
      }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await page.waitForTimeout(350);
    };

    // Starting view: first lit row visible, ahead-cue says there is more above.
    expect(await actuallyVisible(page, '.map-node.reachable')).toBe(true);
    await expect(page.locator('.map-cue.cue-ahead')).toBeVisible();
    await expect(page.locator('.map-cue.cue-back')).toBeHidden();

    for (let i = 0; i < 20 && (await scrollTop(page)) > 0; i++) await swipe(400);
    expect(await scrollTop(page)).toBe(0);
    expect(await actuallyVisible(page, '.map-node.type-boss')).toBe(true);
    await expect(page.locator('.map-cue.cue-ahead')).toBeHidden();
    await expect(page.locator('.map-cue.cue-back')).toBeVisible();

    // Tapping the dim vault node does nothing.
    const boss = (await page.locator('.map-node.type-boss').boundingBox())!;
    await page.touchscreen.tap(boss.x + boss.width / 2, boss.y + boss.height / 2);
    await expect(page.locator('.map-screen')).toBeVisible();
    expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);

    // Swipe back down to the lit row.
    for (let i = 0; i < 20 && !(await actuallyVisible(page, '.map-node.reachable')); i++) {
      await swipe(-400);
    }
    expect(await actuallyVisible(page, '.map-node.reachable')).toBe(true);
    await expect(page.locator('.map-cue.cue-ahead')).toBeVisible();

    // A tap on a lit node enters it.
    // Let any fling momentum settle, then tap through Playwright's hit-target check
    // (fails if a cue or another element would receive the tap instead of the node).
    let settled = await scrollTop(page);
    for (let i = 0; i < 10; i++) {
      await page.waitForTimeout(100);
      const now = await scrollTop(page);
      if (now === settled) break;
      settled = now;
    }
    await page.locator('.map-node.reachable').first().tap();
    await expect(page.locator('.map-screen')).toHaveCount(0);
  });
});

test.describe('edge lanes keep hover and focus clear of the scrollport edge', () => {
  for (const [name, size] of [
    ['390', PHONE],
    ['1440', DESKTOP],
  ] as const) {
    test(`hover and focus ring stay inside the scrollport at ${name}`, async ({ page }) => {
      await page.setViewportSize(size);
      await startRun(page, 'e2e-keys-3');
      const lit = page.locator('.map-node.reachable');
      const count = await lit.count();
      expect(count).toBeGreaterThan(1);
      const ring = 0.75 * 16; // focus ring + chevrons reach 1.7rem beyond the node box
      const chev = 1.7 * 16;
      for (let i = 0; i < count; i++) {
        const node = lit.nth(i);
        await node.hover();
        const hovered = await node.evaluate((e) => {
          const v = e.closest('.map-scroll')!.getBoundingClientRect();
          const r = e.getBoundingClientRect();
          return { l: r.left - v.left, r: v.right - r.right };
        });
        expect(hovered.l).toBeGreaterThanOrEqual(ring);
        expect(hovered.r).toBeGreaterThanOrEqual(ring);
        await node.focus();
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('ArrowLeft');
        const focused = await node.evaluate((e) => {
          const v = e.closest('.map-scroll')!.getBoundingClientRect();
          const r = e.getBoundingClientRect();
          return { l: r.left - v.left, r: v.right - r.right };
        });
        expect(focused.l).toBeGreaterThanOrEqual(chev - 1);
        expect(focused.r).toBeGreaterThanOrEqual(chev - 1);
      }
      await page.mouse.move(1, 1);
    });
  }
});

test.describe('route state after a fight, at phone size', () => {
  test.use({ viewport: PHONE, hasTouch: true });

  test('walked, open and future routes differ; Continue restores the same floor and lit choices', async ({
    page,
  }) => {
    test.setTimeout(150_000);
    await startRun(page, 'e2e-run-1');
    await walkOnce(page, ['fight']);
    await playNode(page, new Set());
    await expect(page.locator('.map-screen')).toBeVisible();
    await walkOnce(page, ['event', 'shop']);
    await playNode(page, new Set());
    await expect(page.locator('.map-screen')).toBeVisible();

    const style = async (cls: string) => {
      await expect(page.locator(`.map-ship .edge.${cls}`).first()).toBeAttached();
      return page
        .locator(`.map-ship .edge.${cls}`)
        .first()
        .evaluate((e) => {
          const s = getComputedStyle(e);
          return { dash: s.strokeDasharray, width: parseFloat(s.strokeWidth), stroke: s.stroke };
        });
    };
    const [walked, open, future] = [
      await style('walked'),
      await style('open'),
      await style('future'),
    ];
    expect(walked.dash).toBe('none');
    expect(open.dash).toBe('none');
    expect(future.dash).not.toBe('none');
    expect(open.width).toBeGreaterThan(walked.width);
    expect(walked.width).toBeGreaterThan(future.width);
    expect(new Set([walked.stroke, open.stroke, future.stroke]).size).toBe(3);

    const snap = async () => ({
      at: await page.locator('.map-screen').getAttribute('data-at'),
      floor: await page.getByTestId('floor').textContent(),
      lit: await page
        .locator('.map-node.reachable')
        .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id)),
      edges: await edgeStates(page),
    });
    const before = await snap();
    expect(before.edges.some((e) => e.endsWith(':walked'))).toBe(true);
    expect(before.edges.some((e) => e.endsWith(':open'))).toBe(true);

    // Back cue tracks the player's own node: lit row centred -> hidden; scrolled away -> shown.
    await expect(page.locator('.map-cue.cue-back')).toBeHidden();
    await page.locator('.map-scroll').evaluate((el) => el.scrollTo({ top: 0 }));
    await expect(page.locator('.map-cue.cue-back')).toBeVisible();
    expect(await actuallyVisible(page, '.map-node.type-boss')).toBe(true);
    await page.locator('.map-node.here').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await expect(page.locator('.map-cue.cue-back')).toBeHidden();

    // A viewport resize re-evaluates the cue without any scroll event.
    await page.setViewportSize({ width: 390, height: 360 });
    await page.setViewportSize(PHONE);
    await page.locator('.map-scroll').evaluate((el) => el.scrollTo({ top: 0 }));
    await expect(page.locator('.map-cue.cue-back')).toBeVisible();
    await page.locator('.map-node.here').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await page.reload();
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('.map-screen')).toBeVisible();
    expect(await snap()).toEqual(before);
    expect(await actuallyVisible(page, '.map-node.reachable')).toBe(true);
  });
});

test('pointer clicks on dim nodes and arrow keys never enter a node by accident', async ({
  page,
}) => {
  await startRun(page, 'e2e-keys-3');
  const at = await page.locator('.map-screen').getAttribute('data-at');
  const dim = page.locator('.map-node:disabled:not(.visited)');
  const n = await dim.count();
  let clicked = 0;
  for (let i = 0; i < n && clicked < 3; i++) {
    const b = await dim.nth(i).boundingBox();
    if (!b || !(await dim.nth(i).evaluate((e) => e.getBoundingClientRect().top > 0))) continue;
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    clicked++;
  }
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);
  await expect(page.locator('.map-legend .key')).toHaveText('Enter');
});

test('reduced motion: hovering a lit node does not scale it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startRun(page, 'e2e-keys-3');
  const node = page.locator('.map-node.reachable').first();
  await node.hover();
  const m = await node.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform));
  expect(m.a).toBe(1);
  expect(m.d).toBe(1);
});

/** Seeded viewport proof shots: focus, path after a fight, and the top (vault) inspection. */
for (const [name, size] of [
  ['390', PHONE],
  ['1440', DESKTOP],
] as const) {
  test(`proof shots at ${name}`, async ({ page }) => {
    test.setTimeout(150_000);
    const prefix = process.env.VR_SHOT_PREFIX ?? 'after';
    await page.setViewportSize(size);
    await startRun(page, 'e2e-run-1');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowLeft');
    await page.screenshot({ path: `test-results/vr07-${prefix}-${name}-focus.png` });

    await walkOnce(page, ['fight']);
    await playNode(page, new Set());
    await expect(page.locator('.map-screen')).toBeVisible();
    await walkOnce(page, ['event', 'shop']);
    await playNode(page, new Set());
    await expect(page.locator('.map-screen')).toBeVisible();
    await page.keyboard.press('ArrowRight');
    await page.screenshot({ path: `test-results/vr07-${prefix}-${name}-path.png` });

    await page.locator('.map-scroll').evaluate((el) => el.scrollTo({ top: 0 }));
    await page.screenshot({ path: `test-results/vr07-${prefix}-${name}-top.png` });
  });
}
