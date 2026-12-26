import type { GameData } from '../data';
import { rngInt, rngNext } from '../engine/rng';
import { offerCards, relicMod } from './effects';
import type { BonusOfferSpec, FightTier, Journey, NodeState } from './types';

const SCRAP: Record<FightTier, [number, number]> = {
  fight: [15, 10],
  elite: [30, 15],
  boss: [0, 1],
};
const ODDS = {
  fight: { rare: 0.03, uncommon: 0.3 },
  elite: { rare: 0.1, uncommon: 0.45 },
  boss: { rare: 0.3, uncommon: 0.5 },
};

/** Reward node after a won fight: scrap (+ relic bonus), maybe a relic, pick 1 of 3 cards (or skip). */
export function makeReward(
  data: GameData,
  j: Journey,
  tier: FightTier,
  bonusOffers = 0,
  bonusSpecs?: BonusOfferSpec[],
): NodeState {
  const [base, spread] = SCRAP[tier];
  const raw = base + rngInt(j.run.rng, spread);
  const scrap = Math.round(raw * (1 + relicMod(data, j, 'scrapPct') / 100));
  const owned = new Set(j.relics);
  const free = data.relics.filter((r) => !owned.has(r.id));
  const relicChance = tier === 'elite' ? 1 : tier === 'fight' ? 0.05 : 0;
  const relic =
    free.length && rngNext(j.run.rng) < relicChance
      ? free[rngInt(j.run.rng, free.length)].id
      : undefined;
  const picks: NodeState['picks'] = [];
  const offer = (): void => {
    picks.push({ kind: 'offer', cards: offerCards(data, j, ODDS[tier]) });
  };
  offer();
  if (bonusSpecs) {
    for (const s of bonusSpecs) {
      const cards = offerCards(data, j, { rare: 0, uncommon: 0 }, s.offered, s.rarity);
      picks.push({ kind: 'offer', cards });
    }
  } else {
    // Saves written before `bonusOfferSpecs` only counted the extra offers.
    for (let i = 0; i < bonusOffers; i++) offer();
  }
  j.scrap += scrap;
  if (relic) j.relics.push(relic);
  return { nodeId: j.at ?? '', kind: 'reward', reward: { scrap, relic }, picks };
}
