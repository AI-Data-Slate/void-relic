import {
  type EncounterSlot,
  createCombat,
  endTurn,
  phasePending,
  playCard,
  raiseDread,
  spawnEnemy,
  startTurn,
  log,
} from './combat';
import type { CardInstance, CombatState, Content, PlayResult, Rank, RunState } from './types';

/** Data-driven encounter: starting enemies, an optional mid-fight ambush. */
export interface EncounterDef {
  id: string;
  name: string;
  slots: EncounterSlot[];
  /** `enemy` bursts in at the start of player turn `turn` (Dread +8). */
  ambush?: { turn: number; enemy: string; rank: Rank };
}

export const AMBUSH_DREAD = 8;

export function createEncounter(content: Content, run: RunState, enc: EncounterDef): CombatState {
  return createCombat(content, run, enc.slots);
}

/** Play a card; resolves boss phase changes if the hit would have ended the fight. */
export function playEncounterCard(
  st: CombatState,
  card: CardInstance,
  targetId?: string,
): PlayResult {
  const res = playCard(st, card, targetId);
  if (!res.ok) return res;
  // Back to the player's turn before the next phase arrives, so what it sets off (Dread
  // relics paying Energy) lands now and is not banked for later.
  if (st.phase === 'won' && phasePending(st)) {
    st.phase = 'player';
    dropWinEvent(st);
  }
  settlePhases(st);
  return res;
}

/** End the player turn; applies phase changes and the encounter's ambush. */
export function endEncounterTurn(st: CombatState, enc?: EncounterDef): void {
  endTurn(st);
  if (st.phase === 'lost') return;
  const wasWon = st.phase === 'won';
  if (settlePhases(st) && wasWon) {
    dropWinEvent(st);
    startTurn(st);
  }
  if (st.phase !== 'player' || !enc?.ambush || st.turn !== enc.ambush.turn) return;
  const def = st.content.enemies[enc.ambush.enemy];
  const unit = spawnEnemy(st, def.id, enc.ambush.rank, true);
  unit.intent = def.pattern[0];
  raiseDread(st, AMBUSH_DREAD);
}

function dropWinEvent(st: CombatState): void {
  for (let i = st.log.length - 1; i >= 0; i--) {
    if (st.log[i].type === 'win') {
      st.log.splice(i, 1);
      return;
    }
  }
}

/** Transform fallen units that have a `nextPhase`. Returns true when any phase fired. */
export function settlePhases(st: CombatState): boolean {
  let fired = false;
  for (const u of [...st.units]) {
    if (u.side !== 'enemy' || !u.dead) continue;
    const next = st.content.enemies[u.defId]?.nextPhase;
    if (!next) continue;
    const def = st.content.enemies[next.enemy];
    u.defId = def.id;
    u.name = def.name;
    u.kind = def.kind;
    u.maxHp = def.maxHp;
    u.hp = def.maxHp;
    u.hovers = def.hovers ?? false;
    u.dead = false;
    u.block = 0;
    u.statuses = {};
    u.step = 0;
    u.intent = def.pattern[0];
    log(st, { type: 'phase', id: u.id, into: def.id, name: def.name });
    for (const s of next.spawn ?? []) spawnEnemy(st, s.enemy, s.rank, false);
    if (next.dread) raiseDread(st, next.dread);
    fired = true;
  }
  return fired;
}
