import type { CardDef, Content, EnemyDef } from '../engine/types';
import { describeCard } from './describe';
import { BASTION_CARDS } from './cards.bastion';
import { FERRUM_CARDS } from './cards.ferrum';
import { NINE_CARDS } from './cards.nine';
import { AFFLICTIONS, HEROES } from './heroes';
import { BROOD_ENEMIES } from './enemies.brood';
import { DEFENSE_ENEMIES } from './enemies.defense';
import { RELIQUARY_ENEMIES } from './enemies.reliquary';
import {
  ACT2_ENCOUNTER_TABLES,
  ACT2_FLOOR_BANDS,
  ENCOUNTERS,
  ENCOUNTER_TABLES,
  FLOOR_BANDS,
} from './encounters';
import { ACT2_EVENTS, EVENTS } from './events';
import { RELICS } from './relics';
import { SHOP, SHRINE } from './shop';
import { UPGRADE_PATCHES, upgradeCard } from './upgrades';
import type { CardPools, GameData } from './types';

export * from './types';
export { STRINGS } from './strings';
export { describeCard } from './describe';
export { BOSS_FLOOR, FLOOR_BANDS } from './encounters';
export { findEvent } from './events';

export const BASE_CARDS: CardDef[] = [...FERRUM_CARDS, ...BASTION_CARDS, ...NINE_CARDS];

/** Cards starting at 0 copies are earned through rewards/shops; the rest form the starter deck. */
function withText(card: CardDef): CardDef {
  return { ...card, text: describeCard(card) };
}

export function buildCards(): { cards: Record<string, CardDef>; upgrades: Record<string, string> } {
  const cards: Record<string, CardDef> = {};
  const upgrades: Record<string, string> = {};
  for (const base of BASE_CARDS) {
    // Normalise: every card has an explicit starter count (0 = not in the starter deck).
    const b = { ...base, count: base.count ?? 0 };
    cards[b.id] = withText(b);
    const patch = UPGRADE_PATCHES[b.id];
    if (patch) {
      const up = upgradeCard(b, patch);
      cards[up.id] = withText(up);
      upgrades[b.id] = up.id;
    }
  }
  return { cards, upgrades };
}

function buildPools(cards: Record<string, CardDef>): CardPools {
  const pools: CardPools = { common: [], uncommon: [], rare: [] };
  for (const c of Object.values(cards)) {
    if (c.upgradeOf || !c.rarity) continue;
    pools[c.rarity].push(c.id);
  }
  return pools;
}

export function buildGameData(): GameData {
  const { cards, upgrades } = buildCards();
  const enemies: Record<string, EnemyDef> = {};
  for (const e of [...BROOD_ENEMIES, ...DEFENSE_ENEMIES, ...RELIQUARY_ENEMIES]) enemies[e.id] = e;
  const content: Content = {
    heroes: HEROES,
    cards,
    enemies,
    afflictions: AFFLICTIONS,
  };
  return {
    content,
    upgrades,
    pools: buildPools(cards),
    encounters: ENCOUNTERS,
    tables: ENCOUNTER_TABLES,
    bands: FLOOR_BANDS,
    events: EVENTS,
    act2: {
      id: 2,
      name: 'The Reliquary Core',
      tables: ACT2_ENCOUNTER_TABLES,
      bands: ACT2_FLOOR_BANDS,
      events: ACT2_EVENTS,
    },
    relics: RELICS,
    shop: SHOP,
    shrine: SHRINE,
  };
}

export const GAME_DATA: GameData = buildGameData();
