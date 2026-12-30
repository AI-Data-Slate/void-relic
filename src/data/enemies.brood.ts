import type { EnemyDef } from '../engine/types';
import { buffSelf, hit, inflict, intent, shieldSelf, summon } from './enemy-kit';

/** The Brood: an organic swarm. Original designs. */
export const BROOD_ENEMIES: EnemyDef[] = [
  {
    id: 'skitterling',
    name: 'Skitterling',
    kind: 'flesh',
    maxHp: 9,
    tier: 'normal',
    pattern: [
      intent('skitterling-bite', 'Bite', 'front', [hit(4)], { melee: true }),
      intent('skitterling-scrabble', 'Scrabble', 'random', [hit(3), inflict('bleed', 1)], {
        melee: true,
      }),
    ],
  },
  {
    id: 'spitter',
    name: 'Spitter',
    kind: 'flesh',
    maxHp: 12,
    tier: 'normal',
    pattern: [
      intent('spitter-acid', 'Acid Spit', 'random', [hit(4), inflict('corrode', 2)]),
      intent('spitter-gob', 'Weak-Point Gob', 'lowestHp', [hit(6)]),
      intent('spitter-gather', 'Gather', 'self', [shieldSelf(5)]),
    ],
  },
  {
    id: 'burrower',
    name: 'Burrower',
    kind: 'flesh',
    maxHp: 18,
    tier: 'normal',
    pattern: [
      intent('burrower-erupt', 'Erupt', 'rank', [hit(7), inflict('bleed', 2)], {
        ranks: [2, 3],
        crit: true,
      }),
      intent('burrower-dig', 'Dig In', 'self', [shieldSelf(8)]),
      intent('burrower-maul', 'Maul', 'front', [hit(10)], { melee: true }),
    ],
  },
  {
    id: 'carapaceBrute',
    name: 'Carapace Brute',
    kind: 'flesh',
    maxHp: 84,
    tier: 'elite',
    eliteRule: {
      id: 'reactive-plating',
      name: 'Reactive Plating',
      summary: '+6 Block per turn. First melee hit vs Block: −3 damage, then +2 Block.',
      kind: 'meleePlating',
      startTurnBlock: 6,
      damageDelta: -3,
      blockGain: 2,
    },
    pattern: [
      intent('brute-slam', 'Slam', 'front', [hit(10)], { melee: true }),
      intent('brute-harden', 'Harden', 'self', [shieldSelf(14)]),
      intent('brute-gore', 'Gore', 'front', [hit(14), inflict('vulnerable', 1)], {
        melee: true,
        crit: true,
      }),
      intent('brute-enrage', 'Enrage', 'self', [buffSelf('strength', 3)]),
    ],
  },
  {
    id: 'broodMother',
    name: 'Brood Mother',
    kind: 'flesh',
    maxHp: 56,
    tier: 'elite',
    eliteRule: {
      id: 'brood-frenzy',
      name: 'Brood Frenzy',
      summary: 'Each ally lost costs her 4 HP. With 2+ allies: +2 Strength per turn.',
      kind: 'broodFrenzy',
      chipOnAllyDeath: 4,
      frenzyMinAllies: 2,
      strengthGain: 2,
    },
    pattern: [
      intent('mother-lash', 'Barbed Lash', 'random', [hit(7), inflict('bleed', 2)]),
      intent('mother-birth', 'Birth Brood', 'self', [summon('skitterling', 1)]),
      intent('mother-spit', 'Choking Spray', 'lowestHp', [hit(8), inflict('corrode', 2)]),
      intent('mother-birth2', 'Birth Brood', 'self', [summon('skitterling', 2)]),
    ],
  },
];
