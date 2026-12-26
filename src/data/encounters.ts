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
  // ---- Act II: The Reliquary Core
  enc('moteDrift', 'Mote Drift', [
    { enemy: 'censorMote', rank: 1 },
    { enemy: 'censorMote', rank: 2 },
    { enemy: 'conduitWraith', rank: 3 },
  ]),
  enc('houndProwl', 'Hounds in the Stacks', [
    { enemy: 'reliquaryHound', rank: 1 },
    { enemy: 'reliquaryHound', rank: 2 },
  ]),
  enc('wraithConduit', 'Live Conduit', [
    { enemy: 'reliquaryHound', rank: 1 },
    { enemy: 'conduitWraith', rank: 2 },
    { enemy: 'censorMote', rank: 3 },
  ]),
  enc('choirPatrol', 'Choir Patrol', [
    { enemy: 'reliquaryHound', rank: 1 },
    { enemy: 'censorMote', rank: 2 },
    { enemy: 'conduitWraith', rank: 3 },
  ]),
  enc('crackedGallery', 'Cracked Gallery', [
    { enemy: 'conduitWraith', rank: 1 },
    { enemy: 'conduitWraith', rank: 2 },
    { enemy: 'censorMote', rank: 3 },
  ]),
  enc(
    'stalkerAmbush',
    'Stalker in the Shelving',
    [
      { enemy: 'censorMote', rank: 1 },
      { enemy: 'conduitWraith', rank: 2 },
    ],
    { turn: 2, enemy: 'reliquaryHound', rank: 1 },
  ),
  enc('reliquaryGauntlet', 'Reliquary Gauntlet', [
    { enemy: 'reliquaryHound', rank: 1 },
    { enemy: 'reliquaryHound', rank: 2 },
    { enemy: 'conduitWraith', rank: 3 },
  ]),
  enc(
    'siphonHall',
    'Siphon Hall',
    [
      { enemy: 'reliquaryHound', rank: 1 },
      { enemy: 'conduitWraith', rank: 2 },
      { enemy: 'censorMote', rank: 3 },
    ],
    { turn: 2, enemy: 'censorMote', rank: 2 },
  ),
  enc(
    'moteSwarm',
    'Mote Swarm',
    [
      { enemy: 'censorMote', rank: 1 },
      { enemy: 'censorMote', rank: 2 },
      { enemy: 'conduitWraith', rank: 3 },
    ],
    { turn: 3, enemy: 'reliquaryHound', rank: 1 },
  ),
  enc('custodianWatch', "The Custodian's Watch", [
    { enemy: 'ossifiedKnight', rank: 1 },
    { enemy: 'censorMote', rank: 3 },
  ]),
  enc('weaverChoir', "The Weaver's Choir", [
    { enemy: 'reliquaryHound', rank: 1 },
    { enemy: 'psalmWeaver', rank: 2 },
    { enemy: 'censorMote', rank: 3 },
  ]),
  enc('archivistChoir', 'The Archivist Choir', [{ enemy: 'archivistChoir', rank: 2 }]),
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

/** Act II "The Reliquary Core": 10-12 floors, no elite before floor 3. */
export const ACT2_FLOOR_BANDS: FloorBandDef[] = [
  { band: 'early', from: 1, to: 2 },
  { band: 'mid', from: 3, to: 6 },
  { band: 'late', from: 7, to: 11 },
];

export const ACT2_ENCOUNTER_TABLES: EncounterTables = {
  fight: {
    early: [w('moteDrift', 3), w('houndProwl', 3), w('wraithConduit', 2)],
    mid: [w('choirPatrol', 3), w('crackedGallery', 3), w('stalkerAmbush', 2)],
    late: [w('reliquaryGauntlet', 3), w('siphonHall', 3), w('moteSwarm', 2)],
  },
  elite: {
    early: [],
    mid: [w('custodianWatch', 2), w('weaverChoir', 1)],
    late: [w('custodianWatch', 1), w('weaverChoir', 2)],
  },
  boss: 'archivistChoir',
};
