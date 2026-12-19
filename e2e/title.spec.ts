import { expect, test, type Page } from '@playwright/test';
import { SAVE_KEY } from '../src/game/save';

const PHONE = { width: 390, height: 844 };
const DESKTOP = { width: 1440, height: 900 };
/** Screenshot label: `before` when run against the pre-VR10 title, `after` otherwise. */
const LABEL = process.env.VR10_LABEL ?? 'after';

/** Start a run, let it save through real play, and reload to the title with a resumable save. */
async function makeSave(page: Page): Promise<void> {
  await page.goto('/');
  await page.locator('.seed-input').fill('title-save');
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect
    .poll(() => page.evaluate((k) => localStorage.getItem(k) !== null, SAVE_KEY))
    .toBe(true);
  await page.reload();
}

function lum(rgb: number[]): number {
  const [r, g, b] = rgb.map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function ratio(a: number[], b: number[]): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

/** Parse the first rgb()/rgba() color from a computed style value. */
function parseRgb(v: string): number[] {
  const m = /rgba?\(([^)]+)\)/.exec(v);
  if (!m) throw new Error(`no color in ${v}`);
  return m[1]!
    .split(/[ ,/]+/)
    .filter(Boolean)
    .slice(0, 3)
    .map(Number);
}

async function styles(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const cs = getComputedStyle(el);
    return {
      color: cs.color,
      bg: cs.backgroundImage,
      bgColor: cs.backgroundColor,
      opacity: parseFloat(cs.opacity),
    };
  });
}

async function shoot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `test-results/vr10/${LABEL}-${name}.png` });
}

test('title screen renders at the deployed subpath and starts a run with a real click', async ({
  page,
}) => {
  await page.goto('/');
  const heading = page.getByRole('heading', { name: 'Void Relic' });
  await expect(heading).toBeVisible();
  await expect(page.getByRole('button', { name: 'Continue' })).toHaveCount(0);
  await expect(page.locator('.title-screen')).toHaveCSS('filter', /grit-film/);
  await page.screenshot({ path: 'test-results/title-screen.png', fullPage: true });

  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-node.reachable')).toHaveCount(3);
});

for (const [name, size] of [
  ['phone', PHONE],
  ['desktop', DESKTOP],
] as const) {
  test(`title without a save, ${name}: focus is visible and controls are 44px tall`, async ({
    page,
  }) => {
    await page.setViewportSize(size);
    await page.goto('/');
    await shoot(page, `${name}-nosave`);
    await page.keyboard.press('Tab');
    await expect(page.locator('.new-button')).toBeFocused();
    await shoot(page, `${name}-nosave-focus`);
    for (const sel of ['.new-button', '.seed-input']) {
      const box = await page.locator(sel).boundingBox();
      expect(box!.height, sel).toBeGreaterThanOrEqual(44);
    }
    const outline = await page.locator('.new-button').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { w: parseFloat(cs.outlineWidth), style: cs.outlineStyle };
    });
    expect(outline.style).not.toBe('none');
    expect(outline.w).toBeGreaterThanOrEqual(3);
  });

  test(`title with a save, ${name}: Continue is primary and focus shows`, async ({ page }) => {
    await page.setViewportSize(size);
    await makeSave(page);
    await expect(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    await shoot(page, `${name}-save`);
    await page.keyboard.press('Tab');
    await expect(page.locator('.continue-button')).toBeFocused();
    await shoot(page, `${name}-save-focus`);
    const box = await page.locator('.continue-button').boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
  });
}

test('title text meets 4.5:1 on its actual surfaces', async ({ page }) => {
  await makeSave(page);
  // Opaque samples of the title backdrop: dark stripes and the warm glow behind the card.
  const backdrops = [
    [20, 17, 14],
    [16, 14, 12],
    [60, 44, 24],
  ];

  // Buttons: text against every stop of the button's own gradient.
  for (const sel of ['.continue-button', '.new-button']) {
    const s = await styles(page, sel);
    const stops = [...s.bg.matchAll(/rgb\([^)]+\)/g)].map((m) => parseRgb(m[0]));
    if (stops.length === 0) stops.push(parseRgb(s.bgColor));
    const text = parseRgb(s.color);
    for (const stop of stops) {
      expect(ratio(text, stop), `${sel} ${s.color} on ${stop}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Seed label, hint and tagline on the backdrop, blended when translucent.
  for (const sel of ['.seed-field', '.title-hint', '.title-tagline']) {
    const s = await styles(page, sel);
    const c = parseRgb(s.color);
    for (const b of backdrops) {
      const eff = c.map((v, i) => v * s.opacity + b[i]! * (1 - s.opacity));
      expect(ratio(eff, b), `${sel} on ${b}`).toBeGreaterThanOrEqual(4.5);
    }
  }
  // Seed input text and placeholder against the input's own surface.
  const field = await styles(page, '.seed-input');
  const surface = parseRgb(field.bgColor);
  expect(ratio(parseRgb(field.color), surface)).toBeGreaterThanOrEqual(4.5);
  const ph = await page
    .locator('.seed-input')
    .evaluate((el) => getComputedStyle(el, '::placeholder').color);
  expect(ratio(parseRgb(ph), surface), `placeholder ${ph}`).toBeGreaterThanOrEqual(4.5);
});

test('seeded Enter starts exactly one run and does not activate a map node', async ({ page }) => {
  await page.goto('/');
  await page.locator('.seed-input').fill('enter-seed');
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
  // Leave time for a stray keypress/keyup to activate the focused node, then confirm we stayed.
  await page.waitForTimeout(400);
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-node.reachable')).toHaveCount(3);
  await expect(page.locator('.combat-screen')).toHaveCount(0);
  const seed = await page.evaluate(
    (k) => JSON.parse(localStorage.getItem(k) ?? '{}').run?.seed,
    SAVE_KEY,
  );
  expect(seed).toBe('enter-seed');
});

test('Continue resumes the saved run by pointer and by keyboard', async ({ page }) => {
  await makeSave(page);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-node.reachable')).toHaveCount(3);

  await page.reload();
  await page.keyboard.press('Tab');
  await expect(page.locator('.continue-button')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page.locator('.map-screen')).toBeVisible();
  await expect(page.locator('.map-node.reachable')).toHaveCount(3);
});

test('icon link is base-aware and serves SVG, not HTML, with no favicon 404', async ({ page }) => {
  const failures: string[] = [];
  page.on('response', (r) => {
    if (r.status() >= 400) failures.push(`${r.status()} ${r.url()}`);
  });
  await page.goto('/');
  const href = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(href).toMatch(/favicon\.svg$/);
  const url = new URL(href!, page.url());
  expect(url.pathname.startsWith(new URL(page.url()).pathname)).toBe(true);
  const res = await page.request.get(url.toString());
  expect(res.status()).toBe(200);
  expect(res.headers()['content-type']).toContain('image/svg+xml');
  expect(await res.text()).toMatch(/^\s*<svg[\s>]/);
  expect(failures).toEqual([]);
});

test('reduced motion keeps the title still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('.title-name')).toHaveCSS('animation-name', 'none');
});
