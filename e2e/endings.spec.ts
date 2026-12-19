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

/** Turn, selection and legal targets, recorded when a repeat action stops making progress. */
async function stuckTrace(page: Page): Promise<Record<string, unknown>> {
  return {
    turn: await page.locator('.combat').getAttribute('data-turn'),
    phase: await page.locator('.combat').getAttribute('data-phase'),
    targeting: await page.locator('.combat').getAttribute('data-targeting'),
    selectedIid: await page
      .locator('.card.selected')
      .first()
      .getAttribute('data-iid')
      .catch(() => null),
    playable: await playable(page),
    legalTargets: await page
      .locator('.unit.targetable')
      .evaluateAll((els: HTMLElement[]) => els.map((e) => e.dataset.def ?? '')),
  };
}

interface BossFacts {
  uid: string;
  def: string;
  name: string;
  art: string | null;
  placeholder: boolean;
}

/** What the boss unit shows right now, read from the DOM by its stable UID. */
async function bossFacts(page: Page, uid?: string): Promise<BossFacts> {
  const unit = uid
    ? page.locator(`.unit.enemy[data-uid="${uid}"]`)
    : page.locator('.unit.enemy[data-def="vaultWarden"]');
  return unit.first().evaluate((el: HTMLElement) => {
    const svg = el.querySelector('.puppet svg');
    return {
      uid: el.dataset.uid ?? '',
      def: el.dataset.def ?? '',
      name: el.querySelector('.unit-name')?.textContent?.replace(/^R\d+/, '') ?? '',
      art: svg?.getAttribute('aria-label') ?? null,
      placeholder: svg?.classList.contains('placeholder') ?? true,
    };
  });
}

/** Phone + desktop screenshots of the same moment, for the before/after record. */
async function shotBoth(page: Page, name: string): Promise<void> {
  for (const vp of [
    { tag: 'desktop', width: 1440, height: 900 },
    { tag: 'phone', width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.waitForTimeout(250);
    await page.screenshot({ path: `test-results/vr06-${name}-${vp.tag}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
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
  if (await result(page).isHidden()) {
    throw new Error(`boss play did not finish: ${JSON.stringify(await stuckTrace(page))}`);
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

/**
 * The nest erupts on the same UID: name and art change in place, the Brood are targetable by real
 * clicks, and the transition is recorded as a trace the PR evidence quotes.
 */
async function checkEruption(
  page: Page,
  before: BossFacts,
  trace: string[],
  shots: boolean,
): Promise<void> {
  await expect(page.getByTestId('phase-banner')).toBeVisible();
  await expect(page.getByTestId('phase-banner')).toContainText('Brood burst out');
  await expect(page.locator('.combat')).toHaveAttribute('data-phase-seen', 'true');
  // Same UID, new definition, new name, shipped (non-placeholder) nest art.
  await expect(page.locator(`.unit.enemy[data-uid="${before.uid}"]`)).toHaveAttribute(
    'data-def',
    'vaultNest',
  );
  await expect
    .poll(async () => (await bossFacts(page, before.uid)).art, { message: 'nest art loaded' })
    .toBe('The Nest Unbound');
  const after = await bossFacts(page, before.uid);
  expect(after.uid).toBe(before.uid);
  expect(after.name).toContain('The Nest Unbound');
  expect(after.placeholder, 'nest is shipped art, not the fallback').toBe(false);
  expect(await page.locator('.unit.enemy[data-def="vaultWarden"]').count()).toBe(0);
  // A late first-phase response must not repaint over the nest.
  await page.waitForTimeout(600);
  expect((await bossFacts(page, before.uid)).art).toBe('The Nest Unbound');
  // The two Brood are real, targetable units.
  const brood = page.locator('.unit.enemy[data-def="skitterling"]');
  expect(await brood.count()).toBeGreaterThanOrEqual(2);
  trace.push(`uid ${before.uid}: ${before.def}/${before.art} -> ${after.def}/${after.art}`);
  trace.push(`brood on stage: ${await brood.count()}`);
  if (shots) await shotBoth(page, 'after-nest');
  const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
  if (await attack.count()) {
    await attack.click();
    await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');
    expect(
      await page.locator('.unit.enemy[data-def="skitterling"].targetable').count(),
    ).toBeGreaterThan(0);
    expect(await page.locator(`.unit.enemy[data-uid="${before.uid}"].targetable`).count()).toBe(1);
    await page.keyboard.press('Escape');
  }
}

test('seeded victory: two-phase boss -> artifact reveal -> run summary', async ({ page }) => {
  test.setTimeout(240_000);
  const failures: string[] = [];
  page.on('response', (res) => {
    if (res.status() >= 400 && /\/art\//.test(res.url())) failures.push(res.url());
  });
  await beginShortRun(page, 'e2e-victory-7');
  await walkToBoss(page);
  // Before: plated Warden, shipped art, no fallback.
  await expect
    .poll(async () => (await bossFacts(page)).art, { message: 'warden art loaded' })
    .toBe('The Vault Warden');
  const before = await bossFacts(page);
  expect(before.placeholder).toBe(false);
  await shotBoth(page, 'before-warden');
  const trace: string[] = [];
  await playBoss(page, async () => {
    await checkEruption(page, before, trace, true);
    await page.screenshot({ path: 'test-results/boss-phase-change.png' });
  });
  expect(failures, 'failed art requests').toEqual([]);
  test.info().annotations.push({ type: 'transition', description: trace.join(' | ') });
  console.log(`seed e2e-victory-7 route=short transition: ${trace.join(' | ')}`);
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

test('delayed first Warden fetch cannot overwrite the nest art', async ({ page }) => {
  test.setTimeout(240_000);
  // Hold the Warden's only request until the shell has already broken.
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(/\/art\/vaultWarden\.svg$/, async (route) => {
    held++;
    await gate;
    await route.continue();
  });
  await beginShortRun(page, 'e2e-victory-7');
  await walkToBoss(page);
  const before = await bossFacts(page);
  expect(before.def).toBe('vaultWarden');
  const trace: string[] = [];
  await playBoss(page, async () => {
    await expect(page.getByTestId('phase-banner')).toBeVisible();
    await expect(page.locator(`.unit.enemy[data-uid="${before.uid}"]`)).toHaveAttribute(
      'data-def',
      'vaultNest',
    );
    await expect
      .poll(async () => (await bossFacts(page, before.uid)).art, { message: 'nest art loaded' })
      .toBe('The Nest Unbound');
    // Now let the stale Warden response through; it must be ignored.
    release();
    await page.waitForTimeout(800);
    const after = await bossFacts(page, before.uid);
    expect(after.art).toBe('The Nest Unbound');
    expect(after.def).toBe('vaultNest');
    expect(after.uid).toBe(before.uid);
    trace.push(`held ${held} warden fetch; released after nest; art stayed ${after.art}`);
  });
  expect(held).toBeGreaterThan(0);
  console.log(`delayed-fetch regression: ${trace.join(' | ')}`);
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
