import { expect, test, type Page } from '@playwright/test';
import { loseWithMouse, result, winWithMouse } from './combat-helpers';

const ROUTE = '/?route=short';
const SUPPORT = [
  'riteOfMending',
  'injector',
  'ward',
  'plateUp',
  'coolantFlush',
  'medikit',
  'cauterise',
];

async function playable(page: Page): Promise<{ cardId: string; target: string }[]> {
  return page.locator('.card[data-playable="true"]').evaluateAll((els: HTMLElement[]) =>
    els.map((e) => ({
      cardId: (e as HTMLElement).dataset.card ?? '',
      target: (e as HTMLElement).dataset.target ?? '',
    })),
  );
}

async function heroHurt(page: Page): Promise<boolean> {
  const bars = await page.locator('.unit.hero:not(.downed) .bar-text').allTextContents();
  return bars.some((text: string) => {
    const m = /(\d+)\/(\d+)/.exec(text);
    return m ? Number(m[1]) / Number(m[2]) < 0.62 : false;
  });
}

/** Real-pointer boss play: patch when hurt, clear the small Brood, then focus the Warden. */
async function playBoss(page: Page, onPhase: () => Promise<void>): Promise<void> {
  let phaseShot = false;
  for (let step = 0; step < 420; step++) {
    if (!(await result(page).isHidden())) break;
    if (
      !phaseShot &&
      (await page
        .getByTestId('phase-banner')
        .isVisible()
        .catch(() => false))
    ) {
      phaseShot = true;
      await onPhase();
    }
    const cards = await playable(page);
    if (!cards.length) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    const hurt = await heroHurt(page);
    const support = hurt
      ? cards.find((c) => SUPPORT.some((id) => c.cardId.startsWith(id)))
      : undefined;
    const attack = cards.find((c) => c.target === 'enemy');
    const want = support ?? attack;
    if (!want) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    const chosen = page.locator(`.card[data-playable="true"][data-card="${want.cardId}"]`).first();
    if (!(await chosen.count())) continue;
    await chosen.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const targets = page.locator(
        want.target === 'ally' ? '.unit.hero.targetable' : '.unit.enemy.targetable',
      );
      if (!(await targets.count())) {
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /End Turn/ }).click();
        continue;
      }
      const bars = await targets.evaluateAll((els: HTMLElement[]) =>
        els.map((el) => ({
          uid: (el as HTMLElement).dataset.uid ?? '',
          max: Number(
            /(\d+)\s*$/.exec(
              (el as HTMLElement).querySelector('.bar-text')?.textContent ?? '',
            )?.[1] ?? 999,
          ),
        })),
      );
      bars.sort((a, b) => (want.target === 'ally' ? a.max - b.max : b.max - a.max));
      await page.locator(`.unit[data-uid="${bars[0].uid}"]`).first().click();
    } else {
      await chosen.click();
    }
  }
  expect(phaseShot).toBe(true);
  await expect(result(page)).toBeVisible();
  await expect(result(page)).toHaveAttribute('data-outcome', 'won');
}

async function beginShortRun(page: Page, seed: string): Promise<void> {
  await page.goto(ROUTE);
  await page.locator('.seed-input').fill(seed);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-screen')).toHaveAttribute('data-floors', '2');
}

async function walkToBoss(page: Page): Promise<void> {
  // Floor 1 is a fight; win it with real clicks, take a card reward, then step onto the vault.
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winWithMouse(page);
  await page.screenshot({ path: 'test-results/endings-floor1-won.png' });
  await page.getByRole('button', { name: 'Continue' }).click();
  if (await page.locator('[data-node="reward"]').count()) {
    const card = page.locator('.picker .card-tile').first();
    if (await card.count()) await card.click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="boss"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.enc-name')).toHaveText('The Vault Warden');
}

async function finishRun(page: Page): Promise<void> {
  await page.screenshot({ path: 'test-results/endings-boss-result.png' });
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('ending')).toBeVisible();
}

test('seeded victory: two-phase boss -> artifact reveal -> run summary', async ({ page }) => {
  test.setTimeout(240_000);
  await beginShortRun(page, 'e2e-victory-7');
  await walkToBoss(page);
  await playBoss(page, async () => {
    await expect(page.getByTestId('phase-banner')).toBeVisible();
    await expect(page.getByTestId('phase-banner')).toContainText('Brood burst out');
    await expect(page.locator('.combat')).toHaveAttribute('data-phase-seen', 'true');
    await page.screenshot({ path: 'test-results/boss-phase-change.png' });
  });
  await expect(page.getByTestId('result')).toHaveAttribute('data-outcome', 'won');
  await finishRun(page);
  await expect(page.getByTestId('ending')).toHaveAttribute('data-outcome', 'won');
  await page.screenshot({ path: 'test-results/artifact-victory.png' });
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.getByTestId('run-summary')).toBeVisible();
  await expect(page.getByTestId('summary-floors')).toHaveText('2');
  await expect(page.getByTestId('summary-fights')).not.toHaveText('0');
  await expect(page.getByTestId('summary-dealt')).not.toHaveText('0');
  await expect(page.getByTestId('summary-seed')).toHaveText('e2e-victory-7');
  await expect(page.getByTestId('summary-deck')).not.toBeEmpty();
  await page.screenshot({ path: 'test-results/victory-summary.png', fullPage: true });
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
});

test('seeded defeat: party wipe -> Dread epitaph -> run summary', async ({ page }) => {
  test.setTimeout(180_000);
  await beginShortRun(page, 'e2e-defeat-7');
  // Go straight to the vault; passing every turn is a real-input wipe.
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await loseWithMouse(page);
  await finishRun(page);
  await expect(page.getByTestId('ending')).toHaveAttribute('data-outcome', 'lost');
  await expect(page.locator('.end-flavour')).not.toBeEmpty();
  await page.screenshot({ path: 'test-results/death-screen.png' });
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.getByTestId('run-summary')).toBeVisible();
  await expect(page.getByTestId('run-summary')).toHaveAttribute('data-outcome', 'lost');
  await expect(page.getByTestId('summary-fights')).toHaveText('1');
  await expect(page.getByTestId('summary-taken')).not.toHaveText('0');
  await page.screenshot({ path: 'test-results/defeat-summary.png', fullPage: true });
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
});
