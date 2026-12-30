import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver } from './combat-helpers';

const encounters = {
  swarmPack: 'Skitterling Pack',
  moteDrift: 'Mote Drift',
  houndProwl: 'Hounds in the Stacks',
  wraithConduit: 'Live Conduit',
  choirPatrol: 'Choir Patrol',
};

type Encounter = keyof typeof encounters;

/** Same deck as the reported fight. Only choose a save's encounter, never its rolls or hand. */
async function enter(page: Page, encounter: Encounter): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.locator('.new-button').click();
  await expect(page.locator('.map-screen')).toBeVisible();
  if (encounter === 'swarmPack') {
    await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  } else {
    await page.evaluate((encounter) => {
      const key = 'void-relic.save.v1';
      const save = JSON.parse(localStorage.getItem(key)!);
      const tile = save.map.floors[0][0];
      tile.type = 'fight';
      Object.assign(save, {
        at: tile.id,
        visited: [tile.id],
        act: 2,
        totalFloorsCleared: 5,
        node: { nodeId: tile.id, kind: 'fight', encounter, picks: [] },
      });
      localStorage.setItem(key, JSON.stringify(save));
    }, encounter);
    await page.reload();
    await page.locator('.continue-button').click();
  }
  await expect(page.locator('.enc-name')).toHaveText(encounters[encounter]);
  await expect(page.locator('.heroes .unit')).toHaveCount(3);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() =>
    [...document.querySelectorAll('.unit .puppet')].every((p) => p.querySelector('svg')),
  );
}

/** Check actual descendants: the stage and even the badges container can fit while their ink spills. */
async function checkStage(page: Page): Promise<number> {
  const result = await page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>('.stage')!;
    const top = document.querySelector('.hud')!.getBoundingClientRect().bottom;
    const bottom = document.querySelector('.status-line')!.getBoundingClientRect().top;
    const units = [...stage.querySelectorAll<HTMLElement>('.unit:not(.dead)')];
    const issues: string[] = [];
    const boxes: DOMRect[] = [];
    for (const word of document.querySelectorAll('.float')) {
      if (parseFloat(getComputedStyle(word).fontSize) < 12)
        issues.push('floating label under 12px');
    }
    // Lunges and floats can extend past a row without making it a scroller.
    const combat = stage.closest<HTMLElement>('.combat')!;
    for (const el of [combat, stage, ...stage.querySelectorAll<HTMLElement>('.side')]) {
      const css = getComputedStyle(el);
      if (
        el.scrollLeft ||
        el.scrollTop ||
        [css.overflowX, css.overflowY].some((v) => v === 'auto' || v === 'scroll')
      )
        issues.push(`${el.className} scrollable or displaced`);
    }
    // The fixed footer and scrollable hand have separate bounds. Don't let the button
    // cover Exhaust, or let a lifted card put its cost above the hand's clip edge.
    const end = document.querySelector('.end-turn')!.getBoundingClientRect();
    for (const pile of document.querySelectorAll('.pile')) {
      if (pile.getBoundingClientRect().right > end.left)
        issues.push(`${pile.textContent} under End Turn`);
    }
    const hand = document.querySelector('.hand')!;
    for (const cost of hand.querySelectorAll('.card-cost')) {
      if (cost.getBoundingClientRect().top < hand.getBoundingClientRect().top - 0.1)
        issues.push('cost cropped');
    }
    for (const unit of units) {
      const id = unit.dataset.uid;
      const art = unit.querySelector('.puppet')!.getBoundingClientRect();
      if (art.height < 24 || !art.width) issues.push(`${id} art collapsed`);
      const parts = ['.plate', '.unit-name', '.bar', '.bar-text'].map((s) =>
        unit.querySelector<HTMLElement>(s)!,
      );
      parts.push(
        ...unit.querySelectorAll<HTMLElement>('.badge,.intent-btn,.intent-rule,.chip .num'),
      );
      const move = unit.querySelector<HTMLElement>('.intent-name');
      if (move?.offsetHeight) parts.push(move);
      for (const el of parts) {
        const r = el.getBoundingClientRect();
        const label = `${id} ${el.className}`;
        if (
          !r.width ||
          !r.height ||
          !el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
        )
          issues.push(`${label} hidden`);
        if (
          r.bottom > bottom + 0.1 ||
          r.top < top - 0.1 ||
          r.left < -0.1 ||
          r.right > innerWidth + 0.1
        )
          issues.push(
            `${label} at ${r.top.toFixed(1)}–${r.bottom.toFixed(1)}, allowed ${top.toFixed(1)}–${bottom.toFixed(1)}`,
          );
        if (el.matches('.plate,.intent-btn')) {
          if (
            boxes.some(
              (b) =>
                Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 0.5 &&
                Math.min(b.right, r.right) - Math.max(b.left, r.left) > 0.5,
            )
          )
            issues.push(`${label} overlap`);
          boxes.push(r);
        }
        if (
          el.matches('.badge,.unit-name,.bar-text,.intent-rule,.intent-name,.num') &&
          parseFloat(getComputedStyle(el).fontSize) < 12
        )
          issues.push(`${label} under 12px`);
        if (
          el.matches('.badge') &&
          !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2))
        )
          issues.push(`${label} covered`);
      }
    }
    return {
      issues,
      count: units.length,
      stack: stage.querySelectorAll('.hero[data-def="bastion"] .badge').length,
    };
  });
  expect(result.count).toBeGreaterThan(0);
  expect(result.issues).toEqual([]);
  return result.stack;
}

/** AI suggests a move; use real taps, including the confirmation tap on self cards. */
async function play(page: Page): Promise<number> {
  const pick = await page.evaluate(() => {
    const w = window as unknown as { __vr_ai_pick(): { iid: number; targetId?: string } | null };
    return w.__vr_ai_pick();
  });
  if (!pick) {
    const turn = await page.locator('.combat').getAttribute('data-turn');
    await page.locator('.end-turn').tap();
    if (!(await isOver(page)))
      await expect(page.locator('.combat')).not.toHaveAttribute('data-turn', turn!);
    return 0;
  }
  const card = page.locator(`.hand .card[data-iid="${pick.iid}"]`);
  await card.tap();
  await expect(card).toHaveClass(/selected/);
  const stack = await checkStage(page);
  if (await page.locator('.combat[data-targeting="true"]').count()) {
    const unit = pick.targetId
      ? `.unit.targetable[data-uid="${pick.targetId}"]`
      : '.unit.targetable';
    await page.locator(unit).first().locator('.plate').tap();
  } else {
    await card.tap();
  }
  await expect(card).toHaveCount(0);
  return stack;
}

for (const [width, height] of [
  [320, 568],
  [360, 640],
  [360, 740],
  [375, 757],
  [390, 844],
]) {
  test.describe(`stage ${width}x${height}`, () => {
    test.use({
      viewport: { width, height },
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
    });
    for (const encounter of Object.keys(encounters) as Encounter[]) {
      test(`${encounter}: both turns stay above the message`, async ({ page }) => {
        test.setTimeout(60_000);
        await enter(page, encounter);
        let stack = 0;
        for (let i = 0; i < 24 && !(await isOver(page)); i++) {
          const current = await checkStage(page);
          if (encounter === 'moteDrift' && current >= 5 && (width === 360 || width === 390)) {
            await page.screenshot({
              path: `test-results/phone-stage/${width}x${height}-stacked.png`,
            });
          }
          stack = Math.max(stack, current);
          if (Number(await page.locator('.combat').getAttribute('data-turn')) >= 3) break;
          stack = Math.max(stack, await play(page));
        }
        const turn = Number(await page.locator('.combat').getAttribute('data-turn'));
        expect(turn >= 3 || (await isOver(page)), 'two turns or a decided fight').toBe(true);
        if (encounter === 'moteDrift')
          expect(stack, 'Block, Heat and three statuses on Bastion').toBeGreaterThanOrEqual(5);
      });
    }
  });
}

for (const [width, height] of [
  [360, 740],
  [390, 844],
  [1440, 900],
]) {
  test(`Live Conduit at ${width}x${height}: glowing means targetable`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await enter(page, 'wraithConduit');
    const enemies = page.locator('.enemy .puppet');
    const filters = () =>
      enemies.evaluateAll((els) => els.map((el) => getComputedStyle(el).filter));
    await expect(enemies).toHaveCount(3);
    const idle = await filters();
    const shot = (state: string) =>
      page.screenshot({ path: `test-results/phone-stage/${width}x${height}-${state}.png` });
    await shot('idle');
    await page.locator('.card[data-target="enemy"][data-playable="true"]').first().click();
    await expect(page.locator('.enemy.targetable')).toHaveCount(3);
    await expect
      .poll(async () => {
        const selected = await filters();
        return selected[0].includes('drop-shadow') && new Set(selected).size === 1;
      })
      .toBe(true);
    expect(idle).toEqual(['none', 'none', 'none']);
    // The cursor and the TAP flags used to sit across the top of the damage numbers.
    const covered = await page.locator('.enemy.targetable .chip .num').evaluateAll((labels) =>
      labels
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return [0.25, 0.5, 0.85].some(
            (x) => !el.contains(document.elementFromPoint(r.x + r.width * x, r.y + r.height / 4)),
          );
        })
        .map((el) => el.textContent),
    );
    expect(covered).toEqual([]);
    await shot('target');
    await page.keyboard.press('Escape');
    await expect.poll(filters).toEqual(idle);
  });
}

test('intents and block use drawn signs, not fallback fonts', async ({ page }) => {
  await enter(page, 'moteDrift');
  const signs = page.locator('.chip i');
  expect(await signs.count()).toBeGreaterThan(0);
  await expect(signs.locator('svg[aria-hidden="true"]')).toHaveCount(await signs.count());
  await page.locator('.end-turn').click();
  await page.locator('.card[data-card="plateUp"]').first().click();
  await page.locator('.card.selected').click();
  const block = page.locator('.hero .b-block').first();
  await expect(block.locator('svg')).toBeVisible();
  await expect(block).toHaveAccessibleName(/^Block \d+$/);
  await expect(block).toHaveText(/^\d+$/);
});

for (const [width, height] of [
  [568, 320],
  [667, 320],
  [667, 375],
  [750, 430],
  [750, 342],
  [844, 390],
  [1440, 900],
]) {
  test.describe(`landscape ${width}x${height}`, () => {
    test.use({
      viewport: { width, height },
      hasTouch: width < 1000,
      isMobile: width < 1000,
      reducedMotion: 'reduce',
    });
    test('targeting keeps figures still and the selected cost inside the hand', async ({
      page,
    }) => {
      await enter(page, 'swarmPack');
      const card = page.locator('.hand .card[data-target="enemy"][data-playable="true"]').first();
      const figures = page.locator('.enemy .puppet > svg');
      await expect(figures).toHaveCount(3);
      const centers = () =>
        figures.evaluateAll((els) =>
          els.map((el) => {
            const box = el.getBoundingClientRect();
            return box.x + box.width / 2;
          }),
        );
      const idle = await centers();
      if (width < 1000) await card.tap();
      else await card.click();
      await expect(card).toHaveClass(/selected/);
      const clearance = await card.locator('.card-cost').evaluate((cost) => {
        const hand = cost.closest('.hand')!;
        return cost.getBoundingClientRect().top - hand.getBoundingClientRect().top - hand.clientTop;
      });
      expect(clearance).toBeGreaterThanOrEqual(0);
      await expect(page.locator('.enemy.targetable')).toHaveCount(3);
      const aimed = await centers();
      expect(aimed).toHaveLength(idle.length);
      aimed.forEach((x, i) => expect(Math.abs(x - idle[i])).toBeLessThan(1));
    });
  });
}

test('pile labels clear End Turn with a wide serif on narrow phones', async ({ browser }) => {
  const page = await browser.newPage({
    viewport: { width: 360, height: 640 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await enter(page, 'swarmPack');
  await page.addStyleTag({ content: ":root { --font-display: 'DejaVu Serif', Georgia, serif; }" });
  await page.evaluate(() => document.fonts.ready);
  // The cabinet can give the game only 305px of a 320px phone. Resizing across
  // the old 359px cutoff used to put the last letters of Exhaust under the button.
  const checkRow = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    const row = await page.locator('.console').evaluate((el) => {
      const end = el.querySelector('.end-turn')!.getBoundingClientRect();
      const piles = [...el.querySelectorAll('.pile')];
      const gaps = piles.map((pile, i) => {
        const next = piles[i + 1]?.getBoundingClientRect() ?? end;
        const text = document.createRange();
        text.selectNodeContents(pile);
        return next.left - text.getBoundingClientRect().right;
      });
      return { gaps, height: end.height, right: end.right };
    });
    expect(row.gaps).toHaveLength(3);
    expect.soft(Math.min(...row.gaps), `pile clearance at ${width}px`).toBeGreaterThan(0);
    expect(row.height).toBeGreaterThanOrEqual(44);
    expect(row.right).toBeLessThanOrEqual(width);
  };
  for (const width of [305, 320, 359, 360, 375, 390]) await checkRow(width, 640);

  // Resume with a larger deck so two whole hands can actually be discarded
  // without reshuffling. Exercise the button at the smallest cabinet width.
  await page.evaluate(() => {
    const key = 'void-relic.save.v1';
    const save = JSON.parse(localStorage.getItem(key)!);
    for (const card of [...save.run.deck]) save.run.deck.push({ ...card, iid: save.run.nextIid++ });
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.locator('.continue-button').tap();
  await expect(page.locator('.n-draw')).toHaveText(/^\d{2}$/);
  await page.addStyleTag({ content: ":root { --font-display: 'DejaVu Serif', Georgia, serif; }" });
  await page.evaluate(() => document.fonts.ready);
  await checkRow(305, 521);
  for (const turn of [2, 3]) {
    await page.locator('.end-turn').tap();
    await expect(page.locator('.turn')).toHaveText(`Turn ${turn}`);
  }
  await expect(page.locator('.n-discard')).toHaveText(/^\d{2}$/);
  await checkRow(305, 521);
  await page.close();
});
