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

const FLOAT_GAP = 3;

type Rect = { l: number; t: number; r: number; b: number };
const rect = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { l: r.left, t: r.top, r: r.right, b: r.bottom };
};
const intersects = (a: Rect, b: Rect): boolean =>
  Math.min(a.r, b.r) - Math.max(a.l, b.l) > 1 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 1;
/** UI reflows as intents and text change; keep a small margin so labels never touch it. */
const padded = (r: Rect, by = 6): Rect => ({
  l: r.l - by,
  t: r.t - by,
  r: r.r + by,
  b: r.b + by,
});
const visible = (el: Element): boolean =>
  el.getClientRects().length > 0 &&
  (typeof getComputedStyle !== 'function' || getComputedStyle(el).visibility !== 'hidden');

/** Floating words live in a rail beside the puppet, clear of name plates, bars and cards. */
function floatHost(unit: HTMLElement): HTMLElement {
  return unit.querySelector<HTMLElement>('.float-anchor') ?? unit;
}

/**
 * Pack each new label into the stage band above the hand, centred on its own figure. The whole
 * band is available (words may float over the puppet); only real UI is forbidden. Search is global
 * across all units so simultaneous bursts cannot collide, and no label is ever dropped or shrunk
 * below its natural size. The node suite has no layout and keeps the CSS lane fallback.
 */
function layoutRail(rail: HTMLElement, fresh: HTMLElement): boolean {
  if (typeof fresh.getBoundingClientRect !== 'function') return true;
  const host = fresh.closest<HTMLElement>('.unit');
  const root = host?.closest<HTMLElement>('.combat');
  if (!host || !root) return true;
  const railRect = rect(rail);
  const unit = rect(host);
  const stage = host.closest<HTMLElement>('.stage');
  const stageRect = stage ? rect(stage) : unit;
  const cards = Array.from(root.querySelectorAll<HTMLElement>('.card')).filter((c) => {
    const r = rect(c);
    return r.r > 0 && r.l < window.innerWidth && r.b > 0 && r.t < window.innerHeight;
  });
  const handTop = cards.length ? Math.min(...cards.map((c) => rect(c).t)) : window.innerHeight;
  const hud = root.querySelector<HTMLElement>('.hud, .dread, .status-line');
  const hudBox = hud ? rect(hud) : null;
  const hudBottom = hud && hudBox ? Math.max(hudBox.b, hudBox.t + hud.scrollHeight) : 0;
  const bandTop = Math.max(0, hudBottom + 10, stageRect.t);
  const left = Math.max(railRect.l, unit.l) - railRect.l;
  const right = Math.min(railRect.r, unit.r) - railRect.l;
  const width = Math.max(1, right - left);
  const forbidden = Array.from(
    root.querySelectorAll<HTMLElement>(
      '.intent, .bar, .hp-bar, .meter, .unit-name, .card, .end-turn, .energy-orb',
    ),
  )
    .filter(visible)
    .map((el) => padded(rect(el)));
  const occupied = Array.from(root.querySelectorAll<HTMLElement>('.float'))
    .filter((f) => f !== fresh && visible(f))
    .map((f) => padded(rect(f), 3));
  fresh.style.height = 'auto';
  fresh.style.marginTop = '0';
  fresh.style.fontSize = '';
  const ownIntent = host.querySelector<HTMLElement>('.intent');
  const intentBottom = ownIntent && visible(ownIntent) ? rect(ownIntent).b : 0;
  const columnTop = Math.max(unit.t, bandTop, intentBottom) + FLOAT_GAP * 3;
  const columnBottom = Math.min(handTop, window.innerHeight, unit.b + FLOAT_GAP) - FLOAT_GAP;
  for (const maxWidth of [56, 40, 30]) {
    fresh.style.maxWidth = `${Math.max(1, Math.min(width, maxWidth))}px`;
    const r = rect(fresh);
    const w = r.r - r.l;
    const h = r.b - r.t;
    const xs = [left + Math.max(0, (width - w) / 2)];
    if (width >= 2 * w + FLOAT_GAP) xs.push(left, left + width - w);
    for (const cx of xs) {
      for (let y = columnTop; y + h + FLOAT_GAP * 3 <= columnBottom; y += 2) {
        const box = { l: cx + railRect.l, t: y, r: cx + w + railRect.l, b: y + h + FLOAT_GAP * 3 };
        if (occupied.some((o) => intersects(box, o)) || forbidden.some((o) => intersects(box, o)))
          continue;
        fresh.style.left = `${cx}px`;
        fresh.style.top = `${y - railRect.t}px`;
        fresh.style.setProperty('--lane', '0');
        fresh.style.visibility = '';
        return true;
      }
    }
  }
  // The band is genuinely full: wait for a slot instead of dropping a label onto the UI.
  fresh.style.visibility = 'hidden';
  return false;
}

const watched = new WeakSet<HTMLElement>();

/** UI can move after a label lands (intent appears, bars reflow); re-place every affected word. */
function watchFloats(root: HTMLElement): void {
  const check = (): void => {
    const floats = Array.from(root.querySelectorAll<HTMLElement>('.float'));
    if (!floats.length) {
      watched.delete(root);
      return;
    }
    const ui = Array.from(
      root.querySelectorAll<HTMLElement>(
        '.intent, .bar, .hp-bar, .meter, .unit-name, .card, .end-turn, .energy-orb',
      ),
    )
      .filter((el) => {
        const r = rect(el);
        return visible(el) && r.r > 0 && r.l < window.innerWidth && r.t < window.innerHeight;
      })
      .map((el) => padded(rect(el)));
    const others = floats.map((f) => (f.style.visibility === 'hidden' ? null : padded(rect(f), 3)));
    for (const [i, f] of floats.entries()) {
      const box = rect(f);
      const peers: Rect[] = [];
      for (let j = 0; j < others.length; j++) {
        const other = others[j];
        if (j !== i && other) peers.push(other);
      }
      if (
        f.parentElement &&
        (f.style.visibility === 'hidden' ||
          ui.some((u) => intersects(box, u)) ||
          peers.some((o) => intersects(box, o)))
      ) {
        layoutRail(f.parentElement, f);
      }
    }
  };
  const tick = () => {
    check();
    requestAnimationFrame(tick);
  };
  if (typeof requestAnimationFrame !== 'function') return;
  requestAnimationFrame(tick);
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
  watched.delete(root);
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
      n.className = `float ${p.cls}`;
      n.dataset.born = String(born);
      n.dataset.lane = String(lane);
      n.style.setProperty('--lane', String(lane));
      n.textContent = p.fmt(p.amount, p.count);
      n.setAttribute('aria-hidden', 'true');
      rail.append(n);
      layoutRail(rail, n);
      if (!watched.has(root)) {
        watched.add(root);
        watchFloats(root);
      }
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
