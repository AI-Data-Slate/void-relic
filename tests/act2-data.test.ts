import { describe, expect, it } from 'vitest';
import { GAME_DATA as data, findEvent } from '../src/data';
import {
  ACT2_MAX_FLOORS,
  ACT2_MIN_FLOORS,
  FIRST_ELITE_FLOOR_ACT2,
  allNodes,
  generateMap,
  pathAvoiding,
  type RunMap,
} from '../src/engine/map';
import {
  advanceToAct2,
  chooseEvent,
  clearedFloors,
  enterNode,
  leaveNode,
  newJourney,
  pickInterludeRelic,
  winFight,
} from '../src/game/journey';
import { relicSetup } from '../src/game/relics';
import { SAVE_KEY, loadJourney } from '../src/game/save';
import { DEFAULT_MAX_ACT, type Journey } from '../src/game/types';
import { CombatController } from '../src/ui/combat/controller';
import { opLines } from '../src/ui/combat/hud-info';

function memStore(initial: string): Storage {
  const m = new Map([[SAVE_KEY, initial]]);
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

const load = (j: unknown): Journey | null => loadJourney(data, memStore(JSON.stringify(j)));

function reload(j: Journey): Journey {
  const back = load(j);
  if (!back) throw new Error('save did not load');
  return back;
}

function fightToWin(j: Journey): void {
  const enc = data.encounters[j.node?.encounter ?? ''];
  const ctl = new CombatController(data.content, enc, structuredClone(j.run), relicSetup(data, j));
  winFight(data, j, ctl.run, ctl.st);
}

/** Stand on the last floor before the boss and step onto it. */
function enterBoss(j: Journey): void {
  const below = j.map.floors[j.map.floors.length - 2][0];
  j.visited = Array.from({ length: j.map.floors.length - 1 }, (_, i) => `${i + 1}-0`);
  j.at = below.id;
  expect(enterNode(data, j, j.map.floors[j.map.floors.length - 1][0].id)).toBe(true);
}

/** Compact map fingerprint: node type initial (second letter) plus exits. */
const print = (map: RunMap): string =>
  map.floors.map((r) => r.map((n) => `${n.type[1]}${n.next.join('')}`).join(' ')).join('|');

describe('Act II map', () => {
  it('is deterministic and differs from the Act I map of the same seed', () => {
    expect(generateMap('abc', undefined, 2)).toEqual(generateMap('abc', undefined, 2));
    expect(print(generateMap('abc', 12, 2))).not.toBe(print(generateMap('abc', 12, 1)));
  });

  it('leaves Act I seeds exactly as they were', () => {
    expect(print(generateMap('golden-act1-a'))).toBe(
      'i0 i1 i12|v01 i01 i12|h0 v12 i2|v1 h0 i2|v01 i2 h1|h01 v01 v12|i01 h12 h12|i01 v2 i1|i1 i01 h12|v0 i12 h1|l01 i12 v12|i01 i02 i2|v0 v0 i12|h1 h1 h1|o',
    );
    expect(print(generateMap('golden-act1-b'))).toBe(
      'i01 i1 i12|i01 v02 i12|i01 v0 h12|i0 i02 v12|i01 v12 h12|h01 v2 l2|h01 i2 l2|h1 i01 i12|i01 i01 v2|l01 i12 i2|h01 v12 i2|i01 h2 v12|v1 h0 h12|h1 h1 h1|o',
    );
  });

  it('has 10-12 floors, elites from floor 3, shop, shrine and a camp (500 seeds)', () => {
    const counts = new Set<number>();
    for (let i = 0; i < 500; i++) {
      const map = generateMap(`a2-${i}`, undefined, 2);
      const n = map.floors.length;
      counts.add(n);
      for (const node of allNodes(map)) {
        if (node.type === 'elite')
          expect(node.floor).toBeGreaterThanOrEqual(FIRST_ELITE_FLOOR_ACT2);
      }
      expect(pathAvoiding(map, 'shop')).toBeNull();
      expect(pathAvoiding(map, 'shrine')).toBeNull();
      expect(map.floors[n - 2].every((x) => x.type === 'shrine')).toBe(true);
    }
    expect([...counts].sort()).toEqual([ACT2_MIN_FLOORS, ACT2_MIN_FLOORS + 1, ACT2_MAX_FLOORS]);
  });
});

describe('save migration and validation', () => {
  const v1 = (): Record<string, unknown> => {
    const old: Record<string, unknown> = { ...newJourney(data, 'old'), version: 1 };
    for (const k of ['act', 'maxAct', 'totalFloorsCleared', 'actFloorCount']) delete old[k];
    return old;
  };

  it('migrates v1 to v2 in Act I', () => {
    expect(load(v1())).toMatchObject({
      version: 2,
      act: 1,
      maxAct: DEFAULT_MAX_ACT,
      totalFloorsCleared: 0,
    });
  });

  it('rejects impossible act fields', () => {
    const j = newJourney(data, 'bad');
    for (const patch of [
      { act: 2, maxAct: 1 },
      { act: 3 },
      { maxAct: 0 },
      { totalFloorsCleared: -1 },
      { actFloorCount: 0 },
      { version: 3 },
    ]) {
      expect(load({ ...j, ...patch }), JSON.stringify(patch)).toBeNull();
    }
  });

  it.each([
    ['encounter', { kind: 'fight', encounter: 'ghost' }],
    ['event', { kind: 'event', eventId: 'ghost' }],
    [
      'interlude relic',
      {
        kind: 'interlude',
        interlude: { relicChoices: ['ghost'], healedPct: 40, dreadReduced: 0 },
      },
    ],
    [
      'bonus rarity',
      {
        kind: 'fight',
        encounter: 'swarmPack',
        bonusOfferSpecs: [{ rarity: 'mythic', offered: 3 }],
      },
    ],
    [
      'bonus size',
      { kind: 'fight', encounter: 'swarmPack', bonusOfferSpecs: [{ rarity: 'rare', offered: 0 }] },
    ],
    ['kind', { kind: 'ghost' }],
  ])('rejects an active node with a bad %s', (_name, node) => {
    const j = newJourney(data, 'bad-node');
    expect(load({ ...j, node: { nodeId: '1-0', picks: [], ...node } })).toBeNull();
  });
});

describe('two-act journey', () => {
  it('stops after Act I unless the run allows Act II', () => {
    const j = newJourney(data, 'one-act', 3);
    enterBoss(j);
    fightToWin(j);
    expect(j.status).toBe('won');
  });

  it('goes boss -> interlude -> Act II and keeps counting floors', () => {
    const j = newJourney(data, 'two-acts', 3, { maxAct: 2 });
    j.run.dread = 50;
    enterBoss(j);
    for (const h of j.run.heroes) h.hp = 1;
    const enc = data.encounters[j.node?.encounter ?? ''];
    const ctl = new CombatController(data.content, enc, structuredClone(j.run));
    winFight(data, j, ctl.run, ctl.st);
    expect(j.status).toBe('active');
    expect(j.node?.kind).toBe('interlude');
    expect(j.run.heroes.map((h) => h.hp)).toEqual([1 + 29, 1 + 20, 1 + 12]);
    expect(j.run.dread).toBe(20);
    expect(j.totalFloorsCleared).toBe(3);
    expect(clearedFloors(j)).toBe(3);
    expect(leaveNode(j)).toBe(false);

    const choices = j.node?.interlude?.relicChoices ?? [];
    expect(new Set(choices).size).toBe(3);
    for (const id of choices)
      expect(data.relics.find((r) => r.id === id)?.rarity).not.toBe('common');
    expect(pickInterludeRelic(data, j, 'ghost')).toBe(false);
    expect(pickInterludeRelic(data, j, choices[0])).toBe(true);
    expect(pickInterludeRelic(data, j, choices[1])).toBe(false);
    expect(j.relics).toEqual([choices[0]]);

    const back = reload(j);
    expect(back.node?.interlude?.pickedRelic).toBe(choices[0]);
    expect(advanceToAct2(data, back)).toBe(true);
    expect(back).toMatchObject({ act: 2, at: null, visited: [], node: null });
    expect(back.map).toEqual(generateMap('two-acts', 3, 2));
    expect(clearedFloors(back)).toBe(3);
    expect(enterNode(data, back, back.map.floors[0][0].id)).toBe(true);
    expect(clearedFloors(back)).toBe(4);
    expect(data.act2.tables.fight.early.map((w) => w.id)).toContain(back.node?.encounter);
    expect(advanceToAct2(data, back)).toBe(false);

    Object.assign(back, { node: null });
    enterBoss(back);
    expect(back.node?.encounter).toBe('archivistChoir');
    fightToWin(back);
    expect(back.status).toBe('won');
    expect(clearedFloors(back)).toBe(6);
  });

  it('pays an event fight its own extra offer, across a reload', () => {
    let j = newJourney(data, 'bell', undefined, { maxAct: 2 });
    j.act = 2;
    j.node = { nodeId: '1-0', kind: 'event', eventId: 'choirBell', picks: [] };
    expect(chooseEvent(data, j, 'strike')).toBe(true);
    expect(j.node).toMatchObject({ kind: 'fight', encounter: 'moteDrift', bonusOffers: 1 });
    j = reload(j);
    fightToWin(j);
    const picks = j.node?.picks ?? [];
    expect(picks).toHaveLength(2);
    const bonus = picks[1];
    expect(bonus.kind === 'offer' && bonus.cards).toHaveLength(3);
    for (const id of bonus.kind === 'offer' ? bonus.cards : [])
      expect(data.pools.uncommon).toContain(id);
  });

  it('opens, resolves and reloads an Act II event', () => {
    const j = newJourney(data, 'a2-event', undefined, { maxAct: 2 });
    j.act = 2;
    j.map = generateMap(j.seed, undefined, 2);
    const node = j.map.floors[0][0];
    node.type = 'event';
    expect(enterNode(data, j, node.id)).toBe(true);
    const id = j.node?.eventId ?? '';
    expect(data.act2.events.map((e) => e.id)).toContain(id);
    const choice = findEvent(data, id)?.choices.at(-1);
    expect(chooseEvent(data, j, choice?.id ?? '')).toBe(true);
    expect(reload(j).node).toMatchObject({ eventId: id, chosen: choice?.id });
  });
});

describe('Dread intents', () => {
  it('shows Dread on the chip and in the detail lines', () => {
    const ctl = new CombatController(data.content, data.encounters.custodianWatch, 'dread');
    const unit = ctl.st.units.find((u) => u.defId === 'ossifiedKnight');
    if (!unit) throw new Error('no custodian');
    unit.intent = data.content.enemies.ossifiedKnight.pattern.find(
      (i) => i.id === 'custodian-toll',
    );
    expect(ctl.intentChips(unit)).toContainEqual({
      kind: 'debuff',
      value: 8,
      label: 'Raises Dread',
      text: '+8 Dread',
    });
    expect(opLines(ctl.st, unit, unit.intent!)).toContain('Raises Dread by 8.');
  });
});
