import { expect, test, type Page } from '@playwright/test';
import { DAILY_RECORD_KEY } from '../src/game/daily';
import { SAVE_KEY } from '../src/game/save';
import { loseWithMouse } from './combat-helpers';

const DAY = '2026-03-04';
const SEED = `daily-${DAY}`;
const SIZES = [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const;

async function savedRun(page: Page): Promise<Record<string, unknown>> {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '{}'), SAVE_KEY);
}

const RELICS = [
  'emberLantern',
  'crackedOptic',
  'dampenerCoil',
  'surgeonsSigil',
  'broodGlassShard',
  'luckyTooth',
];

async function loseFirstFight(page: Page): Promise<void> {
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await loseWithMouse(page);
  await page.getByRole('button', { name: 'Continue' }).click();
}

async function loseShortRun(page: Page): Promise<void> {
  await loseFirstFight(page);
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.getByTestId('run-summary')).toBeVisible();
}

test('Daily Voyage: title -> seeded run -> replayable record -> status on title', async ({
  page,
}) => {
  test.setTimeout(240_000);
  // Fixes `Date` only; timers and animations keep running.
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00Z`));
  await page.goto('/?route=short');
  const daily = page.locator('.daily-button');
  await expect(daily).toContainText(DAY);
  await expect(daily).toContainText('Unplayed');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(daily).toBeFocused();
  expect((await daily.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Enter');

  await expect(page.locator('.map-screen')).toBeVisible();
  const saved = await savedRun(page);
  expect(saved).toMatchObject({ seed: SEED, mode: 'daily', dailyDate: DAY, relics: [] });
  // The test fixture route must not change the rules of a Daily.
  expect((saved.map as { floors: unknown[] }).floors.length).toBeGreaterThan(2);
  // Give the run some relics so the record has them to show.
  await page.evaluate(
    ([key, relics]) => {
      const run = JSON.parse(localStorage.getItem(key as string)!);
      localStorage.setItem(key as string, JSON.stringify({ ...run, relics }));
    },
    [SAVE_KEY, RELICS] as const,
  );
  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  await loseShortRun(page);

  await expect(page.getByTestId('summary-seed')).toHaveText(SEED);
  await expect(page.getByTestId('summary-floors')).toHaveText('1');
  await expect(page.getByTestId('summary-mode')).toContainText(DAY);
  await expect(page.getByTestId('summary-relics').locator('li')).toHaveCount(6);
  await expect(page.getByTestId('summary-relics').locator('.relic-icon')).toHaveCount(6);
  await expect(page.getByTestId('summary-curve').locator('li')).toHaveCount(5);
  const tiles = page.getByTestId('summary-deck').locator('.card-tile');
  const ids = await tiles.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.card));
  expect(new Set(ids).size).toBe(ids.length);
  await expect(page.locator('.deck-count').first()).toHaveText(/^×\d+$/);

  const ledger = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? '{}'),
    DAILY_RECORD_KEY,
  );
  expect(ledger[DAY]).toMatchObject({ outcome: 'lost', act: 1, floors: 1, seed: SEED });

  for (const [tag, size] of SIZES) {
    await page.setViewportSize(size);
    await page.evaluate(() => window.scrollTo(0, 0));
    for (const name of ['New Run', 'Fresh Voyage', 'Daily Voyage']) {
      const action = page.getByRole('button', { name });
      await expect(action).toBeInViewport({ ratio: 1 });
      expect((await action.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    // No ×N badge may cover a card name.
    const covered = await tiles.evaluateAll(
      (els) =>
        els.filter((el) => {
          const badge = el.querySelector('.deck-count')?.getBoundingClientRect();
          const name = el.querySelector('.card-name')!.getBoundingClientRect();
          return (
            !!badge &&
            badge.left < name.right &&
            badge.right > name.left &&
            badge.top < name.bottom &&
            badge.bottom > name.top
          );
        }).length,
    );
    expect(covered, `badges over names, ${tag}`).toBe(0);
    await page.screenshot({ path: `test-results/vr-act2/vr-act2-summary-${tag}.png` });
    await page.screenshot({
      path: `test-results/vr-act2/vr-act2-summary-${tag}-full.png`,
      fullPage: true,
    });
  }

  // The ledger survives a reload and shows on the title.
  await page.reload();
  await expect(daily).toContainText('Fallen');
  for (const [tag, size] of SIZES) {
    await page.setViewportSize(size);
    await expect(daily).toBeVisible();
    await page.screenshot({ path: `test-results/vr-act2/vr-act2-title-daily-${tag}.png` });
  }
});

test('record actions: replay keeps the daily, Fresh and Daily Voyage start their runs', async ({
  page,
}) => {
  test.setTimeout(300_000);
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00Z`));
  await page.goto('/?route=short');
  await page.locator('.daily-button').click();
  await loseShortRun(page);

  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await savedRun(page)).toMatchObject({ seed: SEED, mode: 'daily', dailyDate: DAY });

  await loseShortRun(page);
  await page.getByRole('button', { name: 'Fresh Voyage' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  const fresh = await savedRun(page);
  expect(fresh.seed).not.toBe(SEED);
  expect(fresh.mode).toBeUndefined();

  await loseShortRun(page);
  await expect(page.getByTestId('summary-mode')).toHaveCount(0);
  await page.getByRole('button', { name: 'Daily Voyage' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await savedRun(page)).toMatchObject({ seed: SEED, mode: 'daily' });
});

test('a cleared day is shown as Cleared', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00Z`));
  await page.addInitScript(
    ([key, day, seed]) =>
      localStorage.setItem(
        key!,
        JSON.stringify({ [day!]: { outcome: 'won', act: 1, floors: 2, damageDealt: 9, seed } }),
      ),
    [DAILY_RECORD_KEY, DAY, SEED],
  );
  await page.goto('/');
  await expect(page.locator('.daily-button')).toContainText('Cleared');
});

test('the title follows the UTC day and launches the day it shows', async ({ page }) => {
  await page.clock.setFixedTime(new Date(`${DAY}T23:59:00Z`));
  await page.goto('/');
  const daily = page.locator('.daily-button');
  await expect(daily).toContainText(DAY);
  await page.clock.setFixedTime(new Date('2026-03-05T00:00:30Z'));
  await expect(daily).toContainText('2026-03-05');
  await daily.click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await savedRun(page)).toMatchObject({ seed: 'daily-2026-03-05', dailyDate: '2026-03-05' });
});

test('opening the record writes nothing; a typed seed is shown as text', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?route=short');
  const seed = '<img src=x onerror=alert(1)>';
  await page.locator('.seed-input').fill(seed);
  await page.locator('.new-button').click();
  await loseFirstFight(page);
  await expect(page.locator('.end-seed b')).toHaveText(seed);
  await expect(page.locator('.end-card img:not(.scene-img), .end-seed img')).toHaveCount(0);
  // Stand-ins for what another tab wrote after this run ended.
  await page.evaluate(
    (keys) => keys.forEach((k) => localStorage.setItem(k, 'newer')),
    [SAVE_KEY, DAILY_RECORD_KEY],
  );
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.getByTestId('summary-seed')).toHaveText(seed);
  expect(
    await page.evaluate(
      (keys) => keys.map((k) => localStorage.getItem(k)),
      [SAVE_KEY, DAILY_RECORD_KEY],
    ),
  ).toEqual(['newer', 'newer']);
});

test('a Daily plays through to the record when storage is denied', async ({ page }) => {
  test.setTimeout(240_000);
  await page.addInitScript(() => {
    const deny = (): never => {
      throw new DOMException('denied', 'SecurityError');
    };
    Object.assign(Storage.prototype, { getItem: deny, setItem: deny, removeItem: deny });
  });
  await page.goto('/');
  await page.locator('.daily-button').click();
  await loseShortRun(page);
});
