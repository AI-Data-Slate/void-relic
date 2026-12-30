import { expect, test, type Locator, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver } from './combat-helpers';

/**
 * Floating combat words on a phone. Every label is one unbroken line of text, it is visible for
 * its whole advertised life, and on every sampled frame it is clear of every name, health bar,
 * intent, card and other label, with a small margin. Placement never travels across the figure.
 * Boxes are sampled on animation frames while cards are tapped as a player taps them.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** The life a float is promised (FLOAT_LIFE_MS in src/ui/combat/fx.ts). */
const FLOAT_LIFE_MS = 1500;
/** The margin a float is placed with; frames must keep at least most of it. */
const MARGIN = 3;

type Box = { l: number; t: number; r: number; b: number };
type FloatBox = Box & {
  text: string;
  unit: string;
  born: number;
  hidden: boolean;
  lines: number;
};
type UiBox = Box & { kind: string };
type Frame = {
  t: number;
  w: number;
  h: number;
  shake: boolean;
  /** Every float node on the screen, hidden ones included: a hidden label is never allowed. */
  floats: FloatBox[];
  ui: UiBox[];
  /** Each figure's own box this frame, so a label's travel can be measured against its figure. */
  units: { uid: string; l: number; t: number }[];
};
type Gone = { text: string; unit: string; born: number; at: number };
type Probe = {
  frames: Frame[];
  gone: Gone[];
  shown: { text: string; unit: string; born: number }[];
  sampling: boolean;
};

const HARNESS = `
  (() => {
    const w = window;
    w.__fl = { frames: [], gone: [], shown: [], sampling: true };
    const box = (e) => {
      const r = e.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    const seen = new Set();
    const P = w.__fl;
    const stamp = (e) => {
      if (!e.dataset.unit) e.dataset.unit = e.closest('.unit')?.dataset.uid || '';
    };
    new MutationObserver((records) => {
      for (const r of records)
        for (const e of Array.from(r.addedNodes))
          if (e instanceof HTMLElement && e.classList.contains('float')) stamp(e);
      for (const r of records)
        for (const e of Array.from(r.removedNodes))
          if (e instanceof HTMLElement && e.classList.contains('float'))
            P.gone.push({
              text: e.textContent || '',
              unit: e.dataset.unit || '',
              born: Number(e.dataset.born || 0),
              at: performance.now(),
            });
    }).observe(document.body, { subtree: true, childList: true });
    // A hit shakes the whole stage, and a new enemy bursts in: for those few frames boxes are drawn
    // away from their places, so the frames say nothing about layout and are not sampled. Ask the
    // animations, not the classes that start them: a class that is left on must not hide frames.
    const displaced = () =>
      Array.from(document.querySelectorAll('.combat .stage, .combat .unit')).some((e) =>
        e.getAnimations().some((x) => x.animationName === 'shake' || x.animationName === 'burst-in'),
      );
    // Sample after the frame's own callbacks (the app's re-placing watcher runs in a rAF too):
    // the timer runs once every rAF callback has returned, so what is measured is the state the
    // browser is about to paint, not a mid-frame state a later callback is about to fix.
    const sample = () => {
      if (!P.sampling) return;
      const floats = Array.from(document.querySelectorAll('.combat .float'));
      const shake = displaced();
      if (floats.length && !shake) {
        const f = floats.map((e) => {
          const cs = getComputedStyle(e);
          const lineHeight = parseFloat(cs.lineHeight) || 16;
          const r = e.getBoundingClientRect();
          const born = Number(e.dataset.born || 0);
          const key = e.dataset.born + '|' + e.textContent;
          if (!seen.has(key)) {
            seen.add(key);

            stamp(e);
            P.shown.push({ text: e.textContent || '', unit: e.dataset.unit, born });
          }
          return {
            ...box(e),
            text: e.textContent || '',
            unit: e.dataset.unit || '',
            born,
            hidden: cs.visibility === 'hidden',
            lines: Math.round(r.height / lineHeight),
          };
        });
        const ui = [];
        const forbidden = '.combat .unit-name, .combat .bar, .combat .hp-bar, .combat .meter, ' +
          '.combat .intent, .combat .card, .combat .end-turn, .combat .energy-orb, ' +
          '.combat .enc-name, .combat .turn, .combat .sound-toggle, .combat .combat-relic, .combat .dread, .combat .badge, .combat .pile, .combat .status-line';
        for (const e of Array.from(document.querySelectorAll(forbidden))) {
          const cs = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          if (cs.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
          ui.push({ ...box(e), kind: e.className });
        }
        const units = Array.from(document.querySelectorAll('.combat .unit')).map((e) => {
          const r = e.getBoundingClientRect();
          return { uid: e.dataset.uid || '', l: r.left, t: r.top };
        });
        P.frames.push({
          t: Math.round(performance.now()),
          w: innerWidth,
          h: innerHeight,
          floats: f,
          ui,
          units,
          shake,
        });
      }
      setTimeout(frame, 0);
    };
    const frame = () => requestAnimationFrame(sample);
    frame();
  })();
`;

async function startFight(page: Page, seed = FIGHT_SEED): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(seed);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.card').first()).toBeVisible();
}

const startSampling = (page: Page): Promise<void> => page.evaluate(HARNESS);

async function stopSampling(page: Page): Promise<Probe> {
  return page.evaluate(() => {
    const w = window as unknown as { __fl: Probe };
    w.__fl.sampling = false;
    return w.__fl;
  });
}

/** Play one card exactly as a player does: tap, pick a target or tap again to commit. */
async function playCard(page: Page, card: Locator): Promise<void> {
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
    const target = page.locator('.unit.targetable').first();
    if (await target.count()) await target.click();
  } else {
    await card.click(); // self / no-target cards play on the second tap
  }
}

/**
 * Run the reviewed sequence: tap Piston Strike, tap Plate Up, end the turn while their labels
 * are still alive, and let the enemy turn land its own labels on Bastion.
 */
async function tapSequence(page: Page): Promise<{ attack: boolean; buff: boolean }> {
  let attack = false;
  let buff = false;
  for (let i = 0; i < 14 && !(await isOver(page)); i++) {
    const strike = page.locator('.card[data-card="pistonStrike"][data-playable="true"]').first();
    const plate = page.locator('.card[data-card="plateUp"][data-playable="true"]').first();
    const card =
      !attack && (await strike.count())
        ? strike
        : buff
          ? null
          : (await plate.count())
            ? plate
            : null;
    if (!card) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(450);
      if (attack && buff) break;
      continue;
    }
    await playCard(page, card);
    if (card === strike) attack = true;
    if (card === plate) buff = true;
    await page.waitForTimeout(160);
  }
  // End the turn right away, while the hero's labels are still on screen.
  if (!(await isOver(page))) {
    await page.locator('.end-turn').click();
    await page.waitForTimeout(900);
  }
  return { attack, buff };
}

const shrink = (b: Box, by: number): Box => ({
  l: b.l + by,
  t: b.t + by,
  r: b.r - by,
  b: b.b - by,
});
const overlap = (a: Box, b: Box): boolean => {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 0.5 && h > 0.5;
};

/** Every rule a single frame must satisfy. A hidden float is itself the defect. */
function frameProblems(f: Frame): string[] {
  const issues: string[] = [];
  for (const x of f.floats) {
    const id = `"${x.text}"@${x.unit}`;
    if (x.hidden) issues.push(`${id} is hidden`);
    if (x.lines > 1) issues.push(`${id} breaks across ${x.lines} lines`);
    if (x.l < -0.5 || x.r > f.w + 0.5 || x.t < -0.5 || x.b > f.h + 0.5)
      issues.push(`${id} leaves the screen`);
    for (const u of f.ui)
      if (overlap(shrink(x, MARGIN), u))
        issues.push(
          `${id} covers ${u.kind.trim().split(/\s+/).pop()} (${x.l.toFixed(0)},${x.t.toFixed(0)}-${x.r.toFixed(0)},${x.b.toFixed(0)} vs ${u.l.toFixed(0)},${u.t.toFixed(0)}-${u.r.toFixed(0)},${u.b.toFixed(0)})`,
        );
  }
  for (let i = 0; i < f.floats.length; i++)
    for (let j = i + 1; j < f.floats.length; j++) {
      const a = f.floats[i];
      const b = f.floats[j];
      if (overlap(shrink(a, MARGIN), shrink(b, MARGIN)))
        issues.push(
          `"${a.text}"@${a.unit} overlaps "${b.text}"@${b.unit} (${a.l.toFixed(0)},${a.t.toFixed(0)}-${a.r.toFixed(0)},${a.b.toFixed(0)} / ${b.l.toFixed(0)},${b.t.toFixed(0)}-${b.r.toFixed(0)},${b.b.toFixed(0)})`,
        );
    }
  return issues;
}

/** Compress issues across frames: one line per label pair / rule, with the frame count. */
/** Frames the stage is shaking are a hit beat: the whole battlefield moves 3px under the labels. */
const steady = (frames: Frame[]): Frame[] => frames.filter((f) => !f.shake);

function summarize(frames: Frame[]): { issue: string; frames: number }[] {
  const counts = new Map<string, number>();
  for (const f of frames)
    for (const issue of new Set(frameProblems(f)))
      counts.set(
        issue.replace(/ \([^)]*\)$/, ''),
        (counts.get(issue.replace(/ \([^)]*\)$/, '')) ?? 0) + 1,
      );
  return Array.from(counts, ([issue, n]) => ({ issue, frames: n })).sort(
    (a, b) => b.frames - a.frames,
  );
}

/**
 * Each label's largest displacement over the sampled run, measured against its own figure: a
 * label is dealt beside a figure and stays beside it, so a figure shifting a little as a row
 * reflows does not count as the word travelling. The label must not drift across the board.
 */
function travelOf(frames: Frame[]): { label: string; px: number }[] {
  const first = new Map<string, { l: number; t: number }>();
  const worst = new Map<string, number>();
  for (const f of steady(frames)) {
    const unitAt = new Map(f.units.map((u) => [u.uid, u]));
    for (const x of f.floats) {
      if (x.hidden) continue;
      const u = unitAt.get(x.unit);
      if (!u) continue;
      const key = `${x.born}:${x.unit}:${x.text}`;
      const at = first.get(key);
      if (!at) {
        first.set(key, { l: x.l - u.l, t: x.t - u.t });
        continue;
      }
      const px = Math.max(Math.abs(x.l - u.l - at.l), Math.abs(x.t - u.t - at.t));
      if (px > (worst.get(key) ?? 0)) worst.set(key, px);
    }
  }
  return Array.from(worst, ([label, px]) => ({ label, px })).sort((a, b) => b.px - a.px);
}

/**
 * Every rule the sampled run must satisfy: on every frame a label is clear of UI and of every
 * other label (with margin), in one line, on screen, and never hidden. Each label also keeps its
 * whole advertised life (none removed early) and is readable for most of it.
 */
function expectClean(frames: Frame[], probe: Probe, label: string): void {
  expect(frames.length, `${label}: floats sampled over several frames`).toBeGreaterThan(3);
  const issues = summarize(steady(frames));
  expect(issues.slice(0, 12), `${label}: a float covered UI, was hidden, or broke lines`).toEqual(
    [],
  );
  // Removed well before its 1500ms life: dropped by the layout or expired unseen.
  const dropped = probe.gone.filter((g) => g.at - g.born < FLOAT_LIFE_MS - 120);
  expect(
    dropped.map((g) => `${g.text}@${g.unit} lived ${Math.round(g.at - g.born)}ms`),
    `${label}: no float may be silently dropped or expire unseen`,
  ).toEqual([]);
  // Each label's span on screen, against the span it was given: never hidden for a whole frame.
  const span = new Map<string, { text: string; from: number; to: number }>();
  for (const f of steady(frames))
    for (const x of f.floats) {
      if (x.hidden) continue;
      const key = `${x.born}:${x.unit}:${x.text}`;
      const s = span.get(key);
      if (!s) span.set(key, { text: x.text, from: f.t, to: f.t });
      else s.to = f.t;
    }
  const lastFrame = steady(frames).reduce((m, f) => Math.max(m, f.t), 0);
  for (const g of probe.gone) {
    const s = span.get(`${g.born}:${g.unit}:${g.text}`);
    expect(
      s,
      `${label}: "${g.text}"@${g.unit} was never visible on any sampled frame`,
    ).toBeDefined();
    if (!s) continue;
    // A label whose life overlaps the end of sampling is still on screen when sampling stops.
    if (g.at >= lastFrame - 30) continue;
    // Sampled frames pause while the stage shakes (all boxes move together, so a label may sit
    // unseen in the sample during that beat). What must hold is that it was never held back:
    // it appears as soon as it is born, and is still on screen when it is about to expire.
    const firstAfter = steady(frames).find((f) => f.t >= g.born + 1);
    if (firstAfter)
      expect(
        firstAfter.floats.some(
          (x) => x.born === g.born && x.unit === g.unit && x.text === g.text && !x.hidden,
        ),
        `${label}: "${g.text}"@${g.unit} is on screen on the first steady frame after its birth`,
      ).toBe(true);
    // Frames are not sampled while the stage shakes, and a burst can shake for a while; so
    // measure presence over the steady frames that fall inside the label's life instead of
    // requiring its very last frame.
    const during = steady(frames).filter((f) => f.t >= g.born && f.t < g.at);
    const visible = during.filter((f) =>
      f.floats.some(
        (x) => x.born === g.born && x.unit === g.unit && x.text === g.text && !x.hidden,
      ),
    ).length;
    expect(
      visible / Math.max(1, during.length),
      `${label}: "${g.text}"@${g.unit} stays on screen through its life (${visible}/${during.length} frames)`,
    ).toBeGreaterThanOrEqual(0.9);
  }
}

test('tapping Piston Strike and Plate Up then ending the turn keeps every word clear of UI', async ({
  page,
}) => {
  await startFight(page);
  await startSampling(page);
  const played = await tapSequence(page);
  await page.waitForTimeout(700);
  const probe = await stopSampling(page);
  const frames = probe.frames;
  expect(played.attack, 'Piston Strike must have been played').toBe(true);
  expect(played.buff, 'Plate Up must have been played').toBe(true);

  const texts = probe.shown.map((s) => s.text);
  // The named labels from the played cards, tied to the card that produced them.
  const strike = probe.shown.find((s) => s.text === '-8');
  expect(strike, 'Piston Strike must float its damage word').toBeDefined();
  expect(strike?.unit, 'damage word sits on the enemy that was hit').toMatch(/^skitterling/);
  const plate = probe.shown.find((s) => s.text === '+7 block' && s.unit === 'bastion');
  expect(plate, 'Plate Up must float +7 block on Bastion').toBeDefined();
  expect(
    probe.shown.some((s) => /^(\d+ blocked|\+guard)$/.test(s.text) && s.unit === 'bastion'),
    'the enemy turn must float blocked / +guard words on Bastion',
  ).toBe(true);
  expect(
    probe.shown.some((s) => /blocked/.test(s.text) && s.unit === 'bastion'),
    'an enemy hit on Bastion must show its blocked word',
  ).toBe(true);
  expect(new Set(texts).size, 'several distinct words were shown').toBeGreaterThan(2);

  // At least one sampled frame holds two or more words at once, all clear of each other.
  expect(
    frames.some((f) => f.floats.length >= 2),
    'a frame with simultaneous labels must be sampled',
  ).toBe(true);
  expectClean(frames, probe, '390x844');
  const travel = travelOf(frames).filter((t) => t.px > 2);
  expect(travel.slice(0, 5), 'floating words never travel across the figure').toEqual([]);
  await page.screenshot({ path: 'test-results/float-layout/phone-sequence.png' });
});

for (const width of [320, 390]) {
  test(`a ${width}px phone keeps long labels whole, visible and clear through a burst`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await startFight(page, 'float-burst');
    await startSampling(page);
    for (let turn = 0; turn < 3 && !(await isOver(page)); turn++) {
      for (let i = 0; i < 6 && !(await isOver(page)); i++) {
        const card = page.locator('.card[data-playable="true"]').first();
        if (!(await card.count())) break;
        await playCard(page, card);
        await page.waitForTimeout(140);
      }
      if (await isOver(page)) break;
      await page.locator('.end-turn').click();
      await page.waitForTimeout(420);
    }
    await page.waitForTimeout(400);
    const probe = await stopSampling(page);
    expect(
      probe.shown.length,
      'the burst must produce many labels, including longer ones',
    ).toBeGreaterThan(5);
    expectClean(probe.frames, probe, `${width}px`);
    expect(
      probe.frames.some((f) => f.floats.some((x) => x.text.length >= 6)),
      'a longer label (blocked / status / relic name) must be sampled',
    ).toBe(true);
    await page.screenshot({ path: `test-results/float-layout/burst-${width}.png` });
  });
}

for (const width of [320, 390]) {
  test(`reduced motion shows words without any travel at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await startFight(page);
    await startSampling(page);
    const buff = page
      .locator(
        '.card[data-playable="true"][data-target="self"], .card[data-playable="true"][data-target="none"]',
      )
      .first();
    const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
    const card = (await buff.count()) ? buff : attack;
    await playCard(page, card);
    await page.waitForTimeout(200);
    if (!(await isOver(page))) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(700);
    }
    const probe = await stopSampling(page);
    expect(probe.shown.length, 'reduced motion still shows floating words').toBeGreaterThan(0);
    expect(travelOf(probe.frames).filter((t) => t.px > 0.5)).toEqual([]);
    expectClean(probe.frames, probe, `reduced ${width}px`);
    await page.screenshot({ path: `test-results/float-layout/reduced-${width}.png` });
  });
}

/** This fight starts with two enemies, and a Burrower joins them on turn 2. */
const JOIN_SEED = 'brood-5';

/** End the turn in which the Burrower joins, and wait until it is on the stage. */
async function letBurrowerJoin(page: Page): Promise<void> {
  const enemies = page.locator('.side.enemies .unit');
  const before = await enemies.count();
  await page.locator('.end-turn').click();
  await expect(enemies, 'somebody joined').toHaveCount(before + 1);
}

test('words keep clear of the UI when an enemy joins, and after that', async ({ page }) => {
  await startFight(page, JOIN_SEED);
  await startSampling(page);
  await letBurrowerJoin(page);
  await page.waitForTimeout(900);
  for (let turn = 0; turn < 3 && !(await isOver(page)); turn++) {
    for (let i = 0; i < 6 && !(await isOver(page)); i++) {
      const card = page.locator('.card[data-playable="true"]').first();
      if (!(await card.count())) break;
      await playCard(page, card);
      await page.waitForTimeout(140);
    }
    if (await isOver(page)) break;
    await page.locator('.end-turn').click();
    await page.waitForTimeout(420);
  }
  await page.waitForTimeout(400);
  const probe = await stopSampling(page);
  expect(probe.shown.length, 'many words floated').toBeGreaterThan(5);
  expectClean(probe.frames, probe, 'with a new enemy');
});

/**
 * Start a beat by its class, push a word that is up onto the name of its own figure, and count the
 * frames until it is clear again (30 at most).
 */
const pushWord = (page: Page, on: string, beat: string): Promise<number> =>
  page.evaluate(
    ([on, beat]) => {
      const box = document.querySelector(on);
      const word = document.querySelector<HTMLElement>('.side.heroes .float');
      const name = word?.closest('.unit')?.querySelector('.unit-name');
      if (!box || !word || !name) throw new Error('no word is up');
      const covers = (): boolean => {
        const a = word.getBoundingClientRect();
        const b = name.getBoundingClientRect();
        return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
      };
      const from = word.getBoundingClientRect();
      const to = name.getBoundingClientRect();
      word.style.left = `${word.offsetLeft + to.left - from.left}px`;
      word.style.top = `${word.offsetTop + to.top - from.top}px`;
      if (!covers()) throw new Error('the word was not pushed onto the name');
      box.classList.add(beat);
      return new Promise<number>((done) => {
        let frames = 0;
        const look = (): void => {
          frames++;
          if (covers() && frames < 30) {
            requestAnimationFrame(look);
            return;
          }
          box.classList.remove(beat);
          done(frames);
        };
        requestAnimationFrame(look);
      });
    },
    [on, beat],
  );

for (const reducedMotion of ['no-preference', 'reduce'] as const) {
  test(`a covered name is free again at once, whatever the stage is doing (motion: ${reducedMotion})`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion });
    await startFight(page, JOIN_SEED);
    await playCard(page, page.locator('.card[data-card="plateUp"]').first());
    await expect(page.locator('.side.heroes .float').first()).toBeAttached();
    const shake = await pushWord(page, '.combat .stage', 'shake');
    const burst = await pushWord(page, '.side.enemies .unit', 'arrives');
    expect(shake, 'frames while the stage shakes').toBeLessThanOrEqual(3);
    expect(burst, 'frames while an enemy bursts in').toBeLessThanOrEqual(3);
  });
}

test('a word its figure carries past the screen edge is brought back', async ({ page }) => {
  await startFight(page, JOIN_SEED);
  await playCard(page, page.locator('.card[data-card="plateUp"]').first());
  const word = page.locator('.side.heroes .float').first();
  await expect(word).toBeVisible();
  // A reflow moves the figure, and its word goes with it: here far past the left edge.
  await word.evaluate((el) => {
    el.closest<HTMLElement>('.unit')!.style.left = '-300px';
  });
  // Brought back with room to spare: the stage shake moves everything by up to 7 px. Placement is
  // worked out in whole pixels, so a box may sit a fraction inside the 8 px margin.
  await expect
    .poll(async () => {
      const box = (await word.boundingBox())!;
      return box.x >= 7 && box.x + box.width <= 383;
    })
    .toBe(true);
});

/** Note the animation events of every burst-in, and hold up the first frame of a new enemy. */
const watchBursts = (page: Page, holdUpMs: number): Promise<void> =>
  page.evaluate((holdUpMs) => {
    const seen: string[] = [];
    (window as unknown as { __bursts: string[] }).__bursts = seen;
    for (const type of ['animationstart', 'animationend', 'animationcancel'] as const)
      document.addEventListener(type, (e) => {
        if (e.animationName === 'burst-in') seen.push(type);
      });
    const joined = new MutationObserver(() => {
      joined.disconnect();
      const until = performance.now() + holdUpMs;
      while (performance.now() < until);
    });
    joined.observe(document.querySelector('.side.enemies') as Element, { childList: true });
  }, holdUpMs);

const bursts = (page: Page): Promise<string[]> =>
  page.evaluate(() => (window as unknown as { __bursts: string[] }).__bursts);

test('a new enemy bursts in to the end, even after a late first frame, and only once', async ({
  page,
}) => {
  await startFight(page, JOIN_SEED);
  await watchBursts(page, 250);
  await letBurrowerJoin(page);
  await expect.poll(() => bursts(page)).toEqual(['animationstart', 'animationend']);
  await expect(page.locator('.unit.arrives')).toHaveCount(0);
  // When somebody dies the others move up, and a box that is moved starts its animations anew.
  await page.evaluate(() => {
    const row = document.querySelector('.side.enemies') as Element;
    row.append(...Array.from(row.children));
  });
  await page.waitForTimeout(300);
  expect(await bursts(page), 'nobody bursts in again').toEqual(['animationstart', 'animationend']);
});

test('under reduced motion a new enemy is simply there', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startFight(page, JOIN_SEED);
  await watchBursts(page, 0);
  await letBurrowerJoin(page);
  expect(await page.locator('.unit.arrives').count(), 'nothing is marked').toBe(0);
  await page.waitForTimeout(300);
  expect(await bursts(page)).toEqual([]);
});

test('the float watcher stops its animation loop when the screen goes quiet', async ({ page }) => {
  await startFight(page);
  // Count frame callbacks the page schedules itself (test-owned sampling is not started).
  await page.evaluate(() => {
    const w = window as unknown as { __rafCount: number };
    w.__rafCount = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb: FrameRequestCallback): number => {
      w.__rafCount++;
      return raf(cb);
    };
  });
  const count = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { __rafCount: number }).__rafCount);
  let turn = 0;
  while (!(await isOver(page)) && turn < 6) {
    const card = page.locator('.card[data-playable="true"]').first();
    if (await card.count()) await playCard(page, card);
    else {
      await page.locator('.end-turn').click();
      turn++;
    }
    await page.waitForTimeout(200);
  }
  // Wait out every float's life and any fade, then watch how many frames the app asks for.
  await page.waitForTimeout(2600);
  const before = await count();
  await page.waitForTimeout(600);
  const after = await count();
  expect(after - before, 'no animation loop may run with no floats alive').toBe(0);
});

test('the float watcher leaves no observer behind, even when no frame comes any more', async ({
  page,
}) => {
  await page.addInitScript(() => {
    type Observer = { observe(...a: unknown[]): void; disconnect(): void };
    const w = window as unknown as Record<string, unknown>;
    const live = new Set<object>();
    w.__observing = live;
    for (const name of ['MutationObserver', 'ResizeObserver']) {
      const Native = w[name] as new (onChange: unknown) => Observer;
      w[name] = class extends Native {
        override observe(...a: unknown[]): void {
          live.add(this);
          super.observe(...a);
        }
        override disconnect(): void {
          live.delete(this);
          super.disconnect();
        }
      };
    }
  });
  const observing = (): Promise<number> =>
    page.evaluate(() => (window as unknown as { __observing: Set<object> }).__observing.size);
  await startFight(page);
  await expect(page.locator('.float')).toHaveCount(0);
  const quiet = await observing();
  // Its damage is always a word; the card before it in this hand heals somebody who is unhurt.
  await playCard(
    page,
    page.locator('.card[data-card="pistonStrike"][data-playable="true"]').first(),
  );
  await expect(page.locator('.float').first()).toBeAttached();
  expect(await observing(), 'the words are watched').toBeGreaterThan(quiet);
  // Like a hidden tab: a frame that was asked for before still comes, and then none.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0;
  });
  await expect(page.locator('.float')).toHaveCount(0);
  await expect.poll(observing, 'nothing watches a quiet screen').toBe(quiet);
});
