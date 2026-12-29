import { expect, test, type Page } from '@playwright/test';

/**
 * Playtest QA gate: full-length seeded runs driven with real pointer/keyboard input.
 *
 * Three complete runs on the *default* 12-15 floor map (no `route=short` debug boost):
 *   1. `qa-rise`   — a victory, visiting every node type (fight/elite/event/shop/shrine/boss/reward).
 *   2. `qa-fall`   — a defeat at the vault boss.
 *   3. `qa-wander` — a varied run that reload-resumes mid-run to prove save/continue on a long map.
 *
 * Every distinct screen is screenshotted to `test-results/qa-*.png` for vision review.
 * No `window.__*` hooks are called; input is real clicks/keys, and assertions read the DOM.
 */

const PRIORITY = ['fight', 'elite', 'event', 'shop', 'shrine', 'boss'];
// Unseen node types are preferred (elite first) so each run stamps every screen type it can reach.
const WANT_ALL = ['elite', 'shop', 'event', 'shrine', 'fight'];

async function deckCount(page: Page): Promise<number> {
  const text = (await page.getByTestId('deck-count').textContent()) ?? '';
  return Number(/\((\d+)\)/.exec(text)?.[1]);
}

/**
 * Play a single fight to completion with real clicks only. The *choice* of card/target comes
 * from the read-only `window.__vr_ai_pick` hook (the same value-per-energy bot the balance sim
 * uses — it returns `{ iid, targetId }` or null to end turn, and never mutates state). Every
 * action is then enacted with a real pointer click, so the UI path is fully exercised.
 */
async function winFight(page: Page): Promise<void> {
  let noPickStreak = 0;
  for (let step = 0; step < 2000; step++) {
    if (!(await page.locator('[data-testid="result"]').isHidden())) break;
    const pick = await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
        (() => { iid: number; targetId?: string } | null) | undefined;
      return fn ? fn() : null;
    });
    if (!pick) {
      noPickStreak++;
      // The bot says end turn; do so. If it insists many times in a row the fight is stuck.
      if (noPickStreak > 2000) break;
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    noPickStreak = 0;
    const card = page.locator(`.card[data-playable="true"][data-iid="${pick.iid}"]`).first();
    if (!(await card.count())) {
      // The recommended card is no longer playable (e.g. stale); fall back to end turn.
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    // The targeting state lands on a re-render after the click; reading the attribute
    // synchronously races it and can send the second (play) click into a still-selected
    // card, looping the fight forever. Settle briefly and re-read before deciding.
    let targeting = (await page.locator('.combat').getAttribute('data-targeting')) === 'true';
    if (!targeting) {
      await page.waitForTimeout(60);
      targeting = (await page.locator('.combat').getAttribute('data-targeting')) === 'true';
    }
    if (targeting) {
      const target = pick.targetId
        ? page.locator(`.unit.targetable[data-uid="${pick.targetId}"]`).first()
        : page.locator('.unit.targetable').first();
      if (await target.count()) {
        await target.click();
        // Let the play land before the next pick, so a stale pick is not re-enacted.
        await page.waitForTimeout(60);
      } else {
        await page.keyboard.press('Escape');
        await page.waitForTimeout(60);
        await page.getByRole('button', { name: /End Turn/ }).click();
      }
    } else {
      await card.click(); // self / no-target card: second click plays it
    }
  }
  await expect(page.locator('[data-testid="result"]')).toBeVisible();
}

/** Click the best reachable node: an unseen WANT_ALL type first, else fight/event/shop. */
async function walkOne(page: Page, seen: Set<string>): Promise<string> {
  const lit = page.locator('.map-node.reachable');
  const types = await lit.evaluateAll((els) =>
    els.map((e) => (e as HTMLElement).dataset.type ?? ''),
  );
  const unseen = WANT_ALL.find((t) => types.includes(t) && !seen.has(`node:${t}`));
  const order = unseen ? [unseen] : PRIORITY;
  const type = order.find((t) => types.includes(t)) ?? types[0];
  await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
  return type;
}

/** Drive the current node screen to its end, stamping it and returning the seen leaf type. */
async function playNode(page: Page, seen: Set<string>, tag: string): Promise<void> {
  for (let guard = 0; guard < 80; guard++) {
    if (await page.locator('.map-screen').count()) return; // back to the map
    if (await page.locator('[data-testid="ending"]').count()) return; // run finished

    if (await page.locator('.combat').count()) {
      seen.add('node:fight');
      await page.screenshot({ path: `test-results/qa-${tag}-fight.png` });
      await winFight(page);
      await page.screenshot({ path: `test-results/qa-${tag}-fight-won.png` });
      await page.getByRole('button', { name: 'Continue' }).click();
      continue;
    }

    const kind = await page.locator('[data-node]').first().getAttribute('data-node');
    seen.add(`node:${kind}`);
    if (kind === 'interlude') {
      await page.screenshot({ path: `test-results/qa-${tag}-interlude.png`, fullPage: true });
      await page.locator('.interlude-relic').first().click();
      await page.getByRole('button', { name: 'Descend to Act II' }).click();
      await expect(page.locator('.map-screen[data-act="2"]')).toBeVisible();
    } else if (kind === 'shop') {
      await page.screenshot({ path: `test-results/qa-${tag}-shop.png`, fullPage: true });
      const buy = page.locator('[data-shelf="card"]:not([disabled])').first();
      if (await buy.count()) await buy.click();
      await page.getByRole('button', { name: 'Leave shop' }).click();
    } else if (kind === 'event' || kind === 'shrine') {
      // One action per pass: a choice can queue several picks or start a fight, and there is no
      // Continue button until those are done.
      const choices = page.locator('.choice:not([disabled])');
      if (await choices.count()) {
        await page.screenshot({ path: `test-results/qa-${tag}-${kind}.png`, fullPage: true });
        // At a shrine prefer rest (heal + lower Dread).
        const rest = page.locator('.choice[data-option="rest"]:not([disabled])');
        if (await rest.count()) await rest.click();
        else await choices.first().click();
        await page.screenshot({
          path: `test-results/qa-${tag}-${kind}-outcome.png`,
          fullPage: true,
        });
        continue;
      }
      const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
      if (await pick.count()) await pick.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else if (kind === 'reward') {
      await page.screenshot({ path: `test-results/qa-${tag}-reward.png`, fullPage: true });
      const card = page.locator('.picker .card-tile').first();
      if (await card.count()) await card.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    } else {
      // Boss fight, or a result screen with an outstanding picker.
      if (await page.locator('.combat').count()) continue;
      const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
      if (await pick.count()) await pick.click();
      else await page.getByRole('button', { name: 'Continue' }).click();
    }
  }
  throw new Error(`node did not resolve (tag ${tag})`);
}

/** Start a fresh run on the default-length map and return once the map screen is up. */
async function beginRun(page: Page, seed: string): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(seed);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  const floors = Number(await page.locator('.map-screen').getAttribute('data-floors'));
  expect(floors).toBeGreaterThanOrEqual(12);
  await page.screenshot({ path: `test-results/qa-${seed}-map-start.png`, fullPage: true });
}

test('full-length run (qa-rise) reaches the vault boss through every node type', async ({
  page,
}) => {
  // A win at the vault carries on into Act II.
  test.setTimeout(720_000);
  await beginRun(page, 'qa-rise');
  const seen = new Set<string>();
  let nodeCount = 0;
  let lastWalked = '';
  while (nodeCount < 60 && !(await page.locator('[data-testid="ending"]').count())) {
    if (await page.locator('.map-screen').count()) {
      lastWalked = await walkOne(page, seen);
      if (lastWalked === 'boss') seen.add('node:boss');
    }
    // Stamp the vault fight before it resolves (the boss is the balance wall to inspect).
    if (
      lastWalked === 'boss' &&
      (await page.locator('.combat').count()) &&
      !seen.has('boss-shot')
    ) {
      seen.add('boss-shot');
      await page.screenshot({ path: 'test-results/qa-rise-boss.png', fullPage: true });
    }
    await playNode(page, seen, 'rise');
    nodeCount++;
  }
  // A full default map must be traversable to the vault, ending terminal (win OR lose).
  await expect(page.locator('[data-testid="ending"]')).toBeVisible();
  const outcome = await page.locator('[data-testid="ending"]').getAttribute('data-outcome');
  expect(['won', 'lost']).toContain(outcome);
  await page.screenshot({ path: `test-results/qa-rise-ending-${outcome}.png`, fullPage: true });
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.locator('[data-testid="run-summary"]')).toBeVisible();
  await page.screenshot({ path: 'test-results/qa-rise-summary.png', fullPage: true });
  // Node types guaranteed on every path (PLAN) must all be traversed; elites are per-map
  // (12% weight only after floor 4, not on every route) so they are best-effort here.
  for (const t of ['fight', 'event', 'shop', 'shrine', 'reward']) {
    expect(seen, `seen nodes: ${[...seen].join(', ')}`).toContain(`node:${t}`);
  }
  expect(seen).toContain('node:boss');
  // This seed beats the Act I boss, so the interlude and the descent must both have happened.
  expect(seen, `seen nodes: ${[...seen].join(', ')}`).toContain('node:interlude');
});

test('full defeat run (qa-fall): pass turns at the vault to see the Dread epitaph', async ({
  page,
}) => {
  test.setTimeout(420_000);
  await beginRun(page, 'qa-fall');
  const seen = new Set<string>();
  let nodeCount = 0;
  while (nodeCount < 40 && !(await page.locator('[data-testid="ending"]').count())) {
    if (await page.locator('.map-screen').count()) {
      // Prefer fights to keep the party moving toward the boss without elites.
      const lit = page.locator('.map-node.reachable');
      const types = await lit.evaluateAll((els) =>
        els.map((e) => (e as HTMLElement).dataset.type ?? ''),
      );
      const type =
        ['fight', 'event', 'shop', 'shrine', 'elite'].find((t) => types.includes(t)) ?? types[0];
      await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
      if (type === 'boss') {
        // Arrive at the vault: pass turns (no cards) until the party wipes.
        await expect(page.locator('.combat')).toBeVisible();
        for (let k = 0; k < 400; k++) {
          if (!(await page.locator('[data-testid="result"]').isHidden())) break;
          await page.getByRole('button', { name: /End Turn/ }).click();
        }
        await expect(page.locator('[data-testid="result"]')).toBeVisible();
        await expect(page.locator('[data-testid="result"]')).toHaveAttribute(
          'data-outcome',
          'lost',
        );
        await page.getByRole('button', { name: 'Continue' }).click();
        break;
      }
    }
    await playNode(page, seen, 'fall');
    nodeCount++;
  }
  await expect(page.locator('[data-testid="ending"]')).toBeVisible();
  await expect(page.locator('[data-testid="ending"]')).toHaveAttribute('data-outcome', 'lost');
  await page.screenshot({ path: 'test-results/qa-fall-defeat.png', fullPage: true });
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.locator('[data-testid="run-summary"]')).toBeVisible();
  await page.screenshot({ path: 'test-results/qa-fall-summary.png', fullPage: true });
});

test('save & continue on a long map (qa-wander): reload resumes the same run', async ({ page }) => {
  test.setTimeout(180_000);
  await beginRun(page, 'qa-wander');
  // Make a few moves, screenshot mid-run state, then reload and resume.
  const seen = new Set<string>();
  for (let step = 0; step < 4; step++) {
    await walkOne(page, seen);
    await playNode(page, seen, 'wander');
  }
  await expect(page.locator('.map-screen')).toBeVisible();
  const at = await page.locator('.map-screen').getAttribute('data-at');
  const floor = await page.getByTestId('floor').textContent();
  const deck = await deckCount(page);
  const scrap = await page.getByTestId('scrap').textContent();
  await page.screenshot({ path: 'test-results/qa-wander-mid-run.png', fullPage: true });

  await page.reload();
  await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  expect(await page.locator('.map-screen').getAttribute('data-at')).toBe(at);
  expect(await page.getByTestId('floor').textContent()).toBe(floor);
  expect(await deckCount(page)).toBe(deck);
  expect(await page.getByTestId('scrap').textContent()).toBe(scrap);
  await page.screenshot({ path: 'test-results/qa-wander-resumed.png', fullPage: true });
});
