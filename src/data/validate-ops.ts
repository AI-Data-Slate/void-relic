import { STATUS_IDS } from '../engine/types';
import type { Content, Op, TargetSpec, Value } from '../engine/types';

const TARGET_SPECS: readonly TargetSpec[] = [
  'self',
  'chosen',
  'chosenRank',
  'allFoes',
  'allAllies',
  'otherAllies',
  'randomFoe',
];

export interface OpContext {
  where: string;
  content: Content;
  /** Whether a `chosen` selector resolves to something (card with a target, or an intent with a pick). */
  hasChosen: boolean;
  problems: string[];
}

function checkValue(
  v: Value | undefined,
  what: string,
  ctx: OpContext,
  allowNegative = false,
): void {
  if (v === undefined) {
    ctx.problems.push(`${ctx.where}: ${what} missing`);
    return;
  }
  const nums = typeof v === 'number' ? [v] : [v.base ?? 0, v.perX ?? 0, v.perHeat ?? 0];
  for (const n of nums) {
    if (!Number.isFinite(n) || !Number.isInteger(n)) {
      ctx.problems.push(`${ctx.where}: ${what} must be an integer (got ${n})`);
    } else if (!allowNegative && n < 0) {
      ctx.problems.push(`${ctx.where}: ${what} must not be negative (got ${n})`);
    }
  }
}

export function valueUsesX(v: Value | undefined): boolean {
  return typeof v === 'object' && v !== null && !!v.perX;
}

export function opUsesX(op: Op): boolean {
  switch (op.op) {
    case 'damage':
    case 'block':
    case 'heal':
    case 'repair':
    case 'recoil':
    case 'heat':
      return valueUsesX('amount' in op ? op.amount : undefined);
    case 'applyStatus':
      return valueUsesX(op.stacks);
    case 'draw':
    case 'gainEnergy':
      return valueUsesX(op.n);
    default:
      return false;
  }
}

/** Validate one op: selector, numbers, status ids and enemy references. */
export function validateOp(op: Op, ctx: OpContext): void {
  if ('target' in op) {
    if (!TARGET_SPECS.includes(op.target))
      ctx.problems.push(`${ctx.where}: bad target '${op.target}'`);
    if ((op.target === 'chosen' || op.target === 'chosenRank') && !ctx.hasChosen) {
      ctx.problems.push(`${ctx.where}: op '${op.op}' uses '${op.target}' but nothing is chosen`);
    }
  }
  switch (op.op) {
    case 'damage':
      checkValue(op.amount, 'damage amount', ctx);
      if (op.hits !== undefined && (!Number.isInteger(op.hits) || op.hits < 1)) {
        ctx.problems.push(`${ctx.where}: hits must be an integer >= 1`);
      }
      break;
    case 'block':
    case 'heal':
    case 'repair':
    case 'heat':
    case 'recoil':
      checkValue(op.amount, `${op.op} amount`, ctx);
      break;
    case 'applyStatus':
      if (!STATUS_IDS.includes(op.status))
        ctx.problems.push(`${ctx.where}: unknown status '${op.status}'`);
      checkValue(op.stacks, 'status stacks', ctx);
      break;
    case 'removeStatus':
      if (!STATUS_IDS.includes(op.status))
        ctx.problems.push(`${ctx.where}: unknown status '${op.status}'`);
      break;
    case 'draw':
    case 'gainEnergy':
      checkValue(op.n, `${op.op} n`, ctx);
      break;
    case 'spawn':
      if (!ctx.content.enemies[op.enemy])
        ctx.problems.push(`${ctx.where}: spawn of unknown enemy '${op.enemy}'`);
      if (op.rank !== undefined && ![1, 2, 3].includes(op.rank))
        ctx.problems.push(`${ctx.where}: bad spawn rank`);
      break;
    case 'dread':
      if (!Number.isInteger(op.amount))
        ctx.problems.push(`${ctx.where}: dread amount must be an integer`);
      break;
    case 'clearHeat':
      break;
  }
}
