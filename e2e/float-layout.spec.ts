import { expect, test, type Locator, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver } from './combat-helpers';

/**
 * Floating combat words on a phone: they must stay inside their figure's column, never over the
 * name plate, health bar or cards, two alive at once must not overlap, and a word must not fly
 * across the figure. Boxes are sampled over real frames while cards are tapped as a player taps.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

type Box = { l: number; t: number; r: number; b: number };
type FloatBox = Box & {
  text?: string;
  unit?: string;
  born?: string;
  cls?: string;
  clipped?: boolean;
};
type Frame = {
  w: number;
  h: number;
  floats: FloatBox[];
  names: Box[];
  bars: Box[];
  cards: Box[];
  units: (Box & { id?: string })[];
};

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/float-layout/${name}.png` });

async function startFight(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await expect(page.locator('.card').first()).toBeVisible();
}

/** Record every visible float and all forbidden boxes on one frame. */
async function sample(page: Page): Promise<Frame> {
  return page.evaluate(() => {
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return {
      w: window.innerWidth,
      h: window.innerHeight,
      floats: Array.from(document.querySelectorAll<HTMLElement>('.combat .float'))
        .filter((e) => getComputedStyle(e).visibility !== 'hidden')
        .map((e) => ({
          ...box(e),
          text: e.textContent ?? '',
          unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
          born: e.dataset.born,
          cls: e.className,
          clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
        })),
      names: Array.from(document.querySelectorAll('.combat .unit-name')).map(box),
      bars: Array.from(
        document.querySelectorAll('.combat .bar, .combat .hp-bar, .combat .meter, .combat .intent'),
      ).map(box),
      cards: Array.from(document.querySelectorAll('.combat .card')).map(box),
      units: Array.from(document.querySelectorAll<HTMLElement>('.combat .unit')).map((e) => ({
        ...box(e),
        id: e.dataset.uid,
      })),
    };
  });
}

const overlap = (a: Box, b: Box): boolean => {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 1 && h > 1; // 1px tolerance for antialiased edges
};

function problems(frame: Frame): string[] {
  const issues: string[] = [];
  for (const f of frame.floats) {
    if (f.clipped) issues.push(`"${f.text}" text is clipped`);
    if (f.r < 0 || f.l > frame.w || f.t < 0 || f.b > frame.h)
      issues.push(`"${f.text}" outside viewport`);
    const unit = frame.units.find((u) => u.id === f.unit);
    if (unit && (f.l < unit.l - 1 || f.r > unit.r + 1 || f.t < unit.t - 1 || f.b > unit.b + 1))
      issues.push(`"${f.text}" outside its figure's column`);
    for (const n of frame.names) if (overlap(f, n)) issues.push(`"${f.text}" covers a name`);
    for (const bar of frame.bars)
      if (overlap(f, bar))
        issues.push(
          `"${f.text}" covers a bar (${f.l.toFixed(0)},${f.t.toFixed(0)}-${f.r.toFixed(0)},${f.b.toFixed(0)} vs ${bar.l.toFixed(0)},${bar.t.toFixed(0)}-${bar.r.toFixed(0)},${bar.b.toFixed(0)})`,
        );
    for (const c of frame.cards) if (overlap(f, c)) issues.push(`"${f.text}" covers a card`);
  }
  for (let i = 0; i < frame.floats.length; i++)
    for (let j = i + 1; j < frame.floats.length; j++) {
      const a = frame.floats[i];
      const b = frame.floats[j];
      if (overlap(a, b))
        issues.push(
          `"${a.text}" overlaps "${b.text}" (${a.l.toFixed(0)},${a.t.toFixed(0)}-${a.r.toFixed(0)},${a.b.toFixed(0)} / ${b.l.toFixed(0)},${b.t.toFixed(0)}-${b.r.toFixed(0)},${b.b.toFixed(0)})`,
        );
    }
  return [...new Set(issues)];
}

/** Record a frame while words are alive, on every animation frame. */
async function startSampling(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as {
      __floatFrames: unknown[];
      __floatRemoved: { text: string; born: number; at: number }[];
      __floatSampling: boolean;
    };
    w.__floatFrames = [];
    w.__floatRemoved = [];
    w.__floatSampling = true;
    const observer = new MutationObserver((records) => {
      for (const r of records)
        for (const e of Array.from(r.removedNodes))
          if (e instanceof HTMLElement && e.classList.contains('float'))
            w.__floatRemoved.push({
              text: e.textContent ?? '',
              born: Number(e.dataset.born ?? 0),
              at: performance.now(),
            });
    });
    observer.observe(document.body, { subtree: true, childList: true });
    const tick = () => {
      if (!w.__floatSampling) return;
      const floats = Array.from(document.querySelectorAll<HTMLElement>('.combat .float')).filter(
        (e) => getComputedStyle(e).visibility !== 'hidden',
      );
      if (floats.length) {
        const box = (e: Element) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        };
        w.__floatFrames.push({
          w: window.innerWidth,
          h: window.innerHeight,
          floats: floats.map((e) => ({
            ...box(e),
            text: e.textContent ?? '',
            unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
            born: e.dataset.born,
            cls: e.className,
            clipped: e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1,
          })),
          names: Array.from(document.querySelectorAll('.combat .unit-name')).map(box),
          bars: Array.from(
            document.querySelectorAll(
              '.combat .bar, .combat .hp-bar, .combat .meter, .combat .intent',
            ),
          ).map(box),
          cards: Array.from(document.querySelectorAll('.combat .card')).map(box),
          units: Array.from(document.querySelectorAll<HTMLElement>('.combat .unit')).map((e) => ({
            ...box(e),
            id: e.dataset.uid,
          })),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function sampledFrames(page: Page): Promise<Frame[]> {
  return page.evaluate(() => (window as unknown as { __floatFrames: Frame[] }).__floatFrames);
}

/** Labels removed well before their 1500ms lifetime were silently dropped by the layout. */
async function droppedFloats(page: Page): Promise<string[]> {
  const removed = await page.evaluate(
    () =>
      (window as unknown as { __floatRemoved: { text: string; born: number; at: number }[] })
        .__floatRemoved ?? [],
  );
  return removed.filter((r) => r.at - r.born < 1300).map((r) => r.text);
}

/** Play one card exactly as a player does: select, pick a target or click again to commit. */
async function playCard(page: Page, card: Locator): Promise<void> {
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
    const target = page.locator('.unit.targetable').first();
    if (await target.count()) await target.click();
  } else {
    await card.click(); // self / no-target cards play on the second click
  }
}

const damageFloat = (f: FloatBox): boolean => /\b(dmg|big)\b/.test(f.cls ?? '');
const boonFloat = (f: FloatBox): boolean =>
  /\b(block|shred|heal|status)\b/.test(f.cls ?? '') && !damageFloat(f);

/** Play the exact cards from the review, then end the turn while their labels are still alive. */
async function playSome(page: Page): Promise<{ attack: boolean; buff: boolean }> {
  await startSampling(page);
  let attack = false;
  let buff = false;
  for (let i = 0; i < 12 && !(await isOver(page)); i++) {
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
      await page.waitForTimeout(500);
      if (attack && buff) break;
      continue;
    }
    await playCard(page, card);
    if (card === strike) attack = true;
    if (card === plate) buff = true;
    await page.waitForTimeout(220);
  }
  // End the turn without waiting for the earlier labels to expire: the enemy's damage and
  // named status labels must coexist with the hero's block/boon labels without overlapping.
  if (!(await isOver(page))) {
    await page.locator('.end-turn').click();
    await page.waitForTimeout(850);
  }
  return { attack, buff };
}

/** Play every playable card for several turns, reproducing the end-turn label burst. */
async function playBurst(page: Page): Promise<void> {
  await startSampling(page);
  for (let turn = 0; turn < 3 && !(await isOver(page)); turn++) {
    for (let i = 0; i < 8 && !(await isOver(page)); i++) {
      const card = page.locator('.card[data-playable="true"]').first();
      if (!(await card.count())) break;
      await playCard(page, card);
      await page.waitForTimeout(180);
    }
    if (await isOver(page)) break;
    await page.locator('.end-turn').click();
    await page.waitForTimeout(450);
  }
}

/** Animated UI may cross a label for one frame; only sustained crossings are layout bugs. */
function persistentProblems(frames: Frame[]): string[] {
  const counts = new Map<string, number>();
  for (const frame of frames)
    for (const issue of problems(frame)) {
      const key = issue.replace(/ \([^)]*\)$/, '');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  return Array.from(counts)
    .filter(([, n]) => n >= 4)
    .map(([issue]) => issue);
}

/** Largest upward move of any one label between frames, measured from its own first box. */
function travelOf(all: Frame[]): { label: string; px: number }[] {
  const first = new Map<string, number>();
  const worst = new Map<string, number>();
  for (const frame of all) {
    for (const f of frame.floats) {
      if (!f.text?.trim()) continue;
      const key = f.born ? `born:${f.born}` : `unit:${f.unit}:${f.text}`;
      const top = first.get(key) ?? f.t;
      first.set(key, top);
      const px = top - f.t;
      if (px > (worst.get(key) ?? 0)) worst.set(key, px);
    }
  }
  return Array.from(worst, ([label, px]) => ({ label, px })).sort((a, b) => b.px - a.px);
}

test('floating words stay inside their column and clear names, bars, cards and each other', async ({
  page,
}) => {
  await startFight(page);
  const played = await playSome(page);
  await expect(played.attack, 'an attack card must actually produce a damage word').toBe(true);
  await expect(played.buff, 'a self / no-target card must actually produce a boon word').toBe(true);
  const all = await sampledFrames(page);
  await page.evaluate(() => {
    (window as unknown as { __floatSampling: boolean }).__floatSampling = false;
  });
  expect(all.length, 'floats sampled over several frames').toBeGreaterThan(5);
  const floats = all.flatMap((f) => f.floats);
  const texts = floats.map((f) => f.text ?? '');
  expect(floats.some(damageFloat), 'a damage word must be sampled').toBe(true);
  expect(floats.filter(boonFloat).length, 'a boon word must be sampled').toBeGreaterThan(0);
  expect(
    texts.some((t) => /blocked|guard/.test(t)),
    'the block/boon labels from the played cards must be sampled',
  ).toBe(true);
  expect(
    all.some((f) => f.floats.length > 1),
    'a frame with simultaneous labels must be sampled',
  ).toBe(true);
  expect(await droppedFloats(page), 'no float may be silently dropped').toEqual([]);
  await shot(page, 'floating-words');
  const issues = persistentProblems(all);
  const travel = travelOf(all).filter((t) => t.px > 12);
  expect(travel.slice(0, 5), 'floating words must not fly across the figure').toEqual([]);
  if (issues.length) await shot(page, 'overlap-failure');
  expect(issues.slice(0, 20)).toEqual([]);
});

test('a narrow phone keeps every label unclipped and clear of the UI', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await startFight(page);
  await startSampling(page);
  const plate = page.locator('.card[data-card="plateUp"][data-playable="true"]').first();
  if (await plate.count()) {
    await playCard(page, plate);
    await page.waitForTimeout(250);
  }
  if (!(await isOver(page))) {
    await page.locator('.end-turn').click();
    await page.waitForTimeout(700);
  }
  const frames = await sampledFrames(page);
  await page.evaluate(() => {
    (window as unknown as { __floatSampling: boolean }).__floatSampling = false;
  });
  expect(frames.length, 'narrow words sampled across several frames').toBeGreaterThanOrEqual(3);
  const narrowFloats = frames.flatMap((f) => f.floats);
  expect(narrowFloats.length, 'narrow phone must show words').toBeGreaterThan(0);
  expect(narrowFloats.some(boonFloat), 'a boon word must be sampled').toBe(true);
  expect(await droppedFloats(page), 'no float may be silently dropped').toEqual([]);
  expect(persistentProblems(frames).slice(0, 20)).toEqual([]);
  expect(problems(await sample(page))).toEqual([]);
  await shot(page, 'narrow-floating-words');
});

test('a narrow phone survives a multi-turn label burst', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await startFight(page);
  await playBurst(page);
  const frames = await sampledFrames(page);
  await page.evaluate(() => {
    (window as unknown as { __floatSampling: boolean }).__floatSampling = false;
  });
  const words = frames.flatMap((f) => f.floats);
  expect(words.length, 'the burst must actually produce many labels').toBeGreaterThan(8);
  expect(await droppedFloats(page), 'no float may be silently dropped').toEqual([]);
  expect(persistentProblems(frames).slice(0, 20)).toEqual([]);
  await shot(page, 'narrow-burst');
});

for (const width of [390, 320]) {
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
    await page.waitForTimeout(220);
    if (!(await isOver(page))) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(700);
    }
    const frames = await sampledFrames(page);
    await page.evaluate(() => {
      (window as unknown as { __floatSampling: boolean }).__floatSampling = false;
    });
    expect(
      frames.length,
      'reduced-motion words sampled across several frames',
    ).toBeGreaterThanOrEqual(3);
    expect(travelOf(frames).filter((t) => t.px > 2)).toEqual([]);
    expect(persistentProblems(frames).slice(0, 20)).toEqual([]);
    expect(await droppedFloats(page), 'no float may be silently dropped').toEqual([]);
    await shot(page, `reduced-motion-${width}`);
  });
}
