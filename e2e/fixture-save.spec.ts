import { expect, test, type Page } from '@playwright/test';

/** A saved run keeps the rules it began under, whatever URL it is continued from. */

/** Enter the first fight and report whether the heroes carry the fixtures' Strength boost. */
async function boosted(page: Page): Promise<boolean> {
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat .heroes .unit').first()).toBeVisible();
  // The boost is +12; relics alone give a point or two.
  const badges = await page.locator('.heroes .s-strength').allTextContents();
  return badges.some((text) => Number(/\d+/.exec(text)?.[0]) >= 12);
}

async function startThenContinueAt(page: Page, from: string, to: string): Promise<void> {
  await page.goto(from);
  await page.locator('.seed-input').fill('combat-map-2');
  await page.locator('.new-button').click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.goto(to);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
}

for (const route of ['short', 'short-act2']) {
  test(`a ${route} fixture run keeps its boost when continued at /`, async ({ page }) => {
    await startThenContinueAt(page, `/?route=${route}`, '/');
    expect(await boosted(page)).toBe(true);
  });

  test(`a normal run gains no boost when continued at ?route=${route}`, async ({ page }) => {
    await startThenContinueAt(page, '/', `/?route=${route}`);
    expect(await boosted(page)).toBe(false);
  });
}

for (const route of ['short', 'short-act2', 'act2']) {
  test(`an unmarked ${route} save keeps its boost when continued`, async ({ page }) => {
    await page.goto(`/?route=${route}`);
    await page.locator('.seed-input').fill('combat-map-2');
    await page.locator('.new-button').click();
    await expect(page.locator('.map-screen')).toBeVisible();
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('void-relic.save.v1') ?? '{}');
      delete save.fixture;
      localStorage.setItem('void-relic.save.v1', JSON.stringify(save));
    });
    await page.goto(`/?route=${route}`);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.locator('.map-screen')).toBeVisible();
    expect(await boosted(page)).toBe(true);
  });
}

test('the act2 fixture and a normal save do not swap rules either', async ({ page }) => {
  await startThenContinueAt(page, '/', '/?route=act2');
  expect(await boosted(page)).toBe(false);

  await page.evaluate(() => localStorage.clear());
  await startThenContinueAt(page, '/?route=act2', '/');
  expect(await boosted(page)).toBe(true);
});
