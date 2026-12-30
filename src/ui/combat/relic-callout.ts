import type { RelicDef } from '../../data/types';
import type { GameEvent } from '../../engine';
import { h } from '../dom';
import { relicIcon } from '../relic-icons';

/** Display duration (ms) for each once-per-fight relic callout. */
export const CALLOUT_MS = 2200;
/** Reduced-motion display duration (ms), with zero slide animation. */
export const CALLOUT_REDUCED_MS = 1200;
/** Grace wait if a phase event arrives before `playPhaseCinematic` flips `banner.hidden`. */
const PHASE_SYNC_MS = 80;
const PAD = 4;
const EDGE = 6;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RelicCallout {
  handle(events: GameEvent[]): void;
  destroy(): void;
}

type Density = 'default' | 'compact' | 'slim';

const HUD_SEL = '.hud-title, .enc-name, .turn, .hud button, .dread, .dread-note, .combat-relic';
const UNIT_SEL = '.unit .plate, .unit .unit-name, .unit .bar, .unit .intent';
const CHROME_SEL = '.status-line, .console, .hud-detail:not([hidden])';
const WATCH_SEL =
  '.hud, .hud-title, .dread, .combat-relics, .stage, .unit, .plate, .intent, .hud-detail, .status-line, .console';

const isReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSettled = (r: HTMLElement): boolean =>
  r.dataset.phase === 'won' || r.dataset.phase === 'lost';
const overlapArea = (a: Rect, b: Rect, pad = 0): number => {
  const w = Math.min(a.right, b.right + pad) - Math.max(a.left, b.left - pad);
  const hgt = Math.min(a.bottom, b.bottom + pad) - Math.max(a.top, b.top - pad);
  return w > 0 && hgt > 0 ? w * hgt : 0;
};
const toRelRect = (node: Element, rr: DOMRect): Rect => {
  const r = node.getBoundingClientRect();
  return {
    left: r.left - rr.left,
    top: r.top - rr.top,
    right: r.right - rr.left,
    bottom: r.bottom - rr.top,
  };
};
function visibleRects(root: HTMLElement, rr: DOMRect, sel: string): Rect[] {
  const out: Rect[] = [];
  for (const node of root.querySelectorAll<HTMLElement>(sel)) {
    if (!node.getClientRects().length) continue;
    const cs = getComputedStyle(node);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const r = toRelRect(node, rr);
    if (r.right - r.left > 0.5 && r.bottom - r.top > 0.5) out.push(r);
  }
  return out;
}
function setDensity(el: HTMLElement, density: Density): void {
  el.classList.toggle('compact', density === 'compact');
  el.classList.toggle('slim', density === 'slim');
}
function measureBox(el: HTMLElement, maxW: number, density: Density): { w: number; h: number } {
  setDensity(el, density);
  el.style.maxWidth = `${Math.max(120, Math.floor(maxW))}px`;
  el.style.left = el.style.top = '0px';
  const r = el.getBoundingClientRect();
  return { w: r.width, h: r.height };
}
function clearSpans(
  minX: number,
  maxX: number,
  yTop: number,
  yBot: number,
  obs: Rect[],
  pad: number,
): [number, number][] {
  const blocked: [number, number][] = [];
  for (const r of obs) {
    if (r.bottom + pad > yTop && r.top - pad < yBot)
      blocked.push([Math.max(minX, r.left - pad), Math.min(maxX, r.right + pad)]);
  }
  blocked.sort((a, b) => a[0] - b[0]);
  const spans: [number, number][] = [];
  let cursor = minX;
  for (const [b0, b1] of blocked) {
    if (b0 > cursor) spans.push([cursor, b0]);
    if (b1 > cursor) cursor = b1;
  }
  if (maxX > cursor) spans.push([cursor, maxX]);
  return spans.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
}
function candidateYs(minY: number, maxY: number, obs: Rect[], hgt: number, pad: number): number[] {
  const lo = Math.ceil(minY);
  const raw = [
    lo,
    ...obs.flatMap((o) => [Math.ceil(o.bottom + pad), Math.floor(o.top - hgt - pad)]),
  ];
  return [...new Set(raw)]
    .filter((y) => y >= lo && y + hgt <= Math.ceil(maxY))
    .sort((a, b) => a - b);
}

/** Place `[data-testid="relic-callout"]` clear of live HUD items, units, and bottom chrome. */
function placeCallout(root: HTMLElement, el: HTMLElement): void {
  const rr = root.getBoundingClientRect();
  if (rr.width <= 0 || rr.height <= 0) return;
  const hudObs = visibleRects(root, rr, HUD_SEL);
  const unitObs = visibleRects(root, rr, UNIT_SEL);
  const chromeObs = visibleRects(root, rr, CHROME_SEL);
  const allObs = [...hudObs, ...unitObs, ...chromeObs];
  const hardObs = [...hudObs, ...chromeObs];
  const stageEl = root.querySelector<HTMLElement>('.stage');
  const sr = stageEl
    ? toRelRect(stageEl, rr)
    : { left: 0, top: 0, right: rr.width, bottom: rr.height };
  const hudBot = hudObs.length ? Math.max(...hudObs.map((r) => r.bottom)) : sr.top;
  const stageTop = Math.max(sr.top, hudBot);
  const botLim = chromeObs.length ? Math.min(...chromeObs.map((r) => r.top)) : sr.bottom;
  const minX = EDGE;
  const maxX = Math.max(EDGE, rr.width - EDGE);
  const fullMaxW = Math.min(34 * 16, maxX - minX);
  const fits = (left: number, top: number, w: number, hgt: number, pad: number): boolean => {
    const lx = Math.round(left);
    const ty = Math.round(top);
    const cand: Rect = { left: lx, top: ty, right: lx + w, bottom: ty + hgt };
    return (
      cand.left >= minX &&
      cand.right <= maxX &&
      cand.top >= EDGE &&
      cand.bottom <= rr.height - EDGE &&
      allObs.every((o) => overlapArea(cand, o, pad) === 0)
    );
  };
  const apply = (
    left: number,
    top: number,
    w: number,
    hgt: number,
    maxW: number,
    density: Density,
  ): void => {
    setDensity(el, density);
    el.style.maxWidth = `${Math.max(120, Math.floor(maxW))}px`;
    el.style.left = `${Math.round(Math.max(minX, Math.min(left, Math.max(minX, maxX - w))))}px`;
    el.style.top = `${Math.round(Math.max(EDGE, Math.min(top, Math.max(EDGE, rr.height - EDGE - hgt))))}px`;
  };
  const centerY = (
    lx: number,
    y: number,
    w: number,
    hgt: number,
    minY: number,
    maxY: number,
    pad: number,
  ): number => {
    // On the shortest screens the spare height is just one line. Keep it
    // together for floating damage instead of leaving two unusable slivers.
    if (rr.height <= 360) return y;
    let lo = minY;
    let hi = maxY;
    for (const o of allObs) {
      if (o.right + pad <= lx || o.left - pad >= lx + w) continue;
      if (o.bottom <= y + 0.5) lo = Math.max(lo, o.bottom + pad);
      if (o.top >= y + hgt - 0.5) hi = Math.min(hi, o.top - pad);
    }
    const mid = Math.round((lo + hi - hgt) / 2);
    return fits(lx, mid, w, hgt, pad) && mid >= lo && mid + hgt <= hi ? mid : y;
  };
  const tryRegion = (
    density: Density,
    cap: number,
    pad: number,
    minY: number,
    maxY: number,
  ): boolean => {
    const { w, h: hgt } = measureBox(el, cap, density);
    for (const y of candidateYs(minY, maxY, allObs, hgt, pad)) {
      const cx = Math.round((rr.width - w) / 2);
      if (fits(cx, y, w, hgt, pad)) {
        apply(cx, centerY(cx, y, w, hgt, minY, maxY, pad), w, hgt, cap, density);
        return true;
      }
      for (const [s0, s1] of clearSpans(minX, maxX, y, y + hgt, allObs, pad)) {
        if (s1 - s0 < 120) continue;
        const fitW = Math.min(cap, s1 - s0);
        const m = measureBox(el, fitW, density);
        const x = Math.round(s0 + (s1 - s0 - m.w) / 2);
        if (y + m.h <= maxY && fits(x, y, m.w, m.h, pad)) {
          apply(x, centerY(x, y, m.w, m.h, minY, maxY, pad), m.w, m.h, fitW, density);
          return true;
        }
      }
    }
    return false;
  };
  type Pass = [Density, number, number, number, number];
  const passes: Pass[] = [
    ...(rr.width > 640 && rr.height > 520
      ? ([['default', fullMaxW, PAD, stageTop + PAD, botLim - PAD]] as Pass[])
      : []),
    ...(rr.height <= 360
      ? ([
          ['slim', fullMaxW, PAD, stageTop + PAD, botLim - PAD],
          ['slim', fullMaxW, 1, stageTop + 1, botLim - 1],
        ] as Pass[])
      : []),
    ['compact', fullMaxW, PAD, stageTop + PAD, botLim - PAD],
    ['compact', Math.min(fullMaxW, 280), PAD, stageTop + PAD, botLim - PAD],
    ['compact', fullMaxW, 1, stageTop + 1, botLim - 1],
    ['slim', fullMaxW, 2, stageTop + 2, botLim - 2],
    ['slim', fullMaxW, 1, stageTop + 1, botLim - 1],
    ['slim', fullMaxW, 0, stageTop, botLim],
    ['compact', fullMaxW, 1, EDGE, rr.height - EDGE],
    ['slim', fullMaxW, 0, EDGE, rr.height - EDGE],
  ];
  for (const [d, cap, pad, y0, y1] of passes) if (y1 > y0 && tryRegion(d, cap, pad, y0, y1)) return;
  const { w, h: hgt } = measureBox(el, fullMaxW, 'slim');
  const xs = [minX, Math.round((rr.width - w) / 2), Math.max(minX, maxX - w)];
  const ys: number[] = [];
  for (let y = Math.round(stageTop); y <= Math.floor(botLim - hgt); y += 4) ys.push(y);
  for (let y = EDGE; y <= Math.floor(rr.height - EDGE - hgt); y += 8) ys.push(y);
  if (!ys.length) ys.push(Math.max(EDGE, Math.round(stageTop)));
  let best: { left: number; top: number; hard: number; unit: number; off: number } | null = null;
  for (const y of [...new Set(ys)]) {
    const off = y < stageTop || y + hgt > botLim ? 1 : 0;
    for (const x of xs) {
      const cand: Rect = { left: x, top: y, right: x + w, bottom: y + hgt };
      const hard = hardObs.reduce((s, o) => s + overlapArea(cand, o, 0), 0);
      const unit = unitObs.reduce((s, o) => s + overlapArea(cand, o, 0), 0);
      const better =
        !best ||
        hard < best.hard ||
        (hard === best.hard && (unit < best.unit || (unit === best.unit && off < best.off)));
      if (better) best = { left: x, top: y, hard, unit, off };
    }
  }
  apply(best!.left, best!.top, w, hgt, fullMaxW, 'slim');
}

/**
 * Per-fight queued relic callout controller scoped to one `mountCombat` lifetime.
 * Announces each reactive relic `id` at most once per fight in FIFO order while deferring to
 * `[data-testid="phase-banner"]` during boss phase transitions (never replaying an interrupted one).
 */
export function createRelicCallout(
  root: HTMLElement,
  relics: readonly RelicDef[] = [],
): RelicCallout {
  const el = root.querySelector<HTMLElement>('[data-testid="relic-callout"]');
  const banner = root.querySelector<HTMLElement>('[data-testid="phase-banner"]');
  const byId = new Map(relics.map((r) => [r.id, r]));

  const announced = new Set<string>();
  const queue: RelicDef[] = [];
  let current: RelicDef | null = null;
  let activeTimer: number | null = null;
  let phaseTimer: number | null = null;
  let phasePending = false;
  let destroyed = false;
  let bannerObserver: MutationObserver | null = null;
  let layoutObserver: ResizeObserver | null = null;

  const bannerVisible = (): boolean => Boolean(banner && !banner.hidden);
  const clearTimers = (): void => {
    if (activeTimer !== null) window.clearTimeout(activeTimer);
    if (phaseTimer !== null) window.clearTimeout(phaseTimer);
    activeTimer = phaseTimer = null;
  };
  const stopLayoutWatch = (): void => {
    layoutObserver?.disconnect();
    layoutObserver = null;
  };
  const hideEl = (): void => {
    stopLayoutWatch();
    if (!el) return;
    el.hidden = true;
    el.classList.remove('callout-show', 'compact', 'slim');
    for (const p of ['left', 'top', 'max-width']) el.style.removeProperty(p);
    el.removeAttribute('data-callout-relic');
    el.replaceChildren();
  };
  const resetQueue = (): void => {
    clearTimers();
    current = null;
    queue.length = 0;
    phasePending = false;
    hideEl();
  };
  // Dismiss any visible callout without re-queuing so an interrupted relic never plays twice.
  const dismissActiveForPhase = (): void => {
    if (!current) return;
    if (activeTimer !== null) window.clearTimeout(activeTimer);
    activeTimer = null;
    current = null;
    hideEl();
  };
  const startLayoutWatch = (): void => {
    stopLayoutWatch();
    if (!el || typeof ResizeObserver !== 'function') return;
    const ro = new ResizeObserver(() => {
      if (!destroyed && !el.hidden) placeCallout(root, el);
    });
    ro.observe(root);
    for (const node of root.querySelectorAll(WATCH_SEL)) ro.observe(node);
    layoutObserver = ro;
  };
  const showNext = (): void => {
    if (destroyed || !el || current) return;
    if (isSettled(root)) return resetQueue();
    if (bannerVisible() || phasePending) return;
    const next = queue.shift();
    if (!next) return;
    current = next;
    el.dataset.calloutRelic = next.id;
    const emblem = h('div', 'relic-callout-emblem');
    emblem.setAttribute('aria-hidden', 'true');
    // `relicIcon` emits static hardcoded line glyphs only; name/text use textContent.
    emblem.innerHTML = relicIcon(next.icon);
    const body = h('div', 'relic-callout-body');
    const nameEl = h('strong', 'relic-callout-name');
    nameEl.textContent = next.name;
    const textEl = h('span', 'relic-callout-text');
    textEl.textContent = next.text;
    body.append(nameEl, textEl);
    el.replaceChildren(emblem, body);
    el.hidden = false;
    el.classList.remove('callout-show');
    placeCallout(root, el);
    startLayoutWatch();
    const reduced = isReducedMotion();
    if (!reduced) void el.offsetWidth;
    el.classList.add('callout-show');
    activeTimer = window.setTimeout(
      () => {
        activeTimer = null;
        current = null;
        hideEl();
        showNext();
      },
      reduced ? CALLOUT_REDUCED_MS : CALLOUT_MS,
    );
  };
  const flush = (): void => {
    if (destroyed) return;
    if (bannerVisible()) dismissActiveForPhase();
    else if (!phasePending) showNext();
  };
  if (banner && typeof MutationObserver === 'function') {
    bannerObserver = new MutationObserver(() => {
      if (destroyed) return;
      phasePending = false;
      if (phaseTimer !== null) window.clearTimeout(phaseTimer);
      phaseTimer = null;
      if (bannerVisible()) dismissActiveForPhase();
      else flush();
    });
    bannerObserver.observe(banner, { attributes: true, attributeFilter: ['hidden'] });
  }
  const handle = (events: GameEvent[]): void => {
    if (destroyed || !el) return;
    if (isSettled(root)) return resetQueue();
    const hasPhase = events.some((e) => e.type === 'phase');
    for (const ev of events) {
      if (ev.type !== 'relic') continue;
      const id = String(ev.id ?? '');
      const def = id && !announced.has(id) ? byId.get(id) : undefined;
      if (!def) continue;
      announced.add(id);
      queue.push(def);
    }
    if (hasPhase) {
      phasePending = true;
      dismissActiveForPhase();
      if (!bannerVisible() && phaseTimer === null) {
        phaseTimer = window.setTimeout(() => {
          phaseTimer = null;
          if (!bannerVisible()) {
            phasePending = false;
            flush();
          }
        }, PHASE_SYNC_MS);
      }
      return;
    }
    flush();
  };
  const destroy = (): void => {
    destroyed = true;
    bannerObserver?.disconnect();
    bannerObserver = null;
    announced.clear();
    resetQueue();
  };
  return { handle, destroy };
}
