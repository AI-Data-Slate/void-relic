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

const HUD_SEL = '.hud-title, .enc-name, .turn, .hud button, .dread, .dread-note, .combat-relic';
const UNIT_SEL = '.unit .plate, .unit .unit-name, .unit .bar, .unit .intent';
const CHROME_SEL = '.status-line, .console, .hud-detail:not([hidden])';
const WATCH_SEL =
  '.hud, .hud-title, .dread, .combat-relics, .stage, .unit, .plate, .intent, .hud-detail, .status-line, .console';

const isReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const isSettled = (root: HTMLElement): boolean =>
  root.dataset.phase === 'won' || root.dataset.phase === 'lost';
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
function measureBox(el: HTMLElement, maxW: number, compact: boolean): { w: number; h: number } {
  el.classList.toggle('compact', compact);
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
): [number, number][] {
  const blocked: [number, number][] = [];
  for (const r of obs) {
    if (r.bottom + PAD > yTop && r.top - PAD < yBot)
      blocked.push([Math.max(minX, r.left - PAD), Math.min(maxX, r.right + PAD)]);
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

/** Place `[data-testid="relic-callout"]` clear of live HUD items, units, and bottom chrome. */
function placeCallout(root: HTMLElement, el: HTMLElement): void {
  const rr = root.getBoundingClientRect();
  if (rr.width <= 0 || rr.height <= 0) return;
  const hudObs = visibleRects(root, rr, HUD_SEL);
  const unitObs = visibleRects(root, rr, UNIT_SEL);
  const chromeObs = visibleRects(root, rr, CHROME_SEL);
  const allObs = [...hudObs, ...unitObs, ...chromeObs];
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
  const fits = (left: number, top: number, w: number, hgt: number): boolean =>
    left >= minX &&
    left + w <= maxX &&
    top >= EDGE &&
    top + hgt <= rr.height - EDGE &&
    allObs.every(
      (o) => overlapArea({ left, top, right: left + w, bottom: top + hgt }, o, PAD) === 0,
    );
  const apply = (left: number, top: number, maxW: number, compact: boolean): void => {
    el.classList.toggle('compact', compact);
    el.style.maxWidth = `${Math.max(120, Math.floor(maxW))}px`;
    el.style.left = `${Math.round(Math.max(minX, Math.min(left, maxX - 120)))}px`;
    el.style.top = `${Math.round(Math.max(EDGE, Math.min(top, rr.height - EDGE - 24)))}px`;
  };
  const trySpans = (
    y: number,
    hgt: number,
    maxY: number,
    cap: number,
    compact: boolean,
  ): boolean => {
    for (const [s0, s1] of clearSpans(minX, maxX, y, y + hgt, allObs)) {
      if (s1 - s0 < 140) continue;
      const fitW = Math.min(cap, s1 - s0);
      const m = measureBox(el, fitW, compact);
      const x = s0 + (s1 - s0 - m.w) / 2;
      if (fits(x, y, m.w, m.h) && y + m.h <= maxY) {
        apply(x, y, fitW, compact);
        return true;
      }
    }
    return false;
  };
  const ys = [
    ...new Set([Math.round(stageTop + PAD), ...unitObs.map((r) => Math.round(r.bottom + PAD))]),
  ]
    .filter((y) => y >= Math.floor(stageTop) && y < botLim - 20)
    .sort((a, b) => a - b);
  const modes = [
    { compact: rr.width <= 640 || rr.height <= 520, cap: fullMaxW },
    { compact: true, cap: fullMaxW },
    { compact: true, cap: Math.min(fullMaxW, 280) },
  ];
  for (const { compact, cap } of modes) {
    const { w, h: hgt } = measureBox(el, cap, compact);
    for (const y of ys) {
      if (y + hgt > botLim - PAD) continue;
      const cx = Math.round((rr.width - w) / 2);
      if (fits(cx, y, w, hgt)) return apply(cx, y, cap, compact);
      if (trySpans(y, hgt, botLim - PAD, cap, compact)) return;
    }
  }
  if (hudObs.length) {
    const { h: hgt } = measureBox(el, fullMaxW, true);
    const hudTop = Math.max(EDGE, Math.round(Math.min(...hudObs.map((r) => r.top))));
    if (trySpans(hudTop, hgt, rr.height - EDGE, fullMaxW, true)) return;
  }
  const cap = Math.min(fullMaxW, 300);
  const { w, h: hgt } = measureBox(el, cap, true);
  const hardObs = [...hudObs, ...chromeObs];
  let best = {
    left: Math.round((rr.width - w) / 2),
    top: Math.round(stageTop + PAD),
    score: Infinity,
  };
  const maxY = Math.max(Math.round(stageTop + PAD), Math.floor(botLim - hgt - PAD));
  for (let y = Math.round(stageTop + PAD); y <= maxY; y += 8) {
    for (const x of [minX, Math.round((rr.width - w) / 2), Math.max(minX, maxX - w)]) {
      const cand: Rect = { left: x, top: y, right: x + w, bottom: y + hgt };
      if (hardObs.some((o) => overlapArea(cand, o, 0) > 0)) continue;
      const score = unitObs.reduce((sum, o) => sum + overlapArea(cand, o, PAD), 0);
      if (score < best.score) best = { left: x, top: y, score };
    }
  }
  apply(best.left, best.top, cap, true);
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
  const byId = new Map<string, RelicDef>();
  for (const r of relics) byId.set(r.id, r);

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
    if (activeTimer !== null) {
      window.clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (phaseTimer !== null) {
      window.clearTimeout(phaseTimer);
      phaseTimer = null;
    }
  };

  const stopLayoutWatch = (): void => {
    layoutObserver?.disconnect();
    layoutObserver = null;
  };

  const hideEl = (): void => {
    stopLayoutWatch();
    if (!el) return;
    el.hidden = true;
    el.classList.remove('callout-show', 'compact');
    el.style.removeProperty('left');
    el.style.removeProperty('top');
    el.style.removeProperty('max-width');
    el.removeAttribute('data-callout-relic');
    el.replaceChildren();
  };

  // Dismiss any visible callout without re-queuing so an interrupted relic never plays twice.
  const dismissActiveForPhase = (): void => {
    if (!current) return;
    if (activeTimer !== null) {
      window.clearTimeout(activeTimer);
      activeTimer = null;
    }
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
    if (isSettled(root)) {
      queue.length = 0;
      phasePending = false;
      hideEl();
      return;
    }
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
    if (bannerVisible()) {
      dismissActiveForPhase();
      return;
    }
    if (!phasePending) showNext();
  };

  if (banner && typeof MutationObserver === 'function') {
    bannerObserver = new MutationObserver(() => {
      if (destroyed) return;
      phasePending = false;
      if (phaseTimer !== null) {
        window.clearTimeout(phaseTimer);
        phaseTimer = null;
      }
      if (bannerVisible()) dismissActiveForPhase();
      else flush();
    });
    bannerObserver.observe(banner, { attributes: true, attributeFilter: ['hidden'] });
  }

  const handle = (events: GameEvent[]): void => {
    if (destroyed || !el) return;
    if (isSettled(root)) {
      clearTimers();
      current = null;
      queue.length = 0;
      phasePending = false;
      hideEl();
      return;
    }

    const hasPhase = events.some((e) => e.type === 'phase');
    const seenInBatch = new Set<string>();
    for (const ev of events) {
      if (ev.type !== 'relic') continue;
      const id = String(ev.id ?? '');
      if (!id || announced.has(id) || seenInBatch.has(id)) continue;
      const def = byId.get(id);
      if (!def) continue;
      announced.add(id);
      seenInBatch.add(id);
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
    clearTimers();
    bannerObserver?.disconnect();
    bannerObserver = null;
    stopLayoutWatch();
    announced.clear();
    queue.length = 0;
    current = null;
    phasePending = false;
    hideEl();
  };

  return { handle, destroy };
}
