import type { GameData } from '../data';
import { cardArt } from './card-art';
import { esc } from './dom';

const RANGE_LABEL = { melee: 'Melee', ranged: 'Ranged', none: 'Skill' } as const;
const TARGET_LABEL = { enemy: 'Enemy', ally: 'Ally', self: 'Self', none: 'No target' } as const;

export interface TileOpts {
  /** Shown as a price tag (shop). */
  price?: number;
  disabled?: boolean;
  /** Extra line under the card (e.g. "Sold"). */
  note?: string;
}

/** A parchment card shown outside combat: rewards, shop shelves, deck lists, pickers. */
export function cardTile(data: GameData, cardId: string, opts: TileOpts = {}): HTMLButtonElement {
  const def = data.content.cards[cardId];
  const owner = data.content.heroes[def.owner]?.name ?? def.owner;
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `card card-tile parchment-card hero-${def.owner}`;
  el.dataset.card = def.id;
  el.disabled = Boolean(opts.disabled);
  el.setAttribute(
    'aria-label',
    `${def.name}, cost ${String(def.cost)}. ${def.text ?? ''}${opts.price !== undefined ? ` Price ${opts.price} scrap.` : ''}`,
  );
  el.innerHTML = `
    <span class="card-cost" aria-hidden="true">${String(def.cost)}</span>
    <span class="card-name">${esc(def.name)}</span>
    <span class="card-owner"><span class="card-seal" aria-hidden="true"></span>${esc(owner)}</span>
    <span class="card-type"><span class="card-range">${RANGE_LABEL[def.range]} \u00B7 </span>${TARGET_LABEL[def.target]}${def.exhaust ? ' \u00B7 Exhaust' : ''}${def.rarity ? ` \u00B7 ${def.rarity}` : ''}</span>
    ${cardArt(def.id)}
    <span class="card-text">${esc(def.text ?? '')}</span>
    ${opts.price !== undefined ? `<span class="tile-price">${opts.price} scrap</span>` : ''}
    ${opts.note ? `<span class="tile-note">${esc(opts.note)}</span>` : ''}`;
  return el;
}
