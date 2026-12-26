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

  describe.each([1, 2] as const)('act %i gate', (act: 1 | 2) => {
    const prefix = act === 1 ? '' : 'act2.';
    const own = act === 1 ? GAME_DATA : GAME_DATA.act2;
    const withAct = (patch: Partial<Pick<typeof own, 'bands' | 'tables'>>): typeof GAME_DATA =>
      act === 1
        ? { ...GAME_DATA, ...patch }
        : { ...GAME_DATA, act2: { ...GAME_DATA.act2, ...patch } };

    it('needs the boss that transforms to be a boss', () => {
      const boss = own.tables.boss;
      const enc = GAME_DATA.encounters[boss];
      const first = GAME_DATA.content.enemies[enc.slots[0].enemy];
      const bad = {
        ...GAME_DATA,
        content: {
          ...GAME_DATA.content,
          enemies: {
            ...GAME_DATA.content.enemies,
            [first.id]: { ...first, tier: 'normal' as const },
          },
        },
        encounters: {
          ...GAME_DATA.encounters,
          [boss]: {
            ...enc,
            slots: [...enc.slots, { enemy: first.nextPhase!.enemy, rank: 3 as const }],
          },
        },
      };
      expect(validateData(bad)).toContain(
        `${prefix}tables.boss: '${boss}' needs a second boss phase`,
      );
    });

    it('needs the early, mid and late bands in order', () => {
      const bands = own.bands.map((b) => (b.band === 'early' ? { ...b, band: 'mid' as const } : b));
      expect(validateData(withAct({ bands }))).toContain(
        `${prefix}floor bands must be early, mid, late in that order`,
      );
    });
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
