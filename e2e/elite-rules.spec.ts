import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED } from './combat-helpers';

const SHOTS = 'test-results/vr-world';

async function enterBrute(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.evaluate(() => {
    const key = 'void-relic.save.v1';
    const save = JSON.parse(localStorage.getItem(key) ?? '') as {
      map: { floors: { id: string; type: string }[][] };
      [field: string]: unknown;
    };
    const tile = save.map.floors[0]![0]!;
    tile.type = 'elite';
    Object.assign(save, {
      at: tile.id,
      visited: [tile.id],
      node: { nodeId: tile.id, kind: 'elite', encounter: 'bruteAndKin', picks: [] },
      act: 1,
    });
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await page.locator('.continue-button').click();
  await expect(page.locator('.combat')).toBeVisible();
}

test('elite rule is telegraphed before Turn 1 play (desktop)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await enterBrute(page);
  const banner = page.getByTestId('elite-rule-banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Reactive Plating');
  const pill = page.getByTestId('elite-rule-pill').first();
  await expect(pill).toBeVisible();
  await expect(pill).toHaveAttribute('aria-label', /Reactive Plating/);
  await pill.click();
  await expect(page.locator('.detail-body')).toBeVisible();
  await expect(page.locator('.detail-body')).toContainText('Reactive Plating');
  await page.screenshot({ path: `${SHOTS}/stage-elite-desktop.png` });
});

test('elite rule is telegraphed before Turn 1 play (phone)', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await enterBrute(page);
  await expect(page.getByTestId('elite-rule-banner')).toBeVisible();
  await expect(page.getByTestId('elite-rule-banner')).toContainText('Reactive Plating');
  await expect(page.getByTestId('elite-rule-pill').first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/stage-elite-phone.png` });
});
