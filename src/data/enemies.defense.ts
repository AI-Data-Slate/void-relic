import type { EnemyDef } from '../engine/types';
import {
  buffSelf,
  hit,
  hitAll,
  inflict,
  inflictAll,
  intent,
  shieldSelf,
  summon,
} from './enemy-kit';

/** Ship Defense Systems: old, still-loyal machinery. */
export const DEFENSE_ENEMIES: EnemyDef[] = [
  {
    id: 'sentryTurret',
    name: 'Sentry Turret',
    kind: 'machine',
    maxHp: 24,
    tier: 'normal',
    pattern: [
      intent('turret-charge', 'Charging', 'self', [shieldSelf(6)]),
      intent('turret-fire', 'Fire', 'rank', [hit(15)], { ranks: [1, 2], crit: true }),
    ],
  },
  {
    id: 'arcPylon',
    name: 'Arc Pylon',
    kind: 'machine',
    maxHp: 30,
    tier: 'normal',
    pattern: [
      intent('pylon-arc', 'Arc Surge', 'all', [hitAll(5)]),
      intent('pylon-arc2', 'Arc Surge', 'all', [hitAll(5)]),
      // Overloaded: skips its next action, a window for a burst.
      // (2 stacks: the status ticks down at the end of the same enemy turn, then costs one action.)
      intent('pylon-overload', 'Overload', 'self', [buffSelf('overheat', 2)]),
    ],
  },
  {
    id: 'purgeVent',
    name: 'Purge Vent',
    kind: 'machine',
    maxHp: 26,
    tier: 'normal',
    pattern: [
      intent('vent-front', 'Purge: Front Rank', 'rank', [hit(9), inflict('bleed', 2)], {
        ranks: [1],
      }),
      intent('vent-mid', 'Purge: Middle Rank', 'rank', [hit(9), inflict('bleed', 2)], {
        ranks: [2],
      }),
      intent('vent-back', 'Purge: Rear Rank', 'rank', [hit(9), inflict('bleed', 2)], {
        ranks: [3],
      }),
    ],
  },
  {
    id: 'wardenDrone',
    name: 'Warden Drone',
    kind: 'machine',
    maxHp: 18,
    hovers: true,
    tier: 'normal',
    pattern: [
      intent('drone-shield', 'Shield Ally', 'ally', [{ op: 'block', target: 'chosen', amount: 9 }]),
      intent('drone-zap', 'Zap', 'random', [hit(4)]),
    ],
  },
  {
    id: 'vaultWarden',
    name: 'The Vault Warden',
    kind: 'machine',
    maxHp: 80,
    tier: 'boss',
    // Phase 2: the nest bursts out when the machine shell falls.
    nextPhase: {
      enemy: 'vaultNest',
      spawn: [
        { enemy: 'skitterling', rank: 1 },
        { enemy: 'skitterling', rank: 2 },
      ],
      dread: 12,
    },
    pattern: [
      intent('warden-scan', 'Brace: Armour Protocols', 'self', [shieldSelf(10)]),
      intent('warden-rail', 'Rail Volley', 'random', [hit(6, 2)]),
      intent('warden-sweep', 'Sweep Fire', 'all', [hitAll(4)]),
      intent('warden-beam', 'Execution Beam', 'lowestHp', [hit(15)], { crit: true }),
    ],
  },
  {
    id: 'vaultNest',
    name: 'The Nest Unbound',
    kind: 'flesh',
    maxHp: 70,
    tier: 'boss',
    pattern: [
      intent('nest-lash', 'Rending Lash', 'front', [hit(10), inflict('bleed', 1)], { melee: true }),
      intent('nest-spray', 'Brood Spray', 'random', [hit(7), inflict('corrode', 1)]),
      intent('nest-spawn', 'Burst Open', 'self', [
        summon('skitterling', 1),
        summon('skitterling', 2),
      ]),
      intent('nest-roar', 'Shriek', 'all', [hitAll(4), inflictAll('bleed', 1)], { crit: true }),
    ],
  },
];
