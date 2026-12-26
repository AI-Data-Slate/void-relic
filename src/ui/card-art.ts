import { BASTION_ART } from './card-art/bastion';
import { FERRUM_ART } from './card-art/ferrum';
import { NINE_ART } from './card-art/nine';
import { FLARE, INK, burst } from './card-art/kit';

/** One original ink drawing per card, keyed by base card id. */
const ART: Record<string, string> = { ...BASTION_ART, ...FERRUM_ART, ...NINE_ART };

/** Upgraded cards are `<base id>+`: the same drawing with a gilt star pinned to the panel corner. */
const UPGRADE_MARK = `<svg class="card-art-plus" viewBox="0 0 20 20" stroke="${INK}" stroke-linejoin="round" aria-hidden="true" focusable="false">${burst(10, 10.5, 9, 4.2, 5, FLARE)}</svg>`;

const baseId = (id: string): string => id.replace(/\+$/, '');

export function hasCardArt(id: string): boolean {
  return Object.hasOwn(ART, baseId(id));
}

/**
 * Decorative illustration for a card, or '' when there is none. The card's name and rules text
 * carry the meaning. card-art.css gives it whatever height the text leaves free.
 */
export function cardArt(id: string): string {
  if (!hasCardArt(id)) return '';
  const mark = id.endsWith('+') ? UPGRADE_MARK : '';
  return `<span class="card-art" aria-hidden="true"><span class="card-art-panel"><svg viewBox="0 0 100 45" stroke="${INK}" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true" focusable="false">${ART[baseId(id)]}</svg>${mark}</span></span>`;
}
