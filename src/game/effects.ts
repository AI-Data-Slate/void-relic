import { DREAD_MAX } from '../engine/combat';
import type { GameData, RunEffect } from '../data';
import { rngInt } from '../engine/rng';
import type { Journey, NodeState, PendingPick } from './types';

export const heroMaxHp = (data: GameData, j: Journey, heroId: string): number =>
  j.run.heroes.find((h) => h.id === heroId)?.maxHp ?? data.content.heroes[heroId].maxHp;

export function relicMod(data: GameData, j: Journey, key: string): number {
  let sum = 0;
  for (const id of j.relics) {
    const mods = data.relics.find((r) => r.id === id)?.modifiers as
      Record<string, number> | undefined;
    sum += mods?.[key] ?? 0;
  }
  return sum;
}

export function addCard(data: GameData, j: Journey, cardId: string): void {
  const def = data.content.cards[cardId];
  j.run.deck.push({ iid: j.run.nextIid++, cardId, owner: def.owner });
}

export function addRelic(j: Journey, relicId: string): void {
  if (!j.relics.includes(relicId)) j.relics.push(relicId);
}

export function changeDread(j: Journey, amount: number): void {
  j.run.dread = Math.max(0, Math.min(DREAD_MAX, j.run.dread + amount));
}

/** Deck cards that have an upgraded version. */
export function upgradableCards(data: GameData, j: Journey) {
  return j.run.deck.filter((c) => data.upgrades[c.cardId]);
}

export function upgradeCard(data: GameData, j: Journey, iid: number): boolean {
  const card = j.run.deck.find((c) => c.iid === iid);
  const up = card && data.upgrades[card.cardId];
  if (!card || !up) return false;
  card.cardId = up;
  return true;
}

/** How many cards can still be removed: the deck never drops below one. */
const removableCount = (j: Journey): number => Math.max(0, j.run.deck.length - 1);

/** False when a card pick the effects ask for has no card to act on at all. */
export function canApply(data: GameData, j: Journey, effects: RunEffect[]): boolean {
  return effects.every((e) => {
    if (e.kind === 'upgradeCard') return upgradableCards(data, j).length > 0;
    if (e.kind === 'removeCard') return removableCount(j) > 0;
    return true;
  });
}

/**
 * Drop mandatory picks that have no card left to act on, counting the queue in order. Such a pick
 * can be neither resolved nor skipped (older saves queued them).
 */
export function pruneStuckPicks(data: GameData, j: Journey): void {
  if (!j.node) return;
  let removable = removableCount(j);
  let upgradable = upgradableCards(data, j).length;
  j.node.picks = j.node.picks.filter((p) => {
    if (p.kind === 'upgrade') return upgradable-- > 0;
    if (p.kind === 'remove' && !p.cancellable) return removable-- > 0;
    return true;
  });
}

export function removeCard(j: Journey, iid: number): boolean {
  const at = j.run.deck.findIndex((c) => c.iid === iid);
  if (at < 0 || !removableCount(j)) return false;
  j.run.deck.splice(at, 1);
  return true;
}

/** Pick `n` distinct card ids from the reward pools with the given rarity odds. */
export function offerCards(
  data: GameData,
  j: Journey,
  odds: { rare: number; uncommon: number },
  n = 3,
  forced?: 'common' | 'uncommon' | 'rare',
): string[] {
  const out: string[] = [];
  for (let guard = 0; out.length < n && guard < 60; guard++) {
    const roll = rngInt(j.run.rng, 1000) / 1000;
    const tier =
      forced ??
      (roll < odds.rare ? 'rare' : roll < odds.rare + odds.uncommon ? 'uncommon' : 'common');
    const pool = data.pools[tier];
    const id = pool[rngInt(j.run.rng, pool.length)];
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

function hpChange(
  data: GameData,
  j: Journey,
  hero: string | 'all',
  f: (cur: number, max: number) => number,
): void {
  for (const h of j.run.heroes) {
    if (hero !== 'all' && h.id !== hero) continue;
    const max = heroMaxHp(data, j, h.id);
    h.hp = Math.max(1, Math.min(max, f(h.hp, max)));
  }
}

/**
 * Apply an event / shrine / reward effect list to the run. Interactive effects (card offers, removals,
 * upgrades) are queued on `node.picks`; a `fight` effect swaps the node for that fight.
 */
export function applyEffects(
  data: GameData,
  j: Journey,
  node: NodeState,
  effects: RunEffect[],
): void {
  const fight = effects.find((e) => e.kind === 'fight');
  for (const e of effects) {
    switch (e.kind) {
      case 'scrap':
        j.scrap = Math.max(0, j.scrap + e.amount);
        break;
      case 'hpPct':
        hpChange(data, j, e.hero, (cur, max) => cur + Math.ceil((max * e.pct) / 100));
        break;
      case 'hpFlat':
        hpChange(data, j, e.hero, (cur) => cur + e.amount);
        break;
      case 'maxHp': {
        const h = j.run.heroes.find((x) => x.id === e.hero);
        if (h) {
          h.maxHp = heroMaxHp(data, j, e.hero) + e.amount;
          h.hp += e.amount;
        }
        break;
      }
      case 'dread':
        changeDread(j, e.amount);
        break;
      case 'relic':
        addRelic(j, e.relic);
        break;
      case 'card':
        addCard(data, j, e.card);
        break;
      case 'cardChoice':
        if (fight) {
          node.bonusOffers = (node.bonusOffers ?? 0) + 1;
          (node.bonusOfferSpecs ??= []).push({ rarity: e.rarity, offered: e.offered });
        } else node.picks.push(offerPick(data, j, e.rarity, e.offered));
        break;
      // Never queue more picks than there are cards to act on: a pick cannot be skipped.
      case 'removeCard':
        for (let i = 0; i < Math.min(e.count, removableCount(j)); i++)
          node.picks.push({ kind: 'remove' });
        break;
      case 'upgradeCard':
        for (let i = 0; i < Math.min(e.count, upgradableCards(data, j).length); i++)
          node.picks.push({ kind: 'upgrade' });
        break;
      case 'fight':
        break;
    }
  }
  if (fight && fight.kind === 'fight') {
    node.kind = 'fight';
    node.encounter = fight.encounter;
    node.picks = [];
  }
}

function offerPick(
  data: GameData,
  j: Journey,
  rarity: 'common' | 'uncommon' | 'rare',
  n: number,
): PendingPick {
  return { kind: 'offer', cards: offerCards(data, j, { rare: 0, uncommon: 0 }, n, rarity) };
}
