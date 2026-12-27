/** Bundled into the page by readability.spec.ts: every card in every state, drawn by the app. */
import { buildGameData } from '../src/data';
import { spawnEnemy } from '../src/engine/combat';
import { cardTile } from '../src/ui/cardtile';
import { newCombat, type CardView } from '../src/ui/combat/controller';
import { cardElement } from '../src/ui/combat/hand';
import { mountCombat } from '../src/ui/combat/screen';

const data = buildGameData();
const cards = Object.values(data.content.cards);

export const encounterIds = (): string[] => Object.keys(data.encounters);

/** Replace the page with the real combat screen for one encounter. */
export function mountFight(id: string, stress: boolean): void {
  const ctl = newCombat(data.content, data.encounters, id, 'fit');
  const st = ctl.st;
  const ambush = data.encounters[id]!.ambush;
  if (ambush) spawnEnemy(st, ambush.enemy, ambush.rank, true);
  if (stress) {
    // A heavy turn: a six-card hand with Terror on Bastion, full Dread and badged units.
    for (const u of st.units) {
      if (u.side === 'hero') u.block = 12;
      else u.statuses = { vulnerable: 2 };
      if (u.defId === 'bastion') u.affliction = 'terror';
    }
    st.dread = 100;
    st.hand.push(...st.draw.splice(0, Math.max(0, 6 - st.hand.length)));
  }
  const app = document.querySelector<HTMLElement>('#app')!;
  mountCombat(app, ctl, () => undefined, { relics: data.relics.slice(0, 8) });
  // The longest instruction the status line carries.
  if (stress)
    app.querySelector('.status-line')!.textContent =
      'Coordinated Strike: choose a target (click, arrows/Tab, Enter).';
}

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
