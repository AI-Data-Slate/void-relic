import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED, result } from './combat-helpers';

/**
 * Stage presence: tiers that read at a glance, feet on one floor, twins that stay two animals and a
 * phase banner that never lies on the fight. Screenshots go to test-results/vr-world.
 */
const SHOTS = 'test-results/vr-world';
const SIX = [
  'emberLantern',
  'dampenerCoil',
  'surgeonsSigil',
  'hoardersSatchel',
  'crackedOptic',
  'broodGlassShard',
];
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
/** These two hang in the air by design. */
const FLOATERS = new Set(['nine', 'wardenDrone']);

interface Fight {
  kind: 'fight' | 'elite' | 'boss';
  encounter: string;
  act: 1 | 2;
  /** The boosted test loadout, so the bot gets through a boss. */
  strong?: boolean;
  relics?: string[];
  /** Name of its screenshot, where it is not `stage-<encounter>`. */
  shot?: string;
}

const BRUTE: Fight = { kind: 'elite', encounter: 'bruteAndKin', act: 1, shot: 'stage-act1' };
const WEAVER: Fight = { kind: 'elite', encounter: 'weaverChoir', act: 2 };
const WARDEN: Fight = { kind: 'boss', encounter: 'vaultWarden', act: 1 };
const CHOIR: Fight = { kind: 'boss', encounter: 'archivistChoir', act: 2 };

/** Start a run, stand it on a tile that holds this encounter and continue into it. */
async function enter(page: Page, fight: Fight): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.evaluate((f) => {
    const key = 'void-relic.save.v1';
    const save = JSON.parse(localStorage.getItem(key) ?? '') as {
      map: { floors: { id: string; type: string }[][] };
      [field: string]: unknown;
    };
    const tile = save.map.floors[0]![0]!;
    tile.type = f.kind;
    Object.assign(save, {
      at: tile.id,
      visited: [tile.id],
      node: { nodeId: tile.id, kind: f.kind, encounter: f.encounter, picks: [] },
      act: f.act,
      ...(f.act === 2 ? { totalFloorsCleared: 5 } : {}),
      ...(f.strong ? { fixture: 'short' } : {}),
      ...(f.relics ? { relics: f.relics } : {}),
    });
    localStorage.setItem(key, JSON.stringify(save));
  }, fight);
  await page.reload();
  await page.locator('.continue-button').click();
  await expect(page.locator('.combat')).toBeVisible();
  await artLoaded(page);
}

async function artLoaded(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() =>
        [...document.querySelectorAll('.unit:not(.dead) .puppet')].every((p) =>
          p.querySelector('svg'),
        ),
      ),
    )
    .toBe(true);
}

/** What is painted of every living unit, with the idle animation held still. */
const figures = (page: Page) =>
  page.evaluate(() => {
    const hold = document.head.appendChild(document.createElement('style'));
    hold.textContent = '.puppet svg, .puppet svg * { animation: none !important; }';
    const out = [...document.querySelectorAll<HTMLElement>('.unit:not(.dead)')].map((unit) => {
      const shapes = [
        ...unit.querySelectorAll('.puppet svg :is(path, circle, ellipse, rect, polygon)'),
      ]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 || r.height > 0);
      const shadow = unit.querySelector('.ground-shadow')!.getBoundingClientRect();
      const box = {
        left: Math.min(...shapes.map((r) => r.left)),
        right: Math.max(...shapes.map((r) => r.right)),
        top: Math.min(...shapes.map((r) => r.top)),
        bottom: Math.max(...shapes.map((r) => r.bottom)),
      };
      return {
        ...box,
        height: box.bottom - box.top,
        hero: unit.classList.contains('hero'),
        def: unit.dataset.def ?? '',
        tier: unit.dataset.tier ?? '',
        variant: unit.dataset.variant ?? '',
        shade: getComputedStyle(unit.querySelector('.puppet svg')!).filter,
        floor: shadow.top + shadow.height / 2,
      };
    });
    hold.remove();
    return out;
  });

/** Painted art that lies on an intent, a name, a bar or the header. */
const covered = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const bad: string[] = [];
    const texts = [...document.querySelectorAll('.unit .intent, .unit .plate, .hud')].filter(
      (el) => el.getClientRects().length,
    );
    for (const svg of document.querySelectorAll('.unit:not(.dead) .puppet svg')) {
      // What is painted, not the sheet around it: the sheet has empty paper under the feet.
      const shapes = [...svg.querySelectorAll('path, circle, ellipse, rect, polygon')]
        .map((el) => el.getBoundingClientRect())
        .filter((r) => r.width > 0 || r.height > 0);
      const art = {
        left: Math.min(...shapes.map((r) => r.left)),
        right: Math.max(...shapes.map((r) => r.right)),
        top: Math.min(...shapes.map((r) => r.top)),
        bottom: Math.max(...shapes.map((r) => r.bottom)),
      };
      const own = svg.closest('.unit');
      for (const el of texts) {
        const r = el.getBoundingClientRect();
        // The box of the own unit: its art may lean a few pixels, but never onto its own words.
        const hit =
          Math.min(art.right, r.right) - Math.max(art.left, r.left) > 4 &&
          Math.min(art.bottom, r.bottom) - Math.max(art.top, r.top) > 4;
        if (hit) bad.push(`${own?.getAttribute('data-def')} art over ${el.className}`);
      }
    }
    return bad;
  });

/** Everything wrong with where the phase banner is right now. */
const bannerFaults = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const banner = document.querySelector<HTMLElement>('.phase-banner')!;
    const b = banner.getBoundingClientRect();
    const bad: string[] = [];
    if (banner.hidden || !b.height) bad.push('banner missing');
    const hud = document.querySelector('.hud')!.getBoundingClientRect();
    if (b.top !== 4 && b.top < hud.bottom) bad.push('neither docked nor below header');
    for (const el of document.querySelectorAll(
      '.unit .plate, .unit .unit-name, .unit .bar, .unit .intent, .card',
    )) {
      if (!el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      if (b.bottom > r.top - 4) bad.push(`not above ${el.className}`);
    }
    if (b.left < 0 || b.top < 0 || b.right > innerWidth || b.bottom > innerHeight)
      bad.push('leaves the screen');
    const range = document.createRange();
    range.selectNodeContents(banner);
    const words = range.getBoundingClientRect();
    if (words.top < b.top || words.bottom > b.bottom) bad.push('words cut off');
    return bad;
  });

/** One move of the game's own bot with real clicks, then `after`. */
async function botMove(page: Page): Promise<void> {
  const pick = await page.evaluate(() => {
    const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
      (() => { iid: number; targetId?: string } | null) | undefined;
    return fn ? fn() : null;
  });
  const endTurn = () => page.getByRole('button', { name: /End Turn/ }).click();
  const card = page.locator(`.card[data-playable="true"][data-iid="${pick?.iid}"]`);
  if (!pick || !(await card.count())) return endTurn();
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) !== 'true') return;
  const target = page.locator(
    pick.targetId ? `.unit.targetable[data-uid="${pick.targetId}"]` : '.unit.targetable',
  );
  if (await target.count()) return target.first().click();
  await page.keyboard.press('Escape');
  await endTurn();
}

/** Play until the boss changes form. */
async function toSecondForm(page: Page): Promise<void> {
  const banner = page.getByTestId('phase-banner');
  for (let step = 0; step < 200 && !(await banner.isVisible()); step++) await botMove(page);
  await expect(banner).toBeVisible();
  await artLoaded(page);
}

/**
 * A real click in the middle and on the lower edge of every enemy intent, next to the art:
 * Playwright fails when anything else takes the point.
 */
async function tapIntents(page: Page): Promise<void> {
  const buttons = page.locator('.side.enemies .intent-btn');
  await expect(buttons.first()).toBeVisible();
  for (const button of await buttons.all()) {
    const box = (await button.boundingBox())!;
    for (const position of [undefined, { x: box.width / 2, y: box.height - 3 }]) {
      await button.click({ position });
      await expect(button).toHaveAttribute('aria-expanded', 'true');
      await button.click();
    }
  }
}

/** No two living enemies of one kind share a slot or a shade, while there are three or fewer. */
async function expectTwoAnimals(page: Page, defId: string): Promise<void> {
  const twins = (await figures(page)).filter((f) => f.def === defId);
  if (twins.length < 2 || twins.length > 3) return;
  expect(new Set(twins.map((f) => f.variant)).size, `${defId} slots`).toBe(twins.length);
  expect(new Set(twins.map((f) => f.shade)).size, `${defId} shades`).toBe(twins.length);
}

test('on a desktop the tiers read at a glance and everybody stands on the floor', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(DESKTOP);
  const tallest: Record<string, number[]> = { boss: [], elite: [] };
  for (const fight of [BRUTE, WEAVER, WARDEN, CHOIR]) {
    await enter(page, fight);
    const all = await figures(page);
    const heroes = all.filter((f) => f.hero);
    const enemies = all.filter((f) => !f.hero);
    for (const f of all.filter((u) => !FLOATERS.has(u.def)))
      expect(Math.abs(f.floor - f.bottom), `${f.def} stands on its shadow`).toBeLessThanOrEqual(16);
    const gap = Math.min(...enemies.map((f) => f.left)) - Math.max(...heroes.map((f) => f.right));
    expect(gap, `${fight.encounter}: the two sides stand close`).toBeLessThanOrEqual(220);
    expect(await covered(page)).toEqual([]);
    // Every ordinary unit keeps its full column: a side that shrinks to its words shrinks the art.
    const columns = await page
      .locator('.unit:is([data-tier="hero"], [data-tier="normal"])')
      .evaluateAll((units) => units.map((u) => u.getBoundingClientRect().width));
    for (const width of columns)
      expect(width).toBeGreaterThan(Math.min(DESKTOP.width * 0.11, 152) - 1);
    for (const big of enemies.filter((f) => f.tier !== 'normal')) {
      tallest[big.tier]!.push(big.height);
      for (const other of enemies.filter((f) => f.tier === 'normal'))
        expect(big.height, `${big.def} over ${other.def}`).toBeGreaterThan(other.height * 1.25);
      if (big.tier === 'boss')
        for (const hero of heroes)
          expect(big.height, `${big.def} over ${hero.def}`).toBeGreaterThan(hero.height * 1.4);
    }
    await tapIntents(page);
    await page.screenshot({
      path: `${SHOTS}/${fight.shot ?? `stage-${fight.encounter}`}-desktop.png`,
    });
  }
  expect(Math.min(...tallest.boss!), 'every boss over every elite').toBeGreaterThan(
    Math.max(...tallest.elite!) * 1.1,
  );
});

test('on a phone the boss or elite is the largest enemy and every intent can be tapped', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.setViewportSize(PHONE);
  const mother: Fight = { kind: 'elite', encounter: 'motherCourt', act: 1 };
  for (const fight of [BRUTE, mother, WEAVER, WARDEN, CHOIR]) {
    await enter(page, { ...fight, relics: SIX });
    const all = await figures(page);
    const enemies = all.filter((f) => !f.hero);
    const big = enemies.find((f) => f.tier !== 'normal')!;
    for (const other of fight.kind === 'boss' ? all.filter((f) => f !== big) : enemies) {
      if (other === big || (other.hero && other.def === 'ferrum')) continue;
      expect(big.height, `${big.def} over ${other.def}`).toBeGreaterThan(other.height);
    }
    expect(await covered(page)).toEqual([]);
    await tapIntents(page);
    await page.screenshot({
      path: `${SHOTS}/${fight.shot ?? `stage-${fight.encounter}`}-phone.png`,
    });
  }
});

test('on a phone the small brood stands smaller than it would untagged', async ({ page }) => {
  await page.setViewportSize(PHONE);
  await enter(page, { kind: 'elite', encounter: 'motherCourt', act: 1, relics: SIX });
  const height = async () => (await figures(page)).find((f) => f.def === 'skitterling')!.height;
  const tagged = await height();
  await page
    .locator('.unit[data-def="skitterling"]')
    .first()
    .evaluate((el) => {
      el.dataset.scale = 'full';
    });
  expect(await height()).toBeGreaterThan(tagged * 1.04);
});

for (const screen of [
  { tag: 'desktop', size: DESKTOP, fight: WARDEN, form: 'vaultNest', brood: 'skitterling' },
  { tag: 'phone', size: PHONE, fight: CHOIR, form: 'unsealedChorus', brood: 'censorMote' },
]) {
  test(`${screen.tag}: the second form stays a boss and its banner keeps off the fight`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(screen.size);
    await enter(page, { ...screen.fight, strong: true, relics: SIX });
    await toSecondForm(page);
    expect(await bannerFaults(page)).toEqual([]);
    const boss = page.locator(`.unit.enemy[data-def="${screen.form}"]`);
    await expect(boss).toHaveAttribute('data-tier', 'boss');
    const all = await figures(page);
    const big = all.find((f) => f.def === screen.form)!;
    const brood = all.filter((f) => f.def === screen.brood);
    expect(brood.length, 'the brood is there').toBeGreaterThan(1);
    for (const one of brood) expect(big.height).toBeGreaterThan(one.height * 1.3);
    expect(await covered(page)).toEqual([]);
    await expectTwoAnimals(page, screen.brood);
    await page.screenshot({ path: `${SHOTS}/boss-phase2-${screen.tag}.png` });
    const banner = page.getByTestId('phase-banner');
    const message = screen.fight.act === 1 ? 'Brood burst out' : 'Motes drift free';
    await expect(banner).toContainText(message);
    // Resize during the same reveal. Wrap the actual chips rather than inserting dummy text.
    for (const size of [{ width: 1920, height: 1080 }, PHONE, { width: 844, height: 390 }]) {
      await page.setViewportSize(size);
      if (size === PHONE) {
        const rows = await page.locator('.combat-relics').evaluate((strip) => {
          Object.assign(strip.style, { width: '92px', flexWrap: 'wrap' });
          return [...strip.children].map((chip) => Math.round(chip.getBoundingClientRect().top));
        });
        expect(rows).toHaveLength(6);
        expect(new Set(rows).size).toBeGreaterThan(1);
      }
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(await bannerFaults(page)).toEqual([]);
      if (size.width === 1920) expect((await banner.boundingBox())!.y).toBeGreaterThan(4);
      if (size === PHONE)
        await page.locator('.combat-relics').evaluate((el) => el.removeAttribute('style'));
    }
    await page.setViewportSize(PHONE);
    await tapIntents(page);
  });
}

test('on a phone held sideways elites and bosses still stand over their company', async ({
  page,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  for (const fight of [BRUTE, WARDEN, CHOIR]) {
    await enter(page, fight);
    const all = await figures(page);
    const big = all.find((f) => !f.hero && f.tier !== 'normal')!;
    for (const other of all.filter((f) => f !== big && (fight.kind === 'boss' || !f.hero)))
      expect(big.height, `${big.def} over ${other.def}`).toBeGreaterThan(other.height);
    expect(await covered(page)).toEqual([]);
  }
});

test('brood that replaces the fallen never copies a living twin', async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize(PHONE);
  await enter(page, { ...WARDEN, strong: true });
  for (let step = 0; step < 300 && (await result(page).isHidden()); step++) {
    await expectTwoAnimals(page, 'skitterling');
    await botMove(page);
  }
  await expect(result(page)).toBeVisible();
});

test('twins lean and breathe apart, and hold still under reduced motion', async ({ page }) => {
  const idle = () =>
    page.locator('.side.enemies .puppet svg').evaluateAll((els) =>
      els.map((el) => {
        const css = getComputedStyle(el);
        const m = new DOMMatrixReadOnly(css.transform);
        return {
          name: css.animationName,
          delay: css.animationDelay,
          // atan2(b, d) reads the rotation also of a mirrored (scaleX(-1)) figure.
          lean: Math.round(Math.atan2(m.b, m.d) * (1800 / Math.PI)) / 10,
        };
      }),
    );
  const swarm: Fight = { kind: 'fight', encounter: 'swarmPack', act: 1 };
  await enter(page, swarm);
  await expect(page.locator('.enemy > .twin-accent[aria-hidden="true"]')).toHaveCount(2);
  const moving = await idle();
  expect(new Set(moving.map((s) => s.delay)).size).toBe(3);
  expect(moving.filter((s) => Math.abs(s.lean) > 1)).toHaveLength(2);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const still of await idle()) expect(still).toMatchObject({ name: 'none', lean: 0 });
});
