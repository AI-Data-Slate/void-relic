import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { SAVE_KEY } from '../src/game/save';
import { backdropSvg } from '../src/ui/combat/backdrop';
import { result } from './combat-helpers';

/**
 * VR-ACT2 proof: the whole two-act voyage, an Act II event resumed after a reload, and every
 * shipped SVG under the deployed base path. Real pointer clicks only; `__vr_ai_pick` is the
 * read-only hook that *chooses* a card, never plays it. URLs are relative so the specs run under
 * both `/` and `/void-relic/`.
 */
const SHOTS = 'test-results/vr-act2';
/** Seed whose first Act II fight holds a Dread-raising enemy. */
const SEED = 'vr-act2-proof-1';
const DREAD_CHIP = /\+\d+ Dread/;
const CHORUS_BANNER = 'The seal shatters — The Unsealed Chorus wakes';

const ART = [
  'archivistChoir',
  'arcPylon',
  'bastion',
  'broodMother',
  'burrower',
  'carapaceBrute',
  'censorMote',
  'conduitWraith',
  'ferrum',
  'nine',
  'ossifiedKnight',
  'psalmWeaver',
  'purgeVent',
  'reliquaryHound',
  'sentryTurret',
  'skitterling',
  'spitter',
  'unsealedChorus',
  'vaultNest',
  'vaultWarden',
  'wardenDrone',
];

/** Console errors, page errors and HTTP failures seen from now on. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(`console ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

async function startRun(page: Page, route: string): Promise<void> {
  await page.goto(`./?route=${route}`);
  await page.locator('.seed-input').fill(SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
}

async function enter(page: Page, type: 'fight' | 'boss' | 'event'): Promise<void> {
  await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
  await expect(page.locator(type === 'event' ? '[data-node="event"]' : '.combat')).toBeVisible();
}

/** The repository's copy of a shipped puppet: what the deployed file and the DOM must match. */
function artSource(id: string): string {
  return readFileSync(`public/art/${id}.svg`, 'utf8');
}

const ART_SOURCES = Object.fromEntries(ART.map((id) => [id, artSource(id)]));

/**
 * Every unit on stage wears the puppet of its own definition. Both sides go through the same
 * HTML parser, so the comparison is of markup identity, not of "some SVG is there".
 */
async function expectShippedArt(page: Page): Promise<void> {
  await expect
    .poll(async () =>
      page.locator('.stage .unit:not(.dead)').evaluateAll((els, sources) => {
        const parse = (html: string) => {
          const box = document.createElement('div');
          box.innerHTML = html;
          return box.innerHTML;
        };
        return els
          .filter((el) => {
            const source = sources[(el as HTMLElement).dataset.def ?? ''];
            return !source || el.querySelector('.puppet')?.innerHTML !== parse(source);
          })
          .map((el) => (el as HTMLElement).dataset.def);
      }, ART_SOURCES),
    )
    .toEqual([]);
}

/** The backdrop on stage is the Reliquary Core's, not merely some backdrop. */
async function expectReliquaryBackdrop(page: Page): Promise<void> {
  const backdrop = page.locator('.combat .backdrop');
  await expect(backdrop.locator('svg')).toBeVisible();
  const matches = await backdrop.evaluate((el, source) => {
    const box = document.createElement('div');
    box.innerHTML = source;
    return el.innerHTML === box.innerHTML;
  }, backdropSvg(2));
  expect(matches, 'Act II backdrop').toBe(true);
}

/** Play the open fight to the result card. `beforeStep` sees the board before each action. */
async function winFight(page: Page, beforeStep?: () => Promise<void>): Promise<void> {
  const endTurn = page.getByRole('button', { name: /End Turn/ });
  for (let step = 0; step < 600; step++) {
    if (!(await result(page).isHidden())) break;
    if (beforeStep) await beforeStep();
    const pick = await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
        (() => { iid: number; targetId?: string } | null) | undefined;
      return fn ? fn() : null;
    });
    if (!pick) {
      await endTurn.click();
      continue;
    }
    const card = page.locator(`.card[data-playable="true"][data-iid="${pick.iid}"]`);
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = pick.targetId
        ? page.locator(`.unit.targetable[data-uid="${pick.targetId}"]`)
        : page.locator('.unit.targetable').first();
      await target.click();
    } else {
      await card.click(); // self / no-target card: the second click plays it
    }
  }
  await expect(result(page)).toHaveAttribute('data-outcome', 'won');
}

/** Leave a won fight, taking the first card of any reward, until `until` is on screen. */
async function leaveFight(page: Page, until: string): Promise<void> {
  await page.getByRole('button', { name: 'Continue' }).click();
  const reward = page.locator('[data-node="reward"]');
  const next = page.locator(until);
  await expect(reward.or(next)).toBeVisible();
  for (let step = 0; step < 6 && (await reward.isVisible()); step++) {
    const card = page.locator('.picker .card-tile').first();
    if (await card.isVisible()) await card.click();
    else await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(next).toBeVisible();
}

for (const vp of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'phone', width: 390, height: 844 },
]) {
  test(`both acts from title to true victory, ${vp.tag}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const errors = watchErrors(page);
    const shot = (name: string, fullPage = false) =>
      page.screenshot({ path: `${SHOTS}/vr-act2-${name}-${vp.tag}.png`, fullPage });

    await startRun(page, 'short-act2');
    await enter(page, 'fight');
    await winFight(page);
    await leaveFight(page, '.map-screen');
    await enter(page, 'boss');
    await expect(page.locator('.enc-name')).toHaveText('The Vault Warden');
    await winFight(page);
    await leaveFight(page, '[data-node="interlude"]');

    await shot('interlude', true);
    await page.locator('.interlude-relic').first().click();
    await page.getByRole('button', { name: 'Descend to Act II' }).click();

    await expect(page.locator('.map-screen')).toHaveAttribute('data-act', '2');
    await expect(page.getByTestId('map-act')).toHaveText('Act II · The Reliquary Core');
    await expect(page.getByRole('button', { name: 'Floor 2: The Archivist Choir' })).toBeAttached();
    if (vp.tag === 'desktop') await shot('map');

    await enter(page, 'fight');
    await expect(page.locator('.combat')).toHaveAttribute('data-act', '2');
    await expectReliquaryBackdrop(page);
    await expectShippedArt(page);
    // Pass turns until an enemy telegraphs Dread; the boosted fixture party can afford it.
    const dread = page.locator('.unit.enemy .chip', { hasText: DREAD_CHIP });
    for (let turn = 0; turn < 6 && !(await dread.count()); turn++) {
      await page.getByRole('button', { name: /End Turn/ }).click();
    }
    await expect(dread.first()).toBeVisible();
    await page.waitForTimeout(1800); // let the enemy-turn floats clear
    await shot('combat-core');
    await winFight(page);
    await leaveFight(page, '.map-screen');

    await enter(page, 'boss');
    const boss = page.locator('.unit.enemy[data-def="archivistChoir"]');
    await expect(boss).toBeVisible();
    await expectReliquaryBackdrop(page);
    await expectShippedArt(page);
    const uid = await boss.getAttribute('data-uid');
    let transformed = false;
    await winFight(page, async () => {
      if (transformed) return;
      const banner = page.getByTestId('phase-banner');
      if (!(await banner.isVisible())) return;
      transformed = true;
      await expect(banner).toContainText(CHORUS_BANNER);
      await expect(page.locator(`.unit.enemy[data-uid="${uid}"]`)).toHaveAttribute(
        'data-def',
        'unsealedChorus',
      );
      await expect(boss).toHaveCount(0);
      await expect(page.locator('.unit.enemy[data-def="censorMote"]')).toHaveCount(2);
      await expectShippedArt(page);
      await page.waitForTimeout(500); // banner fade-in
      await expect(banner).toBeVisible();
      await shot('boss-phase2');
    });
    expect(transformed, 'the Choir changed phase').toBe(true);

    await page.getByRole('button', { name: 'Continue' }).click();
    await expect(page.getByTestId('ending')).toHaveAttribute('data-outcome', 'won');
    await expect(page.locator('.end-title')).toHaveText('The Core Is Silent');
    await page.getByRole('button', { name: 'Read the record' }).click();
    await expect(page.getByTestId('run-summary')).toHaveAttribute('data-outcome', 'won');
    await expect(page.getByTestId('summary-floors')).toHaveText('4');
    await expect(page.getByTestId('summary-act')).toHaveText('Act II · The Reliquary Core');
    for (const name of ['New Run', 'Fresh Voyage', 'Daily Voyage']) {
      await expect(page.getByRole('button', { name })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
}

test('an Act II event survives a reload and can be resolved', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await startRun(page, 'act2');
  await expect(page.locator('.map-screen')).toHaveAttribute('data-act', '2');
  await enter(page, 'fight');
  await winFight(page);
  await leaveFight(page, '.map-screen');
  await enter(page, 'event');
  const title = await page.locator('[data-node="event"]').innerText();

  await page.reload();
  await page.getByRole('button', { name: 'Continue' }).click();
  const event = page.locator('[data-node="event"]');
  await expect(event).toBeVisible();
  expect(await event.innerText()).toBe(title);
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) ?? '{}'),
    SAVE_KEY,
  );
  expect(saved).toMatchObject({ version: 2, act: 2, node: { kind: 'event' } });

  await page.locator('.choice:not([disabled])').first().click();
  await expect(page.locator('.outcome')).not.toBeEmpty();
  // A choice may queue card picks, or a fight, before the map comes back.
  const map = page.locator('.map-screen');
  for (let step = 0; step < 8 && !(await map.isVisible()); step++) {
    const pick = page.locator('.picker .card-tile, .picker .skip-pick').first();
    if (await pick.isVisible()) await pick.click();
    else await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(map).toHaveAttribute('data-act', '2');
  await expect(page.getByTestId('floor')).toHaveText('2');
  await expect(page.locator('.map-node.reachable[data-type="boss"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test('all 21 SVG puppets are served under the base path', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Void Relic' })).toBeVisible();
  expect(new Set(ART).size).toBe(21);
  expect(new Set(Object.values(ART_SOURCES)).size, 'no two units share art').toBe(21);
  for (const id of ART) {
    const url = new URL(`art/${id}.svg`, page.url()).toString();
    const res = await page.request.get(url);
    expect(res.status(), url).toBe(200);
    // A static host may answer a missing file with the index page, so the body has to be SVG,
    // and this unit's SVG rather than a sibling's.
    const body = await res.text();
    expect(body, url).toMatch(/^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i);
    expect(body, url).toBe(artSource(id));
  }
  expect(errors).toEqual([]);
});
