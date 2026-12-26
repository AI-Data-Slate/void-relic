import { expect, test, type Page } from '@playwright/test';

/** What a player must be able to read and reach on each common screen. */
const VIEWPORTS = [
  { tag: 'desktop', width: 1366, height: 768 },
  { tag: 'phone portrait', width: 390, height: 664 },
  { tag: 'phone landscape', width: 750, height: 342 },
] as const;
const MIN_TEXT_PX = 12;

/** Visible text in `root` smaller than the floor, and card or plate text that is cut off. */
function audit(page: Page, root: string): Promise<{ small: string[]; clipped: string[] }> {
  return page.evaluate(
    ([sel, min]) => {
      const small: string[] = [];
      const clipped: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
        const text = el.textContent?.trim();
        if (el.childElementCount || !text || !el.getClientRects().length) continue;
        if (el.closest('[aria-hidden="true"] svg, svg')) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (el.getBoundingClientRect().width > 1 && size < Number(min))
          small.push(`${el.className}: ${size}px`);
        if (el.matches('.card-text') && el.scrollHeight > el.clientHeight + 1)
          clipped.push(`${text} (${el.scrollHeight} > ${el.clientHeight})`);
      }
      return { small, clipped };
    },
    [root, MIN_TEXT_PX] as const,
  );
}

for (const vp of VIEWPORTS) {
  test.describe(vp.tag, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.tag !== 'desktop',
    });

    test('title: every control is on the first screen', async ({ page }) => {
      await page.goto('./');
      for (const sel of ['.new-button', '.daily-button', '.seed-input', '.sound-toggle']) {
        await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
      }
    });

    test('fight and reward: text is at least 12px and no card text is cut off', async ({
      page,
    }) => {
      await page.goto('./');
      await page.locator('.seed-input').fill('live-mvp-1');
      await page.locator('.new-button').click();
      await page.locator('.map-node.reachable[data-type="fight"]').first().click();
      await page.locator('.combat').waitFor();
      expect(await audit(page, '.combat')).toEqual({ small: [], clipped: [] });

      for (let step = 0; step < 300; step++) {
        if (await page.getByTestId('result').isVisible()) break;
        const card = page.locator('.card[data-playable="true"][data-target="enemy"]').first();
        if (!(await card.count())) {
          await page.getByRole('button', { name: /End Turn/ }).click();
          continue;
        }
        await card.click();
        if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true')
          await page.locator('.unit.targetable').first().click();
      }
      await page.getByRole('button', { name: 'Continue' }).click();
      await page.locator('.picker .card-tile').first().waitFor();
      expect(await audit(page, '.node-screen')).toEqual({ small: [], clipped: [] });
      const deck = await page.locator('.deck-button').boundingBox();
      expect(deck!.height).toBeGreaterThanOrEqual(44);
    });
  });
}
