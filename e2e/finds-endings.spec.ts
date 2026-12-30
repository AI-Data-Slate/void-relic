import { expect, test, type Locator, type Page } from '@playwright/test';
import { GAME_DATA } from '../src/data';
import { generateMap } from '../src/engine/map';
import type { CardInstance } from '../src/engine/types';
import { newJourney } from '../src/game/journey';
import { SAVE_KEY } from '../src/game/save';
import type { Journey, NodeState } from '../src/game/types';
import type { SceneId } from '../src/ui/scenes/loader';

const SHOTS = 'test-results/vr-world';
const SEED = 'vr-finds-1';
const BASE_PREFIX = process.env.VITE_BASE || '/';

function makeDeck(cardIds: readonly string[]): CardInstance[] {
  return cardIds.map((cardId, idx) => ({
    iid: idx + 1,
    cardId,
    owner: GAME_DATA.content.cards[cardId].owner,
  }));
}

function buildJourney(opts: {
  act?: 1 | 2;
  maxAct?: 1 | 2;
  tileType: 'fight' | 'boss';
  relics?: string[];
  deck?: string[];
  heroHp?: number;
  scrap?: number;
  setup: (j: Journey, nodeId: string) => NodeState;
}): Journey {
  const act = opts.act ?? 1;
  const maxAct = opts.maxAct ?? 2;
  const j = newJourney(GAME_DATA, SEED, 2, { maxAct });
  j.act = act;
  j.maxAct = maxAct;
  j.totalFloorsCleared = act === 2 ? 2 : 0;
  j.map = generateMap(SEED, 2, act);
  if (opts.relics) j.relics = [...opts.relics];
  if (opts.scrap !== undefined) j.scrap = opts.scrap;
  if (opts.deck) {
    j.run.deck = makeDeck(opts.deck);
    j.run.nextIid = j.run.deck.length + 1;
  }
  if (opts.heroHp !== undefined) {
    for (const hero of j.run.heroes) {
      hero.maxHp = Math.max(hero.maxHp ?? 0, opts.heroHp);
      hero.hp = opts.heroHp;
    }
  }
  const first = j.map.floors[0][0];
  if (opts.tileType === 'boss') {
    const visited: string[] = [];
    for (let f = 0; f < j.map.floors.length; f++) {
      const curr = j.map.floors[f][0];
      if (f > 0) j.map.floors[f - 1][0].next = [curr.lane];
      if (f === j.map.floors.length - 1) curr.type = 'boss';
      else if (f === 0) curr.type = 'fight';
      visited.push(curr.id);
    }
    const boss = j.map.floors[j.map.floors.length - 1][0];
    j.visited = visited;
    j.at = boss.id;
    j.run.fights = 2;
    j.totalFloorsCleared = act === 2 ? 4 : 0;
    j.node = opts.setup(j, boss.id);
  } else {
    first.type = opts.tileType;
    j.visited = [first.id];
    j.at = first.id;
    j.node = opts.setup(j, first.id);
  }
  return j;
}

async function openSaved(page: Page, journey: Journey, waitScene?: SceneId): Promise<string[]> {
  const sceneResponses: string[] = [];
  const onResp = (r: { url(): string; status(): number }) => {
    if (r.url().includes('/scenes/')) {
      expect(r.status(), r.url()).toBe(200);
      expect(r.url(), 'scene served under configured base path').toContain(`${BASE_PREFIX}scenes/`);
      sceneResponses.push(r.url());
    }
  };
  page.on('response', onResp);
  await page.goto('./');
  await page.evaluate(([key, raw]) => localStorage.setItem(key, raw), [
    SAVE_KEY,
    JSON.stringify(journey),
  ] as const);
  await page.reload();
  const waitResp = waitScene
    ? page.waitForResponse((r: { url(): string }) => r.url().includes(`/scenes/${waitScene}.svg`))
    : null;
  await page.getByRole('button', { name: 'Continue' }).click();
  if (waitResp) await waitResp;
  page.off('response', onResp);
  return sceneResponses;
}

async function playCard(page: Page, card: Locator): Promise<void> {
  const iid = await card.getAttribute('data-iid');
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
    const enemy = page.locator('.unit.enemy.targetable').first();
    const bastion = page.locator('.unit.hero[data-def="bastion"].targetable').first();
    const ally = page.locator('.unit.hero.targetable').first();
    if (await enemy.count()) await enemy.click();
    else if (await bastion.count()) await bastion.click();
    else if (await ally.count()) await ally.click();
  } else if (iid) {
    await page.locator(`.card[data-iid="${iid}"]`).click();
  }
}

async function winBossFight(page: Page): Promise<void> {
  const result = page.getByTestId('result');
  for (let step = 0; step < 120; step++) {
    if (await result.isVisible().catch(() => false)) break;
    const playable = page.locator('.card[data-playable="true"]');
    if (!(await playable.count())) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(120);
      continue;
    }
    const preferred = page
      .locator(
        '.card[data-playable="true"][data-card="markTarget"], .card[data-playable="true"][data-card="stimShot"], .card[data-playable="true"][data-card="hypeBurst"], .card[data-playable="true"][data-card="siegeFist"], .card[data-playable="true"][data-card="pistonStrike"]',
      )
      .first();
    const card = (await preferred.count()) ? preferred : playable.first();
    await playCard(page, card);
    await page.waitForTimeout(80);
  }
  await expect(result).toBeVisible();
  await expect(result).toHaveAttribute('data-outcome', 'won');
}

const relicById = (id: string) => GAME_DATA.relics.find((r) => r.id === id)!;

async function expectNoCalloutOverlap(page: Page): Promise<void> {
  const overlaps = await page.evaluate(() => {
    const callout = document.querySelector<HTMLElement>('[data-testid="relic-callout"]');
    if (!callout || callout.hidden) return ['callout is hidden'];
    const c = callout.getBoundingClientRect();
    const blockers = document.querySelectorAll<HTMLElement>(
      '.hud-title, .enc-name, .turn, .hud button, .dread, .dread-bar, .dread-note, .combat-relic, .unit .plate, .unit .unit-name, .unit .bar, .unit .intent, .status-line, .console, .float',
    );
    const hits: string[] = [];
    for (const el of blockers) {
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      if (cs.visibility === 'hidden' || cs.display === 'none' || r.width === 0 || r.height === 0) {
        continue;
      }
      const w = Math.min(c.right, r.right) - Math.max(c.left, r.left);
      const h = Math.min(c.bottom, r.bottom) - Math.max(c.top, r.top);
      if (w > 0.5 && h > 0.5) {
        hits.push(
          `${el.className || el.tagName} (${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)}) vs callout (${Math.round(c.left)},${Math.round(c.top)}-${Math.round(c.right)},${Math.round(c.bottom)})`,
        );
      }
    }
    return hits;
  });
  expect(
    overlaps,
    'relic callout must not overlap HUD controls/info, unit plates, intents, status line, console, or floats',
  ).toEqual([]);
}

async function expectReadableNoOverflow(page: Page, rootSelector: string): Promise<void> {
  const stats = await page.evaluate((sel) => {
    const small: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
      const text = el.textContent?.trim();
      if (el.childElementCount || !text || !el.getClientRects().length || el.closest('svg'))
        continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (el.getBoundingClientRect().width > 1 && size < 12) small.push(`${el.className}:${size}`);
    }
    return { small, overflowX: document.documentElement.scrollWidth - window.innerWidth };
  }, rootSelector);
  expect(stats.small, 'minimum 12px font size').toEqual([]);
  expect(stats.overflowX, 'no horizontal overflow').toBeLessThanOrEqual(1);
}

async function expectEndingScene(
  page: Page,
  sceneId: SceneId,
  outcome: 'won' | 'lost',
): Promise<void> {
  await expect(page.getByTestId('ending')).toBeVisible();
  await expect(page.getByTestId('ending')).toHaveAttribute('data-outcome', outcome);
  await expect(page.getByTestId('end-act')).toBeVisible();
  const frame = page.locator(`.herald-frame[data-scene="${sceneId}"]`);
  await expect(frame).toBeVisible();
  await expect(frame.locator('svg')).toHaveCount(0);
  const img = frame.locator('img.scene-img');
  await expect(img).toBeVisible();
  await expect
    .poll(() =>
      img.evaluate(
        (el) => (el as HTMLImageElement).complete && (el as HTMLImageElement).naturalWidth > 0,
      ),
    )
    .toBe(true);
  const box = await img.boundingBox();
  expect(box && box.width > 120 && box.height > 70, `${sceneId} image bounds`).toBe(true);
  await expect(img).toHaveCSS('object-fit', 'contain');
  const ratio = box ? box.width / box.height : 0;
  expect(
    Math.abs(ratio - 640 / 360),
    `${sceneId} must stay 16:9 without vertical clipping (got ${ratio.toFixed(2)})`,
  ).toBeLessThan(0.06);
}

async function expectSummaryAboveFold(page: Page, outcome: 'won' | 'lost'): Promise<void> {
  await page.getByRole('button', { name: 'Read the record' }).click();
  await expect(page.getByTestId('run-summary')).toBeVisible();
  await expect(page.getByTestId('run-summary')).toHaveAttribute('data-outcome', outcome);
  await expect(page.locator('.summary-crest svg')).toBeVisible();
  for (const id of [
    'summary-act',
    'summary-floors',
    'summary-fights',
    'summary-dealt',
    'summary-taken',
    'summary-seed',
    'summary-relics',
    'summary-curve',
    'summary-deck',
  ]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  const newRun = page.locator('.end-new-run');
  await expect(newRun).toHaveAccessibleName('New Run');
  for (const btn of await page.locator('.summary-actions button').all()) {
    await expect(btn).toBeInViewport({ ratio: 1 });
  }
}

test('title screen issues zero requests to scenes/', async ({ page }) => {
  const sceneRequests: string[] = [];
  page.on('request', (req) => {
    if (req.url().includes('scenes/')) sceneRequests.push(req.url());
  });
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Void Relic' })).toBeVisible();
  await page.waitForTimeout(250);
  expect(sceneRequests).toEqual([]);
});

for (const vp of [
  { tag: 'desktop', width: 1440, height: 900 },
  { tag: 'phone', width: 390, height: 844 },
] as const) {
  test(`reward showcase renders relic plaque cleanly (${vp.tag})`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const ember = relicById('emberLantern');
    const cardIds = Object.keys(GAME_DATA.content.cards).slice(0, 3);
    const reward = buildJourney({
      act: 1,
      tileType: 'fight',
      scrap: 40,
      setup: (_j, nodeId) => ({
        kind: 'reward',
        nodeId,
        reward: { scrap: 42, relic: ember.id },
        picks: [{ kind: 'offer', cards: cardIds }],
      }),
    });
    const res = await openSaved(page, reward, 'reward');
    expect(res.some((u) => u.includes(`${BASE_PREFIX}scenes/reward.svg`))).toBe(true);
    await expect(page.locator('.node-scene[data-scene="reward"] img.scene-img')).toBeVisible();
    await expect(page.getByTestId('reward-scrap')).toBeVisible();

    const plaque = page.locator(`.relic-showcase.relic-found[data-relic-id="${ember.id}"]`);
    await expect(plaque).toBeVisible();
    await expect(plaque.locator('svg.relic-icon')).toBeVisible();
    await expect(plaque.locator('.relic-showcase-name')).toHaveText(ember.name);
    await expect(plaque.locator('.relic-showcase-text')).toHaveText(ember.text);
    await expect(plaque.locator('.relic-showcase-flavour')).toHaveText(ember.flavour);
    await expectReadableNoOverflow(page, '.node-screen');
    await page.screenshot({ path: `${SHOTS}/reward-showcase-${vp.tag}.png` });
  });

  test(`relic callout queues FIFO, stays clear of stage UI, and fires once per fight (${vp.tag})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const fight = buildJourney({
      act: 1,
      tileType: 'boss',
      relics: ['cinderTally', 'bulwarkDynamo'],
      deck: ['markTarget', 'markTarget', 'siegeFist', 'siegeFist', 'siegeFist'],
      heroHp: 150,
      setup: (_j, nodeId) => ({
        kind: 'boss',
        nodeId,
        encounter: 'vaultWarden',
        picks: [],
      }),
    });
    await openSaved(page, fight);
    await expect(page.locator('.combat')).toBeVisible();
    const callout = page.getByTestId('relic-callout');
    await expect(callout).toHaveAttribute('role', 'status');
    await expect(callout).toHaveAttribute('aria-live', 'polite');
    await expect(callout).toHaveCSS('pointer-events', 'none');
    await expect(callout).toBeHidden();

    // Two 0-cost cards prepare Cinder Tally without triggering either relic yet.
    await playCard(page, page.locator('.card[data-card="markTarget"]').first());
    await playCard(page, page.locator('.card[data-card="markTarget"]').first());
    await expect(callout).toBeHidden();

    // The 3rd card is a 2-cost Siege Fist -> both Cinder Tally and Bulwark Dynamo fire in one batch.
    await playCard(page, page.locator('.card[data-card="siegeFist"]').first());
    await expect(callout).toBeVisible();
    await expect(callout).toHaveAttribute('data-callout-relic', 'cinderTally');
    const firstRelic = relicById('cinderTally');
    await expect(callout.locator('svg.relic-icon')).toBeVisible();
    await expect(callout.locator('.relic-callout-name')).toHaveText(firstRelic.name);
    await expect(callout.locator('.relic-callout-text')).toHaveText(firstRelic.text);
    await expectNoCalloutOverlap(page);
    await page.screenshot({ path: `${SHOTS}/relic-callout-${vp.tag}.png` });

    // Second relic appears sequentially in exact engine FIFO order after the first expires (~2.2s).
    const secondRelic = relicById('bulwarkDynamo');
    await expect(callout).toHaveAttribute('data-callout-relic', 'bulwarkDynamo', { timeout: 4500 });
    await expect(callout.locator('.relic-callout-name')).toHaveText(secondRelic.name);
    await expect(callout.locator('.relic-callout-text')).toHaveText(secondRelic.text);
    await expectNoCalloutOverlap(page);
    await expect(callout).toBeHidden({ timeout: 4500 });

    // Next turn: Bulwark Dynamo fires again on a 2-cost Siege Fist -> chip pulses, callout stays hidden.
    await page.locator('.end-turn').click();
    const siege = page.locator('.card[data-card="siegeFist"][data-playable="true"]').first();
    await expect(siege).toBeVisible();
    await playCard(page, siege);
    await expect(page.locator('.status-line')).toContainText('Relic: Bulwark Dynamo');
    await expect(page.locator('.combat-relic[data-relic-id="bulwarkDynamo"]')).toHaveClass(
      /relic-fired/,
    );
    await expect(callout).toBeHidden();
  });

  test(`illustrated endings and compact Heralds record render cleanly (${vp.tag})`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: vp.width, height: vp.height });

    // Act II True Victory -> ending-core
    const coreScenes: string[] = [];
    const onCoreResp = (r: { url(): string; status(): number }) => {
      if (r.url().includes('/scenes/ending-core.svg')) {
        expect(r.status()).toBe(200);
        expect(r.url()).toContain(`${BASE_PREFIX}scenes/ending-core.svg`);
        coreScenes.push(r.url());
      }
    };
    page.on('response', onCoreResp);
    const act2Boss = buildJourney({
      act: 2,
      maxAct: 2,
      tileType: 'boss',
      relics: ['luckyTooth', 'broodGlassShard', 'emberLantern'],
      deck: ['markTarget', 'stimShot', 'hypeBurst', 'siegeFist', 'siegeFist'],
      heroHp: 300,
      setup: (_j, nodeId) => ({
        kind: 'boss',
        nodeId,
        encounter: 'archivistChoir',
        picks: [],
      }),
    });
    await openSaved(page, act2Boss);
    await winBossFight(page);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expectEndingScene(page, 'ending-core', 'won');
    expect(coreScenes.length).toBeGreaterThan(0);
    page.off('response', onCoreResp);
    await page.screenshot({ path: `${SHOTS}/endings-victory-core-${vp.tag}.png` });
    await expectSummaryAboveFold(page, 'won');

    // Act I Victory -> ending-vault
    const vaultScenes: string[] = [];
    const onVaultResp = (r: { url(): string; status(): number }) => {
      if (r.url().includes('/scenes/ending-vault.svg')) {
        expect(r.status()).toBe(200);
        expect(r.url()).toContain(`${BASE_PREFIX}scenes/ending-vault.svg`);
        vaultScenes.push(r.url());
      }
    };
    page.on('response', onVaultResp);
    const act1Boss = buildJourney({
      act: 1,
      maxAct: 1,
      tileType: 'boss',
      relics: ['luckyTooth', 'broodGlassShard', 'emberLantern'],
      deck: ['markTarget', 'stimShot', 'hypeBurst', 'siegeFist', 'siegeFist'],
      heroHp: 300,
      setup: (_j, nodeId) => ({
        kind: 'boss',
        nodeId,
        encounter: 'vaultWarden',
        picks: [],
      }),
    });
    await openSaved(page, act1Boss);
    await winBossFight(page);
    await page.getByRole('button', { name: 'Continue' }).click();
    await expectEndingScene(page, 'ending-vault', 'won');
    expect(vaultScenes.length).toBeGreaterThan(0);
    page.off('response', onVaultResp);
    if (vp.tag === 'desktop') {
      await page.screenshot({ path: `${SHOTS}/endings-victory-vault-${vp.tag}.png` });
    }

    // Defeat -> ending-defeat
    const defeatScenes: string[] = [];
    const onDefeatResp = (r: { url(): string; status(): number }) => {
      if (r.url().includes('/scenes/ending-defeat.svg')) {
        expect(r.status()).toBe(200);
        expect(r.url()).toContain(`${BASE_PREFIX}scenes/ending-defeat.svg`);
        defeatScenes.push(r.url());
      }
    };
    page.on('response', onDefeatResp);
    const defeatFight = buildJourney({
      act: 1,
      maxAct: 2,
      tileType: 'boss',
      heroHp: 1,
      setup: (_j, nodeId) => ({
        kind: 'boss',
        nodeId,
        encounter: 'vaultWarden',
        picks: [],
      }),
    });
    await openSaved(page, defeatFight);
    const result = page.getByTestId('result');
    for (let turn = 0; turn < 6; turn++) {
      if (await result.isVisible().catch(() => false)) break;
      await page.locator('.end-turn').click();
      await page.waitForTimeout(250);
    }
    await expect(result).toBeVisible();
    await expect(result).toHaveAttribute('data-outcome', 'lost');
    await page.getByRole('button', { name: 'Continue' }).click();
    await expectEndingScene(page, 'ending-defeat', 'lost');
    expect(defeatScenes.length).toBeGreaterThan(0);
    page.off('response', onDefeatResp);
    await page.screenshot({ path: `${SHOTS}/endings-defeat-${vp.tag}.png` });
    await expectSummaryAboveFold(page, 'lost');
  });
}

test('relic callout respects prefers-reduced-motion: reduce', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const fight = buildJourney({
    act: 1,
    tileType: 'boss',
    relics: ['cinderTally'],
    deck: ['markTarget', 'markTarget', 'pistonStrike', 'pistonStrike', 'pistonStrike'],
    heroHp: 300,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'vaultWarden',
      picks: [],
    }),
  });
  await openSaved(page, fight);
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="pistonStrike"]').first());

  const callout = page.getByTestId('relic-callout');
  await expect(callout).toBeVisible();
  await expect(callout).toHaveCSS('animation-name', 'none');
  await page.waitForTimeout(1450);
  await expect(callout).toBeHidden();
});

test('relic callout defers while boss phase banner is visible and shows afterwards', async ({
  page,
}) => {
  const fight = buildJourney({
    act: 1,
    tileType: 'boss',
    relics: ['dreadMetronome'],
    deck: ['markTarget', 'siegeFist', 'pistonStrike', 'pistonStrike', 'siegeFist'],
    heroHp: 300,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'vaultWarden',
      picks: [],
    }),
  });
  await openSaved(page, fight);
  const banner = page.getByTestId('phase-banner');
  const callout = page.getByTestId('relic-callout');

  // Turn 1: drop Vault Warden from 80 HP to 2 HP with zero Dread (Vault Warden braces on Turn 1).
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="siegeFist"]').first());
  await playCard(page, page.locator('.card[data-card="pistonStrike"]').first());
  await expect(callout).toBeHidden();

  // Turn 2: Vault Warden gains +10 Block and deals 0 damage/Dread. Breaking phase raises Dread +12,
  // emitting `phase` and `relic` (dreadMetronome) in the same event batch.
  await page.locator('.end-turn').click();
  const finisher = page.locator('.card[data-card="pistonStrike"][data-playable="true"]').first();
  await expect(finisher).toBeVisible();
  await playCard(page, finisher);

  await expect(banner).toBeVisible();
  await expect(callout).toBeHidden();
  await expect(banner).toBeHidden({ timeout: 5000 });
  await expect(callout).toBeVisible({ timeout: 2000 });
  await expect(callout).toHaveAttribute('data-callout-relic', 'dreadMetronome');
});

// Seek the actual hit instead of hoping a screenshot samples its strongest frame.
async function checkHitFrames(callout: Locator): Promise<void> {
  const hit = await callout.evaluate((box) => {
    const stage = document.querySelector<HTMLElement>('.stage')!;
    const labels = document.querySelectorAll(
      '.stage .unit :is(.intent, .plate, .bar, .unit-name), .hud .combat-relic',
    );
    // A relic can pulse independently of the impact. Hold it at its widest
    // keyframe even when this callout was queued after the original pulse.
    const chip = document.querySelector<HTMLElement>(
      `.combat-relic[data-relic-id="${box.dataset.calloutRelic}"]`,
    )!;
    const fired = chip.classList.contains('relic-fired');
    chip.classList.add('relic-fired');
    const [pulse] = chip.getAnimations();
    const elapsed = pulse.currentTime;
    pulse.pause();
    pulse.currentTime = Number(pulse.effect!.getTiming().duration) * 0.35;
    const running = stage.classList.contains('shake');
    stage.classList.add('shake');
    const [shake] = stage.getAnimations();
    try {
      const effect = shake.effect as KeyframeEffect;
      const duration = Number(effect.getTiming().duration);
      shake.pause();
      const hits = new Set<string>();
      const frames = effect.getKeyframes();
      for (const { computedOffset } of frames) {
        shake.currentTime = duration * computedOffset;
        const a = box.getBoundingClientRect();
        for (const label of labels) {
          const b = label.getBoundingClientRect();
          if (!b.width || !b.height) continue;
          if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) {
            hits.add(
              `${label.closest<HTMLElement>('.unit')?.dataset.def ?? 'HUD'}: ${label.className}`,
            );
          }
        }
      }
      // Dismissal during an impact should reveal the same shake, not restart it.
      shake.currentTime = duration * 0.9;
      box.setAttribute('hidden', '');
      const continued = stage.getAnimations().includes(shake);
      const moved = getComputedStyle(stage).transform;
      return { hits: [...hits], frames: frames.length, continued, moved };
    } finally {
      box.removeAttribute('hidden');
      if (fired) {
        pulse.currentTime = elapsed;
        pulse.play();
      } else chip.classList.remove('relic-fired');
      if (running) shake.play();
      else stage.classList.remove('shake');
    }
  });
  expect(hit.frames).toBeGreaterThan(2);
  expect.soft(hit.hits, 'relic message stays clear throughout the hit').toEqual([]);
  expect.soft(hit.continued, 'dismissing a relic must not restart the hit').toBe(true);
  expect.soft(hit.moved, 'a regular hit still shakes the stage').not.toBe('none');
}

async function openRelicFight(page: Page): Promise<void> {
  const fight = buildJourney({
    act: 1,
    tileType: 'boss',
    relics: ['cinderTally', 'bulwarkDynamo'],
    deck: ['markTarget', 'markTarget', 'siegeFist', 'siegeFist', 'siegeFist'],
    heroHp: 150,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'vaultWarden',
      picks: [],
    }),
  });
  await openSaved(page, fight);
}

async function triggerBothRelics(page: Page): Promise<void> {
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="siegeFist"]').first());
}

test('the first reduced-motion relic fits after the status line wraps', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openRelicFight(page);
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await playCard(page, page.locator('.card[data-card="markTarget"]').first());
  await page.locator('.card[data-card="siegeFist"]').first().click();
  const placement = await page
    .locator('.unit.enemy.targetable')
    .first()
    .evaluate(async (enemy) => {
      // Inspect synchronously, before ResizeObserver can correct the first placement.
      (enemy as HTMLElement).click();
      const panel = document.querySelector<HTMLElement>('[data-testid="relic-callout"]')!;
      const rect = () => {
        const { top, bottom } = panel.getBoundingClientRect();
        return { top, bottom };
      };
      const first = rect();
      const plate = enemy.querySelector('.plate')!.getBoundingClientRect();
      const status = document.querySelector('.status-line')!.textContent;
      const id = panel.dataset.calloutRelic;
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      return { first, settled: rect(), status, id, plate: plate.top };
    });
  expect(placement.status).toContain('Cinder Tally, Bulwark Dynamo');
  expect(placement.id).toBe('cinderTally');
  expect(placement.first.bottom).toBeLessThanOrEqual(placement.plate);
  expect(placement.first).toEqual(placement.settled);
});

// Two successive panels can briefly take the last free line. A collision
// test alone would pass if every damage number silently vanished.
for (const [width, height] of [
  [305, 305],
  [305, 290],
  [320, 290],
  [305, 270],
  [305, 250],
]) {
  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`crowded Warden feedback stays readable through both relics (${reducedMotion}, ${width}x${height})`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion });
      await openRelicFight(page);
      const probe = await page.evaluateHandle(() => {
        const visibleMs = new Map<HTMLElement, number>();
        const failures = new Set<string>();
        const panels = new Set<string>();
        let previous = new Set<HTMLElement>();
        let lastFrame = performance.now();
        let frame = 0;
        const sample = (now: number) => {
          const elapsed = Math.max(0, now - lastFrame);
          lastFrame = now;
          const seen = new Set<HTMLElement>();
          const ui = Array.from(
            document.querySelectorAll(
              '.hud, .hud button, .combat-relic, .dread, .console, .status-line, .plate, .unit-name, .unit .bar, .intent, .badge',
            ),
          )
            .map((node) => node.getBoundingClientRect())
            .filter((box) => box.width && box.height);
          const check = (el: HTMLElement, name: string) => {
            const a = el.getBoundingClientRect();
            if (
              !a.width ||
              !a.height ||
              a.left < 0 ||
              a.right > innerWidth ||
              a.top < 0 ||
              a.bottom > innerHeight
            )
              failures.add(`${name} clipped`);
            if (
              ui.some(
                (b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top,
              )
            )
              failures.add(`${name} overlaps`);
            ui.push(a);
          };
          const hud = document.querySelector('.hud')!.getBoundingClientRect();
          for (const intent of document.querySelectorAll('.intent')) {
            const box = intent.getBoundingClientRect();
            if (box.height && box.top < hud.bottom) failures.add('intent crosses HUD');
          }
          const panel = document.querySelector<HTMLElement>('[data-callout-relic]:not([hidden])');
          if (panel) {
            const id = panel.dataset.calloutRelic!;
            check(panel, id);
            if (
              panel.scrollWidth > panel.clientWidth + 1 ||
              panel.scrollHeight > panel.clientHeight + 1
            )
              failures.add(`${id} content clipped`);
            if (
              Number(getComputedStyle(panel).opacity) >= 0.3 &&
              panel.querySelector('.relic-callout-name')?.getClientRects().length
            )
              panels.add(id);
          }
          for (const label of document.querySelectorAll<HTMLElement>('.float')) {
            const css = getComputedStyle(label);
            if (css.visibility === 'hidden') {
              if (css.animationPlayState !== 'paused')
                failures.add(`${label.textContent} fading while hidden`);
              continue;
            }
            if (Number(css.opacity) < 0.3) continue;
            check(label, label.textContent ?? 'float');
            seen.add(label);
            // Never count the last hidden frame toward the first visible one.
            visibleMs.set(label, (visibleMs.get(label) ?? 0) + (previous.has(label) ? elapsed : 0));
          }
          previous = seen;
          frame = requestAnimationFrame(sample);
        };
        frame = requestAnimationFrame(sample);
        return { visibleMs, failures, panels, stop: () => cancelAnimationFrame(frame) };
      });
      await triggerBothRelics(page);
      await expect(page.getByTestId('relic-callout')).toHaveAttribute(
        'data-callout-relic',
        'bulwarkDynamo',
        { timeout: 5000 },
      );
      await expect(page.getByTestId('relic-callout')).toBeHidden({ timeout: 5000 });
      await expect(page.locator('.float')).toHaveCount(0, { timeout: 10000 });
      const report = await probe.evaluate(({ stop, visibleMs, failures, panels }) => {
        stop();
        const words = Array.from(visibleMs, ([el, ms]) => ({ text: el.textContent, ms }));
        return { words, failures: [...failures], panels: [...panels] };
      });
      expect.soft(report.failures).toEqual([]);
      expect(report.panels).toEqual(['cinderTally', 'bulwarkDynamo']);
      expect(report.words.map((w) => w.text).sort()).toEqual(
        [
          '+vulnerable',
          '+vulnerable',
          '-5',
          '-30',
          '+5 block',
          '+5 block',
          '+5 block',
          'Cinder Tally',
          'Bulwark Dynamo',
        ].sort(),
      );
      expect(
        report.words.filter((w) => w.ms < 900),
        'each word remains readable for its fade',
      ).toEqual([]);
    });
  }
}

for (const vp of [
  { tag: 'landscape', width: 844, height: 390 },
  { tag: 'short-landscape', width: 568, height: 320 },
  { tag: 'small-portrait', width: 320, height: 568 },
  { tag: 'square', width: 320, height: 320 },
  { tag: 'tight-portrait', width: 320, height: 521 },
  { tag: 'near-square', width: 390, height: 375 },
  { tag: 'short-portrait', width: 360, height: 415 },
  { tag: 'above-breakpoint', width: 667, height: 521 },
  { tag: 'short-window', width: 750, height: 568 },
] as const) {
  test(`relic callout stays clear of HUD and units on ${vp.tag} (${vp.width}x${vp.height})`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await openRelicFight(page);
    await triggerBothRelics(page);
    const callout = page.getByTestId('relic-callout');
    await expect(callout).toBeVisible();
    await expect(callout).toHaveAttribute('data-callout-relic', 'cinderTally');
    await checkHitFrames(callout);
    await expectNoCalloutOverlap(page);
    await expectReadableNoOverflow(page, '[data-testid="relic-callout"]');
    await page.screenshot({ path: `${SHOTS}/relic-callout-${vp.tag}.png` });

    // Check the queued follow-up callout too so both plates/badges stay clear.
    await expect(callout).toHaveAttribute('data-callout-relic', 'bulwarkDynamo', { timeout: 5000 });
    await expect(callout).toBeVisible();
    await checkHitFrames(callout);
    await expectNoCalloutOverlap(page);
    await expectReadableNoOverflow(page, '[data-testid="relic-callout"]');
  });
}

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`boss phase banner dismisses active callout without replaying it (${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    const fight = buildJourney({
      act: 1,
      tileType: 'boss',
      relics: ['bulwarkDynamo', 'dreadMetronome'],
      deck: ['markTarget', 'hypeBurst', 'pistonStrike', 'pistonStrike', 'siegeFist'],
      heroHp: 300,
      setup: (_j, nodeId) => ({
        kind: 'boss',
        nodeId,
        encounter: 'vaultWarden',
        picks: [],
      }),
    });
    await openSaved(page, fight);
    const banner = page.getByTestId('phase-banner');
    const callout = page.getByTestId('relic-callout');

    // Record every relic callout shown during the test.
    await page.evaluate(() => {
      const seen: { phase: 'before' | 'after'; relic: string }[] = [];
      let afterBanner = false;
      (window as unknown as Record<string, unknown>).__vr_callout_log = seen;
      const b = document.querySelector('[data-testid="phase-banner"]');
      const c = document.querySelector('[data-testid="relic-callout"]');
      if (b) {
        new MutationObserver(() => {
          if (b.hasAttribute('hidden')) afterBanner = true;
        }).observe(b, { attributes: true, attributeFilter: ['hidden'] });
      }
      if (c) {
        new MutationObserver(() => {
          const id = c.getAttribute('data-callout-relic');
          if (id && !c.hasAttribute('hidden')) {
            seen.push({ phase: afterBanner ? 'after' : 'before', relic: id });
          }
        }).observe(c, { attributes: true, attributeFilter: ['hidden', 'data-callout-relic'] });
      }
    });

    // Turn 1 (fixture loadout gives heroes +12 STR): two Piston Strikes (20 each) drop VW to 40 HP.
    await playCard(page, page.locator('.card[data-card="pistonStrike"]').first());
    await playCard(page, page.locator('.card[data-card="pistonStrike"]').first());
    await expect(callout).toBeHidden();

    // Turn 2 (VW braced +10 Block = 50 eHP; STR decayed 12 -> 11):
    // Siege Fist (31 dmg) leaves VW alive at 19 HP and shows Bulwark Dynamo.
    // Piston Strike (19 dmg) immediately breaks VW's phase while Bulwark Dynamo is still on screen.
    await page.locator('.end-turn').click();
    await playCard(
      page,
      page.locator('.card[data-card="siegeFist"][data-playable="true"]').first(),
    );
    await expect(callout).toBeVisible();
    await expect(callout).toHaveAttribute('data-callout-relic', 'bulwarkDynamo');
    await playCard(
      page,
      page.locator('.card[data-card="pistonStrike"][data-playable="true"]').first(),
    );

    await expect(banner).toBeVisible();
    await expect(callout).toBeHidden();
    await expect(banner).toBeHidden({ timeout: 5000 });
    await expect(callout).toBeVisible({ timeout: 2000 });
    await expect(callout).toHaveAttribute('data-callout-relic', 'dreadMetronome');
    await expect(callout).toBeHidden({ timeout: 4500 });

    const log = await page.evaluate(
      () =>
        (window as unknown as Record<string, unknown>).__vr_callout_log as {
          phase: 'before' | 'after';
          relic: string;
        }[],
    );
    const afterRelics = log.filter((e) => e.phase === 'after').map((e) => e.relic);
    expect(afterRelics, 'interrupted relic must not replay after phase banner').toEqual([
      'dreadMetronome',
    ]);
  });
}

test('ending scenes keep full 16:9 composition on short landscape phone (568x320)', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 568, height: 320 });

  // Defeat -> ending-defeat (lantern + fallen figure at bottom must remain visible)
  const defeatFight = buildJourney({
    act: 1,
    maxAct: 2,
    tileType: 'boss',
    heroHp: 1,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'vaultWarden',
      picks: [],
    }),
  });
  await openSaved(page, defeatFight);
  const result = page.getByTestId('result');
  for (let turn = 0; turn < 6; turn++) {
    if (await result.isVisible().catch(() => false)) break;
    await page.locator('.end-turn').click();
    await page.waitForTimeout(250);
  }
  await expect(result).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectEndingScene(page, 'ending-defeat', 'lost');
  await page.screenshot({ path: `${SHOTS}/endings-defeat-landscape.png` });

  // Act II True Victory -> ending-core
  const act2Boss = buildJourney({
    act: 2,
    maxAct: 2,
    tileType: 'boss',
    relics: ['luckyTooth', 'broodGlassShard', 'emberLantern'],
    deck: ['markTarget', 'stimShot', 'hypeBurst', 'siegeFist', 'siegeFist'],
    heroHp: 300,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'archivistChoir',
      picks: [],
    }),
  });
  await openSaved(page, act2Boss);
  await winBossFight(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectEndingScene(page, 'ending-core', 'won');
  await page.screenshot({ path: `${SHOTS}/endings-victory-core-landscape.png` });

  // Act I Victory -> ending-vault
  const act1Boss = buildJourney({
    act: 1,
    maxAct: 1,
    tileType: 'boss',
    relics: ['luckyTooth', 'broodGlassShard', 'emberLantern'],
    deck: ['markTarget', 'stimShot', 'hypeBurst', 'siegeFist', 'siegeFist'],
    heroHp: 300,
    setup: (_j, nodeId) => ({
      kind: 'boss',
      nodeId,
      encounter: 'vaultWarden',
      picks: [],
    }),
  });
  await openSaved(page, act1Boss);
  await winBossFight(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expectEndingScene(page, 'ending-vault', 'won');
});
