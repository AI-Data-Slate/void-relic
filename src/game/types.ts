import type { Rarity } from '../data';
import type { RunMap } from '../engine/map';
import type { RunState } from '../engine/types';

/** An interactive choice an effect leaves for the player (deck pickers). */
export type PendingPick =
  | { kind: 'offer'; cards: string[] }
  /** `price` is charged only when a card is actually removed (shop). */
  | { kind: 'remove'; price?: number; cancellable?: boolean }
  | { kind: 'upgrade' };

export interface ShopItem {
  id: string;
  price: number;
  sold: boolean;
}

export type FightTier = 'fight' | 'elite' | 'boss';

/** The last act a new run plays. */
export const DEFAULT_MAX_ACT: 1 | 2 = 2;

/**
 * Test-only fixtures, all with a boosted loadout: `short` is a 2-floor Act I, `short-act2` a
 * 2-floor Act I and Act II, and `act2` starts at the foot of a 3-floor Act II.
 */
export const FIXTURES = ['short', 'short-act2', 'act2'] as const;
export type Fixture = (typeof FIXTURES)[number];

/** An extra card offer an event fight adds to its reward. */
export interface BonusOfferSpec {
  rarity: Rarity;
  offered: number;
}

export interface NodeState {
  nodeId: string;
  kind: FightTier | 'event' | 'shop' | 'shrine' | 'reward' | 'interlude';
  /** Fight nodes: the encounter being fought. */
  encounter?: string;
  /** Fight nodes started by an event: extra card offers after the win. */
  bonusOffers?: number;
  /** The rarity and size of each of those offers. */
  bonusOfferSpecs?: BonusOfferSpec[];
  eventId?: string;
  /** Event / shrine: the result text once a choice is made. */
  result?: string;
  chosen?: string;
  shop?: { cards: ShopItem[]; relics: ShopItem[]; line: string };
  reward?: { scrap: number; relic?: string };
  /** Between acts: what the party recovered and the relics on offer. */
  interlude?: {
    relicChoices: string[];
    healedPct: number;
    dreadReduced: number;
    pickedRelic?: string;
  };
  picks: PendingPick[];
}

export interface Journey {
  version: 2;
  seed: string;
  map: RunMap;
  /** Id of the map node the party stands on (null = before floor 1). */
  at: string | null;
  visited: string[];
  run: RunState;
  scrap: number;
  relics: string[];
  /** Cards removed at the shop so far (raises the price). */
  removals: number;
  /** The node screen in progress; null = the party is on the map. */
  node: NodeState | null;
  status: 'active' | 'won' | 'lost';
  /** Absent means a standard run. */
  mode?: 'standard' | 'daily';
  /** UTC `YYYY-MM-DD` of the Daily Voyage this run belongs to. */
  dailyDate?: string;
  /** The test fixture this run began as. Its rules follow the save, not the current URL. */
  fixture?: Fixture;
  /** Set when the run was lost by running out of turns with the party still standing. */
  timedOut?: boolean;
  act: 1 | 2;
  maxAct: 1 | 2;
  /** Floors cleared in earlier acts. */
  totalFloorsCleared: number;
  /** Map length requested at the start (test routes); absent means the act's normal range. */
  actFloorCount?: number;
}

export const STARTING_SCRAP = 50;
