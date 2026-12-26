import type { GameData } from '../../data';
import { buyCard, buyRelic, removalPrice, startRemoval } from '../../game/shop';
import type { Journey } from '../../game/types';
import { cardTile } from '../cardtile';
import { button, esc, h } from '../dom';
import { relicIcon } from '../relic-icons';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

export function shopScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const shop = j.node?.shop;
  if (!j.node || !shop) throw new Error('shopScreen: no active shop');
  const { root, panel } = nodeFrame(j, data, 'shop', 'Salvage Shop');
  panel.append(h('p', 'speaker', 'The Scum Master'), h('p', 'story', esc(shop.line)));
  const pick = j.node.picks[0];
  if (pick) {
    panel.append(pickerView(j, data, pick, act));
    return root;
  }
  const cards = h('div', 'tile-row shelf');
  shop.cards.forEach((item, i) => {
    const t = cardTile(data, item.id, {
      price: item.price,
      disabled: item.sold || j.scrap < item.price,
      note: item.sold ? 'Sold' : undefined,
    });
    t.dataset.shelf = 'card';
    t.addEventListener('click', () => {
      if (buyCard(data, j, i)) act.commit();
    });
    cards.append(t);
  });
  const relics = h('div', 'relic-row shelf');
  shop.relics.forEach((item, i) => {
    const r = data.relics.find((x) => x.id === item.id);
    const b = h('button', 'relic-item parchment-card');
    b.type = 'button';
    b.dataset.relic = item.id;
    b.disabled = item.sold || j.scrap < item.price;
    b.innerHTML = `<b>${r ? relicIcon(r.icon) : ''}${esc(r?.name ?? item.id)}</b><span>${esc(r?.text ?? '')}</span><em>${esc(r?.flavour ?? '')}</em>
      <span class="tile-price">${item.sold ? 'Sold' : `${item.price} scrap`}</span>`;
    b.addEventListener('click', () => {
      if (buyRelic(j, i)) act.commit();
    });
    relics.append(b);
  });
  const price = removalPrice(data, j);
  const remove = button(`Remove a card (${price} scrap)`, 'remove-card', () => {
    if (startRemoval(data, j)) act.commit();
  });
  remove.disabled = j.scrap < price || j.run.deck.length <= 1;
  panel.append(
    h('h3', '', 'Cards'),
    cards,
    h('h3', '', 'Relics'),
    relics,
    remove,
    button('Leave shop', 'continue', act.leave),
  );
  return root;
}
