import { expect, type Page } from '@playwright/test';

/** Seed whose three floor-1 nodes are the three-enemy `swarmPack` fight. */
export const FIGHT_SEED = 'combat-map-2';
const MAX_STEPS = 250;

/** Enter the first fight from the title screen with real clicks — no debug URL. */
export async function openFirstFight(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
}

export const result = (page: Page) => page.getByTestId('result');
export const isOver = async (page: Page): Promise<boolean> => !(await result(page).isHidden());

/** First playable card, enemy-target cards first (so the bot actually wins). */
async function pickCard(page: Page) {
  const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
  if (await attack.count()) return attack;
  const any = page.locator('.card[data-playable="true"]').first();
  return (await any.count()) ? any : null;
}

/** Play the whole fight with the mouse only. Returns the number of turns taken. */
export async function winWithMouse(
  page: Page,
  onMidFight?: () => Promise<void>,
  onPhase?: () => Promise<void>,
): Promise<number> {
  let midDone = false;
  let phaseDone = false;
  for (let step = 0; step < MAX_STEPS && !(await isOver(page)); step++) {
    if (
      !phaseDone &&
      (await page
        .getByTestId('phase-banner')
        .isVisible()
        .catch(() => false))
    ) {
      phaseDone = true;
      if (onPhase) await onPhase();
    }
    const card = await pickCard(page);
    if (!card) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    if (!midDone && onMidFight && (await page.locator('.combat[data-turn="2"]').count())) {
      midDone = true;
      await onMidFight();
    }
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = page.locator('.unit.targetable').first();
      if (await target.count()) {
        await target.click();
      } else {
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /End Turn/ }).click();
      }
    } else {
      await card.click(); // self / no-target cards: second click plays
    }
  }
  await expect(result(page)).toBeVisible();
  return Number(await page.locator('.combat').getAttribute('data-turn'));
}

/** End turns until the party falls. Returns the number of turns survived. */
export async function loseWithMouse(page: Page): Promise<number> {
  for (let step = 0; step < MAX_STEPS && !(await isOver(page)); step++) {
    await page.getByRole('button', { name: /End Turn/ }).click();
  }
  await expect(result(page)).toBeVisible();
  expect(result(page)).toHaveAttribute('data-outcome', 'lost');
  return Number(await page.locator('.combat').getAttribute('data-turn'));
}

/** Play the whole fight with the keyboard only (digits, arrows, Enter, E). */
export async function winWithKeyboard(page: Page): Promise<number> {
  for (let step = 0; step < MAX_STEPS && !(await isOver(page)); step++) {
    const card = await pickCard(page);
    if (!card) {
      await page.keyboard.press('e');
      continue;
    }
    const index = Number(await card.getAttribute('data-index'));
    await page.keyboard.press(String((index + 1) % 10));
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      await expect(page.locator('.unit.targeted')).toHaveCount(1);
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
  }
  await expect(result(page)).toBeVisible();
  return Number(await page.locator('.combat').getAttribute('data-turn'));
}
