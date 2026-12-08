import { expect, test } from '@playwright/test';

test('title screen renders at the deployed subpath and starts a run with a real click', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'Void Relic' });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(page.locator('.title-screen')).toHaveCSS('filter', /grit-film/);
  await page.screenshot({ path: 'test-results/title-screen.png', fullPage: true });

  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-node.reachable')).toHaveCount(3);
});
