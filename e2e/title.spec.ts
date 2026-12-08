import { expect, test } from '@playwright/test';

test('title screen renders at the deployed subpath and reacts to a real click', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'Void Relic' });
  await expect(heading).toBeVisible();

  const button = page.getByRole('button', { name: 'Begin Run' });
  await expect(button).toBeVisible();
  await button.click();
  await expect(page.getByRole('status')).toHaveText('The airlock stays sealed for now.');

  await expect(page.locator('.title-screen')).toHaveCSS('filter', /grit-film/);
  await page.screenshot({ path: 'test-results/title-screen.png', fullPage: true });
});
