import { log } from './combat';
import type { CombatState, EliteRuleDef, EliteTurnState, Unit } from './types';

export function eliteRuleOf(st: CombatState, u: Unit): EliteRuleDef | undefined {
  return st.content.enemies[u.defId]?.eliteRule;
}

function ensureState(st: CombatState): EliteTurnState {
  st.eliteState ??= { cardsPlayed: 0, unitFires: {} };
  return st.eliteState;
}

export function eliteAttackBonus(st: CombatState, actor: Unit): number {
  const rule = eliteRuleOf(st, actor);
  if (rule?.kind === 'dreadThreshold' && st.dread >= (rule.threshold ?? 0)) {
    return rule.damageBonus ?? 0;
  }
  return 0;
}

function ruleLog(
  st: CombatState,
  u: Unit,
  rule: EliteRuleDef,
  effect: string,
  amount?: number,
): void {
  const ev: Record<string, string | number | undefined> = {
    type: 'eliteRule',
    id: u.id,
    rule: rule.id,
    effect,
  };
  if (amount !== undefined) ev.amount = amount;
  log(st, ev as never);
}

type GainBlock = (st: CombatState, unit: Unit, amount: number) => void;

export function onTurnStartEliteRules(st: CombatState, gainBlock: GainBlock): void {
  const state = ensureState(st);
  for (const u of st.units) {
    if (u.side !== 'enemy' || u.dead) continue;
    const rule = eliteRuleOf(st, u);
    if (!rule) continue;
    if (rule.kind === 'meleePlating' && rule.startTurnBlock) {
      state.granted ??= {};
      state.granted[u.id] = true;
      ruleLog(st, u, rule, 'Reactive Plating', rule.startTurnBlock);
      gainBlock(st, u, rule.startTurnBlock);
    } else if (
      rule.kind === 'dreadThreshold' &&
      rule.startTurnBlock &&
      st.dread >= (rule.threshold ?? 0)
    ) {
      state.granted ??= {};
      state.granted[u.id] = true;
      ruleLog(st, u, rule, 'Dread Resonance', rule.startTurnBlock);
      gainBlock(st, u, rule.startTurnBlock);
    }
  }
}

export function onBeforeCardOpsEliteRules(st: CombatState, gainBlock: GainBlock): void {
  const state = ensureState(st);
  state.cardsPlayed += 1;
  for (const u of st.units) {
    if (u.side !== 'enemy' || u.dead) continue;
    const rule = eliteRuleOf(st, u);
    if (rule?.kind !== 'onNthCardPlay') continue;
    if (state.cardsPlayed === (rule.threshold ?? 4) && !state.unitFires[u.id]) {
      state.unitFires[u.id] = 1;
      ruleLog(st, u, rule, 'Crematory Rebuke', rule.blockGain ?? 0);
      gainBlock(st, u, rule.blockGain ?? 0);
    }
  }
}

export function beforeMeleeDamageOnElite(
  st: CombatState,
  target: Unit,
  amount: number,
): { amount: number; reactiveBlock: number } {
  const rule = eliteRuleOf(st, target);
  if (rule?.kind !== 'meleePlating' || target.block <= 0) return { amount, reactiveBlock: 0 };
  const state = ensureState(st);
  if (state.unitFires[target.id]) return { amount, reactiveBlock: 0 };
  state.unitFires[target.id] = 1;
  const mitigated = Math.max(1, amount + (rule.damageDelta ?? -3));
  ruleLog(st, target, rule, 'Reactive Plating', mitigated);
  return { amount: mitigated, reactiveBlock: rule.blockGain ?? 0 };
}

type MarkFelled = (st: CombatState, u: Unit, attacker: Unit) => void;

export function onEnemyDeathEliteRules(
  st: CombatState,
  dead: Unit,
  attacker: Unit,
  markFelled: MarkFelled,
): void {
  for (const u of [...st.units]) {
    if (u.side !== 'enemy' || u.dead || u.id === dead.id) continue;
    const rule = eliteRuleOf(st, u);
    if (rule?.kind !== 'broodFrenzy' || !(rule.chipOnAllyDeath ?? 0)) continue;
    const chip = rule.chipOnAllyDeath ?? 0;
    ruleLog(st, u, rule, 'Brood Frenzy', chip);
    u.hp -= chip;
    log(st, { type: 'damage', id: u.id, amount: chip, source: dead.id });
    if (u.hp <= 0) markFelled(st, u, attacker);
  }
}

export function onEnemyTurnEndEliteRules(st: CombatState): void {
  for (const u of st.units) {
    if (u.side !== 'enemy' || u.dead) continue;
    const rule = eliteRuleOf(st, u);
    if (rule?.kind !== 'broodFrenzy') continue;
    const allies = st.units.filter((x) => x.side === 'enemy' && !x.dead && x.id !== u.id).length;
    if (allies >= (rule.frenzyMinAllies ?? 2)) {
      const gain = rule.strengthGain ?? 2;
      u.statuses.strength = (u.statuses.strength ?? 0) + gain;
      ruleLog(st, u, rule, 'Brood Frenzy', gain);
      log(st, { type: 'status', id: u.id, status: 'strength', stacks: gain });
    }
  }
}
