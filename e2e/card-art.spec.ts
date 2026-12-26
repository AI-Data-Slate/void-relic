import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA as data } from '../src/data';
import { enterNode, newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
import type { Journey } from '../src/game/types';

const SEED = 'live-mvp-1';
const ALL = Object.keys(data.content.cards);
const HAND = 5;

const VIEWPORTS = [
  { width: 1366, height: 768, touch: false },
  { width: 1920, height: 1080, touch: false },
  { width: 390, height: 664, touch: true },
  { width: 750, height: 342, touch: true },
];

/** A saved run at its first fight whose whole deck is `cards`, so they are the opening hand. */
function fightWith(cards: string[]): Journey {
  const j = newJourney(data, SEED);
  enterNode(data, j, j.map.floors[0].find((n) => n.type === 'fight')!.id);
  j.run.deck = cards.map((cardId, i) => ({
    iid: 900 + i,
    cardId,
    owner: data.content.cards[cardId].owner,
  }));
  return j;
}

/** A saved run on the reward screen, choosing between `cards`. */
function rewardWith(cards: string[]): Journey {
  const j = newJourney(data, SEED);
  const nodeId = j.map.floors[0][0].id;
  j.at = nodeId;
  j.visited = [nodeId];
  j.node = { nodeId, kind: 'reward', reward: { scrap: 10 }, picks: [{ kind: 'offer', cards }] };
  return j;
}

async function resume(page: Page, j: Journey): Promise<void> {
  await page.goto('/');
  await page.evaluate(([k, v]) => localStorage.setItem(k, v), [
    SAVE_KEY,
    JSON.stringify(j),
  ] as const);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.card').first()).toBeVisible();
}

interface Fit {
  id: string;
  /** Height of the drawn picture; 0 when it stands aside. */
  art: number;
  /** Pixels of rules text cut off, with the picture and with it taken away. */
  cut: number;
  cutBare: number;
}

/** Measure every card on screen as drawn, then again with the pictures removed. */
const fits = (page: Page): Promise<Fit[]> =>
  page.locator('.card').evaluateAll((cards) => {
    const cut = (c: Element): number => {
      const t = c.querySelector('.card-text')!;
      return t.scrollHeight - t.clientHeight;
    };
    const out = cards.map((c) => ({
      id: (c as HTMLElement).dataset.card!,
      art: c.querySelector('.card-art svg')?.getBoundingClientRect().height ?? 0,
      cut: cut(c),
      cutBare: 0,
    }));
    const art = document.querySelectorAll<HTMLElement>('.card-art');
    art.forEach((a) => (a.style.display = 'none'));
    cards.forEach((c, i) => (out[i].cutBare = cut(c)));
    art.forEach((a) => a.style.removeProperty('display'));
    return out;
  });

test('cards carry their own picture in a fight and in a reward', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const hand = ['pistonStrike', 'voltShot', 'markTarget', 'ward', 'siegeFist'];
  await resume(page, fightWith(hand));
  await expect(page.locator('.hand .card')).toHaveCount(HAND);
  for (const id of hand) {
    const art = page.locator(`.hand .card[data-card="${id}"] .card-art svg`);
    await expect(art).toBeVisible();
    expect((await art.boundingBox())!.height, id).toBeGreaterThanOrEqual(25);
  }
  await page.screenshot({ path: 'test-results/card-art/fight-desktop.png' });

  const offer = ['haymakerProtocol', 'plasmaDischarge', 'sensorSweep'];
  await resume(page, rewardWith(offer));
  for (const id of offer) {
    const art = page.locator(`.picker .card-tile[data-card="${id}"] .card-art svg`);
    await expect(art).toBeVisible();
    expect((await art.boundingBox())!.height, id).toBeGreaterThanOrEqual(25);
  }
  await page.screenshot({ path: 'test-results/card-art/reward-desktop.png' });
});

for (const { width, height, touch } of VIEWPORTS) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test('pictures never cut the rules text of any card', async ({ page }) => {
      test.slow();
      const seen: Fit[] = [];
      for (let i = 0; i < ALL.length; i += HAND) {
        const hand = ALL.slice(i, i + HAND);
        await resume(page, fightWith(hand));
        await expect(page.locator('.hand .card')).toHaveCount(hand.length);
        seen.push(...(await fits(page)));
      }
      expect(seen.map((f) => f.id).sort()).toEqual([...ALL].sort());

      await resume(page, rewardWith(ALL));
      const tiles = await fits(page);
      expect(tiles).toHaveLength(ALL.length);

      for (const f of [...seen, ...tiles]) {
        expect(f.cut, `${f.id}: text cut by its picture`).toBeLessThanOrEqual(f.cutBare);
        // Short landscape gives the whole card to the words.
        if (height <= 520) expect(f.art, f.id).toBe(0);
      }
    });
  });
}
