import { expect, test, type Page } from '@playwright/test';
import { winWithMouse } from './combat-helpers';

const SEED = 'e2e-run-1';
const PRIORITY = ['event', 'shop', 'fight', 'shrine', 'elite'];

async function deckCount(page: Page): Promise<number> {
  const text = (await page.getByTestId('deck-count').textContent()) ?? '';
  return Number(/\((\d+)\)/.exec(text)?.[1]);
}

/** Click the best reachable node, preferring event, then shop, then fights. */
async function walkOnce(page: Page, want: string[]): Promise<string> {
  const lit = page.locator('.map-node.reachable');
  const types = await lit.evaluateAll((els) =>
    els.map((e) => (e as HTMLElement).dataset.type ?? ''),
  );
  const order = [...want, ...PRIORITY];
  const type = order.find((t) => types.includes(t)) ?? types[0];
  await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
  return type;
}

/** Drive whatever node screen is open to its end, with real clicks. */
async function playNode(page: Page, seen: Set<string>): Promise<void> {
  for (let guard = 0; guard < 60; guard++) {
    if (await page.locator('.map-screen').count()) return;
    if (await page.locator('.combat').count()) {
      await winWithMouse(page);
      await page.screenshot({ path: 'test-results/run-fight-won.png' });
      await page.getByRole('button', { name: 'Continue' }).click();
      seen.add('fight');
      continue;
    }
    const kind = await page.locator('[data-node]').first().getAttribute('data-node');
    if (kind === 'shop') {
      seen.add('shop');
      const before = await deckCount(page);
      const buy = page.locator('[data-shelf="card"]:not([disabled])').first();
      if (await buy.count()) {
        await page.screenshot({ path: 'test-results/run-shop.png' });
        await buy.click();
        await expect.poll(() => deckCount(page)).toBe(before + 1);
        seen.add('bought');
      }
      await page.getByRole('button', { name: 'Leave shop' }).click();
    } else if (kind === 'event') {
      seen.add('event');
      await page.screenshot({ path: 'test-results/run-event.png' });
      const choice = page.locator('.choice:not([disabled])').first();
      if (await choice.count()) await choice.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else if (kind === 'reward') {
      seen.add('reward');
      await page.screenshot({ path: 'test-results/run-reward.png' });
      const card = page.locator('.picker .card-tile').first();
      if (await card.count()) await card.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else if (kind === 'shrine') {
      await page.locator('.choice[data-option="rest"]').click();
    } else {
      // Result text with an outstanding picker or a Continue button.
      const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
      if (await pick.count()) await pick.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    }
  }
  throw new Error('node did not resolve');
}

test('new run: map -> event -> shop buy -> fight -> reward, then reload resumes the same run', async ({
  page,
}) => {
  test.setTimeout(150_000);
  await page.goto('/');
  await page.locator('.seed-input').fill(SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/run-map-start.png', fullPage: true });

  const seen = new Set<string>();
  for (let step = 0; step < 14; step++) {
    const want = [seen.has('event') ? '' : 'event', seen.has('shop') ? '' : 'shop'].filter(Boolean);
    await walkOnce(page, step === 0 ? ['fight'] : want);
    await playNode(page, seen);
    if (['event', 'shop', 'bought', 'fight', 'reward'].every((s) => seen.has(s))) break;
  }
  for (const s of ['event', 'shop', 'bought', 'fight', 'reward']) expect(seen).toContain(s);

  await expect(page.locator('.map-screen')).toBeVisible();
  await page.screenshot({ path: 'test-results/run-map-after.png', fullPage: true });
  const at = await page.locator('.map-screen').getAttribute('data-at');
  const floor = await page.getByTestId('floor').textContent();
  const deck = await deckCount(page);
  const scrap = await page.getByTestId('scrap').textContent();
  const lit = await page
    .locator('.map-node.reachable')
    .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id));

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Void Relic' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);
  expect(await page.getByTestId('floor').textContent()).toBe(floor);
  expect(await deckCount(page)).toBe(deck);
  expect(await page.getByTestId('scrap').textContent()).toBe(scrap);
  expect(
    await page
      .locator('.map-node.reachable')
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.id)),
  ).toEqual(lit);
  await page.screenshot({ path: 'test-results/run-map-resumed.png', fullPage: true });
});

test('reload in the middle of a shop visit keeps the shelves and purchases', async ({ page }) => {
  await page.goto('/');
  await page.locator('.seed-input').fill('e2e-shop-2');
  await page.getByRole('button', { name: 'New Run' }).click();
  const seen = new Set<string>();
  for (let step = 0; step < 14 && !seen.has('shop'); step++) {
    await walkOnce(page, step === 0 ? ['fight'] : ['shop']);
    if (await page.locator('[data-node="shop"]').count()) {
      seen.add('shop');
      break;
    }
    await playNode(page, seen);
  }
  expect(seen).toContain('shop');
  const shelves = await page.locator('[data-shelf="card"]').allTextContents();
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('[data-node="shop"]')).toBeVisible();
  expect(await page.locator('[data-shelf="card"]').allTextContents()).toEqual(shelves);
});

test('keyboard: arrow keys move between lit map nodes and Enter enters one', async ({ page }) => {
  await page.goto('/');
  await page.locator('.seed-input').fill('e2e-keys-3');
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
  const first = page.locator('.map-node.reachable').first();
  await expect(first).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.map-node.reachable').nth(1)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.combat')).toBeVisible();
});
