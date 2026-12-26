import type { ActiveRelicTrigger, CardDef, Content, Op } from '../engine/types';
import type { EncounterDef } from '../engine/encounter';

export type Rarity = 'common' | 'uncommon' | 'rare';
export type FloorBand = 'early' | 'mid' | 'late';

/** A reward-table entry: encounter id with a pick weight. */
export interface WeightedEncounter {
  id: string;
  weight: number;
}

export interface EncounterTables {
  /** Normal fights by floor band. */
  fight: Record<FloorBand, WeightedEncounter[]>;
  /** Elite fights by floor band (no elites in `early`; none before floor 4). */
  elite: Record<FloorBand, WeightedEncounter[]>;
  boss: string;
}

export interface FloorBandDef {
  band: FloorBand;
  /** Inclusive floor range, 1-based. */
  from: number;
  to: number;
}

export interface CardPools {
  common: string[];
  uncommon: string[];
  rare: string[];
}

/** What an event choice, shrine option or reward does to the run. Applied by the run layer. */
export type RunEffect =
  | { kind: 'scrap'; amount: number }
  | { kind: 'hpPct'; hero: string | 'all'; pct: number }
  | { kind: 'hpFlat'; hero: string | 'all'; amount: number }
  | { kind: 'maxHp'; hero: string; amount: number }
  | { kind: 'dread'; amount: number }
  | { kind: 'relic'; relic: string }
  | { kind: 'card'; card: string }
  | { kind: 'cardChoice'; rarity: Rarity; offered: number }
  | { kind: 'removeCard'; count: number }
  | { kind: 'upgradeCard'; count: number }
  | { kind: 'fight'; encounter: string };

export interface EventChoice {
  id: string;
  label: string;
  /** Narration shown after the choice. */
  result: string;
  effects: RunEffect[];
  /** Minimum scrap needed to pick this choice (it costs `scrap` effects with negative amount). */
  minScrap?: number;
}

export interface EventDef {
  id: string;
  title: string;
  /** Optional speaker from the cast, e.g. `scumMaster`. */
  speaker?: string;
  text: string;
  choices: EventChoice[];
}

export type RelicModifier =
  'scrapPct' | 'recoilReduction' | 'repairBonus' | 'shrineDread' | 'startDraw';

/** One inline glyph per relic (drawn in `ui/relic-icons.ts`). */
export const RELIC_ICON_IDS = [
  'emberLantern',
  'dampenerCoil',
  'surgeonsSigil',
  'hoardersSatchel',
  'crackedOptic',
  'broodGlassShard',
  'candleStub',
  'luckyTooth',
  'slagCapacitor',
  'cinderTally',
  'reliquaryCenser',
  'vultureClaw',
  'bulwarkDynamo',
  'dreadMetronome',
] as const;
export type RelicIconId = (typeof RELIC_ICON_IDS)[number];

export interface RelicDef {
  id: string;
  name: string;
  rarity: Rarity;
  text: string;
  flavour: string;
  icon: RelicIconId;
  /** Ops resolved by the first living hero (or each hero for `self`/`allAllies`) when a fight starts. */
  combatStart?: Op[];
  modifiers?: Partial<Record<RelicModifier, number>>;
  /** Reactive effects resolved by the engine during a fight. */
  triggers?: Omit<ActiveRelicTrigger, 'id' | 'name'>[];
}

export interface ShopTable {
  cardPrice: Record<Rarity, number>;
  upgradedCardMarkup: number;
  relicPrice: Record<Rarity, number>;
  removeCard: { base: number; step: number };
  /** Stock generated per shop visit. */
  stock: { cards: number; relics: number; rareChance: number };
  /** Lines the Scum Master says at the Salvage Shop. */
  scumMasterLines: string[];
}

export interface ShrineOption {
  id: string;
  label: string;
  text: string;
  effects: RunEffect[];
}

export interface ActDef {
  id: 1 | 2;
  name: string;
  tables: EncounterTables;
  bands: FloorBandDef[];
  events: EventDef[];
}

export interface GameData {
  content: Content;
  /** base card id -> upgraded card id */
  upgrades: Record<string, string>;
  pools: CardPools;
  encounters: Record<string, EncounterDef>;
  tables: EncounterTables;
  bands: FloorBandDef[];
  events: EventDef[];
  /** Act II. Act I stays on `tables` / `bands` / `events`. */
  act2: ActDef;
  relics: RelicDef[];
  shop: ShopTable;
  shrine: ShrineOption[];
}

export type CardPatch = Partial<Pick<CardDef, 'cost' | 'ops' | 'exhaust' | 'power' | 'target'>>;
