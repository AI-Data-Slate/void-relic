import {
  OVERHEAT_DAMAGE,
  OVERHEAT_LIMIT,
  eliteRuleOf,
  type StatusId,
  type Unit,
} from '../../engine';
import type { CombatController, IntentChip } from './controller';
import { reducedMotion } from './fx';
import { intentDetail, type IntentDetail } from './hud-info';
import { loadPuppet } from './puppet';

const STATUS_CODE: Record<StatusId, [string, string]> = {
  strength: ['STR', 'Strength'],
  vulnerable: ['VUL', 'Vulnerable'],
  weak: ['WEAK', 'Weak'],
  bleed: ['BLD', 'Bleed'],
  corrode: ['COR', 'Corrode'],
  stun: ['STUN', 'Stun'],
  overheat: ['OVH', 'Overheat'],
  guard: ['GRD', 'Guard'],
  taunt: ['TNT', 'Taunt'],
};

// Small fixed paths: platform fonts may show a blank square or a full-colour emoji instead.
// The intent's accessible name carries the action and target; the art is decorative.
function sign(path: string): string {
  return `<svg class="combat-sign" viewBox="0 0 16 16" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${path}"/></svg>`;
}

const ICON: Record<IntentChip['kind'], string> = {
  attack: sign('M2 14 5 11M2 8l6 6M4 10l7-8 3-.5-.5 3-7.5 7.5'),
  block: sign('M8 1 14 3v4c0 3-2 6-6 8-4-2-6-5-6-8V3Z'),
  debuff: sign('M8 2v12m-5-5 5 5 5-5M3 2h10'),
  buff: sign('M8 14V2M3 7l5-5 5 5M3 14h10'),
  summon: sign('M6 2h4v4h4v4h-4v4H6v-4H2V6h4Z'),
  skip: sign('M4 2h2v12H4zM10 2h2v12h-2z'),
};

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

export interface StageRefs {
  heroes: HTMLElement;
  enemies: HTMLElement;
}

const SMALL_MINIONS = new Set(['skitterling', 'censorMote']);
export type UnitTier = 'hero' | 'normal' | 'elite' | 'boss';

/** The visual tier of one unit, resolved from the live definition table, never from the unit. */
function tierOf(u: Unit, ctl: CombatController): UnitTier {
  if (u.side !== 'enemy') return 'hero';
  return ctl.st.content.enemies[u.defId]?.tier ?? 'normal';
}

/** Stamp the tier and size class on an element. A phase change does it again for the new form. */
function markTier(el: HTMLElement, u: Unit, tier: UnitTier): void {
  el.dataset.tier = tier;
  el.dataset.scale = u.side === 'enemy' && SMALL_MINIONS.has(u.defId) ? 'small' : 'full';
}

export function unitElement(u: Unit, tier: UnitTier, variant = 0): HTMLElement {
  const el = document.createElement('div');
  el.className = `unit ${u.side}`;
  el.dataset.uid = u.id;
  el.dataset.def = u.defId;
  markTier(el, u, tier);
  el.dataset.variant = String(variant % 3);
  el.tabIndex = -1;
  el.innerHTML = `
    <div class="intent" hidden></div>
    <div class="puppet" aria-hidden="true"></div>
    <div class="float-anchor" aria-hidden="true"></div>
    <div class="ground-shadow"></div>
    ${variant ? '<span class="twin-accent" aria-hidden="true"></span>' : ''}
    <div class="plate">
      <div class="unit-name"></div>
      <div class="bar"><div class="bar-fill"></div><span class="bar-text"></span></div>
      <div class="badges"></div>
    </div>`;
  swapPuppet(el, u.defId);
  return el;
}

/**
 * Load the art for `defId` into the unit's puppet. The unit keeps its UID across a boss phase
 * change (`settlePhases` rewrites `defId` in place), so the element's `data-def` is the single
 * source of truth: a fetch that resolves after the definition has moved on is ignored, which
 * stops a delayed first-phase response from overwriting the later art.
 */
function swapPuppet(el: HTMLElement, defId: string): void {
  el.dataset.def = defId;
  const puppet = el.querySelector<HTMLElement>('.puppet');
  if (!puppet) return;
  void loadPuppet(defId).then((svg) => {
    if (el.dataset.def === defId) puppet.innerHTML = svg;
  });
}

function badge(cls: string, text: string, title: string): string {
  return `<span class="badge ${cls}" title="${esc(title)}">${esc(text)}</span>`;
}

function blockBadge(block: number): string {
  return `<span class="badge b-block" role="img" aria-label="Block ${block}" title="Block ${block}">${ICON.block}${block}</span>`;
}

function badgesFor(u: Unit, ctl?: CombatController): string {
  const out: string[] = [];
  const rule = ctl ? eliteRuleOf(ctl.st, u) : undefined;
  if (rule)
    out.push(
      `<button type="button" class="badge b-rule" data-testid="elite-rule-pill" aria-label="${esc(rule.name)}: ${esc(rule.summary)}">Rule</button>`,
    );
  if (u.block > 0) out.push(blockBadge(u.block));
  if (u.side === 'hero' && u.defId === 'bastion') {
    out.push(
      badge(
        'b-heat',
        `Heat ${u.heat}/${OVERHEAT_LIMIT}`,
        `Heat ${u.heat} of ${OVERHEAT_LIMIT}. At ${OVERHEAT_LIMIT} Bastion overheats: Heat resets, ${OVERHEAT_DAMAGE} damage, skips next turn.`,
      ),
    );
  } else if (u.heat > 0) {
    out.push(badge('b-heat', `Heat ${u.heat}`, `Heat ${u.heat}`));
  }
  for (const [id, stacks] of Object.entries(u.statuses) as [StatusId, number][]) {
    if (!stacks) continue;
    const [code, name] = STATUS_CODE[id];
    out.push(badge(`s-${id}`, `${code} ${stacks}`, `${name} ${stacks}`));
  }
  if (u.affliction) out.push(badge('b-afflict', u.affliction, `Affliction: ${u.affliction}`));
  if (u.skipping) out.push(badge('b-skip', 'SKIPS TURN', 'Cannot play cards this turn'));
  return out.join('');
}

/**
 * One tappable intent: words for every chip (amount \u00D7 hits, named status), the target rule,
 * and a full-sentence label. The button only toggles the detail panel; it never plays a card.
 */
function intentHtml(chips: IntentChip[], unit: Unit, detail: IntentDetail | null): string {
  const name = unit.intent?.name ?? '';
  const parts = chips.map(
    (c) =>
      `<span class="chip ${c.kind}"><i aria-hidden="true">${ICON[c.kind]}</i><b class="num">${esc(c.text)}</b></span>`,
  );
  const rule = detail?.rule ?? '';
  const spoken = detail ? [detail.title, ...detail.lines].join(' ') : name;
  return `<button type="button" class="intent-btn" aria-expanded="false" aria-label="${esc(spoken)} Show details.">
    <span class="chips">${parts.join('')}</span>
    <span class="intent-name">${esc(name)}</span>
    <span class="intent-rule">${esc(rule)}</span>
  </button>`;
}

/** Update one unit element from the engine state. */
export function patchUnit(el: HTMLElement, u: Unit, ctl: CombatController): void {
  if (el.dataset.def !== u.defId) {
    swapPuppet(el, u.defId);
    markTier(el, u, tierOf(u, ctl));
  }
  const label = u.side === 'hero' && u.kind === 'machine' ? 'INT' : 'HP';
  const pct = Math.max(0, Math.min(100, (u.hp / u.maxHp) * 100));
  el.classList.toggle('downed', u.downed);
  el.classList.toggle('dead', u.dead);
  el.dataset.rank = String(u.rank);
  el.setAttribute(
    'aria-label',
    `${u.name}, rank ${u.rank}, ${label} ${u.hp} of ${u.maxHp}${u.downed ? ', downed' : ''}`,
  );
  const name = el.querySelector('.unit-name');
  if (name) name.innerHTML = `<span class="rank-tag">R${u.rank}</span>${esc(u.name)}`;
  const fill = el.querySelector<HTMLElement>('.bar-fill');
  if (fill) fill.style.width = `${pct}%`;
  const text = el.querySelector('.bar-text');
  if (text) text.textContent = `${label} ${u.hp}/${u.maxHp}`;
  const badges = el.querySelector('.badges');
  if (badges) badges.innerHTML = badgesFor(u, ctl);
  const intent = el.querySelector<HTMLElement>('.intent');
  if (intent) {
    const chips = u.side === 'enemy' && ctl.st.phase === 'player' ? ctl.intentChips(u) : [];
    const detail = chips.length ? intentDetail(ctl.st, u) : null;
    intent.hidden = chips.length === 0;
    const html = chips.length ? intentHtml(chips, u, detail) : '';
    // Rewrite only on change so a focused intent button keeps focus across re-renders.
    if (intent.dataset.html !== html) {
      intent.dataset.html = html;
      intent.innerHTML = html;
    }
    intent.dataset.kind = chips[0]?.kind ?? '';
  }
}

/** Heroes: rank 3 on the far left, rank 1 nearest the centre. Enemies: rank 1 nearest the centre. */
export function layoutOrder(units: Unit[], side: 'hero' | 'enemy'): Unit[] {
  const mine = units.filter((u) => u.side === side && !u.dead);
  const sign = side === 'hero' ? -1 : 1;
  return mine.sort((a, b) => sign * (a.rank - b.rank) || units.indexOf(a) - units.indexOf(b));
}

/**
 * Let a unit that joins a running fight burst in. The class stays exactly as long as the animation
 * plays. Left on, it would play again whenever the row changes its order, because a box that is
 * moved in the page starts its animation anew. Under reduced motion nothing plays, so nothing
 * would take the class off either.
 */
function burstIn(el: HTMLElement): void {
  if (reducedMotion()) return;
  const over = (e: Event): void => {
    // The puppet inside has animations of its own, and their events pass by here.
    if (e.target === el) el.classList.remove('arrives');
  };
  el.addEventListener('animationend', over);
  el.addEventListener('animationcancel', over);
  el.classList.add('arrives');
}

/**
 * Pick the least-used variant slot for a new twin. Variant slots are fixed at creation, so a
 * replacement never copies a surviving twin's look. Occupancy comes from engine liveness, not
 * from the DOM: a dead twin still fading out must not reserve its slot, or a same-render
 * death + summon would duplicate a live survivor's variant.
 */
function freeVariant(u: Unit, host: HTMLElement, units: Unit[]): number {
  const live = new Set(units.filter((x) => !x.dead && x.id !== u.id).map((x) => x.id));
  const counts = [0, 0, 0];
  for (const el of host.querySelectorAll<HTMLElement>('.unit')) {
    if (!live.has(el.dataset.uid ?? '') || el.dataset.def !== u.defId) continue;
    const slot = Number(el.dataset.variant);
    if (Number.isInteger(slot) && slot >= 0 && slot < 3) counts[slot]++;
  }
  // With more than three simultaneous twins the three-slot contract cannot keep every mark
  // distinct; choose the least-used slot so duplicates are delayed and deterministic.
  return counts.indexOf(Math.min(...counts));
}

/** Sync the stage DOM with engine units (adds ambushers, drops dead units after their fade). */
export function syncStage(refs: StageRefs, ctl: CombatController): void {
  const units = ctl.st.units;
  for (const side of ['hero', 'enemy'] as const) {
    const host = side === 'hero' ? refs.heroes : refs.enemies;
    const order = layoutOrder(units, side);
    const have = new Map<string, HTMLElement>();
    host.querySelectorAll<HTMLElement>('.unit').forEach((el) => have.set(el.dataset.uid ?? '', el));
    order.forEach((u, i) => {
      let el = have.get(u.id);
      if (!el) {
        // Occurrence index among live twins is fixed at creation: re-renders never reshuffle it.
        el = unitElement(u, tierOf(u, ctl), freeVariant(u, host, units));
        if (u.side === 'enemy' && ctl.st.turn > 1) burstIn(el);
      }
      if (host.children[i] !== el) host.insertBefore(el, host.children[i] ?? null);
      have.delete(u.id);
      patchUnit(el, u, ctl);
    });
    // Anything left is dead: let the fade play, then remove.
    for (const el of have.values()) {
      const u = units.find((x) => x.id === el.dataset.uid);
      if (u) patchUnit(el, u, ctl);
      el.classList.add('dead');
      window.setTimeout(() => el.remove(), 1600);
    }
  }
}
