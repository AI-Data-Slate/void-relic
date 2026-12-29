import {
  type CardDef,
  type CardInstance,
  type CardRange,
  type CombatState,
  type Content,
  type GameEvent,
  type Intent,
  type Op,
  type PlayFailure,
  type Phase,
  type PlayResult,
  type Rank,
  type RelicTriggerKind,
  type RunState,
  type Side,
  type StatusId,
  type Unit,
  type Value,
} from './types';
import { rngPick, rngShuffle, seedRng } from './rng';
import {
  beforeMeleeDamageOnElite,
  eliteAttackBonus,
  onBeforeCardOpsEliteRules,
  onEnemyDeathEliteRules,
  onEnemyTurnEndEliteRules,
  onTurnStartEliteRules,
} from './elite-rules';

export const MAX_ENERGY = 3;
export const DRAW_PER_TURN = 5;
export const HAND_CAP = 10;
export const MAX_BLOCK_CAP = 999;
export const OVERHEAT_LIMIT = 5;
export const OVERHEAT_DAMAGE = 6;
export const REPAIR_CAP = 40;
export const DREAD_MAX = 100;
export const DREAD_HIT = 2;
export const TURN_LIMIT = 64;

// ---- construction ---------------------------------------------------------

export function createRun(content: Content, seed: number | string): RunState {
  const deck = buildDeck(content, 'all');
  return {
    seed: String(seed),
    rng: seedRng(seed),
    heroes: heroDefs(content).map((h) => ({ id: h.id, hp: h.maxHp })),
    deck,
    dread: 0,
    nextIid: deck.length,
    fights: 0,
    stats: { damageDealt: 0, damageTaken: 0 },
  };
}

export function buildDeck(content: Content, owner: string | 'all'): CardInstance[] {
  const inst: CardInstance[] = [];
  let iid = 0;
  for (const [cardId, def] of Object.entries(content.cards)) {
    if (owner !== 'all' && def.owner !== owner) continue;
    const count = def.count ?? 1;
    for (let i = 0; i < count; i++) {
      inst.push({ iid: iid++, cardId, owner: def.owner });
    }
  }
  return inst;
}

export interface EncounterSlot {
  enemy: string;
  rank: Rank;
}

export function createCombat(
  content: Content,
  run: RunState,
  encounter: EncounterSlot[] = [],
): CombatState {
  const units = heroDefs(content).map((h) =>
    makeHeroUnit(content, run.nextIid ?? 0, h.id, h.rank as Rank),
  );
  for (const h of run.heroes) {
    const u = units.find((x) => x.defId === h.id);
    if (!u) continue;
    if (h.maxHp) u.maxHp = h.maxHp;
    u.hp = Math.min(h.hp, u.maxHp);
  }
  const draw = run.deck.map((c) => ({ ...c }));
  rngShuffle(run.rng, draw);

  const st: CombatState = {
    content,
    rng: run.rng,
    units,
    draw,
    hand: [],
    discard: [],
    exhaust: [],
    powers: [],
    energy: MAX_ENERGY,
    turn: 0,
    phase: 'player',
    dread: run.dread,
    nextUnitId: units.length,
    log: [],
  };
  log(st, { type: 'combatStart', turn: 1 });
  for (const slot of encounter) spawnEnemy(st, slot.enemy, slot.rank);
  startTurn(st);
  return st;
}

function makeHeroUnit(content: Content, _iid: number, defId: string, rank: Rank): Unit {
  const def = content.heroes[defId];
  return {
    id: defId,
    defId,
    name: def.name,
    side: 'hero',
    kind: def.kind,
    rank,
    hp: def.maxHp,
    maxHp: def.maxHp,
    block: 0,
    heat: 0,
    statuses: {},
    downed: false,
    dead: false,
    hovers: def.hovers ?? false,
    skipping: false,
    repaired: 0,
    intent: undefined,
    step: 0,
  };
}

export function spawnEnemy(st: CombatState, enemyId: string, rank: Rank, ambush = false): Unit {
  const def = st.content.enemies[enemyId];
  const unit: Unit = {
    id: `${def.id}#${st.nextUnitId++}`,
    defId: def.id,
    name: def.name,
    side: 'enemy',
    kind: def.kind,
    rank,
    hp: def.maxHp,
    maxHp: def.maxHp,
    block: 0,
    heat: 0,
    statuses: {},
    downed: false,
    dead: false,
    hovers: def.hovers ?? false,
    skipping: false,
    repaired: 0,
    intent: undefined,
    step: 0,
  };
  st.units.push(unit);
  log(st, { type: 'spawn', id: unit.id, name: unit.name, rank, ambush });
  return unit;
}

// ---- turns ----------------------------------------------------------------

export function startTurn(st: CombatState): void {
  st.turn += 1;
  st.phase = 'player';
  st.energy = MAX_ENERGY + (st.pendingEnergy ?? 0);
  if (st.pendingEnergy) st.pendingEnergy = 0;
  if (st.relicState) st.relicState = {};
  st.eliteState = { cardsPlayed: 0, unitFires: {} };
  for (const u of st.units) {
    u.block = 0;
    if (u.statuses.guard) delete u.statuses.guard;
    if (u.statuses.taunt) delete u.statuses.taunt;
    if (u.side === 'hero' && !u.downed) {
      const overheated = (u.statuses.overheat ?? 0) > 0;
      const stunned = (u.statuses.stun ?? 0) > 0;
      for (const s of ['overheat', 'stun'] as StatusId[]) {
        const cur = u.statuses[s] ?? 0;
        if (cur <= 1) delete u.statuses[s];
        else u.statuses[s] = cur - 1;
      }
      u.skipping = overheated || stunned;
      if (u.skipping) log(st, { type: 'stunSkip', id: u.id });
    }
  }
  assignIntents(st);
  runPowerTrigger(st, 'turnStart');
  onTurnStartEliteRules(st, gainBlock);
  drawToHand(st, DRAW_PER_TURN);
  decayDread(st);
}

export function endTurn(st: CombatState): void {
  if (st.phase !== 'player') return;
  st.phase = 'enemy';
  discardHand(st);
  const held = snapshotRoundStatuses(st);
  runEnemyTurn(st);
  onEnemyTurnEndEliteRules(st);
  handleBleed(st);
  decrementStatuses(st);
  decayRoundStatuses(st, held);
  for (const u of st.units) u.skipping = false;
  // A relic already won the fight during the enemy turn: that result stands.
  if (isWon(st)) return;

  const left = heroesLeft(st);
  if (left === 0) {
    st.phase = 'lost';
    log(st, { type: 'lose' });
    return;
  }
  if (st.turn >= TURN_LIMIT) {
    st.phase = 'lost';
    log(st, { type: 'lose', reason: 'turnLimit' });
    return;
  }
  if (enemiesAlive(st) === 0) {
    st.phase = 'won';
    log(st, { type: 'win' });
    return;
  }
  startTurn(st);
}

// ---- hand / deck ----------------------------------------------------------

export function drawToHand(st: CombatState, n: number): void {
  let drawn = 0;
  while (drawn < n) {
    if (st.hand.length >= HAND_CAP) break;
    if (st.draw.length === 0) {
      if (st.discard.length === 0) break;
      st.draw = st.discard;
      st.discard = [];
      rngShuffle(st.rng, st.draw);
      log(st, { type: 'reshuffle' });
    }
    const card = st.draw.shift();
    if (!card) break;
    st.hand.push(card);
    log(st, { type: 'draw', card: card.cardId, owner: card.owner });
    drawn += 1;
  }
}

export function discardHand(st: CombatState): void {
  while (st.hand.length) st.discard.push(st.hand.pop() as CardInstance);
}

function discardCard(st: CombatState, card: CardInstance): void {
  const i = st.hand.findIndex((c) => c.iid === card.iid);
  if (i >= 0) st.hand.splice(i, 1);
  st.discard.push(card);
  log(st, { type: 'discard', card: card.cardId, owner: card.owner });
}

function exhaustCard(st: CombatState, card: CardInstance): void {
  const i = st.hand.findIndex((c) => c.iid === card.iid);
  if (i >= 0) st.hand.splice(i, 1);
  st.exhaust.push(card);
  log(st, { type: 'exhaust', card: card.cardId, owner: card.owner });
  fireRelics(st, 'onExhaust', heroFor(st, card.owner));
}

export function heroFor(st: CombatState, ownerId: string): Unit | undefined {
  return st.units.find((u) => u.side === 'hero' && u.defId === ownerId);
}

// ---- card legality & play -------------------------------------------------

export function evalValue(actor: Unit, xPay: number, v: Value | undefined): number {
  if (v === undefined) return 0;
  if (typeof v === 'number') return v;
  let total = v.base ?? 0;
  if (v.perX) total += v.perX * xPay;
  if (v.perHeat) total += v.perHeat * actor.heat;
  return total;
}

export function cardCost(st: CombatState, card: CardInstance): number {
  const def = st.content.cards[card.cardId];
  if (def.cost === 'X') return 0;
  let c = def.cost;
  const hero = heroFor(st, card.owner);
  if (hero && hero.affliction) {
    const aff = st.content.afflictions.find((a) => a.id === hero.affliction);
    if (aff?.costDelta) c += aff.costDelta;
  }
  return Math.max(0, c);
}

function meleeLegal(owner: Unit, def: CardDef): boolean {
  if (def.range !== 'melee') return true;
  return owner.rank === 1 || owner.rank === 2;
}

function cardTargetValid(def: CardDef, hero: Unit, target: Unit): boolean {
  if (target.downed || target.dead) return false;
  if (def.target === 'enemy') return target.side === 'enemy';
  if (def.target === 'self') return target.id === hero.id;
  if (def.target === 'ally') {
    if (target.side !== 'hero') return false;
    return def.targetKind === undefined || target.kind === def.targetKind;
  }
  return false;
}

export function playFailure(
  st: CombatState,
  card: CardInstance,
  targetId?: string,
): PlayFailure | null {
  const def = st.content.cards[card.cardId];
  const hero = heroFor(st, card.owner);
  if (st.phase !== 'player') return 'notPlayerPhase';
  if (!hero) return 'notInHand';
  if (!st.hand.some((c) => c.iid === card.iid)) return 'notInHand';
  if (hero.downed) return 'grief';
  if (hero.skipping) return 'stunned';
  if (cardCost(st, card) > st.energy) return 'energy';
  if (!meleeLegal(hero, def)) return 'meleeRank';
  if (def.target !== 'none' && !targetId) return 'needsTarget';
  if (targetId) {
    const t = st.units.find((u) => u.id === targetId);
    if (!t || !cardTargetValid(def, hero, t)) return 'badTarget';
  }
  return null;
}

export function playCard(st: CombatState, card: CardInstance, targetId?: string): PlayResult {
  const fail = playFailure(st, card, targetId);
  if (fail) return { ok: false, reason: fail };

  const def = st.content.cards[card.cardId];
  const hero = heroFor(st, card.owner) as Unit;
  const xPay = def.cost === 'X' ? st.energy : 0;
  const paid = def.cost === 'X' ? xPay : cardCost(st, card);
  setEnergy(st, st.energy - paid);

  const chosen: Partial<Record<string, Unit>> = {};
  if (targetId) {
    const t = st.units.find((u) => u.id === targetId);
    if (t) chosen.chosen = t;
  }
  log(st, { type: 'play', card: card.cardId, owner: hero.id });
  onBeforeCardOpsEliteRules(st, gainBlock);
  for (const op of def.ops) resolveOp(st, op, hero, chosen, xPay, def.range);

  if (def.power) {
    st.powers.push({
      iid: card.iid,
      cardId: card.cardId,
      owner: card.owner,
      trigger: def.power.trigger,
      ops: def.power.ops,
    });
  }
  if (def.exhaust || def.power) exhaustCard(st, card);
  else discardCard(st, card);
  fireRelics(st, 'onCardPlay', hero, { cost: paid, range: def.range });

  if (enemiesAlive(st) === 0 && !isWon(st)) {
    st.phase = 'won';
    log(st, { type: 'win' });
  }
  return { ok: true };
}

// ---- targeting ------------------------------------------------------------

function foesOf(st: CombatState, side: Side): Unit[] {
  return st.units.filter((u) => u.side !== side && !u.dead && !u.downed);
}

function alliesOf(st: CombatState, side: Side): Unit[] {
  return st.units.filter((u) => u.side === side && !u.dead && !u.downed);
}

export function targetUnits(
  st: CombatState,
  spec: string,
  actor: Unit,
  chosen: Partial<Record<string, Unit>>,
): Unit[] {
  switch (spec) {
    case 'self':
      return actor.downed || actor.dead ? [] : [actor];
    case 'chosen':
      return chosen.chosen ? [chosen.chosen] : [];
    case 'chosenRank':
      return chosen.chosen
        ? foesOf(st, actor.side).filter((u) => u.rank === chosen.chosen?.rank)
        : [];
    case 'allFoes':
      return foesOf(st, actor.side);
    case 'allAllies':
      return alliesOf(st, actor.side);
    case 'otherAllies':
      return alliesOf(st, actor.side).filter((u) => u.id !== actor.id);
    case 'randomFoe': {
      const foes = foesOf(st, actor.side);
      return foes.length ? [rngPick(st.rng, foes)] : [];
    }
    default:
      return [];
  }
}

/**
 * Resolve guard/taunt redirection for an incoming hit.
 * - An attack aimed at a hero redirects to a taunting enemy (they demand focus).
 * - An attack aimed at a hero redirects to a guarding hero ally.
 * Applied for hero and enemy targets symmetrically.
 */
function redirectIncoming(st: CombatState, actor: Unit, target: Unit): Unit {
  if (actor.side === target.side) return target;
  // Attacker hits the other side; check that side's guards/taunts.
  const defenders = alliesOf(st, target.side);
  const taunt = defenders.find((u) => (u.statuses.taunt ?? 0) > 0);
  if (taunt && taunt.id !== target.id) return taunt;
  const guard = defenders.find((u) => (u.statuses.guard ?? 0) > 0 && u.id !== target.id);
  if (guard) {
    // Guard absorbs exactly one hit aimed at an ally.
    const left = (guard.statuses.guard as number) - 1;
    if (left <= 0) delete guard.statuses.guard;
    else guard.statuses.guard = left;
    return guard;
  }
  return target;
}

// ---- damage / status ------------------------------------------------------

function applyDamage(
  st: CombatState,
  actor: Unit,
  target: Unit,
  amount: number,
  ignoreBlock: boolean,
  kind: 'damage' | 'heat' | 'recoil' | 'bleed',
  redirect = true,
  cardRange?: CardRange,
): void {
  if (amount <= 0 || target.dead || target.downed) return;
  const redirected = redirect ? redirectIncoming(st, actor, target) : target;
  if (redirected.id !== target.id) {
    log(st, { type: 'redirect', from: target.id, to: redirected.id });
    target = redirected;
  }
  if (kind === 'damage') {
    amount += (actor.statuses.strength ?? 0) + eliteAttackBonus(st, actor);
    if ((actor.statuses.weak ?? 0) > 0) amount = Math.max(0, amount - Math.ceil(amount * 0.25));
    if ((target.statuses.vulnerable ?? 0) > 0) amount = Math.floor(amount * 1.5);
  }
  let reactiveBlock = 0;
  if (kind === 'damage' && cardRange === 'melee' && target.side === 'enemy' && target.block > 0) {
    const r = beforeMeleeDamageOnElite(st, target, amount);
    amount = r.amount;
    reactiveBlock = r.reactiveBlock;
  }
  const blocked = ignoreBlock ? 0 : Math.min(target.block, amount);
  const hpLoss = amount - blocked;
  if (blocked > 0) {
    target.block -= blocked;
    log(st, { type: 'block', id: target.id, amount: blocked, source: actor.id });
  }
  if (hpLoss > 0) {
    target.hp -= hpLoss;
    const isBleed = kind === 'bleed';
    log(st, {
      type: isBleed ? 'bleed' : kind === 'recoil' ? 'recoil' : 'damage',
      id: target.id,
      amount: hpLoss,
      source: actor.id,
    });
    if (target.hp <= 0) markFelled(st, target, actor);
    if (kind === 'recoil') runPowerTrigger(st, 'onRecoil');
  }
  if (reactiveBlock > 0 && !target.dead) gainBlock(st, target, reactiveBlock);
  if (actor.side === 'enemy' && target.side === 'hero') raiseDread(st, DREAD_HIT);
}

function markFelled(st: CombatState, u: Unit, attacker: Unit): void {
  if (u.side === 'hero') {
    u.downed = true;
    u.hp = 0;
    u.block = 0;
    log(st, { type: 'down', id: u.id });
    delete u.statuses.taunt;
    delete u.statuses.guard;
  } else {
    u.dead = true;
    u.hp = 0;
    u.block = 0;
    log(st, { type: 'death', id: u.id, name: u.name });
    fireRelics(st, 'onEnemyDeath', attacker.side === 'hero' ? attacker : undefined);
    onEnemyDeathEliteRules(st, u, attacker, markFelled);
  }
}

function gainBlock(st: CombatState, unit: Unit, amount: number): void {
  if (amount <= 0) return;
  const shred = Math.min(unit.statuses.corrode ?? 0, amount);
  if (shred > 0) log(st, { type: 'block', id: unit.id, amount: shred, shredded: true });
  amount -= shred;
  if (amount <= 0) return;
  unit.block = Math.min(MAX_BLOCK_CAP, unit.block + amount);
  log(st, { type: 'block', id: unit.id, amount, gained: true });
}

function gainHeat(st: CombatState, unit: Unit, amount: number): void {
  const before = unit.heat;
  unit.heat = Math.min(OVERHEAT_LIMIT, unit.heat + amount);
  log(st, { type: 'heat', id: unit.id, amount: unit.heat - before });
  if (unit.heat >= OVERHEAT_LIMIT) overheat(st, unit);
}

function overheat(st: CombatState, unit: Unit): void {
  unit.statuses.overheat = 1; // stunned for its next turn
  unit.heat = 0;
  log(st, { type: 'overheat', id: unit.id });
  applyDamage(st, unit, unit, OVERHEAT_DAMAGE, true, 'recoil');
  fireRelics(st, 'onOverheat', unit.side === 'hero' ? unit : undefined);
}

function applyStatus(st: CombatState, unit: Unit, status: StatusId, stacks: number): void {
  if (stacks <= 0) return;
  unit.statuses[status] = (unit.statuses[status] ?? 0) + stacks;
  log(st, { type: 'status', id: unit.id, status, stacks });
}

function removeStatus(st: CombatState, unit: Unit, status: StatusId, stacks: number): void {
  const cur = unit.statuses[status] ?? 0;
  if (cur <= 0 || stacks <= 0) return;
  const removed = Math.min(cur, stacks);
  const left = cur - removed;
  if (left <= 0) delete unit.statuses[status];
  else unit.statuses[status] = left;
  log(st, { type: 'statusRemoved', id: unit.id, status, removed });
}

// ---- Bleed ----------------------------------------------------------------

function handleBleed(st: CombatState): void {
  for (const u of [...st.units]) {
    const stacks = u.statuses.bleed ?? 0;
    if (stacks <= 0 || u.dead || u.downed) continue;
    applyDamage(st, u, u, stacks, true, 'bleed');
    if (u.dead || u.downed) continue;
    if (stacks - 1 <= 0) delete u.statuses.bleed;
    else u.statuses.bleed = stacks - 1;
  }
}

// ---- status lifecycle -----------------------------------------------------

/** The fight was lost to the turn limit, not to a party wipe. */
export function timedOut(st: CombatState): boolean {
  return st.log.some((e) => e.type === 'lose' && e.reason === 'turnLimit');
}

/** Strength/Vulnerable/Weak/Corrode lose one stack at the end of each full round (after enemies act). */
const ROUND_STATUSES: StatusId[] = ['strength', 'vulnerable', 'weak', 'corrode'];

/** Which round statuses each unit held before the enemy turn (those are the only ones that may decay). */
function snapshotRoundStatuses(st: CombatState): Map<string, Set<StatusId>> {
  const snap = new Map<string, Set<StatusId>>();
  for (const u of st.units) {
    snap.set(u.id, new Set(ROUND_STATUSES.filter((s) => (u.statuses[s] ?? 0) > 0)));
  }
  return snap;
}

/**
 * Round statuses lose one stack after the enemy turn, but only if the unit already held
 * the status before enemies acted. A debuff applied during the enemy turn therefore
 * survives into the next player turn and the following enemy turn.
 */
function decayRoundStatuses(st: CombatState, held: Map<string, Set<StatusId>>): void {
  for (const u of st.units) {
    const had = held.get(u.id);
    if (!had) continue;
    for (const s of ROUND_STATUSES) {
      if (!had.has(s)) continue;
      const cur = u.statuses[s] ?? 0;
      if (cur <= 0) continue;
      if (cur - 1 <= 0) delete u.statuses[s];
      else u.statuses[s] = cur - 1;
    }
  }
}

function decrementStatuses(st: CombatState): void {
  for (const u of st.units) {
    for (const s of ['stun', 'taunt', 'overheat'] as StatusId[]) {
      // Hero stun/overheat are consumed in startTurn (one stack per skipped turn).
      if (u.side === 'hero' && s !== 'taunt') continue;
      const cur = u.statuses[s] ?? 0;
      if (cur <= 0) continue;
      if (cur - 1 <= 0) delete u.statuses[s];
      else u.statuses[s] = cur - 1;
    }
  }
}

// ---- enemy turn -----------------------------------------------------------

function assignIntents(st: CombatState): void {
  for (const u of st.units) {
    if (u.side !== 'enemy') continue;
    const def = st.content.enemies[u.defId];
    const intent =
      def.patternMode === 'random'
        ? rngPick(st.rng, def.pattern)
        : def.pattern[u.step % def.pattern.length];
    u.intent = intent;
    log(st, { type: 'intent', id: u.id, intent: intent.name });
  }
}

function runEnemyTurn(st: CombatState): void {
  for (const u of st.units) {
    if (u.side !== 'enemy' || u.dead) continue;
    if ((u.statuses.stun ?? 0) > 0 || (u.statuses.overheat ?? 0) > 0) {
      log(st, { type: 'stunSkip', id: u.id });
      continue;
    }
    const def = st.content.enemies[u.defId];
    const intent = u.intent ?? def.pattern[u.step % def.pattern.length];
    const chosen = pickIntentTargets(st, u, intent);
    for (const op of intent.ops) resolveOp(st, op, u, chosen, 0);
    u.step += 1;
  }
}

/**
 * Heroes a melee intent can reach. Hovering heroes are out of reach while anyone
 * stands on the ground; if every living hero hovers, melee reaches them after all.
 */
export function meleeTargets(heroes: Unit[]): Unit[] {
  const pool = heroes.filter((u) => !u.hovers);
  return pool.length ? pool : heroes;
}

function pickIntentTargets(
  st: CombatState,
  actor: Unit,
  intent: Intent,
): Partial<Record<string, Unit>> {
  const heroes = st.units.filter((u) => u.side === 'hero' && !u.downed);
  const targets: Partial<Record<string, Unit>> = {};
  if (intent.mode === 'all') return targets; // handled by allFoes op
  const taunt = heroes.find((u) => (u.statuses.taunt ?? 0) > 0);
  if (intent.mode === 'self') {
    targets.chosen = actor;
    return targets;
  }
  if (intent.mode === 'ally') {
    const allies = alliesOf(st, 'enemy').filter((u) => u.id !== actor.id);
    targets.chosen = allies.length ? rngPick(st.rng, allies) : actor;
    return targets;
  }
  // Hovering heroes are out of reach of melee only while someone still stands.
  const pool = intent.melee ? meleeTargets(heroes) : heroes;
  if (pool.length === 0) {
    log(st, { type: 'immune', id: actor.id, intent: intent.name });
    return targets;
  }
  if (taunt && pool.includes(taunt)) {
    targets.chosen = taunt;
    return targets;
  }
  switch (intent.mode) {
    case 'front':
      targets.chosen = pool.find((u) => u.rank === 1) ?? pool[0];
      break;
    case 'random':
      targets.chosen = rngPick(st.rng, pool);
      break;
    case 'lowestHp':
      targets.chosen = pool.reduce((a, b) => (a.hp <= b.hp ? a : b));
      break;
    case 'rank': {
      const ranks = intent.ranks ?? [];
      const inRank = pool.filter((u) => ranks.includes(u.rank));
      targets.chosen = inRank.length ? rngPick(st.rng, inRank) : pool[0];
      break;
    }
    default:
      targets.chosen = pool[0];
  }
  return targets;
}

// ---- op resolution --------------------------------------------------------

export function resolveOp(
  st: CombatState,
  op: Op,
  actor: Unit,
  chosen: Partial<Record<string, Unit>>,
  xPay: number,
  cardRange?: CardRange,
): void {
  switch (op.op) {
    case 'draw':
      drawToHand(st, evalValue(actor, xPay, op.n));
      return;
    case 'gainEnergy': {
      const n = evalValue(actor, xPay, op.n);
      if (st.phase === 'player') setEnergy(st, st.energy + n);
      else st.pendingEnergy = (st.pendingEnergy ?? 0) + n;
      return;
    }
    case 'spawn': {
      spawnEnemy(st, op.enemy, op.rank ?? 1, op.ambush ?? false);
      return;
    }
    case 'dread':
      raiseDread(st, op.amount);
      return;
    case 'recoil':
      applyDamage(
        st,
        actor,
        actor,
        recoilAmount(st, evalValue(actor, xPay, op.amount)),
        true,
        'recoil',
      );
      return;
    default:
      break;
  }
  if ('target' in op) {
    const targets = targetUnits(st, op.target, actor, chosen);
    const single = op.target === 'chosen' || op.target === 'randomFoe';
    for (const t of targets) {
      resolveTargetedOp(st, op, actor, t, xPay, single, cardRange);
    }
  }
}

function resolveTargetedOp(
  st: CombatState,
  op: Op,
  actor: Unit,
  t: Unit,
  xPay: number,
  redirect: boolean,
  cardRange?: CardRange,
): void {
  switch (op.op) {
    case 'damage': {
      const amount = evalValue(actor, xPay, op.amount);
      const hits = op.hits ?? 1;
      for (let i = 0; i < hits; i++) {
        if (t.dead || t.downed) break;
        applyDamage(st, actor, t, amount, op.ignoreBlock ?? false, 'damage', redirect, cardRange);
      }
      break;
    }
    case 'block':
      gainBlock(st, t, evalValue(actor, xPay, op.amount));
      break;
    case 'heal':
      healUnit(st, t, evalValue(actor, xPay, op.amount));
      break;
    case 'repair':
      repairUnit(
        st,
        t,
        evalValue(actor, xPay, op.amount) +
          (actor.side === 'hero' ? (st.mods?.repairBonus ?? 0) : 0),
      );
      break;
    case 'applyStatus':
      applyStatus(st, t, op.status, evalValue(actor, xPay, op.stacks));
      break;
    case 'removeStatus':
      removeStatus(st, t, op.status, op.stacks ? evalValue(actor, xPay, op.stacks) : 99);
      break;
    case 'heat':
      gainHeat(st, t, evalValue(actor, xPay, op.amount));
      break;
    case 'clearHeat':
      t.heat = 0;
      log(st, { type: 'heat', id: t.id, cleared: true });
      break;
    case 'recoil':
      applyDamage(
        st,
        actor,
        actor,
        recoilAmount(st, evalValue(actor, xPay, op.amount)),
        true,
        'recoil',
      );
      break;
    default:
      break;
  }
}

/** Relic recoil reduction: never below 1 (and never raises a smaller hit). */
function recoilAmount(st: CombatState, amount: number): number {
  const cut = st.mods?.recoilReduction ?? 0;
  if (!cut || amount <= 0) return amount;
  return Math.min(amount, Math.max(1, amount - cut));
}

function healUnit(st: CombatState, unit: Unit, amount: number): void {
  if (amount <= 0 || unit.hp <= 0) return;
  if (unit.kind === 'machine') {
    // Flesh heals do not touch machines; repair instead.
    log(st, { type: 'healBlocked', id: unit.id, reason: 'machine' });
    return;
  }
  const healed = Math.min(unit.maxHp - unit.hp, amount);
  if (healed <= 0) return;
  unit.hp += healed;
  log(st, { type: 'heal', id: unit.id, amount: healed });
}

function repairUnit(st: CombatState, unit: Unit, amount: number): void {
  if (amount <= 0 || unit.hp <= 0) return;
  if (unit.kind !== 'machine') {
    log(st, { type: 'healBlocked', id: unit.id, reason: 'notMachine' });
    return;
  }
  const capLeft = REPAIR_CAP - unit.repaired;
  const healed = Math.min(unit.maxHp - unit.hp, amount, capLeft);
  if (healed <= 0) return;
  unit.hp += healed;
  unit.repaired += healed;
  log(st, {
    type: 'repair',
    id: unit.id,
    amount: healed,
    repaired: unit.repaired,
    capLeft: REPAIR_CAP - unit.repaired,
  });
}

// ---- Dread ----------------------------------------------------------------

export function raiseDread(st: CombatState, amount: number): void {
  if (amount === 0) return;
  const before = st.dread;
  st.dread = Math.max(0, Math.min(DREAD_MAX, st.dread + amount));
  log(st, { type: 'dread', amount: st.dread - before, total: st.dread });
  const gained = st.dread - before;
  if (amount > 0 && st.dread >= DREAD_MAX) triggerAffliction(st);
  if (gained > 0) fireRelics(st, 'onDreadGain');
}

function triggerAffliction(st: CombatState): void {
  const unafflicted = st.units.filter((u) => u.side === 'hero' && !u.downed && !u.affliction);
  if (unafflicted.length === 0) return;
  const hero = rngPick(st.rng, unafflicted);
  const aff = rngPick(st.rng, st.content.afflictions);
  hero.affliction = aff.id;
  st.dread = Math.max(0, st.dread - 20);
  log(st, { type: 'affliction', id: hero.id, affliction: aff.name });
}

function decayDread(st: CombatState): void {
  if (st.dread > 0 && st.turn > 1) {
    st.dread = Math.max(0, st.dread - 5);
    log(st, { type: 'dread', amount: -5, total: st.dread });
  }
}

// ---- reactive relics ------------------------------------------------------

/** Above zero while a relic's ops resolve: relics never set off other relics. */
let triggerDepth = 0;

const isWon = (st: CombatState): boolean => (st.phase as Phase) === 'won';

/** A fallen boss that has not transformed yet (`settlePhases` does that after the action). */
export function phasePending(st: CombatState): boolean {
  return st.units.some(
    (u) => u.side === 'enemy' && u.dead && !!st.content.enemies[u.defId]?.nextPhase,
  );
}

/** A side with nobody standing, even a boss about to change phase: relics stay quiet. */
const suppressed = (st: CombatState): boolean => heroesLeft(st) === 0 || enemiesAlive(st) === 0;

function fireRelics(
  st: CombatState,
  kind: RelicTriggerKind,
  hero?: Unit,
  card?: { cost: number; range: CardRange },
): void {
  if (!st.relics?.length || triggerDepth > 0) return;
  for (const trig of st.relics) {
    if (suppressed(st)) return;
    if (trig.trigger !== kind) continue;
    // Dread has no acting hero, so there `owner` only picks who the relic acts as.
    if (trig.owner && kind !== 'onDreadGain' && hero?.defId !== trig.owner) continue;
    if (trig.cardRange && card?.range !== trig.cardRange) continue;
    if (trig.minCost !== undefined && (card?.cost ?? 0) < trig.minCost) continue;

    const state = ((st.relicState ??= {})[trig.id] ??= { turnMatches: 0, turnFires: 0 });
    state.turnMatches += 1;
    if (state.turnMatches % (trig.every ?? 1) !== 0) continue;
    if (trig.perTurn !== undefined && state.turnFires >= trig.perTurn) continue;

    const actor = trig.owner
      ? heroFor(st, trig.owner)
      : (hero ?? st.units.find((u) => u.side === 'hero' && !u.downed));
    if (!actor) continue;
    state.turnFires += 1;
    log(st, { type: 'relic', id: trig.id, name: trig.name, heroId: actor.id });
    triggerDepth += 1;
    try {
      for (const op of trig.ops) resolveOp(st, op, actor, {}, 0);
    } finally {
      triggerDepth -= 1;
    }
    if (enemiesAlive(st) === 0 && !phasePending(st) && !isWon(st)) {
      st.phase = 'won';
      log(st, { type: 'win' });
    }
  }
}

// ---- helpers --------------------------------------------------------------

export function setEnergy(st: CombatState, value: number): void {
  const before = st.energy;
  st.energy = Math.max(0, value);
  if (st.energy !== before) log(st, { type: 'energy', from: before, to: st.energy });
}

export function heroesLeft(st: CombatState): number {
  return st.units.filter((u) => u.side === 'hero' && !u.downed).length;
}

export function enemiesAlive(st: CombatState): number {
  return st.units.filter((u) => u.side === 'enemy' && !u.dead).length;
}

export function heroes(st: CombatState): Unit[] {
  return st.units.filter((u) => u.side === 'hero');
}

export function enemies(st: CombatState): Unit[] {
  return st.units.filter((u) => u.side === 'enemy');
}

export function unitById(st: CombatState, id: string): Unit | undefined {
  return st.units.find((u) => u.id === id);
}

export function log(st: CombatState, ev: GameEvent): void {
  st.log.push(ev);
}

export function runPowerTrigger(st: CombatState, trigger: 'turnStart' | 'onRecoil'): void {
  for (const p of st.powers) {
    if (p.trigger !== trigger) continue;
    const owner = heroFor(st, p.owner);
    if (!owner || owner.downed) continue;
    const chosen: Partial<Record<string, Unit>> = { self: owner };
    for (const op of p.ops) resolveOp(st, op, owner, chosen, 0);
  }
}

// ---- run/deck plumbing ----------------------------------------------------

export function heroDefs(content: Content) {
  return Object.values(content.heroes).sort((a, b) => a.rank - b.rank);
}

/** Copy combat outcome back into the run: downed heroes revive at 1 HP; Dread persists. */
export function finishCombat(run: RunState, st: CombatState): void {
  for (const h of run.heroes) {
    const u = st.units.find((x) => x.side === 'hero' && x.defId === h.id);
    if (!u) continue;
    h.hp = u.downed ? 1 : u.hp;
  }
  // Damage is banked from the log so Recoil, Bleed and blocked-overkill are not double counted.
  const sides = new Map(st.units.map((u) => [u.id, u.side]));
  for (const ev of st.log) {
    if (ev.type !== 'damage' && ev.type !== 'bleed' && ev.type !== 'recoil') continue;
    const amount = typeof ev.amount === 'number' ? ev.amount : 0;
    if (amount <= 0) continue;
    const target = sides.get(String(ev.id));
    const source = sides.get(String(ev.source));
    if (target === 'enemy') run.stats.damageDealt += amount;
    else if (target === 'hero') run.stats.damageTaken += amount;
    else if (source === 'hero' && ev.type === 'recoil') run.stats.damageTaken += amount;
  }
  run.dread = st.dread;
  run.fights += 1;
}
