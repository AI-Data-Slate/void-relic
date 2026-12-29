import { expect, test, type CDPSession, type Locator, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver, result } from './combat-helpers';

/**
 * Touch-first combat reachability. Everything below is driven by real touch input
 * (CDP touch events / touchscreen taps): no forced clicks, no scrollLeft writes, no
 * scrollIntoView. Before each tap the target's centre is hit-tested so a covered or
 * clipped control fails the test instead of being clicked through.
 */
const VIEWPORTS = [
  { name: '360x740', width: 360, height: 740 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
] as const;

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/mobile-combat/${name}.png` });

/** True when the element's centre is inside the viewport and is the topmost thing there. */
async function hitOk(loc: Locator): Promise<boolean> {
  return loc.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    if (cx < 0 || cy < 0 || cx > window.innerWidth || cy > window.innerHeight) return false;
    const top = document.elementFromPoint(cx, cy);
    return top !== null && (top === el || el.contains(top));
  });
}

async function tap(page: Page, loc: Locator): Promise<void> {
  expect(await hitOk(loc), 'centre must be on-screen and hit-testable before tap').toBe(true);
  const box = (await loc.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

/** A real finger drag as a touchStart / touchMove… / touchEnd sequence. */
async function swipe(
  cdp: CDPSession,
  from: { x: number; y: number },
  to: { x: number; y: number },
): Promise<void> {
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', p?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: p ? [p] : [] });
  await send('touchStart', from);
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    await send('touchMove', {
      x: from.x + ((to.x - from.x) * i) / steps,
      y: from.y + ((to.y - from.y) * i) / steps,
    });
    await new Promise((r) => setTimeout(r, 12));
  }
  await send('touchEnd');
}

async function swipeHand(page: Page, cdp: CDPSession, dir: 'left' | 'right'): Promise<void> {
  const box = (await page.locator('.hand').boundingBox())!;
  const y = box.y + box.height - 14; // below the card text, still on a card
  const mid = box.x + box.width / 2;
  const half = Math.min(120, box.width / 2 - 20);
  const a = { x: mid + half, y };
  const b = { x: mid - half, y };
  // A fixed pause can expire while the hand is still snapping. Chromium consumes
  // the following tap to stop a fling instead of selecting the card under it.
  const settled = await page.locator('.hand').evaluateHandle((el, dir) => {
    const edge = dir === 'left' ? el.scrollWidth - el.clientWidth : 0;
    const state = { done: Math.abs(el.scrollLeft - edge) < 1 };
    if (!state.done) el.addEventListener('scrollend', () => (state.done = true), { once: true });
    return state;
  }, dir);
  try {
    await (dir === 'left' ? swipe(cdp, a, b) : swipe(cdp, b, a));
    await page.waitForFunction((s) => s.done, settled, { timeout: 3000 });
  } finally {
    await settled.dispose();
  }
}

const handScroll = (page: Page) =>
  page
    .locator('.hand')
    .evaluate((h) => ({ left: h.scrollLeft, max: h.scrollWidth - h.clientWidth }));

/** Swipe the hand until `card` is hit-testable. */
async function reveal(page: Page, cdp: CDPSession, card: Locator): Promise<void> {
  for (let i = 0; i < 12 && !(await hitOk(card)); i++) {
    const hand = (await page.locator('.hand').boundingBox())!;
    const box = (await card.boundingBox())!;
    await swipeHand(page, cdp, box.x + box.width / 2 > hand.x + hand.width / 2 ? 'left' : 'right');
  }
  expect(await hitOk(card)).toBe(true);
}

async function startFight(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await tap(page, page.getByRole('button', { name: 'New Run' }));
  await expect(page.locator('.map-screen')).toBeVisible();
  await tap(page, page.locator('.map-node.reachable[data-type="fight"]').first());
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.card').first()).toBeVisible();
}

async function expectLayoutInBounds(page: Page, vw: number, vh: number): Promise<void> {
  const m = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    bodyScrollW: document.body.scrollWidth,
    x: window.scrollX,
    boxes: ['.end-turn', '.energy-orb', '.dread', '.hand-wrap', '.hud', '.status-line'].map((s) => {
      const r = document.querySelector(s)!.getBoundingClientRect();
      return { s, l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
    }),
    units: Array.from(document.querySelectorAll('.unit')).map((u) => {
      const r = u.getBoundingClientRect();
      return { id: (u as HTMLElement).dataset.uid, l: r.left, r: r.right, t: r.top, b: r.bottom };
    }),
  }));
  expect(m.scrollW).toBeLessThanOrEqual(vw);
  expect(m.bodyScrollW).toBeLessThanOrEqual(vw);
  expect(m.x).toBe(0);
  for (const b of m.boxes) {
    expect(b.l, `${b.s} left`).toBeGreaterThanOrEqual(-0.5);
    expect(b.r, `${b.s} right`).toBeLessThanOrEqual(vw + 0.5);
    expect(b.b, `${b.s} bottom`).toBeLessThanOrEqual(vh + 0.5);
    expect(b.t, `${b.s} top`).toBeGreaterThanOrEqual(-0.5);
  }
  const message = m.boxes.find((b) => b.s === '.status-line')!;
  for (const u of m.units) {
    expect(u.l, `unit ${u.id} left`).toBeGreaterThanOrEqual(-0.5);
    expect(u.r, `unit ${u.id} right`).toBeLessThanOrEqual(vw + 0.5);
    expect(u.b, `unit ${u.id} above the message`).toBeLessThanOrEqual(message.t + 0.5);
  }
  const end = m.boxes.find((b) => b.s === '.end-turn')!;
  expect(end.w).toBeGreaterThanOrEqual(44);
  expect(end.h).toBeGreaterThanOrEqual(44);
  console.log(`bounds ${vw}x${vh}: ${JSON.stringify({ boxes: m.boxes, units: m.units })}`);
}

async function endTurnAndExpectNext(page: Page): Promise<void> {
  const before = Number(await page.locator('.combat').getAttribute('data-turn'));
  await tap(page, page.locator('.end-turn'));
  await expect(page.locator('.combat')).toHaveAttribute('data-turn', String(before + 1), {
    timeout: 15_000,
  });
  await expect(page.locator('.combat')).toHaveAttribute('data-phase', 'player');
}

for (const vp of VIEWPORTS) {
  test.describe(`touch combat ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height }, hasTouch: true, isMobile: true });

    test(`every action reachable by touch at ${vp.name}`, async ({ page }) => {
      const cdp = await page.context().newCDPSession(page);
      await startFight(page);
      await expectLayoutInBounds(page, vp.width, vp.height);
      await shot(page, `${vp.name}-1-turn1`);

      // Both hand ends are reachable by swiping (a hand that fits needs no swipe).
      const cards = page.locator('.hand .card');
      const n = await cards.count();
      expect(n).toBeGreaterThan(2);
      const { max } = await handScroll(page);
      if (max > 4) {
        await expect(page.locator('.hand-wrap')).toHaveAttribute('data-more-right', 'true');
        for (let i = 0; i < 12 && (await handScroll(page)).left < max - 2; i++)
          await swipeHand(page, cdp, 'left');
        expect((await handScroll(page)).left).toBeGreaterThanOrEqual(max - 2);
        expect(await hitOk(cards.nth(n - 1))).toBe(true);
        await expect(page.locator('.hand-wrap')).toHaveAttribute('data-more-left', 'true');
        await shot(page, `${vp.name}-2-hand-end`);
        for (let i = 0; i < 12 && (await handScroll(page)).left > 2; i++)
          await swipeHand(page, cdp, 'right');
      }
      expect(await hitOk(cards.first())).toBe(true);

      // Targeted card: select, scroll the hand with the selection held, hit every legal target.
      const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
      await reveal(page, cdp, attack);
      const iid = await attack.getAttribute('data-iid');
      await tap(page, attack);
      await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');
      if (max > 4) {
        await swipeHand(page, cdp, 'left');
        await expect(page.locator(`.card[data-iid="${iid}"]`)).toHaveClass(/selected/);
      }
      const targets = page.locator('.unit.targetable');
      const tn = await targets.count();
      expect(tn).toBeGreaterThan(0);
      for (let i = 0; i < tn; i++) expect(await hitOk(targets.nth(i))).toBe(true);
      await shot(page, `${vp.name}-3-targeting`);
      const energyBefore = Number(await page.locator('.energy-now').textContent());
      await tap(page, targets.nth(tn - 1)); // the far-edge target
      await expect(page.locator(`.card[data-iid="${iid}"]`)).toHaveCount(0);
      expect(Number(await page.locator('.energy-now').textContent())).toBeLessThan(energyBefore);
      await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'false');

      // Self card (select, then second tap plays); try later turns if the hand has none.
      let played = false;
      for (let turn = 0; turn < 4 && !played; turn++) {
        const self = page
          .locator(
            '.card[data-playable="true"][data-target="self"], .card[data-playable="true"][data-target="none"]',
          )
          .first();
        if (await self.count()) {
          await reveal(page, cdp, self);
          const sid = await self.getAttribute('data-iid');
          await tap(page, self);
          await expect(page.locator(`.card[data-iid="${sid}"]`)).toHaveClass(/selected/);
          await tap(page, page.locator(`.card[data-iid="${sid}"]`));
          await expect(page.locator(`.card[data-iid="${sid}"]`)).toHaveCount(0);
          played = true;
        } else {
          await endTurnAndExpectNext(page);
        }
      }
      expect(played, 'a self-target card was played by touch').toBe(true);

      await endTurnAndExpectNext(page);
      await expectLayoutInBounds(page, vp.width, vp.height);
      await shot(page, `${vp.name}-4-next-turn`);
    });
  });
}

test.describe('touch run at 390x844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('win by touch, reward, map, reload and Continue', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page);
    await startFight(page);
    for (let step = 0; step < 250 && !(await isOver(page)); step++) {
      await expect(async () => {
        const phase = await page.locator('.combat').getAttribute('data-phase');
        expect(phase === 'player' || (await isOver(page))).toBe(true);
      }).toPass({ timeout: 15_000 });
      if (await isOver(page)) break;
      const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
      const any = page.locator('.card[data-playable="true"]').first();
      const card = (await attack.count()) ? attack : (await any.count()) ? any : null;
      if (!card) {
        await tap(page, page.locator('.end-turn'));
        continue;
      }
      await reveal(page, cdp, card);
      await tap(page, card);
      if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
        await tap(page, page.locator('.unit.targetable').first());
      } else {
        await tap(page, card);
      }
    }
    await expect(result(page)).toHaveAttribute('data-outcome', 'won');
    await shot(page, '390x844-5-victory');
    await tap(page, page.getByRole('button', { name: 'Continue' }));
    // Reward node: take the first card (or continue), then the map must return.
    for (let g = 0; g < 6 && !(await page.locator('.map-screen').count()); g++) {
      const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
      if (await pick.count()) await tap(page, pick);
      else await tap(page, page.getByRole('button', { name: 'Continue' }));
    }
    await expect(page.locator('.map-screen')).toBeVisible();
    const at = await page.locator('.map-screen').getAttribute('data-at');
    await page.reload();
    await tap(page, page.getByRole('button', { name: 'Continue' }));
    await expect(page.locator('.map-screen')).toBeVisible();
    expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);
    await shot(page, '390x844-6-map-after-reload');
  });
});

for (const vp of [
  { width: 1024, height: 640 },
  { width: 1440, height: 900 },
]) {
  test.describe(`desktop ${vp.width}x${vp.height}`, () => {
    test.use({ viewport: vp });

    test('side view, keyboard and mouse still work', async ({ page }) => {
      await page.goto('/');
      await page.locator('.seed-input').fill(FIGHT_SEED);
      await page.getByRole('button', { name: 'New Run' }).click();
      await page.locator('.map-node.reachable[data-type="fight"]').first().click();
      await expect(page.locator('.combat')).toBeVisible();
      await expectLayoutInBounds(page, vp.width, vp.height);
      // Desktop keeps the side view: party left of the enemies, on one row.
      const h = (await page.locator('.side.heroes').boundingBox())!;
      const e = (await page.locator('.side.enemies').boundingBox())!;
      expect(h.x + h.width).toBeLessThanOrEqual(e.x + 1);
      expect(Math.abs(h.y + h.height - (e.y + e.height))).toBeLessThan(40);
      expect(await hitOk(page.locator('.end-turn'))).toBe(true);
      await shot(page, `${vp.width}x${vp.height}-1-turn1`);

      // Keyboard: card digit, Tab through targets, Enter.
      const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
      const idx = Number(await attack.getAttribute('data-index'));
      const iid = await attack.getAttribute('data-iid');
      await page.keyboard.press(String((idx + 1) % 10));
      await expect(page.locator('.unit.targeted')).toHaveCount(1);
      await page.keyboard.press('Tab');
      await shot(page, `${vp.width}x${vp.height}-2-targeting`);
      await page.keyboard.press('Enter');
      await expect(page.locator(`.card[data-iid="${iid}"]`)).toHaveCount(0);
      // Mouse: End Turn.
      await page.getByRole('button', { name: /End Turn/ }).click();
      await expect(page.locator('.combat')).toHaveAttribute('data-turn', '2', { timeout: 15_000 });
      await shot(page, `${vp.width}x${vp.height}-3-next-turn`);
    });
  });
}
