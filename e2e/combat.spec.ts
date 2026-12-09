import { expect, test } from '@playwright/test';
import { openFirstFight, result, winWithKeyboard, winWithMouse } from './combat-helpers';

test.describe('combat screen', () => {
  test('mouse only: win a seeded fight (click card, click target, End Turn)', async ({ page }) => {
    test.setTimeout(90_000);
    await openFirstFight(page);
    const combat = page.locator('.combat');
    await expect(combat).toHaveAttribute('data-phase', 'player');
    await expect(page.locator('.card')).toHaveCount(5);
    await expect(page.locator('.unit.enemy')).toHaveCount(3);
    await expect(page.locator('.unit.hero')).toHaveCount(3);
    await expect(page.locator('.unit.enemy .intent .num').first()).toBeVisible();
    await expect(page.locator('.energy-now')).toHaveText('3');
    await expect(page.locator('.dread-num')).toHaveText('0/100');
    await page.waitForTimeout(400); // let the puppets settle for the screenshot
    await page.screenshot({ path: 'test-results/combat-mouse-start.png' });

    await winWithMouse(page, async () => {
      await page.waitForTimeout(250);
      await page.screenshot({ path: 'test-results/combat-mouse-mid.png' });
    });
    await expect(result(page)).toContainText('Victory');
    await page.screenshot({ path: 'test-results/combat-mouse-victory.png' });
  });

  test('keyboard only: win the same fight (1-9, Tab/arrows, Enter, E)', async ({ page }) => {
    test.setTimeout(90_000);
    await openFirstFight(page);
    await expect(page.locator('.card')).toHaveCount(5);
    // Select the first card by number and move the target cursor with the arrows.
    const enemyCard = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
    const idx = Number(await enemyCard.getAttribute('data-index'));
    await page.keyboard.press(String(idx + 1));
    await expect(page.locator('.card.selected')).toHaveCount(1);
    await expect(page.locator('.unit.targetable')).toHaveCount(3);
    const first = await page.locator('.unit.targeted').getAttribute('data-uid');
    await page.keyboard.press('ArrowRight');
    expect(await page.locator('.unit.targeted').getAttribute('data-uid')).not.toBe(first);
    await page.waitForTimeout(300);
    await page.screenshot({ path: 'test-results/combat-keyboard-targeting.png' });
    await page.keyboard.press('Escape');
    await expect(page.locator('.card.selected')).toHaveCount(0);

    await winWithKeyboard(page);
    await expect(result(page)).toContainText('Victory');
    await page.screenshot({ path: 'test-results/combat-keyboard-victory.png' });
  });

  test('unplayable cards say why on hover', async ({ page }) => {
    await openFirstFight(page);
    // Burn all energy with real clicks.
    for (let i = 0; i < 6; i++) {
      const card = page.locator('.card[data-playable="true"]').first();
      if (!(await card.count())) break;
      await card.click();
      if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
        await page.locator('.unit.targetable').first().click();
      } else {
        await card.click();
      }
    }
    const blocked = page.locator('.card[data-playable="false"]').first();
    await blocked.hover();
    await expect(blocked.locator('.card-reason')).toBeVisible();
    await expect(blocked.locator('.card-reason')).toContainText(/energy|downed|stunned|rank/i);
    await page.screenshot({ path: 'test-results/combat-unplayable-reason.png' });
  });

  test('reduced motion: no shake or looping animation', async ({ page }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openFirstFight(page);
    const name = await page
      .locator('.unit.hero .puppet svg')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName);
    expect(name).toBe('none');
    await winWithMouse(page);
    await expect(page.locator('.stage.shake')).toHaveCount(0);
  });
});
