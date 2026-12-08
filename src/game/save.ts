import type { GameData } from '../data';
import type { Journey } from './types';

export const SAVE_KEY = 'void-relic.save.v1';

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Write the whole journey (map, run, deck, relics, open node screen). Called after every step. */
export function saveJourney(j: Journey, s: Storage | null = store()): void {
  if (!s) return;
  if (j.status !== 'active') s.removeItem(SAVE_KEY);
  else s.setItem(SAVE_KEY, JSON.stringify(j));
}

export function clearSave(s: Storage | null = store()): void {
  s?.removeItem(SAVE_KEY);
}

/** Load a saved journey; anything stale, corrupt or referring to unknown content is dropped. */
export function loadJourney(data: GameData, s: Storage | null = store()): Journey | null {
  const raw = s?.getItem(SAVE_KEY);
  if (!raw) return null;
  try {
    const j = JSON.parse(raw) as Journey;
    const known = (id: string): boolean => id in data.content.cards;
    const ok =
      j.version === 1 &&
      j.status === 'active' &&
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
