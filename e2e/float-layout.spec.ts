import { expect, test, type Locator, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver } from './combat-helpers';

/**
 * Floating combat words on a phone: they must stay inside their figure's column, never over the
 * name plate, health bar or cards, two alive at once must not overlap, and a word must not fly
 * across the figure. Boxes are sampled over real frames while cards are tapped as a player taps.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

type Box = { l: number; t: number; r: number; b: number };
type FloatBox = Box & { text?: string; unit?: string; born?: string; cls?: string };
type Frame = {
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
      floats: Array.from(document.querySelectorAll<HTMLElement>('.combat .float')).map((e) => ({
        ...box(e),
        text: e.textContent ?? '',
        unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
        born: e.dataset.born,
        cls: e.className,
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
    if (f.r < 0 || f.l > 390 || f.t < 0 || f.b > 844) issues.push(`"${f.text}" outside viewport`);
    const unit = frame.units.find((u) => u.id === f.unit);
    if (unit && (f.l < unit.l - 1 || f.r > unit.r + 1))
      issues.push(`"${f.text}" outside its figure's column`);
    for (const n of frame.names) if (overlap(f, n)) issues.push(`"${f.text}" covers a name`);
    for (const bar of frame.bars) if (overlap(f, bar)) issues.push(`"${f.text}" covers a bar`);
    for (const c of frame.cards) if (overlap(f, c)) issues.push(`"${f.text}" covers a card`);
  }
  for (let i = 0; i < frame.floats.length; i++)
    for (let j = i + 1; j < frame.floats.length; j++)
      if (overlap(frame.floats[i], frame.floats[j]))
        issues.push(`"${frame.floats[i].text}" overlaps "${frame.floats[j].text}"`);
  return [...new Set(issues)];
}

/** Record a frame while words are alive, on every animation frame. */
async function startSampling(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __floatFrames: unknown[]; __floatSampling: boolean };
    w.__floatFrames = [];
    w.__floatSampling = true;
    const tick = () => {
      if (!w.__floatSampling) return;
      const floats = Array.from(document.querySelectorAll<HTMLElement>('.combat .float'));
      if (floats.length) {
        const box = (e: Element) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        };
        w.__floatFrames.push({
          floats: floats.map((e) => ({
            ...box(e),
            text: e.textContent ?? '',
            unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
            born: e.dataset.born,
            cls: e.className,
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

async function playSome(page: Page): Promise<{ attack: boolean; buff: boolean }> {
  await startSampling(page);
  let attack = false;
  let buff = false;
  for (let i = 0; i < 14 && !(await isOver(page)) && !(attack && buff); i++) {
    const card = !attack
      ? page.locator('.card[data-playable="true"][data-target="enemy"]').first()
      : page
          .locator(
            '.card[data-playable="true"][data-target="self"], .card[data-playable="true"][data-target="none"]',
          )
          .first();
    if (!(await card.count())) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(400);
      continue;
    }
    await playCard(page, card);
    await page.waitForTimeout(650); // let the queued label appear
    const seen = (await sampledFrames(page)).flatMap((f) => f.floats);
    if (!attack && seen.some(damageFloat)) attack = true;
    if (attack && seen.some(boonFloat)) buff = true;
  }
  return { attack, buff };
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
  expect(
    all.flatMap((f) => f.floats.filter(boonFloat)).length,
    'a boon word must be sampled',
  ).toBeGreaterThan(0);
  await shot(page, 'floating-words');
  const issues = all.flatMap(problems);
  const travel = travelOf(all).filter((t) => t.px > 12);
  expect(travel.slice(0, 5), 'floating words must not fly across the figure').toEqual([]);
  if (issues.length) await shot(page, 'overlap-failure');
  expect(issues.slice(0, 20)).toEqual([]);
});

test('reduced motion shows words without any travel', async ({ page }) => {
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
  const f = page.locator('.combat .float').first();
  await expect(f).toBeVisible();
  const a = await f.boundingBox();
  await page.waitForTimeout(500);
  const b = await f.boundingBox();
  expect(Math.abs(a!.x - b!.x)).toBeLessThan(1);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
  expect(travelOf(await sampledFrames(page)).filter((t) => t.px > 2)).toEqual([]);
  expect(problems(await sample(page))).toEqual([]);
  await shot(page, 'reduced-motion');
});
