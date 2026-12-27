/** Bundled into the page by readability.spec.ts: every card in every state, drawn by the app. */
import { buildGameData } from '../src/data';
import { cardTile } from '../src/ui/cardtile';
import { cardElement } from '../src/ui/combat/hand';
import type { CardView } from '../src/ui/combat/controller';

const data = buildGameData();
const cards = Object.values(data.content.cards);

export function handStates(): { label: string; el: HTMLElement }[] {
  return cards.flatMap((def) => {
    const base: CardView = {
      card: { iid: 1, cardId: def.id, owner: def.owner },
      def,
      cost: def.cost,
      owner: undefined,
      failure: null,
      needsPick: false,
      costNote: '',
      notes: [],
    };
    const risky = def.ops.some((o) => o.op === 'recoil' || o.op === 'heat');
    const loaded: CardView = {
      ...base,
      costNote: 'Terror: costs 1 more.',
      notes: risky ? ['Takes damage.'] : [],
    };
    return [
      { label: def.id, el: cardElement(base, 0, false) },
      { label: `${def.id} flagged`, el: cardElement(loaded, 0, false) },
    ];
  });
}

export function tileStates(): { label: string; host: string; el: HTMLElement }[] {
  return cards.flatMap((def) =>
    ['shelf', 'picker', 'deck', 'summary'].map((host) => ({
      label: `${def.id} in ${host}`,
      host,
      el: cardTile(
        data,
        def.id,
        host === 'shelf' ? { price: 999, note: 'Sold', disabled: true } : {},
      ),
    })),
  );
}
