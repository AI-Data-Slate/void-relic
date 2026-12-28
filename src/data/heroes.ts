import type { AfflictionDef, HeroDef } from '../engine/types';

/** Formation: Bastion rank 1 (front), Ferrum rank 2, Nine rank 3 (hovers: immune to melee-only intents while a grounded hero stands; reachable by melee when last hero standing). */
export const HEROES: Record<string, HeroDef> = {
  bastion: { id: 'bastion', name: 'Bastion', kind: 'machine', maxHp: 72, rank: 1 },
  ferrum: { id: 'ferrum', name: 'Adept Ferrum Vox', kind: 'flesh', maxHp: 48, rank: 2 },
  nine: {
    id: 'nine',
    name: 'Os Capitis Nine',
    kind: 'machine',
    maxHp: 30,
    rank: 3,
    hovers: true,
  },
};

/** Dread afflictions: one random per hero when Dread reaches 100. Lasts for the rest of the fight. */
export const AFFLICTIONS: AfflictionDef[] = [
  { id: 'terror', name: 'Terror', costDelta: 1 },
  { id: 'paranoia', name: 'Paranoia', damageTakenPct: 25 },
  { id: 'hollow', name: 'Hollow', damageDealtPct: -25 },
  { id: 'reckless', name: 'Reckless', damageDealtPct: 25, damageTakenPct: 25 },
];
