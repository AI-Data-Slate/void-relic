import { cardArt } from '../card-art';
import { failureText, type CardView } from './controller';

const esc = (s: string): string =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

const RANGE_LABEL = { melee: 'Melee', ranged: 'Ranged', none: 'Skill' } as const;
const TARGET_LABEL = { enemy: 'Enemy', ally: 'Ally', self: 'Self', none: 'No target' } as const;

/** Visible words (not colour) for a modified cost and for Recoil / Heat consequences. */
function flagsHtml(view: CardView): string {
  const flags: string[] = [];
  if (view.costNote) {
    flags.push(`<span class="card-flag cost-mod">\u25B2 Base ${String(view.def.cost)}</span>`);
  }
  if (view.notes.length) {
    const kinds = ['recoil', 'heat'].filter((k) => view.def.ops.some((o) => o.op === k));
    const word = kinds.map((k) => k.charAt(0).toUpperCase() + k.slice(1)).join(' + ');
    flags.push(`<span class="card-flag warn">\u26A0 ${word}</span>`);
  }
  return flags.length ? `<span class="card-flags">${flags.join('')}</span>` : '';
}

/** Render one parchment card (hero seal colour, cost, text, unplayable reason). */
export function cardElement(view: CardView, index: number, selected: boolean): HTMLButtonElement {
  const { def, owner } = view;
  const reason = failureText(view);
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `card parchment-card hero-${def.owner}`;
  el.classList.toggle('unplayable', Boolean(view.failure));
  el.classList.toggle('grief', view.failure === 'grief');
  el.classList.toggle('selected', selected);
  el.dataset.iid = String(view.card.iid);
  el.dataset.card = def.id;
  el.dataset.index = String(index);
  el.dataset.target = def.target;
  el.dataset.playable = view.failure ? 'false' : 'true';
  el.setAttribute('aria-pressed', String(selected));
  el.setAttribute('aria-disabled', String(Boolean(view.failure)));
  el.setAttribute(
    'aria-label',
    `${index + 1}. ${def.name}, cost ${String(view.cost)}. ${view.costNote} ${def.text ?? ''} ${view.notes.join(' ')}${reason ? ` Unplayable: ${reason}` : ''}`.replace(
      / {2,}/g,
      ' ',
    ),
  );
  if (reason) el.title = reason;
  const key = index < 9 ? String(index + 1) : index === 9 ? '0' : '';
  el.innerHTML = `
    <span class="card-cost" aria-hidden="true">${String(view.cost)}</span>
    <span class="card-key" aria-hidden="true">${key}</span>
    <span class="card-name">${esc(def.name)}</span>
    <span class="card-owner"><span class="card-seal" aria-hidden="true"></span>${esc(owner?.name ?? def.owner)}</span>
    <span class="card-type"><span class="card-range">${RANGE_LABEL[def.range]} \u00B7 </span>${TARGET_LABEL[def.target]}${def.exhaust ? ' \u00B7 Exhaust' : ''}</span>
    ${cardArt(def.id)}
    <span class="card-text">${esc(def.text ?? '')}</span>
    ${flagsHtml(view)}
    ${reason ? `<span class="card-reason" role="tooltip">${esc(reason)}</span>` : ''}
    ${view.failure === 'grief' ? '<span class="grief-stamp" aria-hidden="true">GRIEF</span>' : ''}`;
  return el;
}

export function renderHand(
  host: HTMLElement,
  views: CardView[],
  selectedIid: number | null,
): HTMLButtonElement[] {
  const scroll = host.scrollLeft; // keep the swipe position across re-renders
  host.replaceChildren();
  const els = views.map((v, i) => cardElement(v, i, v.card.iid === selectedIid));
  host.append(...els);
  host.dataset.count = String(views.length);
  host.scrollLeft = scroll;
  updateCue(host);
  return els;
}

/** Mark the wrapper with which edges still hide cards, so CSS can draw an overflow cue. */
function updateCue(host: HTMLElement): void {
  const wrap = host.parentElement;
  if (!wrap) return;
  const max = host.scrollWidth - host.clientWidth;
  wrap.dataset.moreLeft = String(host.scrollLeft > 4);
  wrap.dataset.moreRight = String(max - host.scrollLeft > 4);
}

/** Keep the overflow cue in sync with scrolling and resizing. Returns an unbind function. */
export function bindHandCue(host: HTMLElement): () => void {
  const update = (): void => updateCue(host);
  host.addEventListener('scroll', update, { passive: true });
  window.addEventListener('resize', update);
  const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
  ro?.observe(host);
  update();
  return () => {
    host.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    ro?.disconnect();
  };
}
