import type { ShopTable, ShrineOption } from './types';

/** Salvage Shop: the Scum Master sells gear. Prices are scrap. */
export const SHOP: ShopTable = {
  cardPrice: { common: 45, uncommon: 75, rare: 140 },
  upgradedCardMarkup: 1.5,
  relicPrice: { common: 120, uncommon: 170, rare: 250 },
  removeCard: { base: 75, step: 25 },
  stock: { cards: 5, relics: 2, rareChance: 0.1 },
  scumMasterLines: [
    '"Welcome, welcome! Everything is guaranteed. By me. Which is the only guarantee that matters."',
    '"That one fell off a very high shelf. Good as new. Mostly."',
    '"No refunds. Also no returns, exchanges, or questions about where I got it."',
    '"You look like a customer with excellent taste and poor judgement. My favourite kind."',
  ],
};

/** Shrine: one option per visit. */
export const SHRINE: ShrineOption[] = [
  {
    id: 'rest',
    label: 'Rest',
    text: 'Heal 30% of each hero; reduce Dread by 25.',
    effects: [
      { kind: 'hpPct', hero: 'all', pct: 30 },
      { kind: 'dread', amount: -25 },
    ],
  },
  {
    id: 'tune',
    label: 'Tune',
    text: 'Upgrade one card.',
    effects: [{ kind: 'upgradeCard', count: 1 }],
  },
  {
    id: 'meditate',
    label: 'Meditate',
    text: 'Reduce Dread by 50. No healing.',
    effects: [{ kind: 'dread', amount: -50 }],
  },
  {
    id: 'purge',
    label: 'Purge',
    text: 'Remove one card from the deck; reduce Dread by 10.',
    effects: [
      { kind: 'removeCard', count: 1 },
      { kind: 'dread', amount: -10 },
    ],
  },
];
