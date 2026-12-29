import {
  REPAIR_CAP,
  OVERHEAT_LIMIT,
  cardCost,
  evalValue,
  heroFor,
  meleeTargets,
  playEncounterCard,
  playFailure,
  seedRng,
  type CardInstance,
  type CombatState,
  type Op,
  type Unit,
} from '../engine';

/** Expected damage each living hero will take from the enemies' shown intents. */
export function threatMap(st: CombatState): Record<string, number> {
  const threat: Record<string, number> = {};
  const heroes = st.units.filter((u) => u.side === 'hero' && !u.downed);
  for (const h of heroes) threat[h.id] = 0;
  const taunter = heroes.find((h) => (h.statuses.taunt ?? 0) > 0);
  for (const e of st.units) {
    if (e.side !== 'enemy' || e.dead || !e.intent) continue;
    if ((e.statuses.stun ?? 0) > 0 || (e.statuses.overheat ?? 0) > 0) continue;
    const it = e.intent;
    const str = e.statuses.strength ?? 0;
    for (const op of it.ops) {
      if (op.op !== 'damage') continue;
      const dmg = (evalValue(e, 0, op.amount) + str) * (op.hits ?? 1);
      if (op.target === 'allFoes') {
        for (const h of heroes) threat[h.id] += dmg;
        continue;
      }
      const pool = it.melee ? meleeTargets(heroes) : heroes;
      if (pool.length === 0) continue;
      let hit: Unit[];
      if (taunter && pool.includes(taunter)) hit = [taunter];
      else if (it.mode === 'front') hit = [pool.find((h) => h.rank === 1) ?? pool[0]];
      else if (it.mode === 'lowestHp') hit = [pool.reduce((a, b) => (a.hp <= b.hp ? a : b))];
      else if (it.mode === 'rank') {
        const inRank = pool.filter((h) => it.ranks?.includes(h.rank));
        hit = inRank.length ? inRank : [pool[0]];
      } else hit = pool;
      for (const h of hit) threat[h.id] += dmg / hit.length;
    }
  }
  return threat;
}

function foes(st: CombatState): Unit[] {
  return st.units.filter((u) => u.side === 'enemy' && !u.dead);
}

function livingHeroes(st: CombatState): Unit[] {
  return st.units.filter((u) => u.side === 'hero' && !u.downed);
}

const DREAD_THREAT = 0.4;
/** Discount on relic payoffs: a tie-breaker, not a plan. */
const RELIC_WEIGHT = 0.5;

function foeThreatValue(e: Unit): number {
  const it = e.intent;
  if (!it) return 0;
  let n = 0;
  for (const op of it.ops) {
    if (op.op === 'damage') n += evalValue(e, 0, op.amount) * (op.hits ?? 1);
    // Dread is a slower threat than damage: enough to break a tie on whom to finish off.
    else if (op.op === 'dread') n += op.amount * DREAD_THREAT;
  }
  return n;
}

interface Ctx {
  st: CombatState;
  actor: Unit;
  target?: Unit;
  x: number;
  threat: Record<string, number>;
  /** Energy left after paying for this card. */
  energyAfter: number;
  /** Attack cards the actor/others still hold (for buff value). */
  attackers: Record<string, number>;
}

function unitsFor(spec: string, c: Ctx): Unit[] {
  const { st, actor, target } = c;
  switch (spec) {
    case 'self':
      return [actor];
    case 'chosen':
      return target ? [target] : [];
    case 'chosenRank':
      return target ? foes(st).filter((u) => u.rank === target.rank) : [];
    case 'allFoes':
      return actor.side === 'hero' ? foes(st) : livingHeroes(st);
    case 'allAllies':
      return livingHeroes(st);
    case 'otherAllies':
      return livingHeroes(st).filter((u) => u.id !== actor.id);
    case 'randomFoe':
      return foes(st);
    default:
      return [];
  }
}

function damageValue(op: Extract<Op, { op: 'damage' }>, c: Ctx): number {
  const targets = unitsFor(op.target, c);
  if (targets.length === 0) return 0;
  const share = op.target === 'randomFoe' ? 1 / targets.length : 1;
  let total = 0;
  for (const t of targets) {
    let a = evalValue(c.actor, c.x, op.amount) + (c.actor.statuses.strength ?? 0);
    if ((c.actor.statuses.weak ?? 0) > 0) a -= Math.ceil(a * 0.25);
    if ((t.statuses.vulnerable ?? 0) > 0) a = Math.floor(a * 1.5);
    const hits = op.hits ?? 1;
    let hp = t.hp;
    let block = t.block;
    let dealt = 0;
    for (let i = 0; i < hits && hp > 0; i++) {
      const soaked = op.ignoreBlock ? 0 : Math.min(block, a);
      block -= soaked;
      const real = Math.min(hp, a - soaked);
      hp -= real;
      dealt += real + soaked * 0.25;
    }
    let v = dealt;
    if (hp <= 0) {
      v += 4 + foeThreatValue(t) * 0.5;
    }
    total += v * share;
  }
  return total;
}

/**
 * The board after playing `card`, on a copy. The copy's RNG is re-seeded so the bot cannot
 * peek at the real random targets or draws.
 */
function probe(
  st: CombatState,
  card: CardInstance,
  targetId: string | undefined,
  relics: CombatState['relics'],
): CombatState {
  const { content, ...rest } = st;
  const copy: CombatState = {
    ...structuredClone({ ...rest, log: [], relics }),
    content,
    rng: seedRng('bot-probe'),
  };
  playEncounterCard(copy, card, targetId);
  return copy;
}

/**
 * What the party's relics pay out for this play: the engine plays the card with and without
 * them and the difference is scored. Trigger order, per-turn counters, nested-relic and
 * fight-over suppression and boss phase changes are therefore exactly the engine's.
 */
function relicValue(c: Ctx, card: CardInstance): number {
  const { st, target } = c;
  if (!st.relics?.length) return 0;
  const on = probe(st, card, target?.id, st.relics);
  if (!on.log.some((e) => e.type === 'relic')) return 0;
  const off = probe(st, card, target?.id, []);
  const energyLeft = off.energy;

  let v = (on.energy - off.energy) * 3.5;
  v += (on.hand.length - off.hand.length) * (energyLeft >= 1 ? 3.2 : 0.8);
  v += (off.dread - on.dread) * (st.dread >= 25 ? 0.25 : 0.05);

  for (const before of st.units) {
    const a = on.units.find((u) => u.id === before.id);
    const b = off.units.find((u) => u.id === before.id);
    if (!a || !b) continue;
    if (before.side === 'enemy') {
      // A boss that changed phase was felled: its new HP bar is not damage undone.
      const gone = (u: Unit) => u.dead || u.defId !== before.defId;
      v += (gone(b) ? 0 : b.hp) - (gone(a) ? 0 : a.hp);
      if (gone(a)) {
        if (!gone(b)) v += 4 + foeThreatValue(before) * 0.5;
        continue;
      }
      v += (b.block - a.block) * 0.25;
      v += Math.max(0, (a.statuses.vulnerable ?? 0) - (b.statuses.vulnerable ?? 0)) * 3.5;
      continue;
    }
    const block = a.block - b.block;
    const useful = Math.min(block, Math.max(0, (c.threat[before.id] ?? 0) - b.block));
    v += block > 0 ? useful + (block - useful) * 0.05 : 0;
    const healed = a.hp - b.hp;
    v += healed > 0 ? healed * (0.7 + 0.9 * (1 - b.hp / b.maxHp)) : healed;
    const strength = (a.statuses.strength ?? 0) - (b.statuses.strength ?? 0);
    v += strength * (Math.min(c.attackers[before.defId] ?? 0, 2) * 1.5 + 1.0);
  }
  return v * RELIC_WEIGHT;
}

function opValue(op: Op, c: Ctx): number {
  const { st, actor } = c;
  switch (op.op) {
    case 'damage':
      return damageValue(op, c);
    case 'block': {
      let v = 0;
      for (const t of unitsFor(op.target, c)) {
        const amt = Math.max(0, evalValue(actor, c.x, op.amount) - (t.statuses.corrode ?? 0));
        const need = Math.max(0, (c.threat[t.id] ?? 0) - t.block);
        const useful = Math.min(amt, need);
        v += useful + (amt - useful) * 0.05;
      }
      return v;
    }
    case 'heal':
    case 'repair': {
      let v = 0;
      for (const t of unitsFor(op.target, c)) {
        const ok = op.op === 'heal' ? t.kind === 'flesh' : t.kind === 'machine';
        if (!ok || t.hp <= 0) continue;
        let amt = Math.min(evalValue(actor, c.x, op.amount), t.maxHp - t.hp);
        if (op.op === 'repair') amt = Math.min(amt, REPAIR_CAP - t.repaired);
        v += Math.max(0, amt) * (0.7 + 0.9 * (1 - t.hp / t.maxHp));
      }
      return v;
    }
    case 'applyStatus': {
      const stacks = evalValue(actor, c.x, op.stacks);
      let v = 0;
      for (const t of unitsFor(op.target, c)) {
        if (op.status === 'strength') {
          const mine = c.attackers[t.defId] ?? 0;
          v += stacks * (Math.min(mine, 2) * 1.5 + 1.0);
        } else if (op.status === 'vulnerable' && t.side === 'enemy') {
          v += 3.5 * Math.min(stacks, 3);
        } else if (op.status === 'guard') {
          v += Math.max(...Object.values(c.threat), 0) > 0 ? 3 : 0;
        } else if (op.status === 'taunt') {
          const others = Object.entries(c.threat)
            .filter(([id]) => id !== t.id)
            .reduce((s, [, n]) => s + n, 0);
          v += Math.min(others * 0.5, 12);
        }
      }
      return v;
    }
    case 'removeStatus': {
      let v = 0;
      for (const t of unitsFor(op.target, c)) {
        const have = t.statuses[op.status] ?? 0;
        v += Math.min(have, 8) * (op.status === 'bleed' ? 2 : 1.2);
      }
      return v;
    }
    case 'draw':
      return evalValue(actor, c.x, op.n) * (c.energyAfter >= 1 ? 3.2 : 0.8);
    case 'gainEnergy':
      return c.energyAfter >= 0 ? evalValue(actor, c.x, op.n) * 3.5 : 0;
    case 'heat': {
      const add = evalValue(actor, c.x, op.amount);
      const t = unitsFor(op.target, c)[0] ?? actor;
      let pen = add * 2 * (1 + t.heat / OVERHEAT_LIMIT);
      if (t.heat + add >= OVERHEAT_LIMIT) pen += 22;
      return -pen;
    }
    case 'clearHeat':
      return (unitsFor(op.target, c)[0]?.heat ?? 0) * 2;
    case 'recoil': {
      const a = evalValue(actor, c.x, op.amount);
      const frac = actor.hp / actor.maxHp;
      if (actor.hp - a <= 4) return -60;
      return -a * (0.6 + 0.7 * (1 - frac));
    }
    case 'dread':
      return st.dread >= 25 ? -op.amount * 0.25 : -op.amount * 0.05;
    default:
      return 0;
  }
}

/** Value of playing `card` at `targetId`, in "damage-equivalent" points. */
export function scoreOption(
  st: CombatState,
  card: CardInstance,
  targetId: string | undefined,
): number {
  const def = st.content.cards[card.cardId];
  const actor = heroFor(st, card.owner);
  if (!actor) return 0;
  const x = def.cost === 'X' ? st.energy : 0;
  const cost = def.cost === 'X' ? x : cardCost(st, card);
  const attackers: Record<string, number> = {};
  for (const h of st.hand) {
    if (h.iid === card.iid) continue;
    const d = st.content.cards[h.cardId];
    if (d.ops.some((o) => o.op === 'damage')) attackers[h.owner] = (attackers[h.owner] ?? 0) + 1;
  }
  const c: Ctx = {
    st,
    actor,
    target: targetId ? st.units.find((u) => u.id === targetId) : undefined,
    x,
    threat: threatMap(st),
    energyAfter: st.energy - cost,
    attackers,
  };
  let v = 0;
  for (const op of def.ops) v += opValue(op, c);
  if (def.power) {
    // A power keeps paying out: count roughly three triggers.
    const t3 = def.power.ops.reduce((s, op) => s + opValue(op, { ...c, target: undefined }), 0);
    v += t3 * (def.power.trigger === 'turnStart' ? 3 : 1.5);
  }
  if (def.exhaust) v -= 1.5;
  const target = c.target;
  const brute = st.units.find((u) => u.defId === 'carapaceBrute' && !u.dead);
  if (brute?.block && brute.block > 0 && target?.id === brute.id) {
    if (def.range === 'melee') v -= 8;
    else v += 4;
    if (def.ops.some((o) => o.op === 'applyStatus' && o.status === 'corrode')) v += 5;
  }
  const mother = st.units.find((u) => u.defId === 'broodMother' && !u.dead);
  if (mother && target && target.id !== mother.id) {
    const allies = st.units.filter(
      (u) => u.side === 'enemy' && !u.dead && u.id !== mother.id,
    ).length;
    if (allies >= 2) v += 6;
  }
  const knight = st.units.find((u) => u.defId === 'ossifiedKnight' && !u.dead);
  if (knight && (st.eliteState?.cardsPlayed ?? 0) + 1 === 4 && cost <= 1) v -= 6;
  return v + relicValue(c, card);
}

export interface Pick {
  card: CardInstance;
  targetId?: string;
  ratio: number;
}

/** Best legal play by value per energy, or null when nothing is worth playing. */
export function chooseAction(st: CombatState): Pick | null {
  let best: Pick | null = null;
  const seen = new Set<string>();
  for (const card of st.hand) {
    if (seen.has(card.cardId)) continue;
    const def = st.content.cards[card.cardId];
    let targets: Array<string | undefined>;
    if (def.target === 'enemy') targets = foes(st).map((u) => u.id);
    else if (def.target === 'ally') targets = livingHeroes(st).map((u) => u.id);
    else if (def.target === 'self') targets = [card.owner];
    else targets = [undefined];
    let legalAny = false;
    for (const t of targets) {
      if (playFailure(st, card, t)) continue;
      legalAny = true;
      const v = scoreOption(st, card, t);
      const cost = def.cost === 'X' ? Math.max(1, st.energy) : cardCost(st, card);
      const ratio = v / Math.max(cost, 0.5);
      if (v > 0.8 && (!best || ratio > best.ratio)) best = { card, targetId: t, ratio };
    }
    if (legalAny) seen.add(card.cardId);
  }
  return best;
}
