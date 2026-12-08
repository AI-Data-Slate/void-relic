import type { GameData, Rarity } from '../data';
import { rngInt, rngNext, rngPick } from '../engine/rng';
import { addCard, addRelic, offerCards, removeCard } from './effects';
import type { Journey, NodeState, ShopItem } from './types';

export function removalPrice(data: GameData, j: Journey): number {
  const { base, step } = data.shop.removeCard;
  return base + step * j.removals;
}

/** Roll this visit's stock. Stored on the node so a reload shows the same shelves. */
export function makeShop(data: GameData, j: Journey): NonNullable<NodeState['shop']> {
  const { cards, relics, rareChance } = data.shop.stock;
  const ids = offerCards(data, j, { rare: rareChance, uncommon: 0.4 }, cards);
  const cardItems: ShopItem[] = ids.map((id) => {
    const rarity = data.content.cards[id].rarity ?? 'common';
    const upId = data.upgrades[id];
    const upgraded = upId !== undefined && rngNext(j.run.rng) < 0.25;
    const price = data.shop.cardPrice[rarity];
    return {
      id: upgraded ? upId : id,
      price: upgraded ? Math.round(price * data.shop.upgradedCardMarkup) : price,
      sold: false,
    };
  });
  const owned = new Set(j.relics);
  const pool = data.relics.filter((r) => !owned.has(r.id));
  const relicItems: ShopItem[] = [];
  for (let i = 0; i < relics && pool.length; i++) {
    const [r] = pool.splice(rngInt(j.run.rng, pool.length), 1);
    relicItems.push({ id: r.id, price: data.shop.relicPrice[r.rarity as Rarity], sold: false });
  }
  return {
    cards: cardItems,
    relics: relicItems,
    line: rngPick(j.run.rng, data.shop.scumMasterLines),
  };
}

export function buyCard(data: GameData, j: Journey, index: number): boolean {
  const item = j.node?.shop?.cards[index];
  if (!item || item.sold || j.scrap < item.price) return false;
  j.scrap -= item.price;
  item.sold = true;
  addCard(data, j, item.id);
  return true;
}

export function buyRelic(j: Journey, index: number): boolean {
  const item = j.node?.shop?.relics[index];
  if (!item || item.sold || j.scrap < item.price) return false;
  j.scrap -= item.price;
  item.sold = true;
  addRelic(j, item.id);
  return true;
}

/** Open the removal picker; the fee is charged when the card is actually removed. */
export function startRemoval(data: GameData, j: Journey): boolean {
  const price = removalPrice(data, j);
  if (!j.node || j.scrap < price || j.run.deck.length <= 1) return false;
  j.node.picks.push({ kind: 'remove', price, cancellable: true });
  return true;
}

export function finishRemoval(j: Journey, iid: number, price: number | undefined): boolean {
  if (price !== undefined && j.scrap < price) return false;
  if (!removeCard(j, iid)) return false;
  if (price !== undefined) {
    j.scrap -= price;
    j.removals += 1;
  }
  return true;
}
