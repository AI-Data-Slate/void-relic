import type { GameData } from '../data/types';
import { DRAFT_PICKS, DRAFT_UPGRADES, runFight, type Entry, type FightResult } from './fight';

export const FIGHTS_PER_BAND = 200;

/** Party state when the boss fight starts: a shrine came first, but the run took its toll. */
export const BOSS_ENTRY: Entry = { hpFrac: 0.85, dread: 20, deck: 'drafted' };

/** Party state entering Act II: a full Act I draft, two relics, the interlude behind it. */
export const ACT2_ENTRY: Entry = {
  hpFrac: 0.9,
  dread: 15,
  deck: 'drafted',
  picks: 12,
  upgrades: 4,
  relics: 2,
};

export interface Target {
  turns: [number, number];
  wipe?: [number, number];
}

export interface BandSpec {
  id: string;
  label: string;
  /** Encounter ids, repeated by table weight (round-robin keeps the mix exact). */
  encounters: string[];
  target?: Target;
  entry?: Entry;
}

export interface Stats {
  fights: number;
  winRate: number;
  wipeRate: number;
  turnsMean: number;
  /** Mean length of every fight, wins and wipes alike. */
  turnsAllMean: number;
  turnsMedian: number;
  turnsP90: number;
  damageMean: number;
  damagePctOfParty: number;
  recoilMean: number;
  healedMean: number;
  downedMean: number;
}

export interface BandResult {
  spec: BandSpec;
  overall: Stats;
  perEncounter: Array<{ id: string; stats: Stats }>;
}

function expand(list: Array<{ id: string; weight: number }>): string[] {
  return list.flatMap((w) => Array<string>(w.weight).fill(w.id));
}

export function bandSpecs(data: GameData): BandSpec[] {
  const { tables } = data;
  const elite = [...tables.elite.mid, ...tables.elite.late];
  return [
    {
      id: 'early',
      label: 'Fight, early (floors 1-3)',
      encounters: expand(tables.fight.early),
      target: { turns: [3, 5] },
    },
    {
      id: 'mid',
      label: 'Fight, mid (floors 4-8)',
      encounters: expand(tables.fight.mid),
      target: { turns: [3, 5] },
    },
    {
      id: 'late',
      label: 'Fight, late (floors 9-14)',
      encounters: expand(tables.fight.late),
      target: { turns: [3, 5] },
    },
    {
      id: 'elite',
      label: 'Elite (mid + late)',
      encounters: expand(elite),
      target: { turns: [6, 8] },
    },
    {
      id: 'boss',
      label: 'Boss: The Vault Warden',
      encounters: [tables.boss],
      target: { turns: [10, 14], wipe: [0.25, 0.4] },
      entry: BOSS_ENTRY,
    },
    ...act2Specs(data),
  ];
}

function act2Specs(data: GameData): BandSpec[] {
  const { tables } = data.act2;
  const fight = (id: 'early' | 'mid' | 'late', floors: string): BandSpec => ({
    id: `act2-${id}`,
    label: `Act II fight, ${id} (floors ${floors})`,
    encounters: expand(tables.fight[id]),
    target: { turns: [4, 7], wipe: [0, 0.1] },
    entry: ACT2_ENTRY,
  });
  return [
    fight('early', '1-2'),
    fight('mid', '3-6'),
    fight('late', '7-11'),
    {
      id: 'act2-elite',
      label: 'Act II elite (mid + late)',
      encounters: expand([...tables.elite.mid, ...tables.elite.late]),
      target: { turns: [5, 8], wipe: [0, 0.2] },
      entry: ACT2_ENTRY,
    },
    {
      id: 'act2-boss',
      label: 'Boss: The Archivist Choir',
      encounters: [tables.boss],
      target: { turns: [8, 14], wipe: [0.25, 0.5] },
      entry: ACT2_ENTRY,
    },
  ];
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

export function summarise(results: FightResult[], partyMaxHp: number): Stats {
  const n = results.length;
  const wins = results.filter((r) => r.won);
  const turns = wins.map((r) => r.turns).sort((a, b) => a - b);
  const mean = (f: (r: FightResult) => number) =>
    n ? results.reduce((s, r) => s + f(r), 0) / n : 0;
  return {
    fights: n,
    winRate: wins.length / n,
    wipeRate: 1 - wins.length / n,
    turnsMean: turns.length ? turns.reduce((a, b) => a + b, 0) / turns.length : 0,
    turnsAllMean: mean((r) => r.turns),
    turnsMedian: quantile(turns, 0.5),
    turnsP90: quantile(turns, 0.9),
    damageMean: mean((r) => r.damageTaken),
    damagePctOfParty: mean((r) => r.damageTaken) / partyMaxHp,
    recoilMean: mean((r) => r.recoil),
    healedMean: mean((r) => r.healed),
    downedMean: mean((r) => r.downed),
  };
}

export function runBand(
  data: GameData,
  spec: BandSpec,
  fights = FIGHTS_PER_BAND,
  entry?: Entry,
): BandResult {
  const partyMax = Object.values(data.content.heroes).reduce((s, h) => s + h.maxHp, 0);
  const all: FightResult[] = [];
  const by = new Map<string, FightResult[]>();
  for (let i = 0; i < fights; i++) {
    const id = spec.encounters[i % spec.encounters.length];
    const res = runFight(
      data,
      data.encounters[id],
      `sim:${spec.id}:${id}:${i}`,
      entry ?? spec.entry,
    );
    all.push(res);
    by.set(id, [...(by.get(id) ?? []), res]);
  }
  return {
    spec,
    overall: summarise(all, partyMax),
    perEncounter: [...by.entries()].map(([id, rs]) => ({ id, stats: summarise(rs, partyMax) })),
  };
}

export function runAll(data: GameData, fights = FIGHTS_PER_BAND): BandResult[] {
  return bandSpecs(data).map((s) => runBand(data, s, fights));
}

// ---- rendering ---------------------------------------------------------------

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const f1 = (x: number) => x.toFixed(1);

export function verdict(r: BandResult): string {
  const t = r.spec.target;
  if (!t) return '-';
  const bad: string[] = [];
  if (r.overall.turnsMedian < t.turns[0] || r.overall.turnsMedian > t.turns[1]) bad.push('turns');
  if (t.wipe && (r.overall.wipeRate < t.wipe[0] || r.overall.wipeRate > t.wipe[1]))
    bad.push('wipe');
  return bad.length ? `MISS (${bad.join(', ')})` : 'in target';
}

function row(label: string, s: Stats, extra: string): string {
  return (
    `| ${label} | ${s.fights} | ${f1(s.turnsMean)} | ${s.turnsMedian} | ${s.turnsP90} | ${f1(s.turnsAllMean)} | ` +
    `${f1(s.damageMean)} (${pct(s.damagePctOfParty)}) | ${f1(s.recoilMean)} | ${f1(s.healedMean)} | ` +
    `${pct(s.wipeRate)} | ${extra} |`
  );
}

const HEAD =
  '| Band | Fights | Turns to win (mean) | Turns to win (median) | Turns to win (p90) | Turns, all fights (mean) | Party damage taken (% of party HP) | of which Recoil | Healed | Wipe rate | Target |\n' +
  '|---|---|---|---|---|---|---|---|---|---|---|';

export function renderMarkdown(results: BandResult[], starterOnly: BandResult[] = []): string {
  const lines: string[] = [];
  lines.push('# Balance report (seeded sim)', '');
  lines.push(
    'Generated by `npm run sim` (headless, seeded). Do not edit by hand; re-run `npm run sim -- --write`.',
    '',
    '**Bot policy.** Greedy by value per energy. Each legal (card, target) is scored in damage-equivalent points:',
    'damage after Block/Vulnerable (+ a kill bonus), Block only up to the damage the shown intents will deal,',
    'heal/repair by missing HP, Strength by how many attacks the hero still holds, draw/energy as small bonuses, and',
    'penalties for Recoil, Heat and an Overheat. It plays the best option while its value is positive. It does not',
    'plan ahead, so it is deliberately "sensible but not optimal".',
    '',
    `**Setup.** ${results[0]?.overall.fights ?? FIGHTS_PER_BAND} fights per band, each seeded \`sim:<band>:<encounter>:<i>\`; encounters are cycled`,
    'in table-weight proportion. Act I normal fights and elites: the 14-card starter deck, full HP, 0 Dread (a floor-1 to',
    'floor-14 party that has not yet drafted is a conservative lower bound). Act I boss: the party arrives with a drafted deck',
    `(starter + ${DRAFT_PICKS} seeded reward picks + ${DRAFT_UPGRADES} upgrades, a plausible floor-14 deck), ${pct(BOSS_ENTRY.hpFrac ?? 1)} HP, ${BOSS_ENTRY.dread} Dread.`,
    `Act II: every band enters with a post-Act-I party: starter + ${ACT2_ENTRY.picks} seeded picks + ${ACT2_ENTRY.upgrades} upgrades,`,
    `${ACT2_ENTRY.relics} seeded relics, ${pct(ACT2_ENTRY.hpFrac ?? 1)} HP, ${ACT2_ENTRY.dread} Dread.`,
    'Turn counts are over won fights. Party damage counts enemy hits, Bleed, Recoil and Overheat, not netted against healing.',
    '',
    '## Summary',
    '',
    HEAD,
  );
  for (const r of results) lines.push(row(r.spec.label, r.overall, verdict(r)));
  for (const r of starterOnly)
    lines.push(row(`${r.spec.label} (starter deck only, info)`, r.overall, 'info'));
  lines.push('', '## Per encounter', '', HEAD.replace('| Band |', '| Encounter |'));
  for (const r of results) {
    for (const e of r.perEncounter) lines.push(row(`${r.spec.id}: ${e.id}`, e.stats, '-'));
  }
  if (starterOnly.length) {
    lines.push(
      '',
      '## Bosses with only the starter deck',
      '',
      'Information only: the same boss fights with no drafted cards. A party that skipped every reward is expected to',
      'fail far more often; that is the intended pressure to draft and upgrade.',
    );
  }
  return lines.join('\n') + '\n';
}
