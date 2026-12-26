/** Daily Voyage: one seed per UTC day, and a local ledger of how each day went. */
export const DAILY_RECORD_KEY = 'void-relic.daily.v1';

const KEEP_DAYS = 30;

export interface DailyRecord {
  outcome: 'won' | 'lost';
  act: 1 | 2;
  floors: number;
  damageDealt: number;
  seed: string;
}

export function dailyDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function dailySeed(date = new Date()): string {
  return `daily-${dailyDateKey(date)}`;
}

/** A real calendar day written `YYYY-MM-DD`. */
export function isDateKey(key: unknown): key is string {
  if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return false;
  const date = new Date(`${key}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && dailyDateKey(date) === key;
}

/** A whole, non-negative number. */
export function isCount(n: unknown): n is number {
  return Number.isSafeInteger(n) && (n as number) >= 0;
}

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** A record only counts under the real day whose seed it was played with. */
function isEntry(key: string, value: unknown): value is DailyRecord {
  const r = value as Partial<DailyRecord> | null;
  return (
    isDateKey(key) &&
    typeof r === 'object' &&
    r !== null &&
    (r.outcome === 'won' || r.outcome === 'lost') &&
    (r.act === 1 || r.act === 2) &&
    isCount(r.floors) &&
    isCount(r.damageDealt) &&
    r.seed === `daily-${key}`
  );
}

/** Every well-formed entry; corrupt or unavailable storage reads as an empty ledger. */
export function loadDailyRecords(s: Storage | null = store()): Record<string, DailyRecord> {
  try {
    const parsed: unknown = JSON.parse(s?.getItem(DAILY_RECORD_KEY) ?? '{}');
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((e): e is [string, DailyRecord] => isEntry(e[0], e[1])),
    );
  } catch {
    return {};
  }
}

/** Store the day's result (the latest run wins) and keep only the newest 30 days. */
export function recordDailyRun(
  dateKey: string,
  rec: DailyRecord,
  s: Storage | null = store(),
): Record<string, DailyRecord> {
  const all = loadDailyRecords(s);
  if (isEntry(dateKey, rec)) all[dateKey] = rec;
  const kept = Object.fromEntries(
    Object.entries(all)
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, KEEP_DAYS),
  );
  try {
    s?.setItem(DAILY_RECORD_KEY, JSON.stringify(kept));
  } catch {
    // Storage full or blocked: the run still ends normally, the ledger just is not kept.
  }
  return kept;
}

export function todayDailyRecord(
  date = new Date(),
  s: Storage | null = store(),
): DailyRecord | null {
  return loadDailyRecords(s)[dailyDateKey(date)] ?? null;
}
