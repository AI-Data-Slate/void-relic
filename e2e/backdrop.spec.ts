import { expect, test, type Page } from '@playwright/test';
import { FIGHT_SEED, openFirstFight, result, winWithMouse } from './combat-helpers';

/**
 * The derelict backdrop is decorative: it must stay inert, hidden from assistive tech, static, and
 * must not break reachability of the units, cards or End Turn. Scenes are reached from the title
 * screen with real input on fixed seeds (normal `combat-map-2`, elite `brood-elite-0`, vault
 * `?route=short`). Screenshots go to `test-results/backdrop-<label>/`; `ART_LABEL=before` is used
 * once against the previous backdrop for matched baselines (structure assertions are skipped).
 */
const LABEL = process.env.ART_LABEL ?? 'after';
const NEW = LABEL !== 'before';
const ELITE_SEED = process.env.ELITE_SEED ?? 'brood-elite-0';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
] as const;

/** Console errors and failed HTTP responses (favicon 404 is pre-existing and owned by VR10). */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text()))
      errors.push(`console ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && !/favicon\.ico$/.test(r.url()))
      errors.push(`${r.status()} ${r.url()}`);
  });
  return errors;
}

async function winFight(page: Page): Promise<void> {
  for (let step = 0; step < 2000; step++) {
    if (!(await result(page).isHidden())) break;
    const pick = await page.evaluate(() => {
      const fn = (window as unknown as Record<string, unknown>).__vr_ai_pick as
        (() => { iid: number; targetId?: string } | null) | undefined;
      return fn ? fn() : null;
    });
    const card = pick
      ? page.locator(`.card[data-playable="true"][data-iid="${pick.iid}"]`).first()
      : null;
    if (!pick || !card || !(await card.count())) {
      await page.getByRole('button', { name: /End Turn/ }).click();
      continue;
    }
    await card.click();
    if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
      const target = pick.targetId
        ? page.locator(`.unit.targetable[data-uid="${pick.targetId}"]`).first()
        : page.locator('.unit.targetable').first();
      if (await target.count()) await target.click();
      else {
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: /End Turn/ }).click();
      }
    }
  }
  await expect(result(page)).toBeVisible();
}

async function startRun(page: Page, url: string, seed: string): Promise<void> {
  await page.goto(url);
  await page.locator('.seed-input').fill(seed);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
}

async function toElite(page: Page): Promise<void> {
  await startRun(page, '/', ELITE_SEED);
  for (let nodes = 0; nodes < 8; nodes++) {
    const elite = page.locator('.map-node.reachable[data-type="elite"]').first();
    if (await elite.count()) {
      await elite.click();
      break;
    }
    const order = ['fight', 'event', 'shrine', 'shop'];
    const types = await page
      .locator('.map-node.reachable')
      .evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.type ?? ''));
    const type = order.find((t) => types.includes(t)) ?? types[0];
    await page.locator(`.map-node.reachable[data-type="${type}"]`).first().click();
    for (let guard = 0; guard < 30 && !(await page.locator('.map-screen').count()); guard++) {
      if (await page.locator('.combat').count()) {
        await winFight(page);
        await page.getByRole('button', { name: 'Continue' }).click();
      } else if (await page.locator('.picker .card-tile').count()) {
        await page.locator('.picker .card-tile').first().click();
      } else if (await page.locator('.choice:not([disabled])').count()) {
        await page.locator('.choice:not([disabled])').first().click();
      } else if (await page.getByRole('button', { name: /Continue|Leave shop/ }).count()) {
        await page
          .getByRole('button', { name: /Continue|Leave shop/ })
          .first()
          .click();
      } else {
        await page.waitForTimeout(200);
      }
    }
  }
  await expect(page.locator('.combat')).toBeVisible();
}

async function toVault(page: Page): Promise<void> {
  await startRun(page, '/?route=short', 'vault-backdrop');
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await winWithMouse(page);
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

/** The backdrop is inert, hidden, static and leaves every interactive centre hit-testable. */
async function expectDecorative(page: Page): Promise<void> {
  const facts = await page.evaluate(() => {
    const bd = document.querySelector('.backdrop') as HTMLElement;
    const svg = bd.querySelector('svg') as SVGSVGElement;
    const tl = document.querySelector('.torchlight') as HTMLElement;
    const animated = document
      .getAnimations()
      .filter((a) => bd.contains((a.effect as KeyframeEffect | null)?.target ?? null)).length;
    const hits = [...document.querySelectorAll('.unit, .card, .end-turn')].flatMap((el) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) return []; // scrolled hand, tested elsewhere
      const top = document.elementFromPoint(x, y);
      return top && el.contains(top) ? [] : [`${el.className}`];
    });
    return {
      bdPointer: getComputedStyle(bd).pointerEvents,
      tlPointer: getComputedStyle(tl).pointerEvents,
      hidden: svg.getAttribute('aria-hidden'),
      external: /<image|<script|<foreignObject|href=|@import|<style|url\((?!#)/i.test(bd.innerHTML),
      animated,
      blocked: hits,
      overflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
  expect(facts.blocked, 'units, cards and End Turn stay hit-testable').toEqual([]);
  expect(facts.hidden).toBe('true');
  expect(facts.tlPointer).toBe('none');
  if (!NEW) return; // baseline: structural guarantees below belong to the new backdrop
  expect(facts.bdPointer).toBe('none');
  expect(facts.external).toBe(false);
  expect(facts.animated, 'no animation inside the backdrop').toBe(0);
  expect(facts.overflowX).toBeLessThanOrEqual(0);
  await expect(page.locator('.backdrop .bd-arch')).toHaveCount(1);
}

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/backdrop-${LABEL}/${name}.png` });

for (const vp of VIEWPORTS) {
  test.describe(`backdrop @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('normal fight', async ({ page }) => {
      const errors = watchErrors(page);
      await openFirstFight(page);
      expect(FIGHT_SEED).toBe('combat-map-2');
      await page.evaluate(() => document.fonts.ready);
      await expectDecorative(page);
      await shot(page, `normal-${vp.name}`);
      expect(errors).toEqual([]);
    });

    test('elite fight', async ({ page }) => {
      test.setTimeout(360_000);
      const errors = watchErrors(page);
      await toElite(page);
      await page.evaluate(() => document.fonts.ready);
      await expectDecorative(page);
      await shot(page, `elite-${vp.name}`);
      expect(errors).toEqual([]);
    });

    test('vault fight', async ({ page }) => {
      test.setTimeout(240_000);
      const errors = watchErrors(page);
      await toVault(page);
      await page.evaluate(() => document.fonts.ready);
      await expectDecorative(page);
      await shot(page, `vault-${vp.name}`);
      expect(errors).toEqual([]);
    });
  });
}

test('reduced motion stops the torch wash; backdrop stays static', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFirstFight(page);
  await expect(page.locator('.torchlight')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.backdrop')).toHaveCSS('animation-name', 'none');
  await expectDecorative(page);
});
