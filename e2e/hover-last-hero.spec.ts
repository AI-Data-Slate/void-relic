import { expect, test, type Page } from '@playwright/test';
import { GAME_DATA as data } from '../src/data';
import { enterNode, newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';

/**
 * Hounds in the Stacks with Bastion and Ferrum already felled: the player is left with the
 * hovering Nine. The screenshot is taken from a real browser on a saved journey whose two
 * grounded heroes start at 0 HP; the hounds' first action fells them, then the intent panel
 * warns that melee can reach Nine. No game state is mutated from the test — only a saved
 * journey is loaded through the game's normal Continue button.
 */
const OUT = 'test-results/hover-last-hero';
const WARN = 'this attack can reach Os Capitis Nine';

function savedHoundFight(): string {
  const j = newJourney(data, 'hover-last-hero-proof');
  // Act II early-fight table includes houndProwl; a saved fight node may name any fight there.
  j.act = 2;
  j.totalFloorsCleared = 1;
  enterNode(data, j, j.map.floors[0][0].id);
  j.node!.encounter = 'houndProwl';
  for (const h of j.run.heroes) if (h.id !== 'nine') h.hp = 0;
  return JSON.stringify(j);
}

async function openLastHeroFight(page: Page): Promise<void> {
  await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [
    SAVE_KEY,
    savedHoundFight(),
  ] as const);
  await page.goto('/');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.unit.enemy[data-def="reliquaryHound"]')).toHaveCount(2);
  // Both grounded heroes start at 0 HP; the hounds' first bite fells them (real play).
  await page.getByRole('button', { name: /End Turn/ }).click();
  await expect(page.locator('.hero[data-def="bastion"].downed')).toHaveCount(1);
  await expect(page.locator('.hero[data-def="ferrum"].downed')).toHaveCount(1);
  await expect(page.locator('.hero[data-def="nine"]')).toBeVisible();
  // A hound's next attack is a melee Pounce; advance to it if this turn is the self-buff.
  for (let i = 0; i < 3; i++) {
    const melee = page.locator(
      '.unit.enemy[data-def="reliquaryHound"]:has(.intent-name:text-is("Snapping Bite")), .unit.enemy[data-def="reliquaryHound"]:has(.intent-name:text-is("Pounce"))',
    );
    if (await melee.count()) {
      await melee.first().locator('.intent-btn').click();
      break;
    }
    await page.getByRole('button', { name: /End Turn/ }).click();
  }
  const panel = page.locator('.hud-detail');
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Melee: Os Capitis Nine hovers');
  await expect(panel).toContainText(WARN);
  await expect(page.locator('.hero[data-def="nine"].downed')).toHaveCount(0);
}

for (const vp of [
  { name: 'desktop-1440x900', width: 1440, height: 900, touch: false },
  { name: 'phone-390x844', width: 390, height: 844, touch: true },
]) {
  test(`intent preview warns melee reaches the last hovering hero (${vp.name})`, async ({
    browser,
  }) => {
    const ctx = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.touch,
      isMobile: vp.touch,
    });
    const page = await ctx.newPage();
    try {
      await openLastHeroFight(page);
      await expect(page.locator('.hud-detail')).toBeInViewport();
      await page.waitForTimeout(900); // enemy-turn shake and hit floats finish
      await page.screenshot({ path: `${OUT}/${vp.name}.png` });
    } finally {
      await ctx.close();
    }
  });
}
