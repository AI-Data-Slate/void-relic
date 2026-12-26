import { describe, expect, it } from 'vitest';
import { GAME_DATA as data, findEvent } from '../src/data';
import {
  ACT2_MAX_FLOORS,
  ACT2_MIN_FLOORS,
  FIRST_ELITE_FLOOR_ACT2,
  allNodes,
  generateMap,
  pathAvoiding,
  reachableNodes,
  type MapNode,
  type NodeType,
  type RunMap,
} from '../src/engine/map';
import { rngInt, seedRng } from '../src/engine/rng';
import { upgradableCards } from '../src/game/effects';
import {
  advanceToAct2,
  chooseEvent,
  chooseShrine,
  clearedFloors,
  enterNode,
  leaveNode,
  newJourney,
  pickInterludeRelic,
  resolvePick,
  winFight,
} from '../src/game/journey';
import { relicSetup } from '../src/game/relics';
import { SAVE_KEY, loadJourney } from '../src/game/save';
import { buyCard, buyRelic, makeShop, startRemoval } from '../src/game/shop';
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

/** Walk a real route to the floor below the boss, then step onto the boss. */
function enterBoss(j: Journey): void {
  j.at = null;
  j.visited = [];
  for (let f = 1; f < j.map.floors.length; f++) {
    const next: MapNode = reachableNodes(j.map, j.at)[0];
    j.at = next.id;
    j.visited.push(next.id);
    if (next.type === 'fight' || next.type === 'elite') j.run.fights += 1;
  }
  expect(enterNode(data, j, reachableNodes(j.map, j.at)[0].id)).toBe(true);
}

/** Stand on the first tile, turned into `type`, as if the party had just walked in. */
function park(j: Journey, type: NodeType): Journey {
  j.map.floors[0][0].type = type;
  j.at = '1-0';
  j.visited = ['1-0'];
  return j;
}

/** Map fingerprint: full node type plus exits. */
const print = (map: RunMap): string =>
  map.floors.map((r) => r.map((n) => `${n.type}${n.next.join('')}`).join(' ')).join('|');

describe('Act II map', () => {
  it('is deterministic and differs from the Act I map of the same seed', () => {
    expect(generateMap('abc', undefined, 2)).toEqual(generateMap('abc', undefined, 2));
    expect(print(generateMap('abc', 12, 2))).not.toBe(print(generateMap('abc', 12, 1)));
  });

  it('leaves Act I seeds exactly as they were', () => {
    expect(print(generateMap('golden-act1-a'))).toBe(
      'fight0 fight1 fight12|event01 fight01 fight12|shop0 event12 fight2|event1 shop0 fight2|event01 fight2 shop1|shop01 event01 event12|fight01 shop12 shrine12|fight01 event2 fight1|fight1 fight01 shop12|event0 fight12 shrine1|elite01 fight12 event12|fight01 fight02 fight2|event0 event0 fight12|shrine1 shrine1 shrine1|boss',
    );
    expect(print(generateMap('golden-act1-b'))).toBe(
      'fight01 fight1 fight12|fight01 event02 fight12|fight01 event0 shop12|fight0 fight02 event12|fight01 event12 shrine12|shop01 event2 elite2|shop01 fight2 elite2|shrine1 fight01 fight12|fight01 fight01 event2|elite01 fight12 fight2|shop01 event12 fight2|fight01 shop2 event12|event1 shop0 shop12|shrine1 shrine1 shrine1|boss',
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
    expect(DEFAULT_MAX_ACT).toBe(2);
    expect(load(v1())).toMatchObject({
      version: 2,
      act: 1,
      maxAct: 2,
      totalFloorsCleared: 0,
    });
  });

  it('takes a migrated v1 run into the interlude after the Act I boss', () => {
    const back = load(v1());
    if (!back) throw new Error('v1 save did not load');
    enterBoss(back);
    fightToWin(back);
    expect(back.status).toBe('active');
    expect(back.node?.kind).toBe('interlude');
    expect(reload(back).node?.kind).toBe('interlude');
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
    const j = newJourney(data, 'one-act', 3, { maxAct: 1 });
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
    j.totalFloorsCleared = 12;
    park(j, 'event').node = { nodeId: '1-0', kind: 'event', eventId: 'choirBell', picks: [] };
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
    j.totalFloorsCleared = 12;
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

describe('card picks never strand a run', () => {
  const at = (eventId: string): Journey => {
    const j = newJourney(data, 'picks', undefined, { maxAct: 2 });
    j.node = { nodeId: '1-0', kind: 'event', eventId, picks: [] };
    return j;
  };
  const upgradable = (j: Journey) => j.run.deck.filter((c) => data.upgrades[c.cardId]);

  it('queues only as many upgrades as there are cards for', () => {
    const j = at('dreadMirror');
    j.run.deck = [upgradable(j)[0]];
    expect(chooseEvent(data, j, 'gaze')).toBe(true);
    expect(j.node?.picks).toEqual([{ kind: 'upgrade' }]);
    expect(resolvePick(data, j, { iid: j.run.deck[0].iid })).toBe(true);
    expect(leaveNode(j)).toBe(true);
  });

  it.each([
    ['dreadMirror', 'gaze'],
    ['maintenanceCradle', 'tune'],
  ])('refuses %s/%s with nothing to upgrade', (event, choice) => {
    const j = at(event);
    for (const c of j.run.deck) c.cardId = data.upgrades[c.cardId] ?? c.cardId;
    expect(chooseEvent(data, j, choice)).toBe(false);
    expect(j.node?.chosen).toBeUndefined();
    expect(j.run.dread).toBe(0);
  });

  it.each([
    ['choirBell', 'mute'],
    ['maintenanceCradle', 'strip'],
  ])('refuses %s/%s on the last card', (event, choice) => {
    const j = at(event);
    j.run.deck = j.run.deck.slice(0, 1);
    expect(chooseEvent(data, j, choice)).toBe(false);
  });

  it('keeps the last card at the shrine and in an already open pick', () => {
    const j = newJourney(data, 'purge');
    j.run.deck = j.run.deck.slice(0, 1);
    j.node = { nodeId: '1-0', kind: 'shrine', picks: [] };
    expect(chooseShrine(data, j, 'purge')).toBe(false);
    j.node.picks.push({ kind: 'remove' });
    expect(resolvePick(data, j, { iid: j.run.deck[0].iid })).toBe(false);
    expect(j.run.deck).toHaveLength(1);
  });
});

describe('save shape and position checks', () => {
  /** A journey saved on its first fight: a real, loadable base to corrupt. */
  const base = (): Journey => {
    const j = newJourney(data, 'shape', 3, { maxAct: 2 });
    enterNode(data, j, '1-0');
    return j;
  };
  const corrupt = (patch: (j: Journey) => unknown): Journey | null => {
    const j = base();
    patch(j);
    return load(j);
  };
  /** Open `node` on a tile of its own kind, so only the payload under test can be at fault. */
  const open = (node: { kind: string; [k: string]: unknown }, tile?: NodeType) => (j: Journey) => {
    const fallback = node.kind === 'reward' ? 'fight' : node.kind;
    park(j, tile ?? (fallback as NodeType));
    Object.assign(j, { node: { nodeId: '1-0', picks: [], ...node } });
  };
  const markup = '<img src=x onerror=alert(1)>';
  const interlude = { relicChoices: [], healedPct: 40, dreadReduced: 0 };

  it('loads the untouched base and every node the game opens', () => {
    expect(load(base())).not.toBeNull();
    const shop = newJourney(data, 'shape-shop');
    park(shop, 'shop').node = {
      nodeId: '1-0',
      picks: [],
      kind: 'shop',
      shop: makeShop(data, shop),
    };
    expect(load(shop)).not.toBeNull();
    shop.scrap = 500;
    expect(startRemoval(data, shop)).toBe(true);
    expect(load(shop)).not.toBeNull();
    const reward = base();
    fightToWin(reward);
    expect(reward.node?.kind).toBe('reward');
    expect(load(reward)).not.toBeNull();
    const event = base();
    open({ kind: 'event', eventId: 'dreadMirror' })(event);
    event.act = 2;
    event.totalFloorsCleared = 3;
    expect(chooseEvent(data, event, 'gaze')).toBe(true);
    expect(load(event)).not.toBeNull();
  });

  it.each<[string, (j: Journey) => unknown]>([
    ['missing shop', open({ kind: 'shop' })],
    ['missing reward', open({ kind: 'reward' })],
    ['markup reward scrap', open({ kind: 'reward', reward: { scrap: markup } })],
    ['unknown reward relic', open({ kind: 'reward', reward: { scrap: 1, relic: 'ghost' } })],
    [
      'unknown offer card',
      open({ kind: 'reward', reward: { scrap: 1 }, picks: [{ kind: 'offer', cards: ['ghost'] }] }),
    ],
    ['unknown pick', open({ kind: 'reward', reward: { scrap: 1 }, picks: [{ kind: 'ghost' }] })],
    ['pick on a fight', (j) => j.node?.picks.push({ kind: 'upgrade' })],
    ['pick before a choice', open({ kind: 'shrine', picks: [{ kind: 'upgrade' }] })],
    ['unknown shop card', open({ kind: 'shop', shop: { line: '', relics: [], cards: [{}] } })],
    ['Act II event in Act I', open({ kind: 'event', eventId: 'dreadMirror' })],
    ['Act II encounter in Act I', open({ kind: 'fight', encounter: 'moteDrift' })],
    ['boss encounter on a fight', open({ kind: 'fight', encounter: 'vaultWarden' })],
    ['boss fight off the boss node', open({ kind: 'boss', encounter: data.tables.boss }, 'fight')],
    ['event id on a shrine', open({ kind: 'shrine', eventId: 'sealedBerth' })],
    ['encounter on a shrine', open({ kind: 'shrine', encounter: 'swarmPack' })],
    ['premature interlude', open({ kind: 'interlude', interlude })],
    ['one-floor route', (j) => Object.assign(j, { actFloorCount: 1 })],
    ['oversized route', (j) => Object.assign(j, { actFloorCount: 1e9 })],
    ['banked floors in Act I', (j) => Object.assign(j, { totalFloorsCleared: 4 })],
    ['markup scrap', (j) => Object.assign(j, { scrap: markup })],
    ['markup dread', (j) => Object.assign(j.run, { dread: markup })],
    ['markup hero hp', (j) => Object.assign(j.run.heroes[0], { hp: markup })],
    ['empty deck', (j) => (j.run.deck = [])],
    ['position off the map', (j) => (j.at = '9-9')],
    ['broken map', (j) => Object.assign(j.map.floors[0][0], { type: 'ghost' })],
  ])('rejects %s', (_name, patch) => {
    expect(corrupt(patch)).toBeNull();
  });

  it('loads every state random two-act runs pass through', () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const j = newJourney(data, `walk-${i}`, undefined, { maxAct: 2 });
      const rng = seedRng(`walk-${i}`);
      const any = <T>(items: T[]): T => items[rngInt(rng, items.length)];
      for (let step = 0; step < 300 && j.status === 'active'; step++) {
        const node = j.node;
        j.scrap += 20; // afford shop and event choices often
        expect(load(j), `seed ${i}: ${JSON.stringify(node)}`).not.toBeNull();
        seen.add(`${j.act}:${node?.kind ?? 'map'}:${node?.picks[0]?.kind ?? '-'}`);
        const pick = node?.picks[0];
        if (!node) enterNode(data, j, any(reachableNodes(j.map, j.at)).id);
        else if (pick) {
          if (pick.kind === 'offer') resolvePick(data, j, { cardId: any(pick.cards) });
          else {
            const cards = pick.kind === 'upgrade' ? upgradableCards(data, j) : (j.run.deck ?? []);
            resolvePick(data, j, { iid: any(cards).iid });
          }
        } else if (node.kind === 'fight' || node.kind === 'elite' || node.kind === 'boss')
          fightToWin(j);
        else if (node.kind === 'interlude') {
          pickInterludeRelic(data, j, any(node.interlude?.relicChoices ?? []));
          expect(load(j)).not.toBeNull();
          advanceToAct2(data, j);
        } else if (node.kind === 'shop') {
          if (rngInt(rng, 2)) buyCard(data, j, rngInt(rng, 5));
          if (rngInt(rng, 2)) buyRelic(j, rngInt(rng, 2));
          if (rngInt(rng, 3) === 0) startRemoval(data, j);
          if (!j.node?.picks.length) leaveNode(j);
        } else if (node.kind === 'shrine' && !node.chosen)
          chooseShrine(data, j, any(data.shrine).id);
        else if (node.kind === 'event' && !node.chosen)
          chooseEvent(data, j, any(findEvent(data, node.eventId!)!.choices).id);
        else leaveNode(j);
      }
      expect(j.status, `seed ${i}`).toBe('won');
    }
    for (const state of ['1:interlude:-', '2:reward:offer', '2:event:upgrade', '2:shop:remove'])
      expect([...seen]).toContain(state);
  });

  it('allows one interlude only', () => {
    const j = newJourney(data, 'once', 3, { maxAct: 2 });
    enterBoss(j);
    fightToWin(j);
    const node = structuredClone(j.node);
    expect(load(j)).not.toBeNull();
    expect(advanceToAct2(data, j, 1)).toBe(false);
    expect(j.act).toBe(1);
    expect(advanceToAct2(data, j)).toBe(true);
    j.node = node;
    expect(load(j)).toBeNull();
    expect(advanceToAct2(data, j)).toBe(false);
  });
});

describe('a save must match the tile it stands on', () => {
  const parked = (type: NodeType, node: object): Journey => {
    const j = park(newJourney(data, 'tile', 3, { maxAct: 2 }), type);
    return Object.assign(j, { node: { nodeId: '1-0', picks: [], ...node } });
  };
  const shrine = { kind: 'shrine' };

  it('rejects a screen for another node or tile', () => {
    expect(load(parked('shrine', shrine))).not.toBeNull();
    expect(load(parked('shrine', { ...shrine, nodeId: 'nope' }))).toBeNull();
    for (const tile of ['fight', 'elite', 'event', 'shop', 'boss'] as const)
      expect(load(parked(tile, shrine)), tile).toBeNull();
    const skipped = parked('shrine', shrine);
    skipped.visited = [];
    expect(load(skipped)).toBeNull();
  });

  it('ties an event fight to the choice that starts it', () => {
    const fight = { kind: 'fight', eventId: 'sealedBerth', chosen: 'open' };
    const event = data.events.find((e) => e.id === 'sealedBerth');
    const effects = event?.choices.find((c) => c.id === 'open')?.effects ?? [];
    const start = effects.find((e) => e.kind === 'fight');
    const encounter = start?.kind === 'fight' ? start.encounter : '';
    expect(load(parked('event', { ...fight, encounter }))).not.toBeNull();
    expect(load(parked('event', { ...fight, encounter, chosen: undefined }))).toBeNull();
    const other = data.tables.fight.early.find((w) => w.id !== encounter)?.id;
    expect(load(parked('event', { ...fight, encounter: other }))).toBeNull();
    const unfought = { kind: 'event', eventId: 'sealedBerth', chosen: 'open' };
    expect(load(parked('event', unfought))).toBeNull();
  });

  it('refuses an interlude the route has not earned, on load and on the way out', () => {
    const j = newJourney(data, 'early', 3, { maxAct: 2 });
    enterNode(data, j, '1-0');
    j.totalFloorsCleared = 1;
    j.node = {
      nodeId: '1-0',
      kind: 'interlude',
      picks: [],
      interlude: { relicChoices: [], healedPct: 40, dreadReduced: 0 },
    };
    expect(load(j)).toBeNull();
    expect(advanceToAct2(data, j)).toBe(false);

    const unfought = newJourney(data, 'unfought', 3, { maxAct: 2 });
    enterBoss(unfought);
    fightToWin(unfought);
    unfought.run.fights = 0;
    expect(load(unfought)).toBeNull();
    expect(advanceToAct2(data, unfought)).toBe(false);
  });
});

describe('queued picks in older saves', () => {
  const purge = (cards: number, picks: number): Journey => {
    const j = park(newJourney(data, 'queue'), 'shrine');
    j.run.deck = j.run.deck.slice(0, cards);
    const queued = Array.from({ length: picks }, () => ({ kind: 'remove' as const }));
    j.node = { nodeId: '1-0', kind: 'shrine', chosen: 'purge', picks: queued };
    return j;
  };

  it('drops the removals that could never be resolved', () => {
    const two = reload(purge(2, 2));
    expect(two.node?.picks).toHaveLength(1);
    expect(resolvePick(data, two, { iid: two.run.deck[0].iid })).toBe(true);
    expect(leaveNode(two)).toBe(true);

    const v1: Record<string, unknown> = { ...purge(1, 1), version: 1 };
    for (const k of ['act', 'maxAct', 'totalFloorsCleared', 'actFloorCount']) delete v1[k];
    const back = load(v1);
    expect(back?.node?.picks).toEqual([]);
    expect(back?.run.deck).toHaveLength(1);
  });

  it('drops an upgrade whose only card an earlier removal took', () => {
    const j = park(newJourney(data, 'mixed'), 'shrine');
    const card = upgradableCards(data, j)[0];
    const rest = j.run.deck.find((c) => c !== card)!;
    rest.cardId = data.upgrades[rest.cardId] ?? rest.cardId;
    j.run.deck = [card, rest];
    j.node = {
      nodeId: '1-0',
      kind: 'shrine',
      chosen: 'purge',
      picks: [{ kind: 'remove' }, { kind: 'upgrade' }],
    };
    expect(resolvePick(data, j, { iid: card.iid })).toBe(true);
    expect(j.node.picks).toEqual([]);
  });
});

describe('requested route lengths', () => {
  it('saves and resumes a route longer than the generator picks', () => {
    const j = newJourney(data, 'long', 16, { maxAct: 2 });
    expect(reload(j).map.floors).toHaveLength(16);
    enterBoss(j);
    fightToWin(j);
    const back = reload(j);
    expect(advanceToAct2(data, back)).toBe(true);
    expect(reload(back).map.floors).toHaveLength(16);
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
