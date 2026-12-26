import type { CardDef, Op, StatusId, TargetSpec, Value } from '../engine/types';

const STATUS_NAMES: Record<StatusId, string> = {
  strength: 'Strength',
  vulnerable: 'Vulnerable',
  weak: 'Weak',
  bleed: 'Bleed',
  corrode: 'Corrode',
  stun: 'Stun',
  overheat: 'Overheat',
  guard: 'Guard',
  taunt: 'Taunt',
};

export function statusName(id: StatusId): string {
  return STATUS_NAMES[id];
}

export function fmtValue(v: Value | undefined): string {
  if (v === undefined) return '0';
  if (typeof v === 'number') return String(v);
  const parts: string[] = [];
  if (v.base) parts.push(String(v.base));
  if (v.perX) parts.push(`${v.perX}X`);
  if (v.perHeat) parts.push(`${v.perHeat} x Heat`);
  return parts.join(' + ') || '0';
}

/** Who a target selector means, from the card's point of view. `again` = already named. */
function who(spec: TargetSpec, def?: CardDef, again = false): string {
  if (again && spec === 'chosen' && def?.target !== 'enemy')
    return def?.targetKind === 'machine' ? 'it' : 'them';
  switch (spec) {
    case 'self':
      return 'self';
    case 'chosen':
      if (def?.target === 'enemy') return 'the target';
      if (def?.targetKind === 'machine') return 'a machine ally';
      if (def?.targetKind === 'flesh') return 'a flesh ally';
      return 'an ally';
    case 'chosenRank':
      return "the target's rank";
    case 'allFoes':
      return 'all enemies';
    case 'allAllies':
      return 'all allies';
    case 'otherAllies':
      return 'the other allies';
    case 'randomFoe':
      return 'a random enemy';
  }
}

function sentence(op: Op, def?: CardDef, again = false): string {
  switch (op.op) {
    case 'damage': {
      const hits = op.hits && op.hits > 1 ? ` x${op.hits}` : '';
      const tgt =
        op.target === 'chosen' && def?.target === 'enemy' ? '' : ` to ${who(op.target, def)}`;
      const unblockable = op.ignoreBlock ? ' (ignores Block)' : '';
      return `Deal ${fmtValue(op.amount)}${hits} damage${tgt}${unblockable}.`;
    }
    case 'block':
      return op.target === 'self'
        ? `Gain ${fmtValue(op.amount)} Block.`
        : `Give ${who(op.target, def, again)} ${fmtValue(op.amount)} Block.`;
    case 'heal':
      return `Heal ${fmtValue(op.amount)} on ${who(op.target, def, again)}.`;
    case 'repair':
      return `Repair ${fmtValue(op.amount)} on ${who(op.target, def, again)}.`;
    case 'applyStatus': {
      const name = STATUS_NAMES[op.status];
      const n = op.status === 'guard' || op.status === 'taunt' ? '' : `${fmtValue(op.stacks)} `;
      if (op.target === 'self') return `Gain ${n}${name}.`;
      const foe = op.target === 'allFoes' || op.target === 'randomFoe' || def?.target === 'enemy';
      if (foe && op.target !== 'allAllies') return `Apply ${n}${name} to ${who(op.target, def)}.`;
      return `Give ${who(op.target, def, again)} ${n}${name}.`;
    }
    case 'removeStatus':
      return `Remove ${STATUS_NAMES[op.status]} from ${who(op.target, def, again)}.`;
    case 'draw':
      return `Draw ${fmtValue(op.n)}.`;
    case 'gainEnergy':
      return `Gain ${fmtValue(op.n)} energy.`;
    case 'heat':
      return `Gain ${fmtValue(op.amount)} Heat.`;
    case 'clearHeat':
      return op.target === 'self'
        ? 'Lose all Heat.'
        : `Clear all Heat on ${who(op.target, def, again)}.`;
    case 'recoil':
      return `Recoil ${fmtValue(op.amount)}.`;
    case 'spawn':
      return `Summon ${op.enemy}.`;
    case 'dread':
      return op.amount < 0 ? `Reduce Dread by ${-op.amount}.` : `Raise Dread by ${op.amount}.`;
  }
}

const targetOf = (op: Op): TargetSpec | undefined => ('target' in op ? op.target : undefined);

/**
 * Card text has to fit a phone card, so nothing is said twice: identical ops become one sentence
 * with a count, neighbours that differ in one word share a sentence, and a target already named is
 * "it" or "them".
 */
export function describeOps(ops: Op[], def?: CardDef): string {
  const out: string[] = [];
  let named = false;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i]!;
    const next = ops[i + 1];
    const sameTarget = next && targetOf(next) === targetOf(op);
    const end = targetOf(op) ? who(targetOf(op)!, def, named) : '';
    let same = 1;
    while (JSON.stringify(ops[i + same]) === JSON.stringify(op)) same++;
    if (same > 1) {
      out.push(sentence(op, def, named).replace(/\.$/, `, ${same} times.`));
      i += same - 1;
    } else if (op.op === 'removeStatus' && next?.op === 'removeStatus' && sameTarget) {
      const both = `${STATUS_NAMES[op.status]} and ${STATUS_NAMES[next.status]}`;
      out.push(named ? `Remove ${both}.` : `Remove ${both} from ${end}.`);
      i++;
    } else if (op.op === 'heal' && next?.op === 'repair' && sameTarget) {
      out.push(`Heal ${fmtValue(op.amount)} and Repair ${fmtValue(next.amount)} on ${end}.`);
      i++;
    } else {
      out.push(sentence(op, def, named));
    }
    named ||= targetOf(op) === 'chosen';
  }
  return out.join(' ');
}

/** Rules text generated from the card's ops, so text can never drift from behaviour. */
export function describeCard(def: CardDef): string {
  const parts: string[] = [];
  if (def.ops.length) parts.push(describeOps(def.ops, def));
  if (def.power) {
    const when = def.power.trigger === 'turnStart' ? 'Turn start' : 'On Recoil';
    parts.push(`${when}: ${describeOps(def.power.ops, def)}`);
  }
  if (def.power) parts.push('Power.');
  else if (def.exhaust) parts.push('Exhaust.');
  if (def.range === 'melee') parts.push('Melee: ranks 1-2.');
  return parts.join(' ');
}
