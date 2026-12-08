import type { EncounterDef } from '../engine/encounter';
import type { EncounterTables, FloorBandDef } from './types';

/** MVP level "The Derelict": 15 floors, floor 15 is the vault boss. No elite before floor 4. */
export const FLOOR_BANDS: FloorBandDef[] = [
  { band: 'early', from: 1, to: 3 },
  { band: 'mid', from: 4, to: 8 },
  { band: 'late', from: 9, to: 14 },
];
export const BOSS_FLOOR = 15;

const enc = (
  id: string,
  name: string,
  slots: EncounterDef['slots'],
  ambush?: EncounterDef['ambush'],
): EncounterDef => ({ id, name, slots, ...(ambush ? { ambush } : {}) });

const LIST: EncounterDef[] = [
  // ---- early fights
  enc('swarmPack', 'Skitterling Pack', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 2 },
  ]),
  enc('spitterNest', 'Spitter in the Vents', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 2 },
    { enemy: 'spitter', rank: 3 },
  ]),
  enc('gunPost', 'Overgrown Gun Post', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'sentryTurret', rank: 2 },
    { enemy: 'skitterling', rank: 3 },
  ]),
  enc(
    'floorAmbush',
    'Something Under the Deck',
    [
      { enemy: 'skitterling', rank: 1 },
      { enemy: 'skitterling', rank: 2 },
    ],
    { turn: 2, enemy: 'burrower', rank: 2 },
  ),
  // ---- mid fights
  enc('acidDen', 'Acid Den', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'spitter', rank: 2 },
    { enemy: 'spitter', rank: 3 },
  ]),
  enc('pylonHall', 'Pylon Hall', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'arcPylon', rank: 2 },
    { enemy: 'wardenDrone', rank: 3 },
  ]),
  enc('ventCorridor', 'Vent Corridor', [
    { enemy: 'purgeVent', rank: 2 },
    { enemy: 'sentryTurret', rank: 3 },
  ]),
  enc(
    'hollowedBulkhead',
    'Hollowed Bulkhead',
    [
      { enemy: 'spitter', rank: 3 },
      { enemy: 'skitterling', rank: 1 },
      { enemy: 'skitterling', rank: 2 },
    ],
    { turn: 3, enemy: 'burrower', rank: 1 },
  ),
  // ---- late fights
  enc('gauntlet', 'Security Gauntlet', [
    { enemy: 'sentryTurret', rank: 1 },
    { enemy: 'purgeVent', rank: 2 },
    { enemy: 'wardenDrone', rank: 3 },
  ]),
  enc('broodFlood', 'Brood Flood', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 2 },
    { enemy: 'spitter', rank: 2 },
    { enemy: 'spitter', rank: 3 },
  ]),
  enc('powerCore', 'Power Core Choke', [
    { enemy: 'arcPylon', rank: 1 },
    { enemy: 'sentryTurret', rank: 2 },
    { enemy: 'wardenDrone', rank: 3 },
  ]),
  enc(
    'deepNest',
    'The Deep Nest',
    [
      { enemy: 'burrower', rank: 1 },
      { enemy: 'spitter', rank: 2 },
      { enemy: 'spitter', rank: 3 },
    ],
    { turn: 2, enemy: 'burrower', rank: 2 },
  ),
  // ---- elites
  enc('bruteAndKin', 'Carapace Brute', [
    { enemy: 'carapaceBrute', rank: 1 },
    { enemy: 'skitterling', rank: 2 },
  ]),
  enc('motherAndBrood', 'Brood Mother', [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'broodMother', rank: 2 },
  ]),
  enc('bruteGuarded', 'Brute and Warden', [
    { enemy: 'carapaceBrute', rank: 1 },
    { enemy: 'wardenDrone', rank: 3 },
  ]),
  enc('motherCourt', "The Mother's Court", [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'broodMother', rank: 2 },
    { enemy: 'skitterling', rank: 3 },
  ]),
  // ---- boss
  enc('vaultWarden', 'The Vault Warden', [{ enemy: 'vaultWarden', rank: 2 }]),
];

export const ENCOUNTERS: Record<string, EncounterDef> = Object.fromEntries(
  LIST.map((e) => [e.id, e]),
);

const w = (id: string, weight = 1) => ({ id, weight });

export const ENCOUNTER_TABLES: EncounterTables = {
  fight: {
    early: [w('swarmPack', 3), w('spitterNest', 3), w('gunPost', 2), w('floorAmbush', 2)],
    mid: [w('acidDen', 3), w('pylonHall', 2), w('ventCorridor', 2), w('hollowedBulkhead', 2)],
    late: [w('gauntlet', 2), w('broodFlood', 2), w('powerCore', 2), w('deepNest', 2)],
  },
  elite: {
    early: [],
    mid: [w('bruteAndKin'), w('motherAndBrood')],
    late: [w('bruteGuarded'), w('motherCourt')],
  },
  boss: 'vaultWarden',
};
