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
/** How long a rising label keeps its lane before the next one may start there. */
const LANE_HOLD_MS = 1400;
/** Once a unit's queue runs this far behind, a like waiting label absorbs the new one. */
export const MAX_LAG_MS = 1400;
/** Simultaneous floats on one unit spread over this many side-by-side lanes. */
export const LANES = 3;
const FLOAT_LIFE_MS = 1500;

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
      // First lane no live float still holds: a rising label clears its lane after LANE_HOLD_MS
      // (a reduced-motion label never moves, so it holds the lane for its whole life).
      const born = performance.now();
      const hold = reducedMotion() ? FLOAT_LIFE_MS : LANE_HOLD_MS;
      const live = Array.from(host.querySelectorAll<HTMLElement>(':scope > .float'));
      const busy = new Set(
        live.filter((f) => born - Number(f.dataset.born) < hold).map((f) => Number(f.dataset.lane)),
      );
      let lane = Array.from({ length: LANES }, (_, i) => i).find((i) => !busy.has(i));
      // All lanes held (not expected: slots keep <=3 labels per hold): reuse the oldest lane.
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
      host.append(n);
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
