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
  if (v.perX) parts.push(`${v.perX} x X`);
  if (v.perHeat) parts.push(`${v.perHeat} x Heat`);
  return parts.join(' + ') || '0';
}

/** Who a target selector means, from the card's point of view. */
function who(spec: TargetSpec, def?: CardDef): string {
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

function sentence(op: Op, def?: CardDef): string {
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
        : `Give ${who(op.target, def)} ${fmtValue(op.amount)} Block.`;
    case 'heal':
      return `Heal ${fmtValue(op.amount)} on ${who(op.target, def)}.`;
    case 'repair':
      return `Repair ${fmtValue(op.amount)} on ${who(op.target, def)}.`;
    case 'applyStatus': {
      const name = STATUS_NAMES[op.status];
      const n = op.status === 'guard' || op.status === 'taunt' ? '' : `${fmtValue(op.stacks)} `;
      if (op.target === 'self') return `Gain ${n}${name}.`;
      const foe = op.target === 'allFoes' || op.target === 'randomFoe' || def?.target === 'enemy';
      if (foe && op.target !== 'allAllies') return `Apply ${n}${name} to ${who(op.target, def)}.`;
      return `Give ${who(op.target, def)} ${n}${name}.`;
    }
    case 'removeStatus':
      return `Remove ${STATUS_NAMES[op.status]} from ${who(op.target, def)}.`;
    case 'draw':
      return `Draw ${fmtValue(op.n)}.`;
    case 'gainEnergy':
      return `Gain ${fmtValue(op.n)} energy.`;
    case 'heat':
      return `Gain ${fmtValue(op.amount)} Heat.`;
    case 'clearHeat':
      return `Lose all Heat on ${who(op.target, def)}.`;
    case 'recoil':
      return `Recoil ${fmtValue(op.amount)}.`;
    case 'spawn':
      return `Summon ${op.enemy}.`;
    case 'dread':
      return op.amount < 0 ? `Reduce Dread by ${-op.amount}.` : `Raise Dread by ${op.amount}.`;
  }
}

export function describeOps(ops: Op[], def?: CardDef): string {
  return ops.map((op) => sentence(op, def)).join(' ');
}

/** Rules text generated from the card's ops, so text can never drift from behaviour. */
export function describeCard(def: CardDef): string {
  const parts: string[] = [];
  if (def.ops.length) parts.push(describeOps(def.ops, def));
  if (def.power) {
    const when =
      def.power.trigger === 'turnStart' ? 'At the start of each turn' : 'Whenever Recoil is taken';
    parts.push(`${when}: ${describeOps(def.power.ops, def)}`);
  }
  if (def.power) parts.push('Power.');
  else if (def.exhaust) parts.push('Exhaust.');
  if (def.range === 'melee') parts.push('Melee: ranks 1-2 only.');
  return parts.join(' ');
}
