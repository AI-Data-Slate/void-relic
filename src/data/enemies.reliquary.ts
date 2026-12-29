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

const dread = (amount: number) => ({ op: 'dread', amount }) as const;

/** The Reliquary Core: the machines and remains that guard the sealed archive. Original designs. */
export const RELIQUARY_ENEMIES: EnemyDef[] = [
  {
    id: 'censorMote',
    name: 'Censor Mote',
    kind: 'machine',
    maxHp: 24,
    hovers: true,
    tier: 'normal',
    pattern: [
      intent('mote-redact', 'Redact', 'random', [hit(4), inflict('weak', 1)]),
      intent('mote-ward', 'Sealing Ward', 'ally', [{ op: 'block', target: 'chosen', amount: 8 }]),
      intent('mote-hush', 'Hush', 'random', [hit(3), dread(5)]),
    ],
  },
  {
    id: 'reliquaryHound',
    name: 'Reliquary Hound',
    kind: 'flesh',
    maxHp: 34,
    tier: 'normal',
    pattern: [
      intent('hound-bite', 'Snapping Bite', 'front', [hit(7), inflict('bleed', 2)], {
        melee: true,
      }),
      intent('hound-howl', 'Vault Howl', 'self', [buffSelf('strength', 2)]),
      intent('hound-pounce', 'Pounce', 'front', [hit(9)], { melee: true }),
    ],
  },
  {
    id: 'conduitWraith',
    name: 'Conduit Wraith',
    kind: 'machine',
    maxHp: 30,
    hovers: true,
    tier: 'normal',
    pattern: [
      intent('wraith-leak', 'Coolant Leak', 'rank', [hit(5), inflict('corrode', 2)], {
        ranks: [2, 3],
      }),
      intent('wraith-mark', 'Trace Signal', 'rank', [hit(3), inflict('vulnerable', 1)], {
        ranks: [2, 3],
      }),
      intent('wraith-recharge', 'Recharge', 'self', [shieldSelf(7)]),
    ],
  },
  {
    id: 'ossifiedKnight',
    name: 'Ossified Custodian',
    kind: 'machine',
    maxHp: 105,
    tier: 'elite',
    eliteRule: {
      id: 'crematory-rebuke',
      name: 'Crematory Rebuke',
      summary: 'On your 4th card each turn it gains Block before that card resolves.',
      kind: 'onNthCardPlay',
      threshold: 4,
      blockGain: 5,
    },
    pattern: [
      intent('custodian-bulwark', 'Bone Bulwark', 'self', [shieldSelf(14)]),
      intent('custodian-cleave', 'Reliquary Cleave', 'rank', [hit(13)], {
        ranks: [1, 2],
        melee: true,
        crit: true,
      }),
      intent('custodian-oath', 'Old Oath', 'self', [buffSelf('strength', 2), shieldSelf(6)]),
      intent('custodian-toll', 'Funeral Toll', 'all', [hitAll(4), dread(8)]),
    ],
  },
  {
    id: 'psalmWeaver',
    name: 'Psalm Weaver',
    kind: 'flesh',
    maxHp: 70,
    tier: 'elite',
    eliteRule: {
      id: 'dread-resonance',
      name: 'Dread Resonance',
      summary: 'At Dread 50+, starts with Block and attacks for +2 damage.',
      kind: 'dreadThreshold',
      startTurnBlock: 5,
      threshold: 50,
      dreadAt: 50,
      damageBonus: 2,
    },
    pattern: [
      intent('weaver-thread', 'Red Thread', 'random', [hit(7), inflict('bleed', 2)]),
      intent('weaver-summon', 'Stitch a Mote', 'self', [summon('censorMote', 1)]),
      intent('weaver-litany', 'Dread Litany', 'all', [hitAll(3), dread(8)]),
      intent('weaver-unpick', 'Unpicking', 'lowestHp', [hit(8), inflict('weak', 1)]),
    ],
  },
  {
    id: 'archivistChoir',
    name: 'The Archivist Choir',
    kind: 'machine',
    maxHp: 70,
    tier: 'boss',
    // Phase 2: the containment frame fails and what it held starts to sing.
    nextPhase: {
      enemy: 'unsealedChorus',
      spawn: [
        { enemy: 'censorMote', rank: 1 },
        { enemy: 'censorMote', rank: 3 },
      ],
      dread: 14,
    },
    pattern: [
      intent('choir-catalogue', 'Catalogue', 'self', [shieldSelf(12)]),
      intent('choir-index', 'Index Volley', 'random', [hit(6, 2)]),
      intent('choir-censure', 'Censure', 'all', [hitAll(5), dread(6)]),
      intent('choir-strike', 'Final Entry', 'lowestHp', [hit(15)], { crit: true }),
    ],
  },
  {
    id: 'unsealedChorus',
    name: 'The Unsealed Chorus',
    kind: 'flesh',
    maxHp: 62,
    tier: 'boss',
    pattern: [
      intent('chorus-scourge', 'Tendril Scourge', 'front', [hit(14)], { melee: true }),
      intent(
        'chorus-shriek',
        'Unsealed Shriek',
        'all',
        [hitAll(4), inflictAll('bleed', 1), dread(8)],
        { crit: true },
      ),
      intent('chorus-split', 'Split Voices', 'self', [
        summon('censorMote', 1),
        summon('censorMote', 3),
      ]),
      intent('chorus-canon', 'Broken Canon', 'random', [hit(4, 3), inflict('vulnerable', 1)]),
    ],
  },
];
