import { expect, test, type Page } from '@playwright/test';
import { buildCards } from '../src/data';
import { HEROES } from '../src/data/heroes';

/** What a player must be able to read and reach on each common screen. */
const VIEWPORTS = [
  { tag: 'desktop', width: 1366, height: 768 },
  { tag: 'phone portrait', width: 390, height: 664 },
  { tag: 'phone landscape', width: 750, height: 342 },
] as const;
const MIN_TEXT_PX = 12;

/** Visible text in `root` smaller than the floor, and card or plate text that is cut off. */
function audit(page: Page, root: string): Promise<{ small: string[]; clipped: string[] }> {
  return page.evaluate(
    ([sel, min]) => {
      const small: string[] = [];
      const clipped: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
        const text = el.textContent?.trim();
        if (el.childElementCount || !text || !el.getClientRects().length) continue;
        if (el.closest('[aria-hidden="true"] svg, svg')) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (el.getBoundingClientRect().width > 1 && size < Number(min))
          small.push(`${el.className}: ${size}px`);
        if (el.matches('.card-text') && el.scrollHeight > el.clientHeight + 1)
          clipped.push(`${text} (${el.scrollHeight} > ${el.clientHeight})`);
      }
      return { small, clipped };
    },
    [root, MIN_TEXT_PX] as const,
  );
}

const RANGE = { melee: 'Melee', ranged: 'Ranged', none: 'Skill' } as const;
const TARGET = { enemy: 'Enemy', ally: 'Ally', self: 'Self', none: 'No target' } as const;
const heroes = HEROES as unknown as Record<string, { name: string }>;
const ALL_CARDS = Object.values(buildCards().cards).map((c) => ({
  id: c.id,
  name: c.name,
  owner: heroes[c.owner]!.name,
  type: `${RANGE[c.range]} \u00B7 ${TARGET[c.target]}${c.exhaust ? ' \u00B7 Exhaust' : ''}`,
  rarity: c.rarity ? ` \u00B7 ${c.rarity}` : '',
  text: c.text ?? '',
  flag: ['recoil', 'heat']
    .filter((k) => c.ops.some((o) => o.op === k))
    .map((k) => k.charAt(0).toUpperCase() + k.slice(1))
    .join(' + '),
}));

/** Every card and upgrade, one after another in the first card of `sel`: whose text is cut off? */
function misfits(page: Page, sel: string): Promise<string[]> {
  return page.evaluate(
    ([sel, cards]) => {
      const card = document.querySelector<HTMLElement>(sel)!;
      const tile = card.classList.contains('card-tile');
      const part = (name: string): HTMLElement => card.querySelector<HTMLElement>(name)!;
      card.querySelectorAll('.card-flags, .card-reason, .grief-stamp').forEach((e) => e.remove());
      const out: string[] = [];
      for (const c of cards) {
        part('.card-name').textContent = c.name;
        part('.card-owner').lastChild!.textContent = c.owner;
        part('.card-type').textContent = c.type + (tile ? c.rarity : '');
        const text = part('.card-text');
        text.textContent = c.text;
        card.querySelector('.card-flags')?.remove();
        if (c.flag && !tile)
          text.insertAdjacentHTML(
            'afterend',
            `<span class="card-flags"><span class="card-flag warn">\u26A0 ${c.flag}</span></span>`,
          );
        if (text.scrollHeight > text.clientHeight + 1)
          out.push(`${c.id} (${text.scrollHeight} > ${text.clientHeight})`);
      }
      return out;
    },
    [sel, ALL_CARDS] as const,
  );
}

async function openFight(page: Page): Promise<void> {
  await page.goto('./');
  await page.locator('.seed-input').fill('live-mvp-1');
  await page.locator('.new-button').click();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await page.locator('.combat .card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, height] of [
  [1366, 768],
  [1280, 720],
  [1024, 768],
  [844, 390],
  [750, 342],
  [667, 375],
  [390, 844],
  [360, 640],
] as const) {
  test(`every card and upgrade fits a hand card at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await openFight(page);
    expect(ALL_CARDS.length).toBeGreaterThanOrEqual(62);
    expect(await misfits(page, '.hand .card')).toEqual([]);
    await page.close();
  });
}

test('six cards in short landscape: the last one is not under End Turn', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  await openFight(page);
  const clear = await page.evaluate(() => {
    const hand = document.querySelector<HTMLElement>('.hand')!;
    while (hand.children.length < 6) hand.append(hand.children[0]!.cloneNode(true));
    const last = hand.children[5]!;
    const r = last.getBoundingClientRect();
    return last.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  });
  expect(clear).toBe(true);
  await page.close();
});

for (const vp of VIEWPORTS) {
  test.describe(vp.tag, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.tag !== 'desktop',
    });

    test('title: every control is on the first screen', async ({ page }) => {
      await page.goto('./');
      for (const sel of ['.new-button', '.daily-button', '.seed-input', '.sound-toggle']) {
        await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
      }
    });

    test('fight and reward: text is at least 12px and no card text is cut off', async ({
      page,
    }) => {
      await page.goto('./');
      await page.locator('.seed-input').fill('live-mvp-1');
      await page.locator('.new-button').click();
      await page.locator('.map-node.reachable[data-type="fight"]').first().click();
      await page.locator('.combat').waitFor();
      expect(await audit(page, '.combat')).toEqual({ small: [], clipped: [] });

      for (let step = 0; step < 300; step++) {
        if (await page.getByTestId('result').isVisible()) break;
        const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
        if (!(await card.count())) {
          await page.getByRole('button', { name: /End Turn/ }).click();
          continue;
        }
        await card.click();
        if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true')
          await page.locator('.unit.targetable').first().click();
      }
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.locator('.picker .card-tile').first().waitFor();
      expect(await audit(page, '.node-screen')).toEqual({ small: [], clipped: [] });
      expect(await misfits(page, '.picker .card-tile')).toEqual([]);
      const deck = await page.locator('.deck-button').boundingBox();
      expect(deck!.height).toBeGreaterThanOrEqual(44);
    });
  });
}
