import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA as data } from '../src/data';
import { enterNode, newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
import { makeShop } from '../src/game/shop';
import { FIGHT_SEED } from './combat-helpers';

const RELICS = ['slagCapacitor', 'cinderTally', 'vultureClaw', 'emberLantern'];
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

/** A real journey parked at its first fight, holding the relics and only 1-cost cards. */
function savedJourney(relics = RELICS): string {
  const j = newJourney(data, FIGHT_SEED);
  enterNode(data, j, j.map.floors[0][0].id);
  j.relics = relics;
  j.run.deck = j.run.deck.filter((c) => data.content.cards[c.cardId].cost === 1);
  return JSON.stringify(j);
}

for (const vp of VIEWPORTS) {
  test(`relic strip shows every relic and pulses on a trigger (${vp.name})`, async ({ page }) => {
    await page.setViewportSize(vp);
    await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
      SAVE_KEY,
      savedJourney(),
    ] as const);
    await page.goto('/');
    await page.getByRole('button', { name: 'Continue' }).click();

    const chips = page.locator('.combat-relics .combat-relic');
    await expect(chips).toHaveCount(RELICS.length);
    for (const id of RELICS) {
      const chip = page.locator(`.combat-relics [data-relic-id="${id}"]`);
      await expect(chip).toBeInViewport({ ratio: 1 });
      await expect(chip.locator('svg.relic-icon')).toBeVisible();
    }

    // Cinder Tally lights on the third card of the turn.
    const tally = page.locator('[data-relic-id="cinderTally"]');
    for (let n = 0; n < 3; n++) {
      const card = page.locator('.card[data-playable="true"]').first();
      const iid = await card.getAttribute('data-iid');
      await card.click();
      if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
        await page.locator('.unit.targetable').first().click();
      } else {
        await page.locator(`.card[data-iid="${iid}"]`).click();
      }
    }
    await expect(tally).toHaveClass(/relic-fired/);
    await expect(page.locator('.unit .float', { hasText: 'Cinder Tally' })).toBeVisible();
    await expect(page.locator('.status-line')).toContainText('Relic: Cinder Tally');
    await page.screenshot({ path: `test-results/vr-act2/vr-act2-relic-trigger-${vp.name}.png` });
    await expect(tally).not.toHaveClass(/relic-fired/);
  });
}

async function resume(page: Page, save: string): Promise<void> {
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SAVE_KEY,
    save,
  ] as const);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
}

const rules = (id: string): string => {
  const r = data.relics.find((x) => x.id === id)!;
  return `${r.name}: ${r.text}`;
};

test('a tap or Enter reads a relic without playing the selected card', async ({ page }) => {
  await resume(page, savedJourney());
  const status = page.locator('.status-line');
  await page.locator('[data-relic-id="vultureClaw"] button').click();
  await expect(status).toHaveText(rules('vultureClaw'));

  const hand = page.locator('.hand .card');
  const before = await hand.count();
  await page.keyboard.press('1');
  const relic = page.locator('[data-relic-id="slagCapacitor"] button');
  await relic.focus();
  await page.keyboard.press('Enter');
  await expect(status).toHaveText(rules('slagCapacitor'));
  await expect(hand).toHaveCount(before);

  // Choosing a card afterwards hands Enter back to the card.
  await page.keyboard.press('1');
  await expect(relic).not.toBeFocused();
  await page.keyboard.press('Enter');
  await expect(hand).toHaveCount(before - 1);
});

test.describe('on a touchscreen', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test('a tap reads a relic', async ({ page }) => {
    await resume(page, savedJourney());
    const hand = page.locator('.hand .card');
    await expect(hand.first()).toBeVisible();
    const before = await hand.count();
    await page.locator('[data-relic-id="vultureClaw"] button').tap();
    await expect(page.locator('.status-line')).toHaveText(rules('vultureClaw'));
    await expect(hand).toHaveCount(before);
  });
});

test('a relic still lights under reduced motion, without the bounce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await resume(page, savedJourney(['cinderTally']));
  for (let n = 0; n < 3; n++) {
    await page.keyboard.press('1');
    await page.keyboard.press('Enter');
  }
  const tally = page.locator('[data-relic-id="cinderTally"]');
  await expect(tally).toHaveClass(/relic-fired/);
  await expect(tally).toHaveCSS('animation-name', 'none');
});

test('relic icons show in the run bar, the shop and a reward', async ({ page }) => {
  const j = newJourney(data, FIGHT_SEED);
  j.relics = ['emberLantern'];
  await resume(page, JSON.stringify(j));
  await expect(page.locator('.hud-relics svg.relic-icon')).toBeVisible();

  const nodeId = j.map.floors[0][0].id;
  j.at = nodeId;
  j.visited = [nodeId];
  j.scrap = 999;
  j.map.floors[0][0].type = 'shop';
  j.node = { nodeId, picks: [], kind: 'shop', shop: makeShop(data, j) };
  await resume(page, JSON.stringify(j));
  await expect(page.locator('.relic-item svg.relic-icon').first()).toBeVisible();

  j.map.floors[0][0].type = 'fight';
  j.node = { nodeId, picks: [], kind: 'reward', reward: { scrap: 10, relic: 'cinderTally' } };
  await resume(page, JSON.stringify(j));
  await expect(page.locator('.relic-found svg.relic-icon')).toBeVisible();
});

/** Open a saved fight holding `relics` and measure what is left for the battlefield. */
async function stageHeight(page: Page, relics: string[]): Promise<number> {
  await resume(page, savedJourney(relics));
  await expect(page.locator('.combat-relics .combat-relic')).toHaveCount(relics.length);
  return (await page.locator('.stage').boundingBox())!.height;
}

// Worst case: a full collection must not push the controls off a small screen.
for (const vp of [
  { width: 360, height: 740, spare: 2 },
  { width: 390, height: 844, spare: 30 }, // room for one extra header row
  { width: 844, height: 390, spare: 4 },
]) {
  test(`all 14 relics fit at ${vp.width}x${vp.height}`, async ({ page }) => {
    await page.setViewportSize(vp);
    const bare = await stageHeight(page, []);
    const full = await stageHeight(
      page,
      data.relics.map((r) => r.id),
    );
    expect(full).toBeGreaterThanOrEqual(bare - vp.spare);

    const chips = page.locator('.combat-relics .combat-relic');
    for (const chip of await chips.all()) await expect(chip).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.end-turn')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.hand .card').first()).toBeInViewport({ ratio: 0.9 });
    await page.screenshot({ path: `test-results/vr-act2/vr-act2-all-relics-${vp.width}.png` });
  });
}
