import type { GameEvent } from '../../engine';
import { playPhaseCinematic } from './cinematic';

/** Damage at or above this shakes the screen. */
export const BIG_HIT = 10;
const STAGGER_MS = 170;

export const reducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function unitEl(root: HTMLElement, id: unknown): HTMLElement | null {
  return typeof id === 'string'
    ? (Array.from(root.querySelectorAll<HTMLElement>('.unit')).find((e) => e.dataset.uid === id) ??
        null)
    : null;
}

/** Minimum gap between two floats on the same unit, across successive playEvents calls. */
export const SLOT_MS = 470;
/** Same, when labels do not rise (reduced motion): LANES labels fill their whole life. */
export const SLOT_STILL_MS = 520;
/** Once a unit's queue runs this far behind, a like waiting label absorbs the new one. */
export const MAX_LAG_MS = 1400;
/** Simultaneous floats on one unit spread over this many vertical lanes. */
export const LANES = 4;
const FLOAT_LIFE_MS = 1500;

/** Clear space between a label and any UI or other label. */
const FLOAT_GAP = 4;
/** Distance a label keeps from the screen edge: more than the stage shake moves it (7 px). */
const EDGE_PAD = 8;

type Rect = { l: number; t: number; r: number; b: number };
/**
 * The box `el` occupies in the page layout, ignoring any transform animation (the stage shake,
 * a unit's burst-in). A label is dealt against the layout, so during those beats the layout
 * box is what it must clear.
 */
function layoutRect(el: HTMLElement): Rect {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n) {
    x += n.offsetLeft;
    y += n.offsetTop;
    const p = n.offsetParent as HTMLElement | null;
    if (p) {
      x += p.clientLeft;
      y += p.clientTop;
    }
    n = p;
  }
  return { l: x, t: y, r: x + el.offsetWidth, b: y + el.offsetHeight };
}
/** Touching counts as an intersection: a label must keep clear space from UI and other labels. */
const intersects = (a: Rect, b: Rect): boolean =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) >= 0 && Math.min(a.b, b.b) - Math.max(a.t, b.t) >= 0;
/** UI reflows as intents and text change; keep a small margin so labels never touch it. */
const padded = (r: Rect, by = FLOAT_GAP): Rect => ({
  l: r.l - by,
  t: r.t - by,
  r: r.r + by,
  b: r.b + by,
});
const visible = (el: Element): boolean =>
  el.getClientRects().length > 0 &&
  (typeof getComputedStyle !== 'function' || getComputedStyle(el).visibility !== 'hidden');

/**
 * Floating words live in a rail over their own figure's column. The rail is the figure's own
 * box, so a label moves with its figure when the stage reflows (a row grows or shrinks as
 * intents appear or a figure dies) and never ends up over a neighbour's plate.
 */
function floatHost(host: HTMLElement): HTMLElement {
  return host.querySelector<HTMLElement>('.float-anchor') ?? host;
}

/** Everything a label may not touch: the controls, plates and bars of the whole combat screen. */
const FORBIDDEN =
  '.intent, .bar, .hp-bar, .meter, .unit-name, .plate, .badge.b-rule, .card, .end-turn, .energy-orb, [data-testid="relic-callout"], [data-testid="elite-rule-banner"]';

function forbiddenBoxes(root: HTMLElement): Rect[] {
  const boxes = Array.from(root.querySelectorAll<HTMLElement>(FORBIDDEN))
    .filter((el) => visible(el) && el.getClientRects().length > 0)
    .map((el) => {
      const r = padded(layoutRect(el));
      // A card lifts 1.2rem (and grows 4%) when it is picked, and its neighbours slide when the
      // hand changes; keep that much extra room above every card so a lift never lands on a word.
      if (el.classList.contains('card')) r.t -= 24;
      return r;
    })
    .filter((r) => r.r - r.l >= 1 && r.b - r.t >= 1)
    .filter((r) => r.r > 0 && r.l < window.innerWidth && r.b > 0 && r.t < window.innerHeight);
  // An enemy's intent is hidden during the player's turn and pops back when the enemy acts.
  // Keep its band forever (a hidden intent still occupies the same space above the puppet),
  // so a label is never dealt into a spot an intent will take a moment later.
  for (const it of Array.from(root.querySelectorAll<HTMLElement>('.intent'))) {
    if (!it.hidden) continue;
    const host = it.closest<HTMLElement>('.unit');
    if (!host) continue;
    const u = layoutRect(host);
    if (u.r - u.l < 1 || u.b - u.t < 1) continue;
    const below = Array.from(
      host.querySelectorAll<HTMLElement>('.puppet, .plate, .unit-name, .bar'),
    )
      .filter(visible)
      .map(layoutRect)
      .reduce((m, r) => Math.min(m, r.t), u.b);
    // The unit box shrinks when its intent is display:none; the band an intent will take reaches
    // up to the top of its row (the side container), where the shown intent sits.
    const side = host.parentElement;
    const rowTop = side && visible(side) ? layoutRect(side).t : u.t;
    const top = Math.min(rowTop, u.t);
    if (below - top > 2) boxes.push(padded({ l: u.l, t: top, r: u.r, b: below }));
  }
  return boxes;
}

/** Keep a placed label exactly where it was dealt, whatever CSS fallback applies. */
function place(rail: HTMLElement, fresh: HTMLElement, x: number, y: number): void {
  const railRect = layoutRect(rail);
  fresh.style.left = `${x - railRect.l}px`;
  fresh.style.top = `${y - railRect.t}px`;
  fresh.style.marginTop = '0';
  fresh.style.setProperty('--lane', '0');
  fresh.style.visibility = '';
}

/**
 * Lay a label out as one unbroken run of text: words are never split and nothing is clipped.
 * Only when the words are wider than the whole screen does it shrink (never below 12px or 70%
 * of its size), and only if even that does not fit does it break between words. The node suite has no
 * layout and keeps the CSS fallback.
 */
function fit(fresh: HTMLElement): void {
  if (typeof fresh.getBoundingClientRect !== 'function') return;
  const avail = Math.max(1, window.innerWidth - EDGE_PAD * 2);
  fresh.style.fontSize = '';
  fresh.style.maxWidth = 'none';
  fresh.style.whiteSpace = 'nowrap';
  if (fresh.scrollWidth <= avail) return;
  const size = parseFloat(getComputedStyle(fresh).fontSize) || 16;
  fresh.style.fontSize = `${Math.max(12, Math.round(size * 0.7), Math.floor((size * avail) / fresh.scrollWidth))}px`;
  if (fresh.scrollWidth <= avail) return;
  fresh.style.maxWidth = `${avail}px`;
  fresh.style.whiteSpace = 'normal';
}

/** True when a box of `w` x `h` at (x, y) touches no forbidden box. */
const clearOf = (boxes: Rect[], x: number, y: number, w: number, h: number): boolean =>
  !boxes.some((o) => intersects({ l: x, t: y, r: x + w, b: y + h }, o));

/**
 * Put a label where it covers no name, health bar, intent, card or other label, and sits as
 * close as possible to the puppet of its own figure. The whole combat screen is searched, not
 * just a column, so a tight phone banks labels above and beside the figures. Placement keeps
 * the label clear of the current layout *and* of where that layout can settle: the stage
 * reflows a few pixels when the hand changes, so the search uses the union of each box now and
 * its settled position (the unit's own box, which spans both).
 */
function layoutFloat(rail: HTMLElement, fresh: HTMLElement): boolean {
  if (typeof fresh.getBoundingClientRect !== 'function') return true;
  const root =
    rail.closest<HTMLElement>('.combat') ?? (rail.classList?.contains('combat') ? rail : null);
  const uid = fresh.dataset.unit;
  const host =
    (uid
      ? Array.from(root?.querySelectorAll<HTMLElement>('.unit') ?? []).find(
          (u) => u.dataset.uid === uid,
        )
      : null) ?? fresh.closest<HTMLElement>('.unit');
  if (!host || !root) return true;
  fit(fresh);
  const w = fresh.offsetWidth;
  const h = fresh.offsetHeight;
  const face = host.querySelector<HTMLElement>('.puppet');
  const faceRect = face && visible(face) ? layoutRect(face) : layoutRect(host);
  const cx = (faceRect.l + faceRect.r) / 2;
  const cy = (faceRect.t + faceRect.b) / 2;
  const peers = Array.from(root.querySelectorAll<HTMLElement>('.float'))
    .filter((f) => f !== fresh)
    .map(layoutRect)
    .filter((r) => r.r - r.l >= 1 && r.b - r.t >= 1)
    .map((r) => padded(r));
  // The stage shifts a few pixels between renders (a hand card leaves, an intent grows when an
  // enemy acts, the console wraps). Keep more room around a box that can grow: an intent can
  // double in height mid-turn, so labels keep clear of the whole space above it.
  const blocked = forbiddenBoxes(root)
    .map((r) => ({ l: r.l - 2, t: r.t - FLOAT_GAP - 4, r: r.r + 2, b: r.b + FLOAT_GAP + 4 }))
    .concat(peers);
  const maxX = Math.max(EDGE_PAD, window.innerWidth - EDGE_PAD - w);
  const maxY = Math.max(EDGE_PAD, window.innerHeight - EDGE_PAD - h);
  let best: { x: number; y: number; d: number } | null = null;
  const tried = new Set<string>();
  const consider = (x: number, y: number): void => {
    const px = Math.round(Math.min(maxX, Math.max(EDGE_PAD, x)));
    const py = Math.round(Math.min(maxY, Math.max(EDGE_PAD, y)));
    const key = `${px},${py}`;
    if (tried.has(key)) return;
    tried.add(key);
    if (!clearOf(blocked, px, py, w, h)) return;
    const d = Math.hypot(px + w / 2 - cx, py + h / 2 - cy);
    if (!best || d < best.d) best = { x: px, y: py, d };
  };
  // Start on the puppet, then walk outward: above it (clear of an intent), to either side, below
  // the intent, then further steps so a full column banks upward, and finally the screen margins.
  const xs = [
    cx - w / 2,
    faceRect.t - h - FLOAT_GAP * 2,
    faceRect.t + h,
    faceRect.l - w - FLOAT_GAP * 2,
    faceRect.r + FLOAT_GAP * 2,
    EDGE_PAD,
    window.innerWidth - EDGE_PAD - w,
  ];
  const ys = [
    cy - h / 2,
    faceRect.t - h - FLOAT_GAP * 2,
    faceRect.t,
    cy - h / 2,
    cy - h / 2,
    faceRect.t,
    faceRect.t,
  ];
  for (let step = 0; step <= 640; step += 4) {
    for (let i = 0; i < xs.length; i++) {
      consider(xs[i], ys[i] - step);
      consider(xs[i], ys[i] + step);
      if (i < 5) {
        consider(xs[i] - step, ys[i]);
        consider(xs[i] + step, ys[i]);
      }
    }
  }
  for (let y = EDGE_PAD; y <= maxY; y += h + FLOAT_GAP) {
    consider(EDGE_PAD, y);
    consider(maxX, y);
  }
  const at = best as { x: number; y: number; d: number } | null;
  if (at) {
    place(rail, fresh, at.x, at.y);
    return true;
  }
  // The screen genuinely has no free space: hold the label off the UI until there is.
  fresh.style.visibility = 'hidden';
  return false;
}

/**
 * True when `f`'s box overlaps any forbidden UI box or any other visible label, or is inside the
 * margin at the screen edge: a label moves with its figure, so a reflow can carry it there.
 */
function hits(f: HTMLElement, floats: HTMLElement[], ui: Rect[]): boolean {
  const box = layoutRect(f);
  return (
    box.l < EDGE_PAD ||
    box.t < EDGE_PAD ||
    box.r > window.innerWidth - EDGE_PAD ||
    box.b > window.innerHeight - EDGE_PAD ||
    ui.some((u) => intersects(box, u)) ||
    floats.some((o) => o !== f && intersects(box, layoutRect(o)))
  );
}

/** The unit a float belongs to, or null when the figure has left the stage. */
function hostOf(f: HTMLElement): HTMLElement | null {
  const u = f.closest<HTMLElement>('.unit');
  if (!u || !u.isConnected) return null;
  return u;
}

interface Watch {
  raf: number;
  /** Every observer of this screen: they start and end together with the frame loop. */
  observers: (MutationObserver | ResizeObserver)[];
}

const watchers = new WeakMap<HTMLElement, Watch>();

/**
 * Re-place every label that ended up on top of UI or another label. A label that still holds
 * its clear space never moves: it stays exactly where it was dealt. The stage shake and an enemy
 * that bursts in are no reason to wait: every box is measured without them (layoutRect), so an
 * overlap found here is real, and the row that makes room for a new enemy causes some.
 */
function checkFloats(root: HTMLElement, floats: HTMLElement[]): void {
  const ui = forbiddenBoxes(root);
  for (const f of floats) {
    const rail = f.parentElement;
    if (!rail) continue;
    // A label in a figure that is gone (dead, removed from the stage) has nowhere to sit:
    // leave it alone rather than re-placing it against a zero-size unit.
    if (!hostOf(f)) continue;
    if (f.style.visibility !== 'hidden' && f.dataset.placed === '1' && !hits(f, floats, ui))
      continue;
    f.dataset.placed = '0';
    if (layoutFloat(rail, f)) f.dataset.placed = '1';
  }
}

/** End the frame loop of a screen and every observer that belongs to it. */
function unwatch(root: HTMLElement): void {
  const w = watchers.get(root);
  if (!w) return;
  if (w.raf) cancelAnimationFrame(w.raf);
  for (const o of w.observers) o.disconnect();
  watchers.delete(root);
}

/**
 * UI moves after a label lands (an intent appears, bars reflow, cards change); re-place every
 * word that ended up on top of something. The loop and its observers live only while labels are
 * alive: they end with the last one, with the fight, or when the screen goes away, and the next
 * label starts new ones. DOM observers re-place in the same task as a change, so a label never
 * paints on top of a box that moved after the last frame.
 */
function watchFloats(root: HTMLElement): void {
  if (watchers.has(root) || typeof requestAnimationFrame !== 'function') return;
  const w: Watch = { raf: 0, observers: [] };
  watchers.set(root, w);
  let busy = false;
  /**
   * Whoever looks first after the last label is gone ends the watch: a frame, or an observer when no
   * frame comes (a hidden tab gets none). False from then on.
   */
  const check = (): boolean => {
    if (busy) return true;
    const over = !root.isConnected || settled(root);
    const floats = over ? [] : Array.from(root.querySelectorAll<HTMLElement>('.float'));
    if (!floats.length) {
      unwatch(root);
      return false;
    }
    busy = true;
    try {
      checkFloats(root, floats);
    } finally {
      busy = false;
    }
    return true;
  };
  const tick = (): void => {
    w.raf = 0;
    if (check()) w.raf = requestAnimationFrame(tick);
  };
  if (typeof MutationObserver === 'function') {
    const mo = new MutationObserver((records) => {
      // Only the UI moving matters; a label's own style/text change must not re-trigger a check.
      const moved = records.some((r) => {
        const t = r.target;
        return !(t instanceof Element && t.closest('.float'));
      });
      if (moved) check();
    });
    mo.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    w.observers.push(mo);
  }
  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(() => void check());
    const observeAll = (): void => {
      ro.observe(root);
      for (const el of Array.from(
        root.querySelectorAll<HTMLElement>('.stage, .hand, .unit, .head, .console'),
      ))
        ro.observe(el);
    };
    observeAll();
    w.observers.push(ro);
    if (typeof MutationObserver === 'function') {
      // A unit can join or leave the stage (arrival, death); watch the new boxes too.
      const joined = new MutationObserver(() => observeAll());
      joined.observe(root, { subtree: true, childList: true });
      w.observers.push(joined);
    }
  }
  w.raf = requestAnimationFrame(tick);
}

interface Pending {
  host: HTMLElement;
  key: string;
  cls: string;
  amount: number;
  count: number;
  fmt: (amount: number, count: number) => string;
  timer: number;
}

interface RootFx {
  /** Per-unit time (ms, performance clock) when its next float slot opens. */
  free: Map<string, number>;
  pending: Set<Pending>;
}

const fxState = new WeakMap<HTMLElement, RootFx>();

function stateFor(root: HTMLElement): RootFx {
  let s = fxState.get(root);
  if (!s) {
    s = { free: new Map(), pending: new Set() };
    fxState.set(root, s);
  }
  return s;
}

/** True once the fight is decided: the result dialog owns the screen, so no float may land. */
const settled = (root: HTMLElement): boolean =>
  root.dataset.phase === 'won' || root.dataset.phase === 'lost';

/** Drop every scheduled and visible float on this combat screen. */
export function clearFloats(root: HTMLElement): void {
  const s = fxState.get(root);
  if (s) {
    for (const p of s.pending) window.clearTimeout(p.timer);
    s.pending.clear();
    s.free.clear();
  }
  root.querySelectorAll('.float').forEach((n) => n.remove());
  unwatch(root);
}

/**
 * Queue a floating label on a unit. Each unit has display slots (SLOT_MS apart) shared by every
 * playEvents call, so batches from successive calls queue behind each other rather than restarting
 * at 0. If the queue would run later than MAX_LAG_MS, a like label (same `key`) still waiting is
 * merged into instead, keeping an exact running total. Distinct outcomes never merge.
 */
function float(
  root: HTMLElement,
  id: unknown,
  key: string,
  cls: string,
  amount: number,
  fmt: (amount: number, count: number) => string,
  delay: number,
): void {
  if (typeof id !== 'string' || settled(root)) return;
  const host = unitEl(root, id);
  if (!host) return;
  const s = stateFor(root);
  const now = performance.now();
  const want = now + delay;
  const at = Math.max(want, s.free.get(id) ?? 0);
  if (at - want > MAX_LAG_MS) {
    const same = Array.from(s.pending)
      .filter((p) => p.host === host && p.key === key)
      .pop();
    if (same) {
      same.amount += amount;
      same.count += 1;
      return;
    }
  }
  s.free.set(id, at + (reducedMotion() ? SLOT_STILL_MS : SLOT_MS));
  const p: Pending = { host, key, cls, amount, count: 1, fmt, timer: 0 };
  p.timer = window.setTimeout(
    () => {
      s.pending.delete(p);
      if (!root.isConnected || !host.isConnected || settled(root)) return;
      // A label keeps its lane for its whole life; an expired-but-visible label must not be reused.
      const born = performance.now();
      const rail = floatHost(host);
      const live = Array.from(rail.querySelectorAll<HTMLElement>(':scope > .float'));
      const busy = new Set(live.map((f) => Number(f.dataset.lane)));
      let lane = Array.from({ length: LANES }, (_, i) => i).find((i) => !busy.has(i));
      // All lanes held (up to LANES live labels): reuse the oldest lane.
      lane ??= Number(
        live.reduce((a, b) => (Number(b.dataset.born) < Number(a.dataset.born) ? b : a)).dataset
          .lane,
      );
      const n = document.createElement('div');
      n.className = `float ${p.cls}${host.classList?.contains?.('enemy') ? ' enemy-float' : ''}`;
      n.dataset.born = String(born);
      n.dataset.unit = host.dataset.uid ?? '';
      n.dataset.lane = String(lane);
      n.style.setProperty('--lane', String(lane));
      n.textContent = p.fmt(p.amount, p.count);
      n.setAttribute('aria-hidden', 'true');
      rail.append(n);
      n.dataset.placed = layoutFloat(rail, n) ? '1' : '0';
      watchFloats(root);
      window.setTimeout(() => n.remove(), FLOAT_LIFE_MS);
    },
    Math.max(0, at - now),
  );
  s.pending.add(p);
}

const num =
  (prefix: string, suffix = '') =>
  (a: number): string =>
    `${prefix}${a}${suffix}`;
const word =
  (text: string) =>
  (_a: number, c: number): string =>
    c > 1 ? `${text} ×${c}` : text;

/** Pending class removals, so an older activation never cuts a newer one short. */
const unlit = new WeakMap<HTMLElement, Map<string, number>>();

/** After `delay`, (re)start `cls` on `el` and keep it for `ms`. */
function light(el: HTMLElement, cls: string, delay: number, ms: number): void {
  window.setTimeout(() => {
    const timers = unlit.get(el) ?? new Map<string, number>();
    unlit.set(el, timers);
    window.clearTimeout(timers.get(cls));
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
    timers.set(
      cls,
      window.setTimeout(() => el.classList.remove(cls), ms),
    );
  }, delay);
}

function pulse(el: HTMLElement | null, cls: string, delay: number, ms = 450): void {
  if (el && !reducedMotion()) light(el, cls, delay, ms);
}

export function shake(stage: HTMLElement, delay: number): void {
  pulse(stage, 'shake', delay, 420);
}

/** How long a fired relic stays lit (also under reduced motion, without the bounce). */
export const RELIC_FIRED_MS = 1200;

/** Turn engine events into floating numbers, lunges, hit flashes and screen shake. */
export function playEvents(root: HTMLElement, stage: HTMLElement, events: GameEvent[]): void {
  // A decided fight hands the screen to the result dialog: nothing may float over it.
  if (settled(root)) clearFloats(root);
  let t = 0;
  const tick = (): number => {
    const at = t;
    t += STAGGER_MS;
    return at;
  };
  for (const [i, ev] of events.entries()) {
    const amount = typeof ev.amount === 'number' ? ev.amount : 0;
    switch (ev.type) {
      case 'play':
        pulse(unitEl(root, ev.owner), 'lunge', 0, 500);
        break;
      case 'damage': {
        const at = tick();
        const src = unitEl(root, ev.source);
        if (src && ev.source !== ev.id) pulse(src, 'lunge', at, 500);
        pulse(unitEl(root, ev.id), 'hit', at + 120);
        float(
          root,
          ev.id,
          amount >= BIG_HIT ? 'dmg-big' : 'dmg',
          amount >= BIG_HIT ? 'dmg big' : 'dmg',
          amount,
          num('-'),
          at + 120,
        );
        if (amount >= BIG_HIT) shake(stage, at + 120);
        break;
      }
      case 'recoil':
      case 'bleed':
        pulse(unitEl(root, ev.id), 'hit', t);
        float(root, ev.id, 'self', 'dmg self', amount, num('-'), tick());
        break;
      case 'block':
        if (ev.gained) float(root, ev.id, 'block+', 'block', amount, num('+', ' block'), tick());
        else if (ev.shredded)
          float(root, ev.id, 'block-', 'shred', amount, num('-', ' block'), tick());
        else if (amount > 0)
          float(root, ev.id, 'blocked', 'block', amount, num('', ' blocked'), tick());
        break;
      case 'heal':
      case 'repair':
        float(root, ev.id, 'heal', 'heal', amount, num('+'), tick());
        break;
      case 'status': {
        const label = `+${String(ev.status)}`;
        float(root, ev.id, `status:${label}`, 'status', 0, word(label), tick());
        break;
      }
      case 'overheat':
        float(root, ev.id, 'overheat', 'dmg big', 0, word('OVERHEAT'), tick());
        shake(stage, t);
        break;
      case 'immune':
        float(root, ev.id, 'immune', 'status', 0, word('immune'), tick());
        break;
      case 'down':
      case 'death':
        shake(stage, tick());
        break;
      case 'dread':
        if (amount > 0) pulse(root.querySelector<HTMLElement>('.dread'), 'throb', t, 600);
        break;
      case 'eliteRule': {
        const at = tick();
        const host = unitEl(root, ev.id);
        if (host) pulse(host, 'hit', at);
        const pill = host?.querySelector<HTMLElement>('[data-testid="elite-rule-pill"]');
        pulse(pill ?? null, 'relic-fired', at);
        const effect = String(ev.effect);
        const label =
          amount > 0 && ev.rule !== 'reactive-plating' ? `${effect} +${amount}` : effect;
        float(root, ev.id, `eliteRule:${String(ev.rule)}`, 'status', amount, word(label), at);
        break;
      }
      case 'relic': {
        const at = tick();
        const chip = root.querySelector<HTMLElement>(`[data-relic-id="${String(ev.id)}"]`);
        if (chip) light(chip, 'relic-fired', at, RELIC_FIRED_MS);
        const name = String(ev.name);
        float(root, ev.heroId, `relic:${name}`, 'status', 0, word(name), at);
        break;
      }
      case 'phase': {
        const spawns = events.slice(i + 1).filter((e) => e.type === 'spawn').length;
        playPhaseCinematic(root, String(ev.into ?? 'vaultNest'), spawns);
        break;
      }
      default:
        break;
    }
  }
}
