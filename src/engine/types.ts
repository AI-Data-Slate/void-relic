import type { RngState } from './rng';

export type Rank = 1 | 2 | 3;
export type Side = 'hero' | 'enemy';
export type UnitKind = 'flesh' | 'machine';

export const STATUS_IDS = [
  'strength',
  'vulnerable',
  'weak',
  'bleed',
  'corrode',
  'stun',
  'overheat',
  'guard',
  'taunt',
] as const;
export type StatusId = (typeof STATUS_IDS)[number];

/** Debuffs a cleanse effect may remove. */
export const DEBUFFS: readonly StatusId[] = ['vulnerable', 'weak', 'bleed', 'corrode', 'stun'];

/** A number, or a formula over X (X-cost cards) and the actor's Heat. */
export type Value = number | { base?: number; perX?: number; perHeat?: number };

/**
 * Target selectors, relative to the acting unit.
 * `chosen` = the card's chosen target (or the intent's resolved targets).
 */
export type TargetSpec =
  'self' | 'chosen' | 'chosenRank' | 'allFoes' | 'allAllies' | 'otherAllies' | 'randomFoe';

export type Op =
  | { op: 'damage'; target: TargetSpec; amount: Value; hits?: number; ignoreBlock?: boolean }
  | { op: 'block'; target: TargetSpec; amount: Value }
  | { op: 'heal'; target: TargetSpec; amount: Value }
  | { op: 'repair'; target: TargetSpec; amount: Value }
  | { op: 'applyStatus'; target: TargetSpec; status: StatusId; stacks: Value }
  | { op: 'removeStatus'; target: TargetSpec; status: StatusId; stacks?: Value }
  | { op: 'draw'; n: Value }
  | { op: 'gainEnergy'; n: Value }
  | { op: 'heat'; target: TargetSpec; amount: Value }
  | { op: 'clearHeat'; target: TargetSpec }
  | { op: 'recoil'; amount: Value }
  | { op: 'spawn'; enemy: string; rank?: Rank; ambush?: boolean }
  | { op: 'dread'; amount: number };

export type PowerTrigger = 'turnStart' | 'onRecoil';
export interface PowerDef {
  trigger: PowerTrigger;
  ops: Op[];
}

export type CardRange = 'melee' | 'ranged' | 'none';
export type CardTarget = 'enemy' | 'ally' | 'self' | 'none';

export interface CardDef {
  id: string;
  name: string;
  owner: string;
  cost: number | 'X';
  range: CardRange;
  target: CardTarget;
  /** Restrict an `ally` target to flesh or machine heroes. */
  targetKind?: UnitKind;
  ops: Op[];
  exhaust?: boolean;
  power?: PowerDef;
  /** Copies in the starter deck (default 1; content sets 0 for cards earned later). */
  count?: number;
  /** Presentation / reward metadata (ignored by the engine). */
  rarity?: 'common' | 'uncommon' | 'rare';
  text?: string;
  flavour?: string;
  /** Id of the base card when this def is an upgraded version. */
  upgradeOf?: string;
}

export interface CardInstance {
  iid: number;
  cardId: string;
  owner: string;
}

export interface HeroDef {
  id: string;
  name: string;
  kind: UnitKind;
  maxHp: number;
  rank: Rank;
  hovers?: boolean;
}

export type IntentMode = 'front' | 'random' | 'lowestHp' | 'rank' | 'all' | 'self' | 'ally';
export interface Intent {
  id: string;
  name: string;
  mode: IntentMode;
  /** For `rank` mode: which hero ranks are hit. */
  ranks?: Rank[];
  melee?: boolean;
  /** Crits raise Dread. */
  crit?: boolean;
  ops: Op[];
}

export type EliteRuleKind = 'meleePlating' | 'broodFrenzy' | 'onNthCardPlay' | 'dreadThreshold';
export interface EliteRuleDef {
  id: string;
  name: string;
  summary: string;
  kind: EliteRuleKind;
  startTurnBlock?: number;
  damageDelta?: number;
  blockGain?: number;
  chipOnAllyDeath?: number;
  frenzyMinAllies?: number;
  strengthGain?: number;
  threshold?: number;
  dreadAt?: number;
  damageBonus?: number;
}
export interface EliteTurnState {
  cardsPlayed: number;
  unitFires: Record<string, number>;
  /** Units whose start-turn Block grant already fired this turn (pre-decay Dread check). */
  granted?: Record<string, boolean>;
}

export interface EnemyDef {
  id: string;
  name: string;
  kind: UnitKind;
  maxHp: number;
  hovers?: boolean;
  eliteRule?: EliteRuleDef;
  pattern: Intent[];
  /** `cycle` (default) walks the pattern; `random` picks with the RNG. */
  patternMode?: 'cycle' | 'random';
  tier?: 'normal' | 'elite' | 'boss';
  /** When this unit would die, it transforms into `enemy` instead (boss phases). See encounter.ts. */
  nextPhase?: { enemy: string; spawn?: { enemy: string; rank: Rank }[]; dread?: number };
}

export interface AfflictionDef {
  id: string;
  name: string;
  /** Percent modifiers on damage the afflicted hero deals/takes. */
  damageDealtPct?: number;
  damageTakenPct?: number;
  /** Added to the energy cost of the hero's (non-X) cards. */
  costDelta?: number;
}

export interface Content {
  heroes: Record<string, HeroDef>;
  cards: Record<string, CardDef>;
  enemies: Record<string, EnemyDef>;
  afflictions: AfflictionDef[];
}

export interface Unit {
  id: string;
  defId: string;
  name: string;
  side: Side;
  kind: UnitKind;
  rank: Rank;
  hp: number;
  maxHp: number;
  block: number;
  heat: number;
  statuses: Partial<Record<StatusId, number>>;
  /** Hero: 0 HP. Cards owned by a downed hero are Grief. */
  downed: boolean;
  /** Enemy: 0 HP. */
  dead: boolean;
  hovers: boolean;
  affliction?: string;
  /** Hero is stunned this turn and cannot play cards. */
  skipping: boolean;
  /** Integrity restored by Repair this fight (cap enforced). */
  repaired: number;
  intent?: Intent;
  step: number;
}

export interface ActivePower {
  iid: number;
  cardId: string;
  owner: string;
  trigger: PowerTrigger;
  ops: Op[];
}

export type EventType =
  | 'combatStart'
  | 'turnStart'
  | 'turnEnd'
  | 'draw'
  | 'reshuffle'
  | 'play'
  | 'discard'
  | 'exhaust'
  | 'energy'
  | 'damage'
  | 'immune'
  | 'redirect'
  | 'block'
  | 'heal'
  | 'repair'
  | 'healBlocked'
  | 'status'
  | 'statusRemoved'
  | 'heat'
  | 'overheat'
  | 'recoil'
  | 'down'
  | 'death'
  | 'spawn'
  | 'intent'
  | 'stunSkip'
  | 'bleed'
  | 'dread'
  | 'affliction'
  | 'phase'
  | 'eliteRule'
  | 'relic'
  | 'win'
  | 'lose';

export type EventValue = string | number | boolean | undefined | string[] | number[];
export interface GameEvent {
  type: EventType;
  [key: string]: EventValue;
}

export type RelicTriggerKind =
  'onCardPlay' | 'onExhaust' | 'onOverheat' | 'onEnemyDeath' | 'onDreadGain';

/** A reactive relic effect the engine resolves during a fight. */
export interface ActiveRelicTrigger {
  id: string;
  name: string;
  trigger: RelicTriggerKind;
  /** Fire on every Nth matching event in the current turn (default 1). */
  every?: number;
  /** Max fires per turn (default unlimited; recursion depth capped at 1). */
  perTurn?: number;
  /** Optional hero id filter (e.g. 'bastion' for overheat). */
  owner?: string;
  /** Optional card filters for 'onCardPlay'. */
  cardRange?: CardRange;
  /** Minimum energy cost actually paid (X counts as xPay). */
  minCost?: number;
  ops: Op[];
}

export type Phase = 'player' | 'enemy' | 'won' | 'lost';

export interface CombatState {
  content: Content;
  rng: RngState;
  units: Unit[];
  draw: CardInstance[];
  hand: CardInstance[];
  discard: CardInstance[];
  exhaust: CardInstance[];
  powers: ActivePower[];
  energy: number;
  turn: number;
  phase: Phase;
  dread: number;
  nextUnitId: number;
  log: GameEvent[];
  mods?: CombatMods;
  relics?: ActiveRelicTrigger[];
  /** Per-relic counters for the current turn. */
  relicState?: Record<string, { turnMatches: number; turnFires: number }>;
  /** Energy gained outside the player turn, paid out at the next `startTurn`. */
  pendingEnergy?: number;
  eliteState?: EliteTurnState;
}

export interface HeroState {
  id: string;
  hp: number;
  /** Max HP override earned during the run (defaults to the hero def). */
  maxHp?: number;
}

/** Run-long modifiers (relics) the engine honours during a fight. */
export interface CombatMods {
  /** Recoil is reduced by this much (minimum 1). */
  recoilReduction?: number;
  /** Repair restores this much more. */
  repairBonus?: number;
}

export interface RunStats {
  damageDealt: number;
  damageTaken: number;
}

export interface RunState {
  seed: string | number;
  rng: RngState;
  heroes: HeroState[];
  deck: CardInstance[];
  dread: number;
  nextIid: number;
  fights: number;
  stats: RunStats;
}

export type PlayResult = { ok: true } | { ok: false; reason: PlayFailure };
export type PlayFailure =
  | 'notPlayerPhase'
  | 'notInHand'
  | 'grief'
  | 'stunned'
  | 'energy'
  | 'meleeRank'
  | 'needsTarget'
  | 'badTarget';
