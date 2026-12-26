import type { GameData } from '../data';
import { isCount, isDateKey } from './daily';
import { pruneStuckPicks } from './effects';
import { validJourney } from './save-check';
import { DEFAULT_MAX_ACT, FIXTURES, type Journey } from './types';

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
    (j.fixture === undefined || FIXTURES.includes(j.fixture)) &&
    (!stats || (isCount(stats.damageDealt) && isCount(stats.damageTaken))) &&
    (j.mode === undefined ||
      j.mode === 'standard' ||
      (j.mode === 'daily' && isDateKey(j.dailyDate) && j.seed === `daily-${j.dailyDate}`))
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

/**
 * Fixture saves written before the marker existed. Only a fixture adds 250 max HP to every hero, so
 * the save identifies itself, and its map and last act say which fixture it was.
 */
function markLegacyFixture(j: Journey, version: number): void {
  if (j.fixture || j.mode === 'daily' || !j.run.heroes.every((h) => (h.maxHp ?? 0) > 250)) return;
  // Version 1 had only `short`, which stays a single act.
  if (version === 1) j.maxAct = 1;
  j.fixture = j.maxAct === 1 ? 'short' : j.map.floors.length === 3 ? 'act2' : 'short-act2';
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
    const version = j.version as number;
    migrate(j);
    const ok = j.version === 2 && j.status === 'active' && recordable(j) && validJourney(data, j);
    if (ok) markLegacyFixture(j, version);
    if (ok && !j.run.stats) {
      j.run.stats = { damageDealt: 0, damageTaken: 0 };
    }
    if (ok) pruneStuckPicks(data, j);
    return ok ? j : null;
  } catch {
    return null;
  }
}
