import { expect, test, type Page } from '@playwright/test';
import { openFirstFight } from './combat-helpers';

/**
 * The three party puppets are shipped art (`public/art/<id>.svg`), not the generated
 * fallback. Everything is reached through the title screen with real input, the art is
 * fetched through the page's BASE_URL (so `VITE_BASE=/void-relic/` proves the Pages
 * subpath), and the specs write matched viewport screenshots to `test-results/party-art-*`.
 *
 * `ART_LABEL=before` is used once, against a tree with `public/art` moved away, to capture
 * the stand-in baseline; it skips the shipped-art assertions but keeps the screenshots.
 */
const LABEL = process.env.ART_LABEL ?? 'after';
const SHIPPED = LABEL !== 'before';
const HEROES = ['bastion', 'ferrum', 'nine'] as const;
const GROUPS = ['head', 'arms', 'weapon', 'torso'] as const;

const VIEWPORTS = [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '390x844', width: 390, height: 844 },
] as const;

test.use({ reducedMotion: 'reduce' });

const shot = (page: Page, name: string): Promise<Buffer> =>
  page.screenshot({ path: `test-results/party-art-${LABEL}/${name}.png` });

for (const vp of VIEWPORTS) {
  test(`party art ships as layered ink SVGs at ${vp.name}`, async ({ page }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    const artResponses = new Map<string, { status: number; type: string }>();
    const failures: string[] = [];
    page.on('response', (res) => {
      const m = /\/art\/([A-Za-z]+)\.svg$/.exec(new URL(res.url()).pathname);
      if (m) {
        artResponses.set(m[1], {
          status: res.status(),
          type: res.headers()['content-type'] ?? '',
        });
      }
      if (res.status() >= 400 && /\/art\//.test(res.url())) failures.push(res.url());
    });

    await openFirstFight(page);
    await page.evaluate(() => document.fonts.ready);
    for (const id of HEROES) {
      await expect(page.locator(`.unit.hero[data-def="${id}"] .puppet svg`)).toBeVisible();
    }

    if (SHIPPED) {
      // The files really came over HTTP under BASE_URL and are SVG, not an index fallback.
      for (const id of HEROES) {
        expect(artResponses.get(id), `${id}.svg response`).toMatchObject({ status: 200 });
        expect(artResponses.get(id)?.type).toMatch(/svg/);
        const svg = page.locator(`.unit.hero[data-def="${id}"] .puppet svg`);
        await expect(svg).not.toHaveClass(/placeholder/);
        await expect(svg).toHaveAttribute('viewBox', '-10 10 120 150');
        for (const g of GROUPS) await expect(svg.locator(`g#${g}`)).toHaveCount(1);
        // No executable or external content, no opaque backing rectangle.
        const markup = await svg.evaluate((el) => el.outerHTML);
        expect(markup).not.toMatch(/<script|<image|<foreignObject|xlink:href|href=|@import/i);
        expect(markup).not.toMatch(/\burl\((?!#)/i);
        expect(markup).not.toMatch(/\bid="(?!(head|arms|weapon|torso|legs)")/);
        // Painted, and the hero is not a flat white card.
        const box = await svg.evaluate((el) => (el as SVGSVGElement).getBBox().height);
        expect(box).toBeGreaterThan(60);
      }
      expect(failures, 'failed art requests').toEqual([]);
    }

    // The three silhouettes occupy distinct footprints (Nine hovers, Ferrum is tallest).
    const sizes = await Promise.all(
      HEROES.map((id) =>
        page.locator(`.unit.hero[data-def="${id}"] .puppet svg`).evaluate((el) => {
          const b = (el as SVGSVGElement).getBBox();
          return { w: Math.round(b.width), h: Math.round(b.height), y: Math.round(b.y) };
        }),
      ),
    );
    expect(new Set(sizes.map((s) => `${s.w}x${s.h}`)).size).toBe(3);

    // Labels stay readable: each nameplate sits outside its puppet's painted box.
    for (const id of HEROES) {
      const unit = page.locator(`.unit.hero[data-def="${id}"]`);
      const puppet = (await unit.locator('.puppet').boundingBox())!;
      const plate = (await unit.locator('.plate').boundingBox())!;
      expect(plate.y).toBeGreaterThanOrEqual(puppet.y + puppet.height - 4);
      await expect(unit.locator('.unit-name')).toBeVisible();
      const top = await unit.locator('.unit-name').evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return hit !== null && el.closest('.plate')?.contains(hit) === true;
      });
      expect(top, `${id} name is not covered`).toBe(true);
    }

    // Idle.
    await shot(page, `${vp.name}-idle`);
    // Targeted: select an enemy-target card with real input.
    await page.locator('.card[data-playable="true"][data-target="enemy"]').first().click();
    await expect(page.locator('.combat')).toHaveAttribute('data-targeting', 'true');
    for (const id of HEROES) {
      await expect(page.locator(`.unit.hero[data-def="${id}"] .puppet svg`)).toBeVisible();
    }
    await shot(page, `${vp.name}-targeted`);

    // Silhouette read: same frame with nameplates and enemy labels hidden (test-side CSS only).
    await page.addStyleTag({ content: '.plate,.intent{visibility:hidden!important}' });
    await shot(page, `${vp.name}-silhouettes`);
  });
}
