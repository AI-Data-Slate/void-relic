import type { CombatState } from '../../engine';
import type { CardView } from './controller';
import { dreadNote, dreadState, intentDetail } from './hud-info';

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** Enemy details the player opened and whether they dismissed the current card notes. */
export interface DetailState {
  cardDismissed: boolean;
  all: boolean;
  open: Set<string>;
}

export const isOpen = (d: DetailState, uid: string): boolean => d.all || d.open.has(uid);

const list = (lines: string[]): string =>
  `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`;

/**
 * Fill the detail panel (selected card consequences + opened enemy intents) and sync the
 * `aria-expanded` state of every intent button. Read-only: it reads state, never changes it.
 */
export function renderDetail(
  panel: HTMLElement,
  root: HTMLElement,
  st: CombatState,
  selected: CardView | undefined,
  d: DetailState,
): void {
  const sections: string[] = [];
  if (selected && !d.cardDismissed && (selected.notes.length || selected.costNote)) {
    const lines = [selected.costNote, ...selected.notes].filter(Boolean);
    sections.push(
      `<section class="detail-card"><h3>${esc(selected.def.name)} <span>cost ${String(selected.cost)}</span></h3>${list(lines)}</section>`,
    );
  }
  if (st.phase === 'player') {
    for (const u of st.units) {
      if (u.side !== 'enemy' || u.dead || !isOpen(d, u.id)) continue;
      const info = intentDetail(st, u);
      if (!info) continue;
      sections.push(
        `<section class="detail-intent${info.skip ? ' skip' : ''}"><h3>${esc(info.title)}</h3>${list(info.lines)}</section>`,
      );
    }
  }
  root.querySelectorAll<HTMLElement>('.unit.enemy').forEach((el) => {
    const btn = el.querySelector('.intent-btn');
    if (btn) btn.setAttribute('aria-expanded', String(isOpen(d, el.dataset.uid ?? '')));
  });
  if (sections.length) {
    sections.push(
      `<section class="detail-dread"><h3>Dread ${st.dread}/100: ${dreadState(st.dread)}</h3><p>${esc(dreadNote(st.dread))}</p></section>`,
    );
  }
  panel.hidden = sections.length === 0;
  panel.innerHTML = sections.length
    ? `<div class="detail-body">${sections.join('')}</div><button type="button" class="detail-close">Close details</button>`
    : '';
}
