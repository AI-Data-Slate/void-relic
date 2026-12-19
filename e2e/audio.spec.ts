import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { SAVE_KEY } from '../src/game/save';
import { SFX_KEY } from '../src/ui/audio/pref';
import { FIGHT_SEED, openFirstFight, result, winWithMouse } from './combat-helpers';

/**
 * VR11 sound. Everything here is driven by real input. "Signal" assertions prove the cue bank
 * renders non-zero samples and that muting silences it; they say nothing about how it sounds,
 * which only a human listening can judge (recorded as NOT done in the PR).
 */

type Counters = { created: number; resumes: number; starts: number };
type Mode = 'ok' | 'reject' | 'absent' | 'storage-denied';

/** Wrap AudioContext in the page before any script runs so we can count real use. */
async function instrument(page: Page, mode: Mode = 'ok'): Promise<void> {
  await page.addInitScript({
    content: `(() => {
      const c = (window.__audio = { created: 0, resumes: 0, starts: 0 });
      const mode = ${JSON.stringify(mode)};
      if (mode === 'absent') {
        delete window.AudioContext;
        delete window.webkitAudioContext;
      } else if (window.AudioContext) {
        const Real = window.AudioContext;
        window.AudioContext = class extends Real {
          constructor() { super(); c.created++; }
          get state() { return mode === 'reject' ? 'suspended' : super.state; }
          resume() {
            c.resumes++;
            return mode === 'reject' ? Promise.reject(new Error('blocked')) : super.resume();
          }
          createOscillator() {
            const o = super.createOscillator();
            const s = o.start.bind(o);
            o.start = (...a) => { c.starts++; return s(...a); };
            return o;
          }
          createBufferSource() {
            const o = super.createBufferSource();
            const s = o.start.bind(o);
            o.start = (...a) => { c.starts++; return s(...a); };
            return o;
          }
        };
      }
      if (mode === 'storage-denied') {
        const get = Storage.prototype.getItem;
        const set = Storage.prototype.setItem;
        Storage.prototype.getItem = function (k) {
          if (k === ${JSON.stringify(SFX_KEY)}) throw new Error('denied');
          return get.call(this, k);
        };
        Storage.prototype.setItem = function (k, v) {
          if (k === ${JSON.stringify(SFX_KEY)}) throw new Error('denied');
          return set.call(this, k, v);
        };
      }
    })();`,
  });
}

const counters = (page: Page): Promise<Counters> =>
  page.evaluate(() => (window as unknown as { __audio: Counters }).__audio);
const toggle = (page: Page) => page.getByTestId('sound-toggle');
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), SFX_KEY);

function errors(page: Page): string[] {
  const out: string[] = [];
  page.on('pageerror', (e) => out.push(e.message));
  return out;
}

async function startRun(page: Page): Promise<void> {
  await page.locator('.seed-input').fill(FIGHT_SEED);
  await page.getByRole('button', { name: 'New Run' }).click();
  await expect(page.locator('.map-screen')).toBeVisible();
  await page.locator('.map-node.reachable[data-type="fight"]').first().click();
  await expect(page.locator('.combat')).toBeVisible();
}

/** Play one real card (and its target, if it needs one). */
async function playOneCard(page: Page): Promise<void> {
  const card = page.locator('.card[data-playable="true"]').first();
  await card.click();
  if ((await page.locator('.combat').getAttribute('data-targeting')) === 'true') {
    await page.locator('.unit.targetable').first().click();
  } else await card.click();
}

test.describe('sound: consent and persistence', () => {
  test('default off: no context, no sound, through a whole fight start', async ({ page }) => {
    const errs = errors(page);
    await instrument(page);
    await openFirstFight(page);
    await expect(toggle(page)).toHaveText('Sound: Off');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
    await playOneCard(page);
    await playOneCard(page).catch(() => undefined);
    expect(await counters(page)).toEqual({ created: 0, resumes: 0, starts: 0 });
    expect(await stored(page)).toBeNull();
    expect(errs).toEqual([]);
  });

  test('a real click opts in: one context, cues play, preference stored outside the save', async ({
    page,
  }) => {
    const errs = errors(page);
    await instrument(page);
    await page.goto('/');
    expect((await counters(page)).created).toBe(0);
    await toggle(page).click();
    await expect(toggle(page)).toHaveText('Sound: On');
    await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
    expect((await counters(page)).created).toBe(1);
    expect(await stored(page)).toBe('on');
    await startRun(page);
    await expect(toggle(page)).toHaveText('Sound: On'); // combat toggle follows the preference
    await playOneCard(page);
    await expect.poll(async () => (await counters(page)).starts).toBeGreaterThan(0);
    expect((await counters(page)).created).toBe(1);
    const save = await page.evaluate((k) => localStorage.getItem(k), SAVE_KEY);
    expect(save).not.toBeNull();
    expect(save).not.toContain('sfx');
    expect(SFX_KEY).not.toBe(SAVE_KEY);
    expect(errs).toEqual([]);
  });

  test('reload keeps the choice but waits for a gesture; Continue is that gesture', async ({
    page,
  }) => {
    await instrument(page);
    await page.goto('/');
    await toggle(page).click();
    await startRun(page);
    await page.reload();
    await expect(toggle(page)).toHaveText('Sound: On');
    expect((await counters(page)).created).toBe(0); // no gesture yet, no context
    await page.getByRole('button', { name: 'Continue' }).click();
    // The save is a pre-fight checkpoint, so Continue replays the fight we left.
    await expect(page.locator('.combat')).toBeVisible();
    expect((await counters(page)).created).toBe(1);
    await playOneCard(page);
    await expect.poll(async () => (await counters(page)).starts).toBeGreaterThan(0);
    expect((await counters(page)).created).toBe(1);
  });
});

test.describe('sound: mute', () => {
  test('mute mid-fight is immediate and the fight still ends', async ({ page }) => {
    const errs = errors(page);
    await instrument(page);
    await page.goto('/');
    await toggle(page).click();
    await startRun(page);
    let frozen = -1;
    await winWithMouse(page, async () => {
      await expect.poll(async () => (await counters(page)).starts).toBeGreaterThan(0);
      await toggle(page).click();
      await expect(toggle(page)).toHaveText('Sound: Off');
      frozen = (await counters(page)).starts;
    });
    await expect(result(page)).toBeVisible();
    expect(frozen).toBeGreaterThan(0);
    expect((await counters(page)).starts).toBe(frozen); // nothing after the mute, ending included
    expect(await stored(page)).toBe('off');
    expect(errs).toEqual([]);
  });

  test('with sound on, a played fight sounds more cues all the way to the ending', async ({
    page,
  }) => {
    await instrument(page);
    await page.goto('/');
    await toggle(page).click();
    await startRun(page);
    let mid = 0;
    await winWithMouse(page, async () => {
      mid = (await counters(page)).starts;
    });
    await expect(result(page)).toBeVisible();
    await expect.poll(async () => (await counters(page)).starts).toBeGreaterThan(mid);
    expect((await counters(page)).created).toBe(1);
  });

  test('keyboard flips the switch without playing a card', async ({ page }) => {
    await instrument(page);
    await openFirstFight(page);
    const sel = await page.locator('.card[data-playable="true"]').first();
    await sel.click(); // select a card so a stray Enter would play it
    await toggle(page).focus();
    await page.keyboard.press('Enter');
    await expect(toggle(page)).toHaveText('Sound: On');
    await page.keyboard.press('Space');
    await expect(toggle(page)).toHaveText('Sound: Off');
    await expect(page.locator('.combat')).toHaveAttribute('data-turn', '1');
    await expect(page.locator('.status-line')).not.toContainText('played');
    expect(await stored(page)).toBe('off');
  });
});

test.describe('sound: failure never blocks play', () => {
  for (const mode of ['reject', 'absent', 'storage-denied'] as const) {
    test(`${mode}: the fight is still winnable`, async ({ page }) => {
      const errs = errors(page);
      await instrument(page, mode);
      await page.goto('/');
      if (mode === 'absent') {
        await expect(toggle(page)).toHaveText('Sound: unavailable');
        await expect(toggle(page)).toHaveAttribute('aria-disabled', 'true');
        await toggle(page).click({ force: true }); // inert, no error
      } else {
        await toggle(page).click();
        await expect(toggle(page)).toHaveText('Sound: On');
      }
      await startRun(page);
      await winWithMouse(page);
      await expect(result(page)).toBeVisible();
      expect(await page.locator('.restart').isEnabled()).toBe(true);
      if (mode === 'reject') {
        const c = await counters(page);
        expect(c.resumes).toBeGreaterThan(0);
        expect(c.starts).toBe(0);
      }
      expect(errs).toEqual([]);
    });
  }
});

test('every cue renders non-zero samples; muting renders silence', async ({ page }, info) => {
  await page.goto('/');
  type M = { peak: number; rms: number; nonzero: number; samples: number };
  const cues = ['card', 'impact', 'block', 'win', 'loss'] as const;
  const rows: Record<string, { sounding: M; muted: M }> = {};
  for (const cue of cues) {
    rows[cue] = await page.evaluate(async (c) => {
      const probe = (window as unknown as { __vr_sfx_probe: (c: string, m: boolean) => Promise<M> })
        .__vr_sfx_probe;
      return { sounding: await probe(c, false), muted: await probe(c, true) };
    }, cue);
  }
  await attachJson(info, 'audio-measurements', {
    note: 'OfflineAudioContext signal check only. No human has listened to these cues.',
    sampleRate: 44100,
    cues: rows,
  });
  for (const cue of cues) {
    const { sounding, muted } = rows[cue]!;
    expect(sounding.peak, `${cue} peak`).toBeGreaterThan(0.02);
    expect(sounding.peak, `${cue} must not clip`).toBeLessThanOrEqual(1);
    expect(sounding.rms, `${cue} rms`).toBeGreaterThan(0.002);
    expect(sounding.nonzero, `${cue} samples`).toBeGreaterThan(500);
    expect(muted.peak, `${cue} muted peak`).toBe(0);
    expect(muted.nonzero, `${cue} muted samples`).toBe(0);
  }
});

async function attachJson(info: TestInfo, name: string, body: unknown): Promise<void> {
  mkdirSync('test-results/audio', { recursive: true });
  const text = JSON.stringify(body, null, 2);
  writeFileSync(`test-results/audio/${name}.json`, text);
  await info.attach(name, { body: text, contentType: 'application/json' });
}

const VIEWS = [
  { name: 'desktop-1440x900', width: 1440, height: 900 },
  { name: 'phone-390x844', width: 390, height: 844 },
  // Short landscape: the HUD bar is ~2rem tall, so the toggle is compact (>= 24px, WCAG 2.2 minimum).
  { name: 'landscape-844x390', width: 844, height: 390, minH: 24 },
] as const;

test.describe('sound toggle layout', () => {
  for (const v of VIEWS) {
    test(`${v.name}: reachable, unobscured, >=44px, keyboard-focusable`, async ({ page }, info) => {
      await page.setViewportSize({ width: v.width, height: v.height });
      await instrument(page);
      await page.goto('/');
      const report: Record<string, unknown> = {};

      async function audit(where: 'title' | 'combat'): Promise<void> {
        const t = toggle(page);
        await expect(t).toBeVisible();
        await t.scrollIntoViewIfNeeded();
        const m = await t.evaluate((el) => {
          const r = el.getBoundingClientRect();
          const pts = [
            [r.left + 2, r.top + 2],
            [r.right - 2, r.top + 2],
            [r.left + 2, r.bottom - 2],
            [r.right - 2, r.bottom - 2],
            [r.left + r.width / 2, r.top + r.height / 2],
          ];
          const hit = pts.map(([x, y]) => {
            const top = document.elementFromPoint(x!, y!);
            return top === el || el.contains(top);
          });
          const others = Array.from(
            document.querySelectorAll(
              'button, input, a, .card, .dread, .enc-name, .turn, .unit, .intent-btn',
            ),
          ).filter((o) => o !== el && !el.contains(o));
          const overlaps = others
            .map((o) => {
              const b = o.getBoundingClientRect();
              const w = Math.min(r.right, b.right) - Math.max(r.left, b.left);
              const h = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
              return w > 1 && h > 1 ? (o.className || o.tagName).toString() : null;
            })
            .filter(Boolean);
          return {
            rect: [r.left, r.top, r.right, r.bottom],
            width: r.width,
            height: r.height,
            inViewport:
              r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight,
            hit,
            overlaps,
            scrollsX: document.documentElement.scrollWidth > innerWidth,
          };
        });
        report[where] = m;
        expect(m.width, `${where} width`).toBeGreaterThanOrEqual(44);
        expect(m.height, `${where} height`).toBeGreaterThanOrEqual('minH' in v ? v.minH : 44);
        expect(m.inViewport, `${where} inside viewport ${JSON.stringify(m.rect)}`).toBe(true);
        expect(m.hit, `${where} corners and centre hit the toggle`).toEqual([
          true,
          true,
          true,
          true,
          true,
        ]);
        expect(m.overlaps, `${where} overlaps nothing`).toEqual([]);
        expect(m.scrollsX, `${where} no horizontal scroll`).toBe(false);
      }

      // Keyboard: Tab from the top reaches the toggle and shows a visible focus ring.
      let focused = false;
      for (let i = 0; i < 12 && !focused; i++) {
        await page.keyboard.press('Tab');
        focused = await toggle(page).evaluate((el) => el === document.activeElement);
      }
      expect(focused, 'Tab reaches the title toggle').toBe(true);
      const ring = await toggle(page).evaluate((el) => {
        const s = getComputedStyle(el);
        return { style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
      });
      expect(ring.style).not.toBe('none');
      expect(ring.width).toBeGreaterThan(1);
      if (!('minH' in v)) await audit('title');
      mkdirSync('test-results/audio', { recursive: true });
      await page.screenshot({ path: `test-results/audio/title-${v.name}.png` });

      await toggle(page).click();
      await startRun(page);
      await audit('combat');
      await page.screenshot({ path: `test-results/audio/combat-${v.name}.png` });
      // The control row still works beside the toggle.
      await expect(page.getByRole('button', { name: /End Turn/ })).toBeEnabled();
      await attachJson(info, `layout-${v.name}`, report);
    });
  }
});
