import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../src/data';
import { validateData } from '../src/data/validate';
import { runFight } from '../src/sim/fight';

describe('content data', () => {
  it('passes the data gate', () => {
    expect(validateData(GAME_DATA)).toEqual([]);
  });

  it('builds a 14-card starter deck', () => {
    const n = Object.values(GAME_DATA.content.cards).reduce((s, c) => s + (c.count ?? 0), 0);
    expect(n).toBe(14);
  });

  it('catches a dangling encounter reference', () => {
    const bad = {
      ...GAME_DATA,
      tables: { ...GAME_DATA.tables, boss: 'nope' },
    };
    expect(validateData(bad).some((p) => p.includes("unresolvable encounter 'nope'"))).toBe(true);
  });

  it('simulates deterministically', () => {
    const enc = GAME_DATA.encounters.swarmPack;
    const a = runFight(GAME_DATA, enc, 'seed-x');
    const b = runFight(GAME_DATA, enc, 'seed-x');
    expect(a).toEqual(b);
    expect(a.turns).toBeGreaterThan(0);
  });

  it('can win every normal encounter at full health', () => {
    for (const enc of Object.values(GAME_DATA.encounters)) {
      if (enc.id === GAME_DATA.tables.boss) continue;
      expect(runFight(GAME_DATA, enc, `smoke:${enc.id}`).won).toBe(true);
    }
  });
});
