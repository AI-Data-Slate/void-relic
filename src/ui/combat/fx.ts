import type { GameEvent } from '../../engine';
import { playPhaseCinematic } from './cinematic';
import { CALLOUT_MS } from './relic-callout';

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
  '.intent, .bar, .hp-bar, .meter, .unit-name, .plate, .badge, .badge.b-rule, .card, .end-turn, .energy-orb, .hud, .console, .status-line, [data-testid="relic-callout"], [data-testid="elite-rule-banner"]';

function forbiddenBoxes(root: HTMLElement): Rect[] {
  const boxes = Array.from(root.querySelectorAll<HTMLElement>(FORBIDDEN))
    .filter(visible)
    .map((el) => {
      const r = padded(layoutRect(el));
      // A card lifts 1.2rem (and grows 4%) when it is picked, and its neighbours slide when the
      // hand changes; keep that much extra room above every card so a lift never lands on a word.
      if (el.classList.contains('card')) r.t -= 24;
      return r;
    })
    .filter((r) => r.r - r.l >= 1 && r.b - r.t >= 1)
    .filter((r) => r.r > 0 && r.l < window.innerWidth && r.b > 0 && r.t < window.innerHeight);
  // Only enemies can reveal intents. Reserving the same band for the heroes'
  // empty placeholders would fence off the entire row when the art is hidden.
  for (const it of Array.from(root.querySelectorAll<HTMLElement>('.enemy .intent'))) {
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
function layoutFloat(rail: HTMLElement, fresh: HTMLElement, ui?: Rect[]): boolean {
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
    .filter((f) => f !== fresh && f.dataset.placed === '1')
    .map(layoutRect)
    .filter((r) => r.r - r.l >= 1 && r.b - r.t >= 1)
    .map((r) => padded(r));
  // The nearest free position either lines up with the figure or touches the
  // boundary of an obstacle's clearance. Consider those boundaries directly:
  // a coarse grid can skip the only gap in a crowded fight.
  const blocked = (ui ?? forbiddenBoxes(root)).concat(peers);
  const maxX = Math.max(EDGE_PAD, window.innerWidth - EDGE_PAD - w);
  const maxY = Math.max(EDGE_PAD, window.innerHeight - EDGE_PAD - h);
  const x0 = Math.round(cx - w / 2);
  const y0 = Math.round(cy - h / 2);
  const xs = new Set([Math.min(maxX, Math.max(EDGE_PAD, x0)), EDGE_PAD, maxX]);
  const ys = new Set([Math.min(maxY, Math.max(EDGE_PAD, y0)), EDGE_PAD, maxY]);
  for (const box of blocked) {
    xs.add(box.l - w - 1).add(box.r + 1);
    ys.add(box.t - h - 1).add(box.b + 1);
  }
  let best: { x: number; y: number; d: number } | null = null;
  for (const x of xs) {
    if (x < EDGE_PAD || x > maxX) continue;
    for (const y of ys) {
      if (y < EDGE_PAD || y > maxY) continue;
      const d = (x - x0) ** 2 + (y - y0) ** 2;
      if ((!best || d < best.d) && clearOf(blocked, x, y, w, h)) best = { x, y, d };
    }
  }
  if (best) {
    place(rail, fresh, best.x, best.y);
    return true;
  }
  // The watcher will try again as the stage changes or other words expire.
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
    floats.some((o) => o !== f && o.dataset.placed === '1' && intersects(box, layoutRect(o)))
  );
}

/** The unit a float belongs to, or null when the figure has left the stage. */
function hostOf(f: HTMLElement): HTMLElement | null {
  const u = f.closest<HTMLElement>('.unit');
  if (!u || !u.isConnected) return null;
  return u;
}

/** Waiting for a clear line must not spend a word's readable time. Keep the
 * total wait bounded across interruptions, even if no animation frames run. */
const MAX_WAIT_MS = 2 * CALLOUT_MS + LANES * FLOAT_LIFE_MS;
interface FloatClock {
  timer: number;
  since: number;
  visible: number;
  waiting: number;
}

function setPlaced(root: HTMLElement, word: HTMLElement, placed: boolean): void {
  const state = placed ? '1' : '0';
  if (state === word.dataset.placed) return;
  const live = stateFor(root).live;
  const now = performance.now();
  let clock = live.get(word);
  if (!clock) {
    clock = { timer: 0, since: now, visible: FLOAT_LIFE_MS, waiting: MAX_WAIT_MS };
    live.set(word, clock);
  } else {
    window.clearTimeout(clock.timer);
    if (placed) {
      clock.waiting -= now - clock.since;
    } else {
      clock.visible -= now - clock.since;
      // WebKit can finish a paused animation on resume after a long interruption.
      // Discard it while hidden, then start the next fade at the same visible age.
      word.style.setProperty('--fade-offset', `${clock.visible - FLOAT_LIFE_MS}ms`);
    }
  }
  word.dataset.placed = state;
  clock.since = now;
  clock.timer = window.setTimeout(
    () => {
      live.delete(word);
      word.remove();
    },
    placed ? clock.visible : clock.waiting,
  );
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
    if (f.dataset.placed === '1' && !hits(f, floats, ui)) continue;
    setPlaced(root, f, layoutFloat(rail, f, ui));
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
  live: Map<HTMLElement, FloatClock>;
}

const fxState = new WeakMap<HTMLElement, RootFx>();

function stateFor(root: HTMLElement): RootFx {
  let s = fxState.get(root);
  if (!s) {
    s = { free: new Map(), pending: new Set(), live: new Map() };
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
    // A dead unit may already have been removed from the combat DOM.
    for (const [word, clock] of s.live) {
      window.clearTimeout(clock.timer);
      word.remove();
    }
    s.live.clear();
    s.pending.clear();
    s.free.clear();
  }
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
      setPlaced(root, n, layoutFloat(rail, n));
      watchFloats(root);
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
