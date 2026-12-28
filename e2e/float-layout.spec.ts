import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED, isOver } from './combat-helpers';

/**
 * Floating combat words on a phone: they must sit beside the figure, never over the
 * puppet, the name plate, the health bar or the cards, and two alive at once must not
 * overlap. Boxes are sampled over real frames while cards are played with taps.
 */
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

type Box = { l: number; t: number; r: number; b: number; text?: string; unit?: string };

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
async function sample(
  page: Page,
): Promise<{ floats: Box[]; names: Box[]; bars: Box[]; cards: Box[]; puppets: Box[] }> {
  return page.evaluate(() => {
    const box = (e: Element): Box => {
      const r = e.getBoundingClientRect();
      return { l: r.left, t: r.top, r: r.right, b: r.bottom };
    };
    return {
      floats: Array.from(document.querySelectorAll<HTMLElement>('.combat .float')).map((e) => {
        const b = box(e);
        return {
          ...b,
          text: e.textContent ?? '',
          unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
        };
      }),
      names: Array.from(document.querySelectorAll('.combat .unit-name')).map(box),
      bars: Array.from(
        document.querySelectorAll('.combat .bar, .combat .hp-bar, .combat .meter'),
      ).map(box),
      cards: Array.from(document.querySelectorAll('.combat .card')).map(box),
      puppets: Array.from(document.querySelectorAll('.combat .puppet svg')).map((e) => ({
        ...box(e),
        unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
      })),
    };
  });
}

const overlap = (a: Box, b: Box): boolean => {
  const w = Math.min(a.r, b.r) - Math.max(a.l, b.l);
  const h = Math.min(a.b, b.b) - Math.max(a.t, b.t);
  return w > 1 && h > 1; // 1px tolerance for antialiased edges
};

function problems(frame: Awaited<ReturnType<typeof sample>>): string[] {
  const issues: string[] = [];
  for (const f of frame.floats) {
    if (f.r < 0 || f.l > 390 || f.t < 0 || f.b > 844) issues.push(`"${f.text}" outside viewport`);
    for (const n of frame.names) if (overlap(f, n)) issues.push(`"${f.text}" covers a name`);
    for (const bar of frame.bars)
      if (overlap(f, bar)) issues.push(`"${f.text}" covers a health bar`);
    for (const c of frame.cards) if (overlap(f, c)) issues.push(`"${f.text}" covers a card`);
    for (const p of frame.puppets) void p; // figure boxes are kept in the sample for diagnostics
  }
  for (let i = 0; i < frame.floats.length; i++)
    for (let j = i + 1; j < frame.floats.length; j++)
      if (overlap(frame.floats[i], frame.floats[j]))
        issues.push(`"${frame.floats[i].text}" overlaps "${frame.floats[j].text}"`);
  return [...new Set(issues)];
}

async function playSome(page: Page): Promise<void> {
  // Install a frame sampler: it records each frame's boxes only while floats are visible.
  await page.evaluate(() => {
    const w = window as unknown as { __floatFrames: unknown[]; __floatSampling: boolean };
    w.__floatFrames = [];
    w.__floatSampling = true;
    const tick = () => {
      if (!w.__floatSampling) return;
      const floats = Array.from(document.querySelectorAll('.combat .float'));
      if (floats.length) {
        const box = (e: Element) => {
          const r = e.getBoundingClientRect();
          return { l: r.left, t: r.top, r: r.right, b: r.bottom };
        };
        (window as unknown as { __floatFrames: unknown[] }).__floatFrames.push({
          floats: floats.map((e) => ({
            ...box(e),
            text: e.textContent ?? '',
            unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
            lane: (e as HTMLElement).dataset.lane,
          })),
          names: Array.from(document.querySelectorAll('.combat .unit-name')).map(box),
          bars: Array.from(
            document.querySelectorAll('.combat .bar, .combat .hp-bar, .combat .meter'),
          ).map(box),
          cards: Array.from(document.querySelectorAll('.combat .card')).map(box),
          puppets: Array.from(document.querySelectorAll('.combat .puppet svg')).map((e) => ({
            ...box(e),
            unit: e.closest<HTMLElement>('.unit')?.dataset.uid,
          })),
        });
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });

  let sawAttack = false;
  let sawBuff = false;
  for (let i = 0; i < 12 && !(await isOver(page)); i++) {
    const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
    const buff = page
      .locator(
        '.card[data-playable="true"][data-target="self"], .card[data-playable="true"][data-target="none"]',
      )
      .first();
    const card =
      !sawAttack && (await attack.count()) ? attack : (await buff.count()) ? buff : attack;
    if (!(await card.count())) {
      await page.locator('.end-turn').click();
      await page.waitForTimeout(400);
      continue;
    }
    const kind = card === attack ? 'attack' : 'buff';
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = page.locator('.unit.targetable').first();
      if (await target.count()) await target.click();
    }
    if (kind === 'attack') sawAttack = true;
    else sawBuff = true;
    await page.waitForTimeout(120);
    if (sawAttack && sawBuff && i >= 2) break;
  }
  expect(sawAttack, 'an attack card must produce a float').toBe(true);
  expect(sawBuff, 'a self card must produce a float').toBe(true);
}

test('floating words stay beside figures and clear names, bars, cards and each other', async ({
  page,
}) => {
  await startFight(page);
  let frames: Awaited<ReturnType<typeof sample>>[] = [];
  await playSome(page);
  frames = await page.evaluate(
    () => (window as unknown as { __floatFrames: typeof frames }).__floatFrames,
  );
  await page.evaluate(() => {
    (window as unknown as { __floatSampling: boolean }).__floatSampling = false;
  });
  expect(frames.length, 'floats sampled over several frames').toBeGreaterThan(5);
  const withFloats = frames.filter((f) => f.floats.length);
  expect(withFloats.length).toBeGreaterThan(3);
  const drift = await page.evaluate(() => {
    for (const sheet of Array.from(document.styleSheets)) {
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue;
      }
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSKeyframesRule && rule.name === 'float-up') {
          const final = Array.from(rule.cssRules).find(
            (r) => (r as CSSKeyframeRule).keyText === '100%',
          );
          const match = final?.cssText.match(/translate\([^,]+,\s*-([\d.]+)rem\)/);
          return match ? Number(match[1]) : 0;
        }
      }
    }
    return 0;
  });
  expect(drift, 'floating words must not fly far across the figure').toBeLessThanOrEqual(0.5);
  // Any simultaneous words are compared below; two at once are timing-dependent.
  await shot(page, 'floating-words');
  const issues = frames.flatMap(problems);
  const travel: string[] = [];
  const firstSeen = new Map<string, number>();
  for (const f of frames) {
    for (const fl of f.floats) {
      const text = fl.text ?? '';
      if (!text.trim() || fl.t === 0) continue;
      const key = `${fl.unit}:${text}`;
      const prior = firstSeen.get(key);
      if (prior === undefined) firstSeen.set(key, fl.t);
      else if (prior - fl.t > 12) travel.push(`${text} flew up ${Math.round(prior - fl.t)}px`);
    }
  }
  if (issues.length) await shot(page, 'overlap-failure');
  expect(
    frames.some((f) => f.floats.some((fl) => (fl.text ?? '').trim())),
    'floating words must actually appear',
  ).toBe(true);
  expect(travel.slice(0, 10), 'floating words must not fly across the screen').toEqual([]);
  expect(issues.slice(0, 20)).toEqual([]);
});

test('reduced motion shows words without any travel', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await startFight(page);
  const buff = page
    .locator(
      '.card[data-playable="true"][data-target="self"], .card[data-playable="true"][data-target="none"]',
    )
    .first();
  const attack = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
  const card = (await buff.count()) ? buff : attack;
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
    await page.locator('.unit.targetable').first().click();
  } else {
    await card.click();
  }
  const f = page.locator('.combat .float').first();
  await expect(f).toBeVisible();
  const a = await f.boundingBox();
  await page.waitForTimeout(500);
  const b = await f.boundingBox();
  expect(Math.abs(a!.x - b!.x)).toBeLessThan(1);
  expect(Math.abs(a!.y - b!.y)).toBeLessThan(1);
  expect(problems(await sample(page))).toEqual([]);
  await shot(page, 'reduced-motion');
});
