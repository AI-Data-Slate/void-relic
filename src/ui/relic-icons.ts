import type { RelicIconId } from '../data/types';

/** Original 24×24 line glyphs, drawn in `currentColor`. No external references. */
const GLYPHS: Record<RelicIconId, string> = {
  emberLantern:
    '<path d="M9 6V4a3 3 0 0 1 6 0v2M7 6h10l-1.5 3v9l1.5 3H7l1.5-3V9z"/><path d="M12 10c2 2 2 5 0 6-2-1-2-4 0-6z" fill="currentColor"/>',
  dampenerCoil:
    '<path d="M4 7c0-3 16-3 16 0s-16 3-16 0m0 5c0 3 16 3 16 0M4 17c0 3 16 3 16 0M4 7v10M20 7v10"/>',
  surgeonsSigil:
    '<circle cx="12" cy="12" r="9"/><path d="M10 6h4v4h4v4h-4v4h-4v-4H6v-4h4z" fill="currentColor"/>',
  hoardersSatchel:
    '<path d="M4 10h16l-1.5 11h-13zM8 10V7a4 4 0 0 1 8 0v3M4 10l8 5 8-5"/><circle cx="12" cy="17" r="1.5" fill="currentColor"/>',
  crackedOptic:
    '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/><path d="M13 3l-2 5 3 2M15 14l1 3 3 1"/>',
  broodGlassShard: '<path d="M13 2l6 9-5 11-9-8zM13 2l-1 11 2 9M12 13l7-2M12 13l-7 1"/>',
  candleStub:
    '<path d="M8 12h8v9H8zM5 21h14M10 12v3M12 12V9"/><path d="M12 3c2.5 2.5 2 6 0 6s-2.5-3.5 0-6z" fill="currentColor"/>',
  luckyTooth:
    '<path d="M5 6c2-4 5-2 7-2s5-2 7 2c1 3-1 6-2 8s-1 7-3 7-1-6-2-6-0 6-2 6-2-5-3-7S4 9 5 6z"/>',
  slagCapacitor:
    '<path d="M7 5h10v15H7zM9 2v3M15 2v3"/><path d="M13 8l-4 5h3l-1 4 4-5h-3z" fill="currentColor"/>',
  cinderTally:
    '<path d="M6 5v14M11 5v14M16 5v14M3 16l17-8"/><circle cx="20" cy="4" r="2" fill="currentColor"/>',
  reliquaryCenser:
    '<path d="M12 2l-5 9M12 2l5 9M5 11h14c0 5-3 8-7 8s-7-3-7-8zM9 22h6M12 19v3M9 14h.01M12 15h.01M15 14h.01"/>',
  vultureClaw:
    '<path d="M9 2h6l-1 7H10zM10 9c-5 2-7 6-6 12 2-4 4-6 7-7M14 9c5 2 7 6 6 12-2-4-4-6-7-7M12 10v11"/>',
  bulwarkDynamo:
    '<path d="M12 2l9 3v7c0 5-4 8-9 10-5-2-9-5-9-10V5z"/><circle cx="12" cy="11" r="3.5"/><path d="M12 5.5v2M12 14.5v2M6.5 11h2M15.5 11h2"/>',
  dreadMetronome:
    '<path d="M9 3h6l4 18H5zM12 16l5-10M8 17h8"/><circle cx="15.5" cy="9" r="1.8" fill="currentColor"/>',
};

/** Decorative SVG markup for a relic; the adjacent text carries the meaning. */
export function relicIcon(id: RelicIconId): string {
  return `<svg class="relic-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${GLYPHS[id]}</svg>`;
}
