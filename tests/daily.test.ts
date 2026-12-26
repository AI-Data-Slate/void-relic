import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import {
  DAILY_RECORD_KEY,
  dailyDateKey,
  dailySeed,
  loadDailyRecords,
  recordDailyRun,
  todayDailyRecord,
  type DailyRecord,
} from '../src/game/daily';
import { clearedFloors, newJourney } from '../src/game/journey';
import type { Journey } from '../src/game/types';
import { SAVE_KEY, clearSave, loadJourney, saveJourney } from '../src/game/save';

function memStore(initial: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(initial));
  return {
    get length() {
      return m.size;
    },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, v),
  };
}

const rec = (over: Partial<DailyRecord> = {}): DailyRecord => ({
  outcome: 'won',
  act: 1,
  floors: 2,
  damageDealt: 40,
  seed: 'daily-2026-03-04',
  ...over,
});

describe('daily seed', () => {
  it('turns over exactly at UTC midnight, whatever the local offset', () => {
    expect(dailyDateKey(new Date('2026-03-04T23:59:59.999Z'))).toBe('2026-03-04');
    expect(dailyDateKey(new Date('2026-03-05T00:00:00.000Z'))).toBe('2026-03-05');
    expect(dailyDateKey(new Date('2026-03-04T20:00:00-06:00'))).toBe('2026-03-05');
    expect(dailySeed(new Date('2026-03-04T12:00:00Z'))).toBe('daily-2026-03-04');
  });

  it('builds the same map and run for the same day', () => {
    const day = new Date('2026-03-04T01:00:00Z');
    const later = new Date('2026-03-04T22:00:00Z');
    expect(newJourney(data, dailySeed(day))).toEqual(newJourney(data, dailySeed(later)));
  });
});

describe('daily ledger', () => {
  it('records and reads back today', () => {
    const s = memStore();
    const day = new Date('2026-03-04T12:00:00Z');
    expect(todayDailyRecord(day, s)).toBeNull();
    recordDailyRun('2026-03-04', rec(), s);
    expect(todayDailyRecord(day, s)).toEqual(rec());
    recordDailyRun('2026-03-04', rec({ outcome: 'lost' }), s);
    expect(todayDailyRecord(day, s)?.outcome).toBe('lost');
  });

  it('keeps the newest 30 days regardless of write order', () => {
    const s = memStore();
    const keys = Array.from({ length: 35 }, (_, i) =>
      dailyDateKey(new Date(Date.UTC(2026, 0, i + 1))),
    );
    for (const k of [...keys].reverse()) recordDailyRun(k, rec({ seed: `daily-${k}` }), s);
    expect(Object.keys(loadDailyRecords(s)).sort()).toEqual(keys.slice(5));
  });

  it('degrades to an empty ledger on corrupt, missing or throwing storage', () => {
    for (const raw of ['not json', 'null', '[1]', '7', '"x"']) {
      expect(loadDailyRecords(memStore({ [DAILY_RECORD_KEY]: raw }))).toEqual({});
    }
    expect(loadDailyRecords(null)).toEqual({});
    // No `window` under vitest: the default store is unavailable.
    expect(loadDailyRecords()).toEqual({});
    const broken = memStore();
    broken.getItem = () => {
      throw new Error('blocked');
    };
    broken.setItem = () => {
      throw new Error('quota');
    };
    expect(loadDailyRecords(broken)).toEqual({});
    expect(recordDailyRun('2026-03-04', rec(), broken)).toEqual({ '2026-03-04': rec() });
  });

  it('drops malformed entries and keeps good ones', () => {
    const raw = JSON.stringify({
      '2026-03-04': rec(),
      '2026-03-03': { outcome: 'maybe' },
      x: rec(),
    });
    expect(loadDailyRecords(memStore({ [DAILY_RECORD_KEY]: raw }))).toEqual({
      '2026-03-04': rec(),
    });
  });
});

describe('ledger validation', () => {
  const bad: [string, unknown][] = [
    ['2026-02-30', rec({ seed: 'daily-2026-02-30' })],
    ['2026-13-01', rec({ seed: 'daily-2026-13-01' })],
    ['2026-03-05', rec({ seed: 'daily-2026-03-05', floors: -1 })],
    ['2026-03-06', rec({ seed: 'daily-2026-03-06', floors: 1.5 })],
    ['2026-03-07', rec({ seed: 'daily-2026-03-07', damageDealt: -3 })],
    ['2026-03-08', rec({ seed: 'something-else' })],
  ];

  it('drops impossible dates, bad counts and unrelated seeds on read and write', () => {
    const raw = JSON.stringify(Object.fromEntries([['2026-03-04', rec()], ...bad]));
    expect(Object.keys(loadDailyRecords(memStore({ [DAILY_RECORD_KEY]: raw })))).toEqual([
      '2026-03-04',
    ]);
    for (const [key, value] of bad) {
      const s = memStore();
      recordDailyRun('2026-03-04', rec(), s);
      recordDailyRun(key, value as DailyRecord, s);
      expect(Object.keys(loadDailyRecords(s)), key).toEqual(['2026-03-04']);
    }
  });

  it('does not let impossible keys crowd out real history', () => {
    const junk = Array.from({ length: 30 }, (_, i) => {
      const key = `9999-99-${String(i + 1).padStart(2, '0')}`;
      return [key, rec({ seed: `daily-${key}` })];
    });
    const s = memStore({ [DAILY_RECORD_KEY]: JSON.stringify(Object.fromEntries(junk)) });
    expect(Object.keys(recordDailyRun('2026-03-04', rec(), s))).toEqual(['2026-03-04']);
  });
});

describe('save validation', () => {
  const daily = () =>
    newJourney(data, 'daily-2026-03-04', undefined, { mode: 'daily', dailyDate: '2026-03-04' });
  const load = (patch: (j: Journey) => unknown) => {
    const j = daily();
    patch(j);
    return loadJourney(data, memStore({ [SAVE_KEY]: JSON.stringify(j) }));
  };
  const markup = '<img src=x onerror=alert(1)>';

  it('rejects saves whose displayed or recorded fields are malformed', () => {
    expect(load(() => {})).not.toBeNull();
    const patches: ((j: Journey) => unknown)[] = [
      (j) => Object.assign(j, { seed: 7 }),
      (j) => Object.assign(j, { visited: [1] }),
      (j) => Object.assign(j.run, { fights: markup }),
      (j) => Object.assign(j.run.stats, { damageDealt: markup }),
      (j) => Object.assign(j.run.stats, { damageTaken: -1 }),
      (j) => Object.assign(j, { totalFloorsCleared: markup }),
      (j) => Object.assign(j, { mode: 'weekly' }),
      (j) => Object.assign(j, { dailyDate: 20260304 }),
      (j) => Object.assign(j, { dailyDate: '2026-02-30' }),
      (j) => Object.assign(j, { seed: 'not-the-daily-seed' }),
      (j) => Reflect.deleteProperty(j, 'dailyDate'),
    ];
    for (const patch of patches) expect(load(patch), String(patch)).toBeNull();
  });

  it('keeps the run going when storage throws on read, write or remove', () => {
    const broken = memStore();
    broken.getItem =
      broken.setItem =
      broken.removeItem =
        () => {
          throw new Error('denied');
        };
    const j = daily();
    expect(loadJourney(data, broken)).toBeNull();
    expect(() => saveJourney(j, broken)).not.toThrow();
    j.status = 'lost';
    expect(() => saveJourney(j, broken)).not.toThrow();
    expect(() => clearSave(broken)).not.toThrow();
  });
});

describe('journey daily fields', () => {
  it('counts distinct floors plus floors banked from earlier acts', () => {
    const j = newJourney(data, 'floors');
    expect(clearedFloors(j)).toBe(0);
    j.visited = ['1-0', '2-1', '2-2'];
    expect(clearedFloors(j)).toBe(2);
    j.totalFloorsCleared = 12;
    expect(clearedFloors(j)).toBe(14);
  });

  it('keeps mode and date through save and load', () => {
    const s = memStore();
    const j = newJourney(data, 'daily-2026-03-04', undefined, {
      mode: 'daily',
      dailyDate: '2026-03-04',
    });
    saveJourney(j, s);
    expect(loadJourney(data, s)).toMatchObject({ mode: 'daily', dailyDate: '2026-03-04' });
    expect(newJourney(data, 'plain').mode).toBeUndefined();
  });
});
