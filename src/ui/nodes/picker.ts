import type { GameData } from '../../data';
import { resolvePick } from '../../game/journey';
import { upgradableCards } from '../../game/effects';
import type { Journey, PendingPick } from '../../game/types';
import { cardTile } from '../cardtile';
import { button, h } from '../dom';
import type { Act } from './frame';
import { markShopDeal } from './shop';

/** The card picker for the first pending pick: offer (choose 1 or skip), remove, or upgrade. */
export function pickerView(j: Journey, data: GameData, pick: PendingPick, act: Act): HTMLElement {
  const box = h('div', 'picker');
  box.dataset.pick = pick.kind;
  const done = (arg: Parameters<typeof resolvePick>[2]): void => {
    const nodeId = j.node?.nodeId;
    const isShopRemoval =
      j.node?.kind === 'shop' &&
      pick.kind === 'remove' &&
      !('skip' in arg && arg.skip) &&
      nodeId !== undefined;
    if (resolvePick(data, j, arg)) {
      if (isShopRemoval) markShopDeal(nodeId);
      act.commit();
    }
  };
  const grid = h('div', 'tile-row');
  if (pick.kind === 'offer') {
    box.append(h('p', 'picker-prompt', 'Choose a card for the deck.'));
    for (const id of pick.cards) {
      const t = cardTile(data, id);
      t.addEventListener('click', () => done({ cardId: id }));
      grid.append(t);
    }
    box.append(
      grid,
      button('Skip', 'skip-pick', () => done({ skip: true })),
    );
    return box;
  }
  const fee = pick.kind === 'remove' && pick.price !== undefined ? ` (${pick.price} scrap)` : '';
  box.append(
    h(
      'p',
      'picker-prompt',
      pick.kind === 'remove' ? `Choose a card to remove${fee}.` : 'Choose a card to upgrade.',
    ),
  );
  const cards = pick.kind === 'remove' ? j.run.deck : upgradableCards(data, j);
  for (const c of cards) {
    const t = cardTile(data, c.cardId);
    t.dataset.iid = String(c.iid);
    t.addEventListener('click', () => done({ iid: c.iid }));
    grid.append(t);
  }
  box.append(grid);
  if (pick.kind === 'remove' && pick.cancellable)
    box.append(button('Cancel', 'skip-pick', () => done({ skip: true })));
  return box;
}
