import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA as data } from '../src/data';
import { enterNode, newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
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
    await expect(page.locator('.status-line')).toContainText('Relic: Cinder Tally');
    await page.screenshot({ path: `test-results/vr-act2/vr-act2-relic-trigger-${vp.name}.png` });
    await expect(tally).not.toHaveClass(/relic-fired/);
  });
}

/** Open a saved fight holding `relics` and measure what is left for the battlefield. */
async function stageHeight(page: Page, relics: string[]): Promise<number> {
  await page.goto('/');
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [
    SAVE_KEY,
    savedJourney(relics),
  ] as const);
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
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
