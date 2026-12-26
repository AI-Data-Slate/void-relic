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
      const { tables, act2 } = GAME_DATA;
      if (enc.id === tables.boss || enc.id === act2.tables.boss) continue;
      const late = [...Object.values(act2.tables.fight), ...Object.values(act2.tables.elite)]
        .flat()
        .some((w) => w.id === enc.id);
      // Act II is met with a drafted deck, never the starter one.
      const entry = late ? ({ deck: 'drafted' } as const) : {};
      expect(runFight(GAME_DATA, enc, `smoke:${enc.id}`, entry).won, enc.id).toBe(true);
    }
  });
});
