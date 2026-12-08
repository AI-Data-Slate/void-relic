import type { CardDef } from '../engine/types';
import type { CardPatch } from './types';

const dmg = (n: number, hits?: number) => ({
  op: 'damage' as const,
  target: 'chosen' as const,
  amount: n,
  ...(hits ? { hits } : {}),
});

/**
 * One patch per base card. A patch replaces the listed fields of the base def;
 * the upgraded card is `<id>+` and appears under `upgrades[base] = '<id>+'`.
 */
export const UPGRADE_PATCHES: Record<string, CardPatch> = {
  // Ferrum
  voltShot: { ops: [dmg(9)] },
  riteOfMending: { ops: [{ op: 'repair', target: 'chosen', amount: 10 }] },
  litanyOfIgnition: {
    ops: [{ op: 'applyStatus', target: 'chosen', status: 'strength', stacks: 3 }],
  },
  ward: { ops: [{ op: 'block', target: 'chosen', amount: 8 }] },
  volley: {
    ops: [
      { op: 'damage', target: 'randomFoe', amount: 5 },
      { op: 'damage', target: 'randomFoe', amount: 5 },
      { op: 'damage', target: 'randomFoe', amount: 5 },
    ],
  },
  overchargeRounds: {
    exhaust: false,
    ops: [{ op: 'applyStatus', target: 'self', status: 'strength', stacks: 4 }],
  },
  coolantFlush: {
    ops: [
      { op: 'clearHeat', target: 'chosen' },
      { op: 'repair', target: 'chosen', amount: 6 },
    ],
  },
  emergencyWeld: { cost: 1, ops: [{ op: 'repair', target: 'chosen', amount: 14 }] },
  machineSermon: {
    cost: 0,
    power: { trigger: 'onRecoil', ops: [{ op: 'block', target: 'self', amount: 3 }] },
  },
  plasmaDischarge: { ops: [dmg(24), { op: 'recoil', amount: 3 }] },
  // Bastion
  pistonStrike: { ops: [dmg(11)] },
  plateUp: {
    ops: [
      { op: 'block', target: 'self', amount: 10 },
      { op: 'applyStatus', target: 'self', status: 'guard', stacks: 1 },
    ],
  },
  siegeFist: {
    ops: [dmg(26), { op: 'recoil', amount: 5 }, { op: 'heat', target: 'self', amount: 1 }],
  },
  shoulderCannon: {
    ops: [
      { op: 'damage', target: 'chosenRank', amount: 16 },
      { op: 'heat', target: 'self', amount: 2 },
    ],
  },
  thermalVent: {
    ops: [
      { op: 'damage', target: 'allFoes', amount: { perHeat: 6 } },
      { op: 'clearHeat', target: 'self' },
    ],
  },
  haymakerProtocol: {
    ops: [dmg(44), { op: 'recoil', amount: 8 }, { op: 'heat', target: 'self', amount: 2 }],
  },
  bulwarkStance: {
    power: { trigger: 'turnStart', ops: [{ op: 'block', target: 'self', amount: 6 }] },
  },
  tauntBeacon: {
    ops: [
      { op: 'applyStatus', target: 'self', status: 'taunt', stacks: 1 },
      { op: 'block', target: 'self', amount: 10 },
    ],
  },
  selfDestructOverride: {
    ops: [
      { op: 'damage', target: 'allFoes', amount: { perX: 13 } },
      { op: 'recoil', amount: { perX: 8 } },
    ],
  },
  // Nine
  hypeBurst: { ops: [{ op: 'applyStatus', target: 'chosen', status: 'strength', stacks: 4 }] },
  injector: { ops: [{ op: 'heal', target: 'chosen', amount: 9 }] },
  markTarget: {
    exhaust: false,
    ops: [{ op: 'applyStatus', target: 'chosen', status: 'vulnerable', stacks: 3 }],
  },
  needleRay: { ops: [dmg(6), { op: 'draw', n: 1 }] },
  rallySquawk: { ops: [{ op: 'applyStatus', target: 'allAllies', status: 'strength', stacks: 2 }] },
  stimShot: { cost: 0, ops: [{ op: 'gainEnergy', n: 2 }] },
  medikit: {
    ops: [
      { op: 'heal', target: 'chosen', amount: 14 },
      { op: 'removeStatus', target: 'chosen', status: 'bleed' },
      { op: 'removeStatus', target: 'chosen', status: 'corrode' },
    ],
  },
  sensorSweep: { ops: [{ op: 'draw', n: 3 }] },
  calmingHum: { ops: [{ op: 'dread', amount: -25 }] },
  overwatch: {
    power: { trigger: 'turnStart', ops: [{ op: 'damage', target: 'randomFoe', amount: 5 }] },
  },
  cauterise: {
    ops: [
      { op: 'removeStatus', target: 'chosen', status: 'bleed' },
      { op: 'block', target: 'chosen', amount: 7 },
    ],
  },
  naniteCloud: {
    power: {
      trigger: 'turnStart',
      ops: [
        { op: 'heal', target: 'allAllies', amount: 5 },
        { op: 'repair', target: 'allAllies', amount: 5 },
      ],
    },
  },
};

export function upgradeCard(base: CardDef, patch: CardPatch): CardDef {
  return {
    ...base,
    ...patch,
    id: `${base.id}+`,
    name: `${base.name}+`,
    upgradeOf: base.id,
    count: 0,
  };
}
