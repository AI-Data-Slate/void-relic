import { readdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { result } from './combat-helpers';

/**
 * The five Brood threats are shipped art (`public/art/<id>.svg`), not the generated bug
 * stand-in. Scenes are reached from the title screen with real input on fixed seeds; the art is
 * fetched through the page's BASE_URL (`VITE_BASE=/void-relic/` proves the Pages subpath) and
 * screenshots go to `test-results/brood-art-<label>/`.
 *
 * `ART_LABEL=before` is used once against `origin/main` (no brood art) for the baseline: it
 * skips the shipped-art assertions but keeps the same screenshots.
 */
const LABEL = process.env.ART_LABEL ?? 'after';
const SHIPPED = LABEL !== 'before';
const IDS = ['skitterling', 'spitter', 'burrower', 'carapaceBrute', 'broodMother'] as const;
const GROUPS = ['head', 'arms', 'weapon', 'torso'] as const;
const SPITTER_SEED = 'brood-2'; // first fight: spitterNest (2 Skitterlings + Spitter)
const BURROWER_SEED = 'brood-5'; // first fight: floorAmbush (Burrower arrives on turn 2)
const ELITE_SEED = process.env.ELITE_SEED ?? 'brood-elite-0';

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x844', width: 390, height: 844 },
] as const;

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/brood-art-${LABEL}/${name}.png` });

/** Record every `/art/<id>.svg` response so we can prove it came over HTTP under BASE_URL. */
function watchArt(page: Page) {
  const seen = new Map<string, { status: number; type: string; url: string }>();
  const failures: string[] = [];
  page.on('response', (res) => {
    const m = /\/art\/([A-Za-z]+)\.svg$/.exec(new URL(res.url()).pathname);
    if (m) {
      seen.set(m[1], {
        status: res.status(),
        type: res.headers()['content-type'] ?? '',
        url: res.url(),
      });
    }
    if (res.status() >= 400 && /\/art\//.test(res.url())) failures.push(res.url());
  });
  return { seen, failures };
}

/** Win the open fight with real clicks; card choice comes from the read-only `__vr_ai_pick` hook. */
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

async function startRun(page: Page, seed: string): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill(seed);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
}

async function enterFirstFight(page: Page): Promise<void> {
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
}

/** Every brood unit currently on stage shows the shipped puppet, never the stand-in. */
async function expectShipped(page: Page, ids: readonly string[]): Promise<void> {
  for (const id of ids) {
    const svg = page.locator(`.unit.enemy[data-def="${id}"] .puppet svg`).first();
    await expect(svg).toBeVisible();
    if (SHIPPED) {
      await expect(svg).not.toHaveClass(/placeholder/);
      await expect(svg).toHaveAttribute('viewBox', '-10 10 120 150');
    }
  }
}

/** After the stage flip, each enemy's head must face left: head centre is left of torso centre. */
async function expectHeadsLeading(page: Page): Promise<void> {
  if (!SHIPPED) return; // the baseline stand-ins are not authored to this rule
  const rows = await page.locator('.unit.enemy .puppet svg').evaluateAll((svgs) =>
    svgs.map((svg) => {
      const head = svg.querySelector('#head')?.getBoundingClientRect();
      const torso = svg.querySelector('#torso')?.getBoundingClientRect();
      return head && torso
        ? { head: head.left + head.width / 2, torso: torso.left + torso.width / 2 }
        : null;
    }),
  );
  for (const r of rows) {
    if (!r) continue;
    expect(r.head, 'head is mirrored away from the party').toBeLessThanOrEqual(r.torso + 1);
  }
}

test.describe('static art files', () => {
  test.skip(!SHIPPED, 'baseline run has no shipped brood art');

  test('five case-sensitive, original, transparent SVG files', () => {
    const files = readdirSync('public/art');
    for (const id of IDS) expect(files, `${id}.svg exists with exact case`).toContain(`${id}.svg`);
    for (const id of IDS) {
      const svg = readFileSync(`public/art/${id}.svg`, 'utf8');
      expect(svg).toMatch(/viewBox="-10 10 120 150"/);
      for (const g of GROUPS) expect(svg, `${id} #${g}`).toMatch(new RegExp(`<g id="${g}"`));
      expect(svg).not.toMatch(/<script|<image|<foreignObject|xlink:href|href=|@import|<style/i);
      expect(svg).not.toMatch(/\burl\(/i);
      expect(svg).not.toMatch(/<rect/i); // no opaque backing card
      const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
      expect(new Set(ids).size, `${id} has duplicate ids`).toBe(ids.length);
      for (const i of ids) expect(['head', 'arms', 'weapon', 'torso', 'legs']).toContain(i);
    }
  });
});

test.describe('render sheet and silhouettes', () => {
  test.skip(!SHIPPED, 'baseline run has no shipped brood art');

  test('all five fetch over BASE_URL, stay distinct, inside the viewBox, heads lead right', async ({
    page,
  }) => {
    const art = watchArt(page);
    await page.goto('/');
    const base = new URL(page.url()).pathname; // '/' locally, '/void-relic/' under VITE_BASE
    // Fetch through the page origin + base path (the same URL shape `loadPuppet` builds).
    const fetched: Record<string, { status: number; type: string; text: string }> = {};
    for (const id of IDS) {
      const res = await page.request.get(`${base}art/${id}.svg`);
      fetched[id] = {
        status: res.status(),
        type: res.headers()['content-type'] ?? '',
        text: await res.text(),
      };
      expect(res.url(), `${id} requested under ${base}`).toContain(`${base}art/${id}.svg`);
      expect(fetched[id].status).toBe(200);
      expect(fetched[id].type).toMatch(/svg/);
      expect(fetched[id].text).toMatch(/^\s*<svg[\s>]/);
    }
    // Case-sensitive: a wrong-case name must not resolve to the SVG.
    const wrong = await page.request.get(`${base}art/carapacebrute.svg`);
    expect(wrong.headers()['content-type'] ?? '').not.toMatch(/svg/);

    // Render sheet: the five files side by side on a stage-like backing, flipped as in combat.
    await page.setViewportSize({ width: 1200, height: 420 });
    await page.evaluate(
      (files) => {
        document.body.innerHTML = '';
        document.body.style.cssText = 'margin:0;background:#1c1a1f;';
        const row = document.createElement('div');
        row.id = 'sheet';
        row.style.cssText = 'display:flex;gap:16px;padding:16px;align-items:flex-end';
        for (const [id, text] of Object.entries(files)) {
          const cell = document.createElement('figure');
          cell.style.cssText = 'margin:0;color:#e9dcb4;font:12px sans-serif;text-align:center';
          cell.dataset.id = id;
          const body = document.createElement('div');
          body.style.cssText = 'width:200px;height:250px';
          body.innerHTML = text; // our own repo SVG, fetched above
          const svg = body.querySelector('svg') as SVGSVGElement;
          svg.setAttribute('width', '200');
          svg.setAttribute('height', '250');
          svg.style.cssText = 'transform:scaleX(-1);overflow:visible'; // as the stage flips enemies
          cell.append(
            body,
            Object.assign(document.createElement('figcaption'), { textContent: id }),
          );
          row.append(cell);
        }
        document.body.append(row);
      },
      Object.fromEntries(IDS.map((id) => [id, fetched[id].text])),
    );
    await shot(page, 'render-sheet');

    const boxes = await page.locator('#sheet svg').evaluateAll((svgs) =>
      svgs.map((svg) => {
        const b = (svg as SVGSVGElement).getBBox();
        const head = (svg.querySelector('#head') as SVGGraphicsElement).getBBox();
        const torso = (svg.querySelector('#torso') as SVGGraphicsElement).getBBox();
        return {
          x: b.x,
          y: b.y,
          r: b.x + b.width,
          b: b.y + b.height,
          w: Math.round(b.width),
          h: Math.round(b.height),
          headCx: head.x + head.width / 2,
          torsoCx: torso.x + torso.width / 2,
          torsoW: Math.round(torso.width),
        };
      }),
    );
    boxes.forEach((b, i) => {
      const id = IDS[i];
      // Nothing is clipped by the viewBox, and nothing is a tiny speck.
      expect(b.x, `${id} left`).toBeGreaterThanOrEqual(-10);
      expect(b.y, `${id} top`).toBeGreaterThanOrEqual(10);
      expect(b.r, `${id} right`).toBeLessThanOrEqual(110);
      expect(b.b, `${id} bottom`).toBeLessThanOrEqual(160);
      expect(b.h, `${id} height`).toBeGreaterThan(55);
      // Native right-facing: the head leads on the right, so the stage flip points it left.
      expect(b.headCx, `${id} head leads right`).toBeGreaterThanOrEqual(b.torsoCx);
    });
    // Distinct posture: all five footprints differ, the Mother is the tallest, the Brute the
    // widest, the Skitterling lower than the three tall silhouettes.
    expect(new Set(boxes.map((b) => `${b.w}x${b.h}`)).size).toBe(5);
    const by = (id: (typeof IDS)[number]) => boxes[IDS.indexOf(id)];
    expect(by('broodMother').h).toBeGreaterThan(
      Math.max(...IDS.filter((i) => i !== 'broodMother').map((i) => by(i).h)),
    );
    expect(by('carapaceBrute').torsoW).toBeGreaterThan(
      Math.max(...IDS.filter((i) => i !== 'carapaceBrute').map((i) => by(i).torsoW)),
    );
    for (const taller of ['spitter', 'carapaceBrute', 'broodMother'] as const) {
      expect(by('skitterling').h, `skitterling is lower than ${taller}`).toBeLessThan(by(taller).h);
    }
    expect(art.failures).toEqual([]);
  });
});

for (const vp of VIEWPORTS) {
  test.describe(`${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test(`Spitter beside Skitterlings: idle, targeted, hit, reduced motion`, async ({ page }) => {
      const art = watchArt(page);
      await startRun(page, SPITTER_SEED);
      await enterFirstFight(page);
      await expect(page.locator('.unit.enemy[data-def="spitter"]')).toHaveCount(1);
      await expect(page.locator('.unit.enemy[data-def="skitterling"]')).toHaveCount(2);
      await expectShipped(page, ['spitter', 'skitterling']);
      if (SHIPPED) {
        for (const id of ['spitter', 'skitterling']) {
          expect(art.seen.get(id), `${id}.svg`).toMatchObject({ status: 200 });
          expect(art.seen.get(id)?.type).toMatch(/svg/);
        }
        expect(art.failures).toEqual([]);
      }
      await expectHeadsLeading(page);
      await shot(page, `spitter-skitterlings-${vp.name}-idle`);

      // Targeted, then a real hit on a Skitterling.
      await page.locator('.card[data-playable="true"][data-target="enemy"]').first().click();
      await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');
      await shot(page, `spitter-skitterlings-${vp.name}-targeted`);
      await page.locator('.unit.targetable').first().click();
      await page.waitForTimeout(160);
      await shot(page, `spitter-skitterlings-${vp.name}-hit`);
      await expectHeadsLeading(page);
    });

    test(`Spitter beside Skitterlings under reduced motion`, async ({ browser }) => {
      const ctx = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        reducedMotion: 'reduce',
        baseURL: test.info().project.use.baseURL,
      });
      const page = await ctx.newPage();
      await startRun(page, SPITTER_SEED);
      await enterFirstFight(page);
      await expectShipped(page, ['spitter', 'skitterling']);
      await expectHeadsLeading(page);
      await shot(page, `spitter-skitterlings-${vp.name}-reduced-motion`);
      await ctx.close();
    });

    test(`Burrower arrival`, async ({ page }) => {
      const art = watchArt(page);
      await startRun(page, BURROWER_SEED);
      await enterFirstFight(page);
      await expect(page.locator('.unit.enemy[data-def="burrower"]')).toHaveCount(0);
      await shot(page, `burrower-${vp.name}-before-arrival`);
      for (let k = 0; k < 6; k++) {
        if (await page.locator('.unit.enemy[data-def="burrower"]').count()) break;
        await page.getByRole('button', { name: /End Turn/ }).click();
        await page.waitForTimeout(250);
      }
      await expect(page.locator('.unit.enemy[data-def="burrower"] .puppet svg')).toBeVisible();
      await expectShipped(page, ['burrower', 'skitterling']);
      if (SHIPPED) {
        expect(art.seen.get('burrower')).toMatchObject({ status: 200 });
        expect(art.failures).toEqual([]);
      }
      await expectHeadsLeading(page);
      await shot(page, `burrower-${vp.name}-arrival`);
    });

    test(`Elite scene`, async ({ page }) => {
      test.setTimeout(360_000);
      const art = watchArt(page);
      await startRun(page, ELITE_SEED);
      // Real play: win fights with the mouse until an elite node is reachable, then enter it.
      for (let nodes = 0; nodes < 8; nodes++) {
        const elite = page.locator('.map-node.reachable[data-type="elite"]').first();
        if (await elite.count()) {
          await elite.click();
          break;
        }
        const order = ['fight', 'event', 'shrine', 'shop'];
        const lit = page.locator('.map-node.reachable');
        const types = await lit.evaluateAll((els) =>
          els.map((e) => (e as HTMLElement).dataset.type ?? ''),
        );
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
      await page.evaluate(() => document.fonts.ready);
      const elites = page.locator(
        '.unit.enemy[data-def="carapaceBrute"], .unit.enemy[data-def="broodMother"]',
      );
      expect(await elites.count(), 'an elite is on stage').toBeGreaterThan(0);
      const def = (await elites.first().getAttribute('data-def')) as string;
      await expectShipped(page, [def]);
      if (SHIPPED) {
        expect(art.seen.get(def)).toMatchObject({ status: 200 });
        expect(art.failures).toEqual([]);
      }
      await expectHeadsLeading(page);
      await shot(page, `elite-${vp.name}-${def}-idle`);
      await page.locator('.card[data-playable="true"][data-target="enemy"]').first().click();
      await page.locator('.unit.targetable').first().click();
      await page.waitForTimeout(160);
      await shot(page, `elite-${vp.name}-${def}-hit`);
      await expect(result(page)).toBeHidden();
    });
  });
}
