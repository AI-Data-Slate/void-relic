import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { validateData } from '../src/data/validate';
import {
  MAX_ENERGY,
  OVERHEAT_LIMIT,
  createCombat,
  createRun,
  endTurn,
  enemies,
  heroFor,
  playCard,
  raiseDread,
  resolveOp,
} from '../src/engine/combat';
import { playEncounterCard } from '../src/engine/encounter';
import type { ActiveRelicTrigger, CardDef, CombatState, GameEvent } from '../src/engine/types';
import { testContent } from './fixtures';

/** The shipped relic's triggers, shaped as `relicSetup` attaches them. */
function relic(...ids: string[]): ActiveRelicTrigger[] {
  return ids.flatMap((id) => {
    const r = data.relics.find((x) => x.id === id)!;
    return r.triggers!.map((t) => ({ ...t, id, name: r.name }));
  });
}

function fight(ids: string[], foes = 2, extra: Record<string, Partial<CardDef>> = {}) {
  const content = testContent();
  for (const [id, def] of Object.entries(extra)) {
    content.cards[id] = {
      id,
      name: id,
      owner: 'bastion',
      cost: 0,
      range: 'none',
      target: 'none',
      ops: [],
      count: 0,
      ...def,
    };
  }
  const st = createCombat(
    content,
    createRun(content, 'relics'),
    Array.from({ length: foes }, (_, i) => ({ enemy: 'skitterling', rank: (i + 1) as 1 | 2 | 3 })),
  );
  st.relics = relic(...ids);
  st.hand = [];
  return st;
}

let iid = 1000;
function play(st: CombatState, cardId: string, targetId?: string): GameEvent[] {
  const card = { iid: iid++, cardId, owner: st.content.cards[cardId].owner };
  st.hand.push(card);
  const from = st.log.length;
  expect(playCard(st, card, targetId)).toEqual({ ok: true });
  return st.log.slice(from);
}

const fired = (events: GameEvent[]): string[] =>
  events.filter((e) => e.type === 'relic').map((e) => String(e.id));
const wins = (st: CombatState): number => st.log.filter((e) => e.type === 'win').length;
const bastion = (st: CombatState) => heroFor(st, 'bastion')!;

const zap = { zap: {} };

describe('slagCapacitor', () => {
  const heat = { vent: { ops: [{ op: 'heat', target: 'self', amount: 1 }] } } as const;

  it('hits every foe and shields Bastion when he overheats', () => {
    const st = fight(['slagCapacitor'], 2, heat as never);
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    enemies(st).forEach((e) => (e.hp = e.maxHp = 30));
    const events = play(st, 'vent');
    expect(events.find((e) => e.type === 'relic')).toEqual({
      type: 'relic',
      id: 'slagCapacitor',
      name: 'Slag Capacitor',
      heroId: 'bastion',
    });
    expect(enemies(st).map((e) => e.hp)).toEqual([20, 20]);
    expect(bastion(st).block).toBe(8);
  });

  it('still fires when the overheat downs Bastion, without blocking him', () => {
    const st = fight(['slagCapacitor'], 2, heat as never);
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    bastion(st).hp = 3;
    enemies(st).forEach((e) => (e.hp = e.maxHp = 30));
    expect(fired(play(st, 'vent'))).toEqual(['slagCapacitor']);
    expect(bastion(st).downed).toBe(true);
    expect(bastion(st).block).toBe(0);
    expect(enemies(st).map((e) => e.hp)).toEqual([20, 20]);
  });

  it('wins the fight exactly once when the discharge kills everything', () => {
    const st = fight(['slagCapacitor'], 2, heat as never);
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    enemies(st).forEach((e) => (e.hp = 5));
    play(st, 'vent');
    expect(st.phase).toBe('won');
    expect(wins(st)).toBe(1);
  });
});

describe('cinderTally', () => {
  it('pays out on the third card only, once per turn, and resets next turn', () => {
    const st = fight(['cinderTally'], 2, zap);
    expect(fired(play(st, 'zap'))).toEqual([]);
    expect(fired(play(st, 'zap'))).toEqual([]);
    const energy = st.energy;
    expect(fired(play(st, 'zap'))).toEqual(['cinderTally']);
    expect(st.energy).toBe(energy + 1);
    for (let i = 0; i < 3; i++) expect(fired(play(st, 'zap'))).toEqual([]);
    endTurn(st);
    st.hand = [];
    play(st, 'zap');
    play(st, 'zap');
    expect(fired(play(st, 'zap'))).toEqual(['cinderTally']);
  });

  it('reshuffles the discard pile to draw when the draw pile is empty', () => {
    const st = fight(['cinderTally'], 2, zap);
    st.draw = [];
    st.discard = [];
    play(st, 'zap');
    play(st, 'zap');
    const events = play(st, 'zap');
    expect(events.map((e) => e.type)).toEqual([
      'play',
      'discard',
      'relic',
      'energy',
      'reshuffle',
      'draw',
    ]);
    expect(st.hand).toHaveLength(1);
  });
});

describe('reliquaryCenser', () => {
  it('heals, repairs and calms on exhaust, with no per-turn cap', () => {
    const st = fight(['reliquaryCenser'], 2, { burn: { exhaust: true } });
    bastion(st).hp = 10;
    heroFor(st, 'ferrum')!.hp = 10;
    st.dread = 50;
    expect(fired(play(st, 'burn'))).toEqual(['reliquaryCenser']);
    expect(bastion(st).hp).toBe(12);
    expect(heroFor(st, 'ferrum')!.hp).toBe(12);
    expect(st.dread).toBe(46);
    expect(fired(play(st, 'burn'))).toEqual(['reliquaryCenser']);
  });
});

describe('vultureClaw', () => {
  const kill = {
    kill: { target: 'enemy', ops: [{ op: 'damage', target: 'chosen', amount: 99 }] },
  } as const;

  it('buffs the party when an enemy dies and others remain', () => {
    const st = fight(['vultureClaw'], 2, kill as never);
    expect(fired(play(st, 'kill', enemies(st)[0].id))).toEqual(['vultureClaw']);
    expect(bastion(st).statuses.strength).toBe(1);
    expect(bastion(st).block).toBe(4);
  });

  it('stays quiet on the killing blow of the fight', () => {
    const st = fight(['vultureClaw'], 1, kill as never);
    expect(fired(play(st, 'kill', enemies(st)[0].id))).toEqual([]);
    expect(wins(st)).toBe(1);
  });

  it('is not set off by another relic (recursion depth 1)', () => {
    const st = fight(['slagCapacitor', 'vultureClaw'], 2, {
      vent: { ops: [{ op: 'heat', target: 'self', amount: 1 }] },
    });
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    enemies(st)[0].hp = 5;
    enemies(st)[1].hp = enemies(st)[1].maxHp = 30;
    expect(fired(play(st, 'vent'))).toEqual(['slagCapacitor']);
    expect(enemies(st)[0].dead).toBe(true);
  });
});

describe('bulwarkDynamo', () => {
  it('needs 2 or more energy actually paid, X included', () => {
    const st = fight(['bulwarkDynamo'], 2, {
      one: { cost: 1 },
      two: { cost: 2 },
      x: { cost: 'X' },
    });
    st.energy = 10;
    expect(fired(play(st, 'one'))).toEqual([]);
    expect(fired(play(st, 'two'))).toEqual(['bulwarkDynamo']);
    expect(bastion(st).block).toBe(5);
    expect(fired(play(st, 'x'))).toEqual(['bulwarkDynamo']);
    st.energy = 1;
    expect(fired(play(st, 'x'))).toEqual([]);
  });
});

describe('dreadMetronome', () => {
  it('pays energy and marks a foe once per turn on a dread gain', () => {
    const st = fight(['dreadMetronome']);
    raiseDread(st, 5);
    raiseDread(st, 5);
    expect(st.energy).toBe(MAX_ENERGY + 1);
    expect(fired(st.log)).toEqual(['dreadMetronome']);
    expect(enemies(st).filter((e) => e.statuses.vulnerable)).toHaveLength(1);
  });

  it('never fires on falling dread', () => {
    const st = fight(['dreadMetronome']);
    st.dread = 50;
    raiseDread(st, -4);
    raiseDread(st, -5);
    expect(fired(st.log)).toEqual([]);
  });

  it('defers energy gained from an enemy hit to the next turn', () => {
    const st = fight(['dreadMetronome']);
    endTurn(st);
    expect(fired(st.log)).toEqual(['dreadMetronome']);
    expect(st.phase).toBe('player');
    expect(st.energy).toBe(MAX_ENERGY + 1);
    expect(st.pendingEnergy).toBe(0);
  });
});

describe('a relic win during the enemy turn', () => {
  it('is logged once and is not overturned by the turn limit', () => {
    const st = fight([], 1);
    st.relics = [
      {
        id: 'test',
        name: 'Test',
        trigger: 'onDreadGain',
        ops: [{ op: 'damage', target: 'allFoes', amount: 99 }],
      },
    ];
    st.turn = 64;
    endTurn(st);
    expect(st.phase).toBe('won');
    expect(wins(st)).toBe(1);
  });
});

describe('the blow that decides the fight', () => {
  const lethal = { op: 'damage', target: 'chosen', amount: 99 } as const;
  const cards = {
    zap: {},
    kill: { target: 'enemy', cost: 2, ops: [lethal] },
    pyre: { target: 'enemy', exhaust: true, ops: [lethal] },
    vent: { target: 'enemy', ops: [lethal, { op: 'heat', target: 'self', amount: 1 }] },
  } as Record<string, Partial<CardDef>>;

  it.each([
    ['cinderTally', 'kill'],
    ['bulwarkDynamo', 'kill'],
    ['reliquaryCenser', 'pyre'],
    ['slagCapacitor', 'vent'],
  ])('keeps %s quiet', (id, card) => {
    const st = fight([id], 1, cards);
    if (id === 'cinderTally') {
      play(st, 'zap');
      play(st, 'zap');
    }
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    expect(fired(play(st, card, enemies(st)[0].id))).toEqual([]);
    expect(wins(st)).toBe(1);
  });

  it('keeps every relic quiet once the last hero is down', () => {
    const st = fight(['slagCapacitor'], 1, {
      vent: { ops: [{ op: 'heat', target: 'self', amount: 1 }] },
    });
    for (const id of ['ferrum', 'nine']) heroFor(st, id)!.downed = true;
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    bastion(st).hp = 3;
    expect(fired(play(st, 'vent'))).toEqual([]);
  });
});

describe('a boss changing phase', () => {
  const extra = {
    kill: { target: 'enemy', cost: 2, ops: [{ op: 'damage', target: 'chosen', amount: 999 }] },
    vent: { ops: [{ op: 'heat', target: 'self', amount: 1 }] },
    pyre: {
      target: 'enemy',
      exhaust: true,
      ops: [{ op: 'damage', target: 'chosen', amount: 999 }],
    },
    scorch: {
      target: 'enemy',
      ops: [
        { op: 'damage', target: 'chosen', amount: 999 },
        { op: 'heat', target: 'self', amount: 1 },
      ],
    },
    omen: {
      target: 'enemy',
      ops: [
        { op: 'damage', target: 'chosen', amount: 999 },
        { op: 'dread', amount: 5 },
      ],
    },
  } as Record<string, Partial<CardDef>>;

  function boss(ids: string[]) {
    const st = fight(ids, 1, extra);
    const def = st.content.enemies.skitterling;
    st.content.enemies.husk = {
      ...def,
      id: 'husk',
      nextPhase: { enemy: 'skitterling', dread: 10 },
    };
    enemies(st)[0].defId = 'husk';
    return st;
  }

  function playThrough(st: CombatState, cardId: string, targetId?: string): GameEvent[] {
    const card = { iid: iid++, cardId, owner: 'bastion' };
    st.hand.push(card);
    const from = st.log.length;
    expect(playEncounterCard(st, card, targetId)).toEqual({ ok: true });
    return st.log.slice(from);
  }

  it.each([
    ['cinderTally', 'kill'],
    ['bulwarkDynamo', 'kill'],
    ['vultureClaw', 'kill'],
    ['reliquaryCenser', 'pyre'],
    ['slagCapacitor', 'scorch'],
    ['dreadMetronome', 'omen'],
  ])('keeps %s quiet while no foe stands', (id, cardId) => {
    const st = boss([id]);
    st.content.enemies.husk.nextPhase = { enemy: 'skitterling' };
    if (id === 'cinderTally') st.relics![0].every = 1;
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    const events = playThrough(st, cardId, enemies(st)[0].id);
    expect(fired(events)).toEqual([]);
    expect(st.phase).toBe('player');
    expect(enemies(st)).toHaveLength(1);
    expect(wins(st)).toBe(0);
  });

  it.each([
    ['a killing card', 'kill'],
    ['a relic discharge', 'vent'],
  ])('pays Dread Metronome at once after %s', (_name, card) => {
    const st = boss(['slagCapacitor', 'dreadMetronome']);
    bastion(st).heat = OVERHEAT_LIMIT - 1;
    enemies(st)[0].hp = 5;
    st.energy = 3;
    const paid = card === 'kill' ? 2 : 0;
    playThrough(st, card, card === 'kill' ? enemies(st)[0].id : undefined);
    expect(st.phase).toBe('player');
    expect(st.energy).toBe(3 - paid + 1);
    expect(st.pendingEnergy ?? 0).toBe(0);
    expect(wins(st)).toBe(0);
  });
});

describe('trigger owner filter', () => {
  it('ignores an event with no acting hero', () => {
    const st = fight(['slagCapacitor'], 2);
    const foe = enemies(st)[0];
    foe.heat = OVERHEAT_LIMIT - 1;
    resolveOp(st, { op: 'heat', target: 'self', amount: 1 }, foe, {}, 0);
    expect(fired(st.log)).toEqual([]);
  });
});

describe('trigger validation', () => {
  it('rejects an inert or malformed trigger', () => {
    const relics = data.relics.map((r) =>
      r.id === 'slagCapacitor'
        ? {
            ...r,
            triggers: [
              {
                trigger: 'onOverheat' as const,
                every: 0,
                perTurn: -1,
                minCost: 2,
                owner: 'nobody',
                ops: [],
              },
            ],
          }
        : r,
    );
    const problems = validateData({ ...data, relics }).join('\n');
    for (const want of ['every', 'perTurn', 'card filters', "unknown owner 'nobody'", 'no ops']) {
      expect(problems).toContain(want);
    }
  });

  it.each(['constructor', 'toString', '__proto__'])('rejects inherited owner %s', (owner) => {
    const relics = data.relics.map((r) =>
      r.id === 'slagCapacitor' ? { ...r, triggers: [{ ...r.triggers![0], owner }] } : r,
    );
    expect(validateData({ ...data, relics }).join('\n')).toContain(`unknown owner '${owner}'`);
  });
});

describe('without reactive relics', () => {
  it('logs and draws RNG exactly as before', () => {
    const run = (relics?: ActiveRelicTrigger[]) => {
      const content = testContent();
      const st = createCombat(content, createRun(content, 'same'), [
        { enemy: 'skitterling', rank: 1 },
      ]);
      st.relics = relics;
      for (let i = 0; i < 4; i++) endTurn(st);
      return { log: st.log, rng: st.rng };
    };
    expect(run([])).toEqual(run(undefined));
  });
});
