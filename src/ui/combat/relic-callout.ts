import type { RelicDef } from '../../data/types';
import type { GameEvent } from '../../engine';
import { h } from '../dom';
import { relicIcon } from '../relic-icons';

/** Display duration (ms) for each once-per-fight relic callout. */
export const CALLOUT_MS = 2200;
/** Reduced-motion display duration (ms), with zero slide animation. */
export const CALLOUT_REDUCED_MS = 1200;
/** Short grace wait if a phase event arrives before `playPhaseCinematic` flips `banner.hidden`. */
const PHASE_SYNC_MS = 80;

export interface RelicCallout {
  /** Queue any first-time reactive relic triggers from an event batch. */
  handle(events: GameEvent[]): void;
  /** Cancel pending timers, disconnect observers, clear fight state, and hide the callout. */
  destroy(): void;
}

const isReducedMotion = (): boolean =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const isSettled = (root: HTMLElement): boolean =>
  root.dataset.phase === 'won' || root.dataset.phase === 'lost';

/** Measure the live HUD bottom and highest unit plate/intent to keep the callout clear. */
function placeCallout(root: HTMLElement, el: HTMLElement): void {
  const rootTop = root.getBoundingClientRect().top;
  const hudBottom =
    (root.querySelector('.hud')?.getBoundingClientRect().bottom ?? rootTop) - rootTop;
  const unitTops = [
    ...root.querySelectorAll<HTMLElement>(
      '.unit .plate, .unit .unit-name, .unit .bar, .unit .intent',
    ),
  ]
    .filter((node) => node.getClientRects().length > 0)
    .map((node) => node.getBoundingClientRect().top - rootTop);
  const minUnitTop = unitTops.length ? Math.min(...unitTops) : Infinity;

  el.classList.remove('docked');
  el.style.removeProperty('max-height');
  const height = el.getBoundingClientRect().height;
  const dock = Number.isFinite(minUnitTop) && minUnitTop - hudBottom < height + 8;
  el.classList.toggle('docked', dock);
  if (dock) {
    el.style.maxHeight = `${Math.max(36, Math.floor(minUnitTop - 8))}px`;
  }
}

/**
 * Create a per-fight queued relic callout controller scoped to one `mountCombat` lifetime.
 * Announces each reactive relic `id` at most once per fight in FIFO order while deferring to
 * `[data-testid="phase-banner"]` whenever a boss phase transition is active.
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
    el.classList.remove('callout-show', 'docked');
    el.style.removeProperty('max-height');
    el.removeAttribute('data-callout-relic');
    el.replaceChildren();
  };

  const deferForActiveBanner = (): void => {
    if (!current || !bannerVisible()) return;
    if (activeTimer !== null) {
      window.clearTimeout(activeTimer);
      activeTimer = null;
    }
    queue.unshift(current);
    current = null;
    hideEl();
  };

  const startLayoutWatch = (): void => {
    stopLayoutWatch();
    if (!el || typeof ResizeObserver !== 'function') return;
    const position = (): void => {
      if (!destroyed && !el.hidden) placeCallout(root, el);
    };
    const ro = new ResizeObserver(position);
    ro.observe(root);
    for (const node of root.querySelectorAll('.hud, .stage, .unit, .plate, .intent')) {
      ro.observe(node);
    }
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

    const hold = reduced ? CALLOUT_REDUCED_MS : CALLOUT_MS;
    activeTimer = window.setTimeout(() => {
      activeTimer = null;
      current = null;
      hideEl();
      showNext();
    }, hold);
  };

  const flush = (): void => {
    if (destroyed) return;
    if (bannerVisible()) {
      deferForActiveBanner();
      return;
    }
    if (phasePending) return;
    showNext();
  };

  if (banner && typeof MutationObserver === 'function') {
    bannerObserver = new MutationObserver(() => {
      if (destroyed) return;
      if (bannerVisible()) {
        phasePending = false;
        if (phaseTimer !== null) {
          window.clearTimeout(phaseTimer);
          phaseTimer = null;
        }
        deferForActiveBanner();
      } else {
        phasePending = false;
        flush();
      }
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
      deferForActiveBanner();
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
