import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { build } from 'vite';

/** What a player must be able to read and reach on each common screen. */
const VIEWPORTS = [
  { tag: 'desktop', width: 1366, height: 768 },
  { tag: 'phone portrait', width: 390, height: 664 },
  { tag: 'phone landscape', width: 750, height: 342 },
  { tag: 'small phone portrait', width: 320, height: 568 },
  { tag: 'small phone landscape', width: 568, height: 320 },
] as const;
const MIN_TEXT_PX = 12;
/** Wider serif fallback used to catch metrics like DejaVu Serif / Georgia on Linux CI. */
const WIDER_SERIF_CSS = ":root { --font-display: 'DejaVu Serif', Georgia, serif; }";

/** The app's own card renderers, bundled so the fit matrix draws cards exactly as the game does. */
let renderers = '';
test.beforeAll(async () => {
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('./readability-renderers.ts', import.meta.url)),
        formats: ['iife'],
        name: 'readabilityRenderers',
      },
    },
  });
  const [bundle] = Array.isArray(result) ? result : [result];
  if (!('output' in bundle!)) throw new Error('renderer bundle did not build');
  renderers = bundle.output[0].code;
});

/** Visible text in `root` smaller than the floor, and card or plate text that is cut off. */
function audit(page: Page, root: string): Promise<{ small: string[]; clipped: string[] }> {
  return page.evaluate(
    ([sel, min]) => {
      const small: string[] = [];
      const clipped: string[] = [];
      /** Is any of `el` outside the screen's sides or an ancestor that hides overflow? */
      const cut = (el: HTMLElement): boolean => {
        const r = el.getBoundingClientRect();
        if (r.left < -1 || r.right > window.innerWidth + 1) return true;
        for (let a = el.parentElement; a; a = a.parentElement) {
          const s = getComputedStyle(a);
          const box = a.getBoundingClientRect();
          if (s.overflowY === 'hidden' && (r.top < box.top - 1 || r.bottom > box.bottom + 1))
            return true;
        }
        return false;
      };
      for (const el of document.querySelectorAll<HTMLElement>(`${sel} *`)) {
        const text = el.textContent?.trim();
        if (el.childElementCount || !text || !el.getClientRects().length) continue;
        if (el.closest('[aria-hidden="true"] svg, svg')) continue;
        const size = parseFloat(getComputedStyle(el).fontSize);
        if (el.getBoundingClientRect().width > 1 && size < Number(min))
          small.push(`${el.className}: ${size}px`);
        if (el.matches('.card-text') && el.scrollHeight > el.clientHeight + 1)
          clipped.push(`${text} (${el.scrollHeight} > ${el.clientHeight})`);
        if (el.closest('.plate, .intent') && (el.scrollWidth > el.clientWidth + 1 || cut(el)))
          clipped.push(`unit: ${text}`);
      }
      return { small, clipped };
    },
    [root, MIN_TEXT_PX] as const,
  );
}

/** Every card and upgrade through the real renderers, in every state: which ones are cut off? */
async function misfits(page: Page, place: 'hand' | 'tiles'): Promise<string[]> {
  const loaded = await page.evaluate(() =>
    Boolean((window as unknown as { readabilityRenderers?: unknown }).readabilityRenderers),
  );
  if (!loaded) await page.addScriptTag({ content: renderers });
  return page.evaluate((place) => {
    const api = (
      window as unknown as {
        readabilityRenderers: {
          handStates(): { label: string; el: HTMLElement }[];
          tileStates(): { label: string; host: string; el: HTMLElement }[];
        };
      }
    ).readabilityRenderers;
    const out: string[] = [];
    const check = (label: string, card: HTMLElement): void => {
      const text = card.querySelector<HTMLElement>('.card-text')!;
      const box = card.getBoundingClientRect();
      const spill = [...card.querySelectorAll<HTMLElement>(':scope > span:not(.card-reason)')]
        .filter((e) => e.getClientRects().length && !e.matches('.card-cost, .deck-count'))
        .filter((e) => e.getBoundingClientRect().bottom > box.bottom + 1);
      if (text.scrollHeight > text.clientHeight + 1 || spill.length)
        out.push(`${label} (${text.scrollHeight} > ${text.clientHeight}, spill ${spill.length})`);
      if (!card.querySelector('.card-type')!.getClientRects().length)
        out.push(`${label}: no type line`);
    };
    if (place === 'hand') {
      const hand = document.querySelector<HTMLElement>('.hand')!;
      const seed = [...hand.children];
      while (seed.length < 6) seed.push(seed[0]!.cloneNode(true) as Element);
      const others = seed.slice(1, 6);
      for (const { label, el } of api.handStates()) {
        hand.replaceChildren(el);
        check(label, el);
        const console_ = hand.getBoundingClientRect();
        if (console_.bottom > window.innerHeight + 1) out.push(`${label}: hand below the screen`);

        // Fill a full six-card hand and check both the first and sixth slots so crowded card
        // widths and wider shortcut digits are both exercised.
        const key = el.querySelector('.card-key')!;
        for (const slot of [0, 5] as const) {
          key.textContent = String(slot + 1);
          const dealt = [...others];
          dealt.splice(slot, 0, el);
          hand.replaceChildren(...dealt);
          const tag = `${label} dealt[${slot + 1}/6]`;
          check(tag, el);
          const title = document.createRange();
          title.selectNodeContents(el.querySelector('.card-name')!);
          const lines = [...title.getClientRects()];
          if (!lines.length) out.push(`${tag}: no title`);
          const card = el.getBoundingClientRect();
          if (lines.some((r) => r.right > card.right + 0.5 || r.left < card.left - 0.5))
            out.push(`${tag}: title outside card`);
          for (const selector of ['.card-cost', '.card-key']) {
            const b = el.querySelector(selector)!.getBoundingClientRect();
            for (const r of lines) {
              if (
                Math.min(r.right, b.right) > Math.max(r.left, b.left) &&
                Math.min(r.bottom, b.bottom) > Math.max(r.top, b.top)
              )
                out.push(`${tag}: title overlaps ${selector}`);
            }
          }
        }
      }
      return out;
    }
    const stage = document.createElement('div');
    stage.innerHTML = `
      <main class="node-screen"><section class="node-panel">
        <div class="tile-row shelf" data-host="shelf"></div>
        <div class="picker"><div class="tile-row" data-host="picker"></div></div>
        <div class="deck-grid" data-host="deck"></div>
      </section></main>
      <section class="end-card summary-card parchment-card">
        <div class="summary-deck" data-host="summary"></div>
      </section>`;
    document.body.replaceChildren(stage);
    for (const { label, host, el } of api.tileStates()) {
      const row = stage.querySelector<HTMLElement>(`[data-host="${host}"]`)!;
      row.replaceChildren(el);
      check(label, el);
    }
    return out;
  }, place);
}

async function openFight(page: Page): Promise<void> {
  await page.goto('./');
  await page.locator('.seed-input').fill('live-mvp-1');
  await page.locator('.new-button').click();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await page.locator('.combat .card').first().waitFor();
  await page.evaluate(() => document.fonts.ready);
}

for (const [width, height] of [
  [1366, 768],
  [1280, 720],
  [1101, 545],
  [1100, 545],
  [1024, 768],
  [844, 390],
  [750, 342],
  [667, 375],
  [568, 320],
  [390, 844],
  [360, 640],
  [320, 568],
] as const) {
  test(`every card and upgrade fits a hand card at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await openFight(page);
    expect(await misfits(page, 'hand')).toEqual([]);
    await page.addStyleTag({ content: WIDER_SERIF_CSS });
    await page.evaluate(() => document.fonts.ready);
    expect(await misfits(page, 'hand')).toEqual([]);
    await page.close();
  });

  test(`every card and upgrade fits a tile at ${width}x${height}`, async ({ browser }) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await openFight(page);
    expect(await misfits(page, 'tiles')).toEqual([]);
    await page.close();
  });
}

test('compact single-enemy hand keeps long titles clear of the price and shortcut', async ({
  page,
}) => {
  await page.setViewportSize({ width: 305, height: 290 });
  await page.goto('./');
  await page.addScriptTag({ content: renderers });
  await page.evaluate(() => {
    const { readabilityRenderers } = window as unknown as {
      readabilityRenderers: { mountFight(id: string, stress: boolean): void };
    };
    readabilityRenderers.mountFight('vaultWarden', true);
  });
  await expect(page.locator('.enemies .unit')).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready);
  expect(await misfits(page, 'hand')).toEqual([]);
});

/**
 * Mount every encounter and report plates and intents that are off the battlefield, under
 * something else, or overlapping each other.
 */
async function covered(page: Page, stress: boolean): Promise<string[]> {
  await page.addScriptTag({ content: renderers });
  return page.evaluate((stress) => {
    const api = (
      window as unknown as {
        readabilityRenderers: {
          encounterIds(): string[];
          mountFight(id: string, stress: boolean): void;
        };
      }
    ).readabilityRenderers;
    const out: string[] = [];
    let sawCorrode = false;
    for (const id of api.encounterIds()) {
      api.mountFight(id, stress);
      const stage = document.querySelector('.stage')!.getBoundingClientRect();
      const boxes = [...document.querySelectorAll<HTMLElement>('.unit > .plate, .intent-btn')].map(
        (el) => ({
          el,
          r: el.getBoundingClientRect(),
          tag: `${el.closest<HTMLElement>('.unit')!.dataset.def} ${el.className}`,
        }),
      );
      // Art gives way only on screens with no room: with room, no puppet collapses.
      if (window.innerHeight >= 660)
        for (const art of document.querySelectorAll<HTMLElement>('.unit .puppet'))
          if (art.getBoundingClientRect().height < 24)
            out.push(`${id}: ${art.closest<HTMLElement>('.unit')!.dataset.def} art collapsed`);
      // A 44px target can fit while the sign or last digit spills into its neighbour.
      // Test the rendered lines, not just the bounds of their flex item.
      for (const btn of document.querySelectorAll('.intent-btn')) {
        const box = btn.getBoundingClientRect();
        for (const chip of btn.querySelectorAll('.chip')) {
          const label = chip.querySelector('.num')!;
          const range = document.createRange();
          if (id === 'broodFlood' && label.textContent === 'Corrode 2') sawCorrode = true;
          const text = label.firstChild!;
          for (const match of text.textContent!.matchAll(/\S+/g)) {
            range.setStart(text, match.index);
            range.setEnd(text, match.index + match[0].length);
            if (range.getClientRects().length !== 1) out.push(`${id}: split ${match[0]}`);
          }
          range.selectNodeContents(label);
          const sign = chip.querySelector('svg')!.getBoundingClientRect();
          const lines = [...range.getClientRects()];
          if (!lines.length || parseFloat(getComputedStyle(label).fontSize) < 12)
            out.push(`${id}: unreadable intent ${label.textContent}`);
          for (const part of [sign, ...lines]) {
            if (
              !part.width ||
              !part.height ||
              part.left < box.left - 0.5 ||
              part.right > box.right + 0.5 ||
              part.top < box.top - 0.5 ||
              part.bottom > box.bottom + 0.5
            )
              out.push(
                `${id}: ${label.textContent} outside intent x${part.left.toFixed(1)}-${part.right.toFixed(1)} in ${box.left.toFixed(1)}-${box.right.toFixed(1)}`,
              );
          }
        }
      }
      // On the fifth enemy the HP number used to wrap underneath a fixed-height bar.
      for (const text of document.querySelectorAll('.unit .bar-text')) {
        const plate = text.closest('.plate')!;
        const bounds = plate.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(text);
        const r = range.getBoundingClientRect();
        const name = plate.querySelector('.unit-name')!.getBoundingClientRect();
        if (
          range.getClientRects().length !== 1 ||
          r.left < bounds.left - 0.5 ||
          r.right > bounds.right + 0.5 ||
          r.bottom > bounds.bottom + 0.5 ||
          r.top < name.bottom - 1 ||
          parseFloat(getComputedStyle(text).fontSize) < 12
        )
          out.push(`${id}: ${text.textContent} split or outside its plate`);
      }
      const message = document.querySelector('.status-line')!.getBoundingClientRect();
      for (const part of document.querySelectorAll('.unit .badge')) {
        const r = part.getBoundingClientRect();
        if (!r.height || !r.width || r.bottom > message.top + 0.1)
          out.push(`${id}: ${part.textContent} badge missing or below message`);
      }
      boxes.forEach(({ el, r, tag }, i) => {
        if (
          r.left < -1 ||
          r.right > window.innerWidth + 1 ||
          r.top < stage.top - 1 ||
          r.bottom > stage.bottom + 1
        )
          out.push(
            `${id}: ${tag} off the battlefield x${Math.round(r.left)}-${Math.round(r.right)} y${Math.round(r.top)}-${Math.round(r.bottom)} stage y${Math.round(stage.top)}-${Math.round(stage.bottom)} unit ${JSON.stringify(el.closest('.unit')!.getBoundingClientRect())} side ${JSON.stringify(el.closest('.side')!.getBoundingClientRect())}`,
          );
        else if (
          [0.15, 0.5, 0.85].some((fx) =>
            [0.2, 0.5, 0.8].some(
              (fy) =>
                !el.contains(
                  document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy),
                ),
            ),
          )
        )
          out.push(`${id}: ${tag} covered`);
        for (const other of boxes.slice(i + 1))
          if (
            r.left < other.r.right - 1 &&
            other.r.left < r.right - 1 &&
            r.top < other.r.bottom - 1 &&
            other.r.top < r.bottom - 1
          )
            out.push(`${id}: ${tag} overlaps ${other.tag}`);
      });
    }
    if (!sawCorrode) out.push('Missing Brood Flood Corrode 2 intent');
    return out;
  }, stress);
}

for (const [width, height] of [
  [1366, 768],
  [1280, 720],
  [1101, 545],
  [1024, 768],
  [844, 390],
  [750, 342],
  [667, 375],
  [568, 320],
  [390, 844],
  [390, 664],
  [375, 757],
  [360, 740],
  [320, 700],
  [320, 701],
  [320, 801],
  [360, 701],
  [360, 640],
  [320, 568],
  [320, 520],
] as const) {
  for (const stress of [false, true]) {
    test(`every fight keeps plates and intents clear at ${width}x${height}${stress ? ', busy' : ''}`, async ({
      browser,
    }) => {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto('./');
      await page.evaluate(() => document.fonts.ready);
      expect(await covered(page, stress)).toEqual([]);
      await page.close();
    });
  }
}

test('six cards in short landscape: all of the last one is on screen', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 844, height: 390 } });
  await openFight(page);
  await page.addScriptTag({ content: renderers });
  const checkSix = (): Promise<string[]> =>
    page.evaluate(() => {
      const api = (
        window as unknown as {
          readabilityRenderers: {
            encounterIds(): string[];
            mountFight(id: string, stress: boolean): void;
          };
        }
      ).readabilityRenderers;
      const out: string[] = [];
      const inspect = (label: string): void => {
        const hand = document.querySelector<HTMLElement>('.hand')!;
        while (hand.children.length < 6) hand.append(hand.children[0]!.cloneNode(true));
        const last = hand.children[5]!;
        const r = last.getBoundingClientRect();
        const overRight = Math.max(0, Math.round(r.right - hand.getBoundingClientRect().right));
        const scroll = hand.scrollWidth - hand.clientWidth;
        const clear = [r.left + 2, r.right - 2].every((x) =>
          last.contains(document.elementFromPoint(x, r.top + r.height / 2)),
        );
        if (overRight !== 0 || scroll !== 0 || !clear)
          out.push(`${label}: overRight=${overRight} scroll=${scroll} clear=${clear}`);
      };
      inspect('opening fight');
      for (const id of api.encounterIds()) {
        api.mountFight(id, true);
        inspect(id);
      }
      return out;
    });
  expect(await checkSix()).toEqual([]);
  await page.addStyleTag({ content: WIDER_SERIF_CSS });
  await page.evaluate(() => document.fonts.ready);
  expect(await checkSix()).toEqual([]);
  await page.close();
});

test('sound button and HUD stay clear and on screen across short-screen breakpoints', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const boundaries = [
    [320, 320],
    [320, 360],
    [320, 361],
    [320, 520],
    [320, 568],
    [360, 360],
    [360, 361],
    [480, 320],
    [480, 361],
    [540, 320],
    [541, 320],
    [541, 360],
    [568, 320],
    [568, 361],
    [600, 390],
    [640, 320],
    [640, 360],
    [640, 361],
    [640, 520],
    [641, 320],
    [641, 360],
    [641, 361],
    [641, 520],
    [641, 521],
    [750, 342],
    [844, 390],
  ] as const;
  const page = await browser.newPage({ viewport: { width: 568, height: 361 } });
  await page.goto('./');
  await page.addScriptTag({ content: renderers });
  await page.addStyleTag({ content: WIDER_SERIF_CSS });
  await page.evaluate(() => document.fonts.ready);

  const out: string[] = [];
  for (const [width, height] of boundaries) {
    await page.setViewportSize({ width, height });
    const bad = await page.evaluate((widerCss) => {
      const api = (
        window as unknown as {
          readabilityRenderers: {
            encounterIds(): string[];
            mountFight(id: string, stress: boolean): void;
          };
        }
      ).readabilityRenderers;
      const widerStyle = [...document.querySelectorAll('style')].find(
        (s) => s.textContent === widerCss,
      )!;
      const issues: string[] = [];
      const overlaps = (a: DOMRect, b: DOMRect): number => {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 0.5 && h > 0.5 ? w : 0;
      };
      const soundStates = [
        { label: 'Sound: Off', state: 'off', pressed: 'false' },
        { label: 'Sound: On', state: 'on', pressed: 'true' },
        { label: 'Sound: unavailable', state: 'unavailable', pressed: null },
      ] as const;
      for (const id of api.encounterIds()) {
        for (const stress of [false, true]) {
          api.mountFight(id, stress);
          const hud = document.querySelector<HTMLElement>('.hud')!;
          const title = document.querySelector<HTMLElement>('.hud-title')!;
          const enc = document.querySelector<HTMLElement>('.enc-name')!;
          const turn = document.querySelector<HTMLElement>('.turn')!;
          const btn = document.querySelector<HTMLElement>('.hud-title .sound-toggle')!;
          const dread = document.querySelector<HTMLElement>('.dread')!;
          const dreadLabel = document.querySelector<HTMLElement>('.dread-label')!;
          const dreadBar = document.querySelector<HTMLElement>('.dread-bar')!;
          const dreadNum = document.querySelector<HTMLElement>('.dread-num')!;
          const relics = document.querySelector<HTMLElement>('.combat-relics')!;
          for (const wider of [false, true]) {
            widerStyle.disabled = !wider;
            for (const hideRelics of [false, true]) {
              relics.hidden = hideRelics;
              for (const s of soundStates) {
                btn.textContent = s.label;
                btn.dataset.state = s.state;
                if (s.pressed === null) {
                  btn.setAttribute('aria-disabled', 'true');
                  btn.removeAttribute('aria-pressed');
                } else {
                  btn.removeAttribute('aria-disabled');
                  btn.setAttribute('aria-pressed', s.pressed);
                }
                const tag = `${wider ? 'wider-serif' : 'default'} ${id}(${stress ? 'busy' : 'calm'},${hideRelics ? '0r' : '8r'},${s.state})`;
                const r = btn.getBoundingClientRect();
                const tr = title.getBoundingClientRect();
                const er = enc.getBoundingClientRect();
                const turnR = turn.getBoundingClientRect();
                const dr = dread.getBoundingClientRect();
                const dlr = dreadLabel.getBoundingClientRect();
                const dbr = dreadBar.getBoundingClientRect();
                const dnr = dreadNum.getBoundingClientRect();
                const rr = hideRelics ? null : relics.getBoundingClientRect();

                if (
                  r.top < 0 ||
                  r.left < 0 ||
                  r.right > window.innerWidth ||
                  r.bottom > window.innerHeight
                ) {
                  issues.push(
                    `${tag}: sound out of viewport top=${r.top.toFixed(2)} left=${r.left.toFixed(2)} right=${r.right.toFixed(2)}/${window.innerWidth} bottom=${r.bottom.toFixed(2)}/${window.innerHeight}`,
                  );
                }
                if (hud.scrollWidth > window.innerWidth + 1) {
                  issues.push(`${tag}: hud scrollWidth=${hud.scrollWidth}/${window.innerWidth}`);
                }
                if (btn.scrollWidth > btn.clientWidth + 1 || r.width < 44) {
                  issues.push(
                    `${tag}: sound width=${r.width.toFixed(1)} scroll=${btn.scrollWidth}/${btn.clientWidth}`,
                  );
                }
                if (er.width < 24 || er.height < 12) {
                  issues.push(
                    `${tag}: enc-name collapsed ${er.width.toFixed(1)}x${er.height.toFixed(1)}`,
                  );
                }
                const pairs: [string, DOMRect, string, DOMRect][] = [
                  ['enc', er, 'turn', turnR],
                  ['enc', er, 'sound', r],
                  ['turn', turnR, 'sound', r],
                  ['sound', r, 'dread', dr],
                  ['sound', r, 'dread-label', dlr],
                  ['title', tr, 'dread', dr],
                  ['dread-label', dlr, 'dread-bar', dbr],
                  ['dread-bar', dbr, 'dread-num', dnr],
                ];
                if (rr) {
                  pairs.push(
                    ['sound', r, 'relics', rr],
                    ['title', tr, 'relics', rr],
                    ['dread', dr, 'relics', rr],
                  );
                }
                for (const [na, ra, nb, rb] of pairs) {
                  const ov = overlaps(ra, rb);
                  if (ov > 0) issues.push(`${tag}: ${na} overlaps ${nb} by ${ov.toFixed(2)}px`);
                }
                if (
                  r.right > tr.right + 1 ||
                  dr.right > window.innerWidth + 1 ||
                  (rr && rr.right > window.innerWidth + 1)
                ) {
                  issues.push(
                    `${tag}: HUD child overflow soundR=${r.right.toFixed(1)} titleR=${tr.right.toFixed(1)} dreadR=${dr.right.toFixed(1)} relicsR=${rr ? rr.right.toFixed(1) : 'none'}`,
                  );
                }
                for (const [name, target, box, owner] of [
                  ['enc-name', enc, er, enc],
                  ['turn', turn, turnR, turn],
                  ['dread-label', dreadLabel, dlr, dread],
                  ['dread-num', dreadNum, dnr, dread],
                  ['sound-toggle', btn, r, btn],
                ] as const) {
                  const hit = document.elementFromPoint(
                    box.left + Math.min(4, box.width / 2),
                    box.top + box.height / 2,
                  );
                  if (hit && !owner.contains(hit) && hit !== target) {
                    issues.push(`${tag}: ${name} covered by ${hit.className || hit.tagName}`);
                  }
                }
              }
            }
          }
        }
      }
      return issues;
    }, WIDER_SERIF_CSS);
    for (const b of bad) out.push(`${width}x${height} ${b}`);
  }

  expect(out).toEqual([]);
  await page.close();
});

for (const vp of VIEWPORTS) {
  test.describe(vp.tag, () => {
    test.use({
      viewport: { width: vp.width, height: vp.height },
      hasTouch: vp.tag !== 'desktop',
    });

    test('title: every control is on the first screen, with and without a save', async ({
      page,
    }) => {
      await page.goto('./');
      const controls = ['.new-button', '.daily-button', '.seed-input', '.sound-toggle'];
      for (const sel of controls) await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
      await page.locator('.new-button').click();
      await page.locator('.map-node.reachable').first().waitFor();
      await page.reload();
      for (const sel of ['.continue-button', ...controls])
        await expect(page.locator(sel)).toBeInViewport({ ratio: 1 });
    });

    test('fight and reward: text is at least 12px and no card text is cut off', async ({
      page,
    }) => {
      await openFight(page);
      await expect(page.locator('.hud-title .sound-toggle')).toBeInViewport({ ratio: 1 });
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
