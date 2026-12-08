import type { Intent, IntentMode, Op, Rank, StatusId } from '../engine/types';

/** Damage to the intent's chosen target. */
export const hit = (amount: number, hits?: number): Op => ({
  op: 'damage',
  target: 'chosen',
  amount,
  ...(hits ? { hits } : {}),
});

/** Damage to every hero. */
export const hitAll = (amount: number): Op => ({ op: 'damage', target: 'allFoes', amount });

export const inflict = (status: StatusId, stacks: number): Op => ({
  op: 'applyStatus',
  target: 'chosen',
  status,
  stacks,
});

export const inflictAll = (status: StatusId, stacks: number): Op => ({
  op: 'applyStatus',
  target: 'allFoes',
  status,
  stacks,
});

export const buffSelf = (status: StatusId, stacks: number): Op => ({
  op: 'applyStatus',
  target: 'self',
  status,
  stacks,
});

export const shieldSelf = (amount: number): Op => ({ op: 'block', target: 'self', amount });

export const summon = (enemy: string, rank: Rank): Op => ({ op: 'spawn', enemy, rank });

export interface IntentOpts {
  melee?: boolean;
  crit?: boolean;
  ranks?: Rank[];
}

export function intent(
  id: string,
  name: string,
  mode: IntentMode,
  ops: Op[],
  opts: IntentOpts = {},
): Intent {
  return { id, name, mode, ops, ...opts };
}
