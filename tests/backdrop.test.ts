import { describe, expect, it } from 'vitest';
import { backdropSvg } from '../src/ui/combat/backdrop';

describe('combat backdrop', () => {
  // Inside the backdrop's noise filter a dimmed group needs its own layer in every frame. As wide
  // as the deck, that took an idle 1440x900 fight from 60 to 15 frames a second.
  it.each([1, 2] as const)('dims the act %i deck without a group layer', (act) => {
    const deck = /<g class="bd-deckwork"[^>]*>/.exec(backdropSvg(act))?.[0];
    expect(deck).toBeDefined();
    expect(deck).not.toMatch(/\sopacity=/);
  });
});
