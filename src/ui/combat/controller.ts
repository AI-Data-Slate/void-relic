import {
  cardCost,
  createRun,
  createEncounter,
  endEncounterTurn,
  evalValue,
  eliteAttackBonus,
  heroFor,
  playEncounterCard,
  playFailure,
  type CardDef,
  type CardInstance,
  type CombatState,
  type Content,
  type EncounterDef,
  type GameEvent,
  type Intent,
  type PlayFailure,
  type RunState,
  type StatusId,
  type Unit,
} from '../../engine';
import { chooseAction } from '../../sim/bot';
import { cardNotes } from './hud-info';

/** What the player sees about one card in hand. */
export interface CardView {
  card: CardInstance;
  def: CardDef;
  cost: number | 'X';
  owner: Unit | undefined;
  /** Why the card cannot be played right now (target problems are not failures here). */
  failure: PlayFailure | null;
  /** Needs the player to pick a unit (enemy / ally); self and none cards do not. */
  needsPick: boolean;
  /** Why the paid cost differs from the printed one (empty when it does not). */
  costNote: string;
  /** Recoil / Heat / overheat consequences of playing this card (empty for plain cards). */
  notes: string[];
}

export interface IntentChip {
  kind: 'attack' | 'block' | 'debuff' | 'buff' | 'summon' | 'skip';
  /** Shown number, if any. */
  value?: number;
  hits?: number;
  label: string;
  /** Short visible text for the chip (always words, never colour or icon alone). */
  text: string;
  /** Status named by a buff/debuff chip. */
  status?: StatusId;
}

const FAILURE_TEXT: Record<PlayFailure, (v: CardView) => string> = {
  notPlayerPhase: () => 'Not your turn.',
  notInHand: () => 'Card is not in hand.',
  grief: (v) =>
    `${v.owner?.name ?? 'The owner'} is downed. This card is Grief until the fight ends.`,
  stunned: (v) => `${v.owner?.name ?? 'The owner'} is stunned and cannot play cards this turn.`,
  energy: (v) => `Not enough energy (costs ${String(v.cost)}).`,
  meleeRank: (v) =>
    `Melee cards need the owner in rank 1 or 2 (${v.owner?.name ?? 'owner'} is in rank ${String(v.owner?.rank ?? '?')}).`,
  needsTarget: () => 'Pick a target.',
  badTarget: () => 'That is not a legal target.',
};

export function failureText(v: CardView): string {
  return v.failure ? FAILURE_TEXT[v.failure](v) : '';
}

export interface Outcome {
  ok: boolean;
  reason?: PlayFailure;
  events: GameEvent[];
}

/** DOM-free driver around the engine: the UI asks it questions and sends it intents. */
export class CombatController {
  readonly st: CombatState;
  readonly enc: EncounterDef;
  /** The run this fight draws from; `finishCombat(run, st)` banks the result into it. */
  readonly run: RunState;

  /** `source` is a seed (fresh run) or a run state the fight mutates (pass a clone to keep the original). */
  constructor(
    readonly content: Content,
    enc: EncounterDef,
    source: string | number | RunState,
    setup?: (st: CombatState) => void,
  ) {
    this.enc = enc;
    this.run = typeof source === 'object' ? source : createRun(content, source);
    this.st = createEncounter(content, this.run, enc);
    setup?.(this.st);
  }

  /** Events logged since `from` (an index into the engine log). */
  eventsSince(from: number): GameEvent[] {
    return this.st.log.slice(from);
  }

  get logLength(): number {
    return this.st.log.length;
  }

  hand(): CardView[] {
    return this.st.hand.map((card) => {
      const def = this.st.content.cards[card.cardId];
      const failure = playFailure(this.st, card);
      const cost = def.cost === 'X' ? 'X' : cardCost(this.st, card);
      const owner = heroFor(this.st, card.owner);
      const info = cardNotes(this.st, def, owner, cost);
      return {
        card,
        def,
        cost,
        owner,
        failure: failure === 'needsTarget' ? null : failure,
        needsPick: def.target === 'enemy' || def.target === 'ally',
        costNote: info.costNote,
        notes: info.lines,
      };
    });
  }

  /** Units a card can legally be played on (empty for none/self cards, which auto-target). */
  targetsFor(view: CardView): Unit[] {
    if (!view.needsPick || view.failure) return [];
    return this.st.units.filter((u) => playFailure(this.st, view.card, u.id) === null);
  }

  play(view: CardView, targetId?: string): Outcome {
    const from = this.logLength;
    const id = view.def.target === 'self' ? view.owner?.id : targetId;
    const res = playEncounterCard(this.st, view.card, id);
    return res.ok
      ? { ok: true, events: this.eventsSince(from) }
      : { ok: false, reason: res.reason, events: [] };
  }

  endTurn(): Outcome {
    const from = this.logLength;
    if (this.st.phase !== 'player') return { ok: false, reason: 'notPlayerPhase', events: [] };
    endEncounterTurn(this.st, this.enc);
    return { ok: true, events: this.eventsSince(from) };
  }

  /** Number-and-icon summary of an enemy's telegraphed intent. */
  intentChips(unit: Unit): IntentChip[] {
    const intent: Intent | undefined = unit.intent;
    if (!intent || unit.dead) return [];
    // A stunned or overheated enemy loses its action: say so instead of showing its numbers.
    if ((unit.statuses.stun ?? 0) > 0 || (unit.statuses.overheat ?? 0) > 0) {
      return [{ kind: 'skip', label: 'Stunned: skips its action', text: 'Skips' }];
    }
    const chips: IntentChip[] = [];
    const weak = (unit.statuses.weak ?? 0) > 0;
    for (const op of intent.ops) {
      switch (op.op) {
        case 'damage': {
          const base =
            evalValue(unit, 0, op.amount) +
            (unit.statuses.strength ?? 0) +
            eliteAttackBonus(this.st, unit);
          const value = Math.max(0, Math.floor(weak ? base * 0.75 : base));
          const hits = op.hits && op.hits > 1 ? op.hits : undefined;
          chips.push({
            kind: 'attack',
            value,
            hits,
            label: 'Attack',
            text: `${value}${hits ? ` \u00D7${hits}` : ''} dmg`,
          });
          break;
        }
        case 'block': {
          const value = evalValue(unit, 0, op.amount);
          chips.push({ kind: 'block', value, label: 'Defend', text: `Block ${value}` });
          break;
        }
        case 'applyStatus': {
          const buff = op.target === 'self' || op.target === 'allAllies';
          const value = evalValue(unit, 0, op.stacks);
          const name = op.status.charAt(0).toUpperCase() + op.status.slice(1);
          chips.push({
            kind: buff ? 'buff' : 'debuff',
            value,
            label: `${buff ? 'Buff' : 'Inflicts'} ${op.status}`,
            text: `${name} ${value}`,
            status: op.status,
          });
          break;
        }
        case 'spawn': {
          const name = this.content.enemies[op.enemy]?.name ?? op.enemy;
          chips.push({ kind: 'summon', label: 'Summons', text: `Summons ${name}` });
          break;
        }
        case 'dread':
          chips.push({
            kind: 'debuff',
            value: op.amount,
            label: 'Raises Dread',
            text: `+${op.amount} Dread`,
          });
          break;
        default:
          break;
      }
    }
    if (!chips.length) chips.push({ kind: 'buff', label: intent.name, text: intent.name });
    return chips;
  }

  /**
   * Read-only recommendation from the seed-sim's value-per-energy bot: the best legal
   * (card, target) to play, or `null` when ending the turn is best. Exposed so e2e tests
   * can pick the same "sensible" play the balance sim uses, then enact it with real clicks.
   * It never mutates state.
   */
  aiPick(): { iid: number; targetId?: string } | null {
    if (this.st.phase !== 'player') return null;
    const pick = chooseAction(this.st);
    return pick ? { iid: pick.card.iid, targetId: pick.targetId } : null;
  }
}

export function newCombat(
  content: Content,
  encounters: Record<string, EncounterDef>,
  encounterId: string,
  seed: string | number,
): CombatController {
  const enc = encounters[encounterId];
  if (!enc) throw new Error(`Unknown encounter: ${encounterId}`);
  return new CombatController(content, enc, seed);
}
