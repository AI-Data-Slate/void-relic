import type { GameData } from '../../data';
import { buyCard, buyRelic, removalPrice, startRemoval } from '../../game/shop';
import type { Journey } from '../../game/types';
import { cardTile } from '../cardtile';
import { button, esc, h } from '../dom';
import { relicIcon } from '../relic-icons';
import { hasScene, mountScene, preloadScene, type SceneId } from '../scenes/loader';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

interface ShopDealToken {
  nodeId: string;
  phase: 'pending' | 'showing';
  /** Expiry timestamp (epoch ms), started only once `shop-deal` is actually displayed. */
  until: number;
  /** Ensures one transaction starts at most one pulse animation across DOM remounts. */
  pulsed: boolean;
}

const DEAL_MS = 2200;
const DEAL_REDUCED_MS = 1400;

let shopDeal: ShopDealToken | null = null;
let revertTimer: number | undefined;

function isReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function dealDurationMs(): number {
  return isReducedMotion() ? DEAL_REDUCED_MS : DEAL_MS;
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
  shopDeal = { nodeId, phase: 'pending', until: 0, pulsed: false };
}

/** Clear any pending Scum Master deal reaction (on leave or node change). */
export function clearShopDeal(): void {
  stopRevertTimer();
  shopDeal = null;
}

function revertToIdle(slot: HTMLElement, token: ShopDealToken): void {
  if (shopDeal === token) shopDeal = null;
  if (slot.isConnected && slot.dataset.scene === 'shop-deal') {
    slot.classList.remove('shop-deal-active', 'shop-deal-pulse');
    mountScene(slot, 'shop-idle', 'Salvage Shop');
  }
}

function scheduleRevert(slot: HTMLElement, token: ShopDealToken, delayMs: number): void {
  stopRevertTimer();
  revertTimer = window.setTimeout(
    () => {
      revertTimer = undefined;
      revertToIdle(slot, token);
    },
    Math.max(0, delayMs),
  );
}

function startPulseOnce(slot: HTMLElement, token: ShopDealToken): void {
  if (token.pulsed) return;
  token.pulsed = true;
  if (isReducedMotion()) return;
  const clear = (e: Event): void => {
    if (e.target !== slot) return;
    slot.classList.remove('shop-deal-pulse');
    slot.removeEventListener('animationend', clear);
    slot.removeEventListener('animationcancel', clear);
  };
  slot.addEventListener('animationend', clear);
  slot.addEventListener('animationcancel', clear);
  slot.classList.add('shop-deal-pulse');
}

function beginDealWindow(slot: HTMLElement, token: ShopDealToken): void {
  if (!slot.isConnected || shopDeal !== token || token.phase !== 'pending') return;
  const ms = dealDurationMs();
  token.phase = 'showing';
  token.until = Date.now() + ms;
  slot.classList.add('shop-deal-active');
  startPulseOnce(slot, token);
  scheduleRevert(slot, token, ms);
}

function mountShopDeal(slot: HTMLElement, token: ShopDealToken): void {
  mountScene(slot, 'shop-deal', 'Salvage Shop', {
    onSettled: (loaded) => {
      if (!slot.isConnected || shopDeal !== token) return;
      if (!loaded) {
        stopRevertTimer();
        revertToIdle(slot, token);
        return;
      }
      beginDealWindow(slot, token);
    },
  });
}

export function shopScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const shop = j.node?.shop;
  if (!j.node || !shop) throw new Error('shopScreen: no active shop');
  const nodeId = j.node.nodeId;
  if (
    shopDeal &&
    (shopDeal.nodeId !== nodeId || (shopDeal.phase === 'showing' && Date.now() >= shopDeal.until))
  ) {
    clearShopDeal();
  }
  const token = shopDeal && shopDeal.nodeId === nodeId ? shopDeal : null;
  const showDealImmediately =
    token !== null && (token.phase === 'showing' || hasScene('shop-deal'));
  const initialScene: SceneId = showDealImmediately ? 'shop-deal' : 'shop-idle';
  const { root, panel } = nodeFrame(j, data, 'shop', 'Salvage Shop', initialScene);
  if (token) {
    const slot = panel.querySelector<HTMLElement>('.node-scene');
    if (slot) {
      if (token.phase === 'showing') {
        slot.classList.add('shop-deal-active');
        scheduleRevert(slot, token, token.until - Date.now());
      } else if (showDealImmediately) {
        mountShopDeal(slot, token);
      } else {
        // Keep `shop-idle` visible during a cold fetch and start the display timer only once shown.
        void preloadScene('shop-deal').then((ok) => {
          if (!slot.isConnected || shopDeal !== token || token.phase !== 'pending') return;
          if (!ok) {
            clearShopDeal();
            return;
          }
          mountShopDeal(slot, token);
        });
      }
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
