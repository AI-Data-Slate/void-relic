import { findEvent, type GameData } from '../data';
import { isCount, isDateKey } from './daily';
import { DEFAULT_MAX_ACT, type Journey, type NodeState } from './types';

export const SAVE_KEY = 'void-relic.save.v1';

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** The fields the ending views show or the daily ledger records. */
function recordable(j: Journey): boolean {
  const stats = j.run?.stats;
  return (
    typeof j.seed === 'string' &&
    Array.isArray(j.visited) &&
    j.visited.every((id) => typeof id === 'string') &&
    isCount(j.run?.fights) &&
    (!stats || (isCount(stats.damageDealt) && isCount(stats.damageTaken))) &&
    (j.mode === undefined ||
      j.mode === 'standard' ||
      (j.mode === 'daily' && isDateKey(j.dailyDate) && j.seed === `daily-${j.dailyDate}`))
  );
}

const isPositive = (n: unknown): boolean => isCount(n) && n > 0;
const RARITIES: unknown[] = ['common', 'uncommon', 'rare'];
const NODE_KINDS: unknown[] = [
  'fight',
  'elite',
  'boss',
  'event',
  'shop',
  'shrine',
  'reward',
  'interlude',
];

/** The open node screen must only name content that exists. */
function validNode(data: GameData, node: NodeState | null): boolean {
  if (node === null) return true;
  const { kind, encounter, eventId, interlude, bonusOfferSpecs: specs } = node;
  const fight = kind === 'fight' || kind === 'elite' || kind === 'boss';
  const relic = (id: string): boolean => data.relics.some((r) => r.id === id);
  return (
    NODE_KINDS.includes(kind) &&
    Array.isArray(node.picks) &&
    (encounter === undefined ? !fight : Object.hasOwn(data.encounters, encounter)) &&
    (eventId === undefined ? kind !== 'event' : findEvent(data, eventId) !== undefined) &&
    (interlude === undefined
      ? kind !== 'interlude'
      : Array.isArray(interlude.relicChoices) &&
        interlude.relicChoices.every(relic) &&
        isCount(interlude.healedPct) &&
        isCount(interlude.dreadReduced) &&
        (interlude.pickedRelic === undefined ||
          interlude.relicChoices.includes(interlude.pickedRelic))) &&
    (specs === undefined ||
      (Array.isArray(specs) &&
        specs.every((s) => RARITIES.includes(s?.rarity) && isPositive(s.offered))))
  );
}

function validActs(j: Journey): boolean {
  return (
    (j.act === 1 || j.act === 2) &&
    (j.maxAct === 1 || j.maxAct === 2) &&
    j.act <= j.maxAct &&
    isCount(j.totalFloorsCleared) &&
    (j.actFloorCount === undefined || isPositive(j.actFloorCount))
  );
}

/** Version 1 predates acts: it is always an Act I run. Changes `j` in memory only. */
function migrate(j: Journey): void {
  if ((j.version as number) !== 1) return;
  j.version = 2;
  j.act = 1;
  j.maxAct = DEFAULT_MAX_ACT;
  j.totalFloorsCleared = 0;
}

/** Write the whole journey (map, run, deck, relics, open node screen). Called after every step. */
export function saveJourney(j: Journey, s: Storage | null = store()): void {
  if (j.status !== 'active') return clearSave(s);
  try {
    s?.setItem(SAVE_KEY, JSON.stringify(j));
  } catch {
    // Storage full or blocked: the run carries on in memory.
  }
}

export function clearSave(s: Storage | null = store()): void {
  try {
    s?.removeItem(SAVE_KEY);
  } catch {
    // Storage blocked: there is nothing more to do.
  }
}

/** Load a saved journey; anything stale, corrupt or referring to unknown content is dropped. */
export function loadJourney(data: GameData, s: Storage | null = store()): Journey | null {
  try {
    const raw = s?.getItem(SAVE_KEY);
    if (!raw) return null;
    const j = JSON.parse(raw) as Journey;
    const known = (id: string): boolean => id in data.content.cards;
    migrate(j);
    const ok =
      j.version === 2 &&
      validActs(j) &&
      validNode(data, j.node) &&
      j.status === 'active' &&
      recordable(j) &&
      Array.isArray(j.map?.floors) &&
      j.run?.deck?.every((c) => known(c.cardId)) &&
      j.relics.every((r) => data.relics.some((x) => x.id === r));
    if (ok && !j.run.stats) {
      j.run.stats = { damageDealt: 0, damageTaken: 0 };
    }
    return ok ? j : null;
  } catch {
    return null;
  }
}
