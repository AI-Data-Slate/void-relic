import type { GameData } from '../../data';
import { buyCard, buyRelic, removalPrice, startRemoval } from '../../game/shop';
import type { Journey } from '../../game/types';
import { cardTile } from '../cardtile';
import { button, esc, h } from '../dom';
import { relicIcon } from '../relic-icons';
import { mountScene } from '../scenes/loader';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

interface ShopDealToken {
  nodeId: string;
  until: number;
}

const DEAL_MS = 2200;
const DEAL_REDUCED_MS = 1400;

let shopDeal: ShopDealToken | null = null;
let revertTimer: number | undefined;

function dealDurationMs(): number {
  const reduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduced ? DEAL_REDUCED_MS : DEAL_MS;
}

function stopRevertTimer(): void {
  if (revertTimer !== undefined) {
    window.clearTimeout(revertTimer);
    revertTimer = undefined;
  }
}

/** Transient UI-only cue so the Scum Master reacts across the synchronous shop DOM remount. */
export function markShopDeal(nodeId: string): void {
  stopRevertTimer();
  shopDeal = { nodeId, until: Date.now() + dealDurationMs() };
}

/** Clear any pending Scum Master deal reaction (on leave or node change). */
export function clearShopDeal(): void {
  stopRevertTimer();
  shopDeal = null;
}

export function shopScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const shop = j.node?.shop;
  if (!j.node || !shop) throw new Error('shopScreen: no active shop');
  const nodeId = j.node.nodeId;
  if (shopDeal && (shopDeal.nodeId !== nodeId || Date.now() >= shopDeal.until)) {
    clearShopDeal();
  }
  const activeDeal = shopDeal !== null && shopDeal.nodeId === nodeId && Date.now() < shopDeal.until;
  const { root, panel } = nodeFrame(
    j,
    data,
    'shop',
    'Salvage Shop',
    activeDeal ? 'shop-deal' : 'shop-idle',
  );
  if (activeDeal && shopDeal) {
    const slot = panel.querySelector<HTMLElement>('.node-scene');
    const token = shopDeal;
    if (slot) {
      slot.classList.add('shop-deal-active');
      stopRevertTimer();
      revertTimer = window.setTimeout(
        () => {
          revertTimer = undefined;
          if (shopDeal === token) shopDeal = null;
          if (slot.isConnected && slot.dataset.scene === 'shop-deal') {
            slot.classList.remove('shop-deal-active');
            mountScene(slot, 'shop-idle', 'Salvage Shop');
          }
        },
        Math.max(0, token.until - Date.now()),
      );
    }
  }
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
      if (buyCard(data, j, i)) {
        markShopDeal(nodeId);
        act.commit();
      }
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
      if (buyRelic(j, i)) {
        markShopDeal(nodeId);
        act.commit();
      }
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
    button('Leave shop', 'continue', () => {
      clearShopDeal();
      act.leave();
    }),
  );
  return root;
}
