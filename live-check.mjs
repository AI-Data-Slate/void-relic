import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const LIVE = 'https://ai-data-slate.github.io/void-relic/';

async function main() {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(LIVE, { waitUntil: 'networkidle' });
  await page.getByRole('heading', { name: 'Void Relic' }).waitFor();
  console.log('title: ok');

  await page.locator('.seed-input').fill('live-mvp-1');
  await page.getByRole('button', { name: 'New Run' }).click();
  await page.locator('.map-screen').waitFor();
  console.log('map:', await page.locator('.map-screen').getAttribute('data-floors'), 'floors');

  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await page.locator('.combat').waitFor();
  mkdirSync('test-results', { recursive: true });
  await page.screenshot({ path: 'test-results/live-fight.png', fullPage: true });

  for (let step = 0; step < 300; step++) {
    if (await page.getByTestId('result').isVisible()) break;
    const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
    if (!(await card.count())) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = page.locator('.unit.targetable').first();
      if (await target.count()) await target.click();
    } else {
      await card.click();
    }
  }
  const outcome = await page.getByTestId('result').getAttribute('data-outcome');
  console.log('first fight outcome:', outcome);
  if (outcome !== 'won') throw new Error('First fight not won');
  await page.screenshot({ path: 'test-results/live-fight-won.png', fullPage: true });
  await page.getByRole('button', { name: 'Continue' }).click();
  if (await page.locator('[data-node="reward"]').count()) {
    const reward = page.locator('.picker .card-tile').first();
    if (await reward.count()) await reward.click();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await page.locator('.map-screen').waitFor();
  console.log('returned to map after win: ok');
  console.log('page errors:', errors.length ? errors.join(' | ') : 'none');
  await browser.close();
  if (errors.length) process.exitCode = 1;
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
