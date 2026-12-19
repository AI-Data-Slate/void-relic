import { expect, test, type Page } from '@playwright/test';
import { isOver, result } from './combat-helpers';

/**
 * Burst feedback and defeat: rapid End Turn clicks stack successive playEvents calls. Floating
 * labels must not overlap each other, and nothing may float over the result dialog.
 * Frame sequences land in test-results/fx-frames/<label>-<config>-NNN.png.
 * FX_LABEL names the run (e.g. "before"/"after"); FX_NOASSERT=1 only records frames.
 */
const SEED = 'audit-defeat';
const LABEL = process.env.FX_LABEL ?? 'after';
const ASSERT = process.env.FX_NOASSERT !== '1';

interface Sample {
  t: number;
  floats: { text: string; x: number; y: number; w: number; h: number; unit: string }[];
}

const CONFIGS = [
  { name: 'desktop', viewport: { width: 1280, height: 720 }, reduced: false },
  { name: 'desktop-reduced', viewport: { width: 1280, height: 720 }, reduced: true },
  { name: 'mobile', viewport: { width: 390, height: 844 }, reduced: false },
  { name: 'mobile-reduced', viewport: { width: 390, height: 844 }, reduced: true },
] as const;

async function startFight(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
}

/** Record every visible float's box every 40ms in the page itself. */
async function startSampler(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __fxLog: unknown[]; __fxT0: number };
    w.__fxLog = [];
    w.__fxT0 = performance.now();
    window.setInterval(() => {
      const floats = Array.from(document.querySelectorAll<HTMLElement>('.combat .float'))
        .filter((e) => getComputedStyle(e).display !== 'none')
        .map((e) => {
          const r = e.getBoundingClientRect();
          return {
            text: e.textContent ?? '',
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            unit: e.closest<HTMLElement>('.unit')?.dataset.uid ?? '',
            // opacity-gated: a label at the start/end of its fade is not readable yet
            o: Number(getComputedStyle(e).opacity),
          };
        })
        .filter((f) => (f as { o: number }).o > 0.5);
      w.__fxLog.push({ t: Math.round(performance.now() - w.__fxT0), floats });
    }, 40);
  });
}

const readLog = (page: Page): Promise<Sample[]> =>
  page.evaluate(() => (window as unknown as { __fxLog: Sample[] }).__fxLog);

/** Worst pairwise overlap (px²) between two readable labels in any sample. */
function worstOverlap(log: Sample[]): { area: number; at: number; pair: string } {
  let worst = { area: 0, at: 0, pair: '' };
  for (const s of log) {
    for (let i = 0; i < s.floats.length; i++) {
      for (let j = i + 1; j < s.floats.length; j++) {
        const a = s.floats[i];
        const b = s.floats[j];
        const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (ox > 0 && oy > 0 && ox * oy > worst.area) {
          worst = { area: ox * oy, at: s.t, pair: `${a.text}@${a.unit} | ${b.text}@${b.unit}` };
        }
      }
    }
  }
  return worst;
}

for (const cfg of CONFIGS) {
  test.describe(`${cfg.name}`, () => {
    test.use({ viewport: cfg.viewport });

    test(`burst then wipe leaves no overlap or residue (${cfg.name})`, async ({ page }, info) => {
      test.setTimeout(180_000);
      if (cfg.reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await startFight(page);
      await startSampler(page);
      const frame = async (n: number): Promise<void> => {
        await page.screenshot({
          path: `test-results/fx-frames/${LABEL}-${cfg.name}-${String(n).padStart(3, '0')}.png`,
        });
      };
      let n = 0;
      await frame(n++);
      // Rapid end-turn burst: do not wait between clicks, each one is a fresh playEvents batch.
      const end = page.getByRole('button', { name: /End Turn/ });
      let clicks = 0;
      for (; clicks < 250 && !(await isOver(page)); clicks++) {
        if (await end.isEnabled()) await end.click({ timeout: 2000 }).catch(() => undefined);
        if (clicks < 6)
          await frame(n++); // timed sequence through the burst
        else await page.waitForTimeout(30);
      }
      await expect(result(page)).toBeVisible();
      await expect(result(page)).toHaveAttribute('data-outcome', 'lost');
      // Timed frames across the first 2.4s of the result: nothing may float over the dialog.
      for (let i = 0; i < 6; i++) {
        await page.waitForTimeout(400);
        await frame(n++);
        if (ASSERT) {
          const visible = await page.evaluate(
            () =>
              Array.from(document.querySelectorAll<HTMLElement>('.combat .float')).filter(
                (e) => getComputedStyle(e).display !== 'none',
              ).length,
          );
          expect(visible, `float over result at +${(i + 1) * 400}ms`).toBe(0);
        }
      }
      const log = await readLog(page);
      const worst = worstOverlap(log);
      info.annotations.push({
        type: 'fx',
        description: `${LABEL}/${cfg.name}: samples=${log.length} worstOverlapPx2=${Math.round(worst.area)} (${worst.pair})`,
      });
      console.log(
        `fx ${LABEL}/${cfg.name}: samples=${log.length} worstOverlapPx2=${Math.round(worst.area)} at=${worst.at}ms ${worst.pair}`,
      );
      if (worst.area > 0) {
        const s = log.find((x) => x.t === worst.at);
        console.log(`fx worst-sample ${JSON.stringify(s)}`);
      }
      if (ASSERT) expect(worst.area, `overlapping labels: ${worst.pair}`).toBeLessThan(40);

      // Continue still reaches the summary, and New Run keeps the same seed.
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByTestId('ending')).toBeVisible();
      await page.getByRole('button', { name: 'Read the record' }).click();
      await expect(page.getByTestId('run-summary')).toBeVisible();
      await expect(page.getByTestId('summary-seed')).toHaveText(SEED);
      await page.getByRole('button', { name: 'New Run' }).click();
      await expect(page.locator('.map-screen')).toBeVisible();
      await page.locator('.map-node.reachable[data-type="fight"]').first().click();
      await expect(page.locator('.combat')).toBeVisible();
      expect(await page.locator('.combat .float').count()).toBe(0);
    });
  });
}
