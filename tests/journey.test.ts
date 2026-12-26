import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { TURN_LIMIT, endTurn } from '../src/engine/combat';
import { reachableNodes } from '../src/engine/map';
import { upgradableCards } from '../src/game/effects';
import {
  chooseEvent,
  chooseShrine,
  enterNode,
  leaveNode,
  loseFight,
  newJourney,
  resolvePick,
  winFight,
} from '../src/game/journey';
import { relicSetup } from '../src/game/relics';
import { SAVE_KEY, clearSave, loadJourney, saveJourney } from '../src/game/save';
import { buyCard, buyRelic, makeShop, removalPrice, startRemoval } from '../src/game/shop';
import type { Journey } from '../src/game/types';
import { CombatController } from '../src/ui/combat/controller';

class MemStore implements Storage {
  private m = new Map<string, string>();
  get length(): number {
    return this.m.size;
  }
  clear(): void {
    this.m.clear();
  }
  getItem(k: string): string | null {
    return this.m.get(k) ?? null;
  }
  key(i: number): string | null {
    return [...this.m.keys()][i] ?? null;
  }
  removeItem(k: string): void {
    this.m.delete(k);
  }
  setItem(k: string, v: string): void {
    this.m.set(k, v);
  }
}

/** Walk (skipping nodes unplayed) until a node of `type` is reachable, then enter it. */
function walkTo(j: Journey, type: string): boolean {
  for (let guard = 0; guard < 20; guard++) {
    const options = reachableNodes(j.map, j.at);
    const hit = options.find((n) => n.type === type);
    if (hit) return enterNode(data, j, hit.id);
    if (!options.length) return false;
    j.at = options[0].id;
    j.visited.push(options[0].id);
  }
  return false;
}

function journeyAt(type: string): Journey {
  for (let i = 0; i < 200; i++) {
    const j = newJourney(data, `find-${type}-${i}`);
    if (walkTo(j, type)) return j;
  }
  throw new Error(`no seed reaches ${type}`);
}

function loadFrom(j: Journey): Journey {
  const store = new MemStore();
  saveJourney(j, store);
  const back = loadJourney(data, store);
  if (!back) throw new Error('save did not load');
  return back;
}

describe('journey', () => {
  it('starts before floor 1 with the starter deck, scrap and full hp', () => {
    const j = newJourney(data, 'start');
    expect(j.at).toBeNull();
    expect(j.run.deck).toHaveLength(14);
    expect(j.scrap).toBe(50);
    expect(j).toMatchObject({ version: 2, act: 1, maxAct: 2, totalFloorsCleared: 0 });
    expect(j.run.heroes.map((h) => h.hp)).toEqual([72, 48, 30]);
    expect(enterNode(data, j, '5-1')).toBe(false);
    expect(enterNode(data, j, j.map.floors[0][0].id)).toBe(true);
    expect(j.node?.kind).toBe('fight');
    expect(enterNode(data, j, j.map.floors[1][0].id)).toBe(false);
  });

  it('plays a fight to a reward: scrap, offer of 3, pick adds to the deck', () => {
    const j = newJourney(data, 'reward');
    enterNode(data, j, j.map.floors[0][0].id);
    const enc = data.encounters[j.node?.encounter ?? ''];
    const ctl = new CombatController(
      data.content,
      enc,
      structuredClone(j.run),
      relicSetup(data, j),
    );
    winFight(data, j, ctl.run, ctl.st);
    expect(j.node?.kind).toBe('reward');
    expect(j.scrap).toBeGreaterThanOrEqual(65);
    const pick = j.node?.picks[0];
    expect(pick?.kind === 'offer' && pick.cards).toHaveLength(3);
    expect(leaveNode(j)).toBe(false);
    const card = pick?.kind === 'offer' ? pick.cards[0] : '';
    expect(resolvePick(data, j, { cardId: 'not-offered' })).toBe(false);
    expect(resolvePick(data, j, { cardId: card })).toBe(true);
    expect(j.run.deck).toHaveLength(15);
    expect(leaveNode(j)).toBe(true);
    expect(j.node).toBeNull();
    expect(j.run.fights).toBe(1);
  });

  it('defeat ends the run', () => {
    const j = newJourney(data, 'lose');
    enterNode(data, j, j.map.floors[0][0].id);
    loseFight(j);
    expect(j.status).toBe('lost');
    expect(enterNode(data, j, j.map.floors[0][1].id)).toBe(false);
  });

  it('a turn-limit defeat is told apart from a party wipe', () => {
    const lose = (reason?: string): Journey => {
      const j = newJourney(data, 'lose');
      enterNode(data, j, j.map.floors[0][0].id);
      const ctl = new CombatController(
        data.content,
        data.encounters[j.node!.encounter!],
        structuredClone(j.run),
      );
      if (reason) ctl.st.turn = TURN_LIMIT;
      else for (const u of ctl.st.units) if (u.side === 'hero') u.downed = true;
      endTurn(ctl.st);
      expect(ctl.st.phase).toBe('lost');
      loseFight(j, ctl.run, ctl.st);
      return j;
    };
    expect(lose('turnLimit').timedOut).toBe(true);
    expect(lose().timedOut).toBeUndefined();
  });

  it('events: choices need scrap, apply effects and queue pickers', () => {
    const j = newJourney(data, 'events');
    j.node = { nodeId: 'x', kind: 'event', eventId: 'scumMasterStash', picks: [] };
    j.scrap = 10;
    expect(chooseEvent(data, j, 'buy')).toBe(false);
    j.scrap = 100;
    expect(chooseEvent(data, j, 'buy')).toBe(true);
    expect(j.scrap).toBe(40);
    expect(j.relics).toContain('emberLantern');
    expect(chooseEvent(data, j, 'leave')).toBe(false);

    j.node = { nodeId: 'x', kind: 'event', eventId: 'scumMasterStash', picks: [] };
    expect(chooseEvent(data, j, 'haggle')).toBe(true);
    expect(j.run.dread).toBe(8);
    expect(j.node?.picks[0]?.kind).toBe('offer');

    j.node = { nodeId: 'x', kind: 'event', eventId: 'sealedBerth', picks: [] };
    expect(chooseEvent(data, j, 'open')).toBe(true);
    expect(j.node?.kind).toBe('fight');
    expect(j.node?.encounter).toBe('swarmPack');
    expect(j.node?.bonusOffers).toBe(1);
    expect(j.node?.bonusOfferSpecs).toEqual([{ rarity: 'uncommon', offered: 3 }]);
  });

  it('event maxHp and healing effects', () => {
    const j = newJourney(data, 'hp');
    j.run.heroes.forEach((h) => (h.hp = 10));
    j.node = { nodeId: 'x', kind: 'event', eventId: 'maintenanceCradle', picks: [] };
    chooseEvent(data, j, 'bastion');
    expect(j.run.heroes[0]).toMatchObject({ id: 'bastion', hp: 18, maxHp: 80 });
    j.node = { nodeId: 'x', kind: 'event', eventId: 'brokenMedbay', picks: [] };
    chooseEvent(data, j, 'rest');
    expect(j.run.heroes[0].hp).toBe(38);
    expect(j.run.heroes[2].hp).toBe(18);
    expect(j.run.dread).toBe(10);
  });

  it('shrine: rest heals and lowers Dread; tune upgrades; purge removes', () => {
    const j = journeyAt('shrine');
    j.run.dread = 60;
    j.run.heroes.forEach((h) => (h.hp = 10));
    expect(chooseShrine(data, j, 'rest')).toBe(true);
    expect(j.run.dread).toBe(35);
    expect(j.run.heroes[0].hp).toBe(10 + Math.ceil(72 * 0.3));
    expect(leaveNode(j)).toBe(true);

    j.node = { nodeId: 'x', kind: 'shrine', picks: [] };
    chooseShrine(data, j, 'tune');
    const target = upgradableCards(data, j)[0];
    const { iid, cardId } = target;
    expect(resolvePick(data, j, { iid })).toBe(true);
    expect(j.run.deck.find((c) => c.iid === iid)?.cardId).toBe(`${cardId}+`);

    j.node = { nodeId: 'x', kind: 'shrine', picks: [] };
    chooseShrine(data, j, 'purge');
    expect(resolvePick(data, j, { skip: true })).toBe(false);
    expect(resolvePick(data, j, { iid: j.run.deck[0].iid })).toBe(true);
    expect(j.run.deck).toHaveLength(13);
  });

  it('shop: stock is stable, purchases cost scrap, removal charges only on removal', () => {
    const j = journeyAt('shop');
    const shop = j.node?.shop;
    expect(shop?.cards).toHaveLength(5);
    expect(shop?.relics).toHaveLength(2);
    j.scrap = 1000;
    const price = shop?.cards[0].price ?? 0;
    expect(buyCard(data, j, 0)).toBe(true);
    expect(j.scrap).toBe(1000 - price);
    expect(j.run.deck).toHaveLength(15);
    expect(buyCard(data, j, 0)).toBe(false);
    expect(buyRelic(j, 0)).toBe(true);
    expect(j.relics).toHaveLength(1);
    j.scrap = 5;
    expect(buyCard(data, j, 1)).toBe(false);
    expect(startRemoval(data, j)).toBe(false);
    j.scrap = 200;
    expect(startRemoval(data, j)).toBe(true);
    expect(resolvePick(data, j, { skip: true })).toBe(true);
    expect(j.scrap).toBe(200);
    startRemoval(data, j);
    expect(resolvePick(data, j, { iid: j.run.deck[0].iid })).toBe(true);
    expect(j.scrap).toBe(200 - 75);
    expect(removalPrice(data, j)).toBe(100);
    expect(makeShop(data, newJourney(data, 'a'))).toEqual(makeShop(data, newJourney(data, 'a')));
  });

  it('relics: combat-start ops, extra draw and engine modifiers apply in a fight', () => {
    const j = newJourney(data, 'relics');
    j.relics = ['emberLantern', 'crackedOptic', 'dampenerCoil', 'surgeonsSigil', 'luckyTooth'];
    const enc = data.encounters.swarmPack;
    const ctl = new CombatController(
      data.content,
      enc,
      structuredClone(j.run),
      relicSetup(data, j),
    );
    expect(ctl.st.hand).toHaveLength(6);
    for (const u of ctl.st.units.filter((x) => x.side === 'hero')) {
      expect(u.block).toBe(3);
      expect(u.statuses.strength).toBe(1);
    }
    expect(ctl.st.mods).toMatchObject({ recoilReduction: 2, repairBonus: 2 });
  });

  it('relics: reactive triggers are attached with their relic id and name', () => {
    const j = newJourney(data, 'relics');
    const fight = () =>
      new CombatController(
        data.content,
        data.encounters.swarmPack,
        structuredClone(j.run),
        relicSetup(data, j),
      ).st;
    j.relics = ['emberLantern'];
    expect(fight().relics).toBeUndefined();
    j.relics = ['emberLantern', 'slagCapacitor', 'cinderTally'];
    expect(fight().relics).toMatchObject([
      { id: 'slagCapacitor', name: 'Slag Capacitor', trigger: 'onOverheat', owner: 'bastion' },
      { id: 'cinderTally', name: 'Cinder Tally', trigger: 'onCardPlay', every: 3, perTurn: 1 },
    ]);
  });

  it('fights replay identically from the saved pre-fight state', () => {
    const j = newJourney(data, 'replay');
    enterNode(data, j, j.map.floors[0][0].id);
    const saved = loadFrom(j);
    const enc = data.encounters[j.node?.encounter ?? ''];
    const hand = (src: Journey): number[] =>
      new CombatController(
        data.content,
        enc,
        structuredClone(src.run),
        relicSetup(data, src),
      ).st.hand.map((c) => c.iid);
    expect(hand(saved)).toEqual(hand(j));
  });
});

describe('save / continue', () => {
  it('round-trips the whole journey, including an open node', () => {
    const j = journeyAt('shop');
    j.scrap = 123;
    j.run.heroes[1].hp = 7;
    const back = loadFrom(j);
    expect(back).toEqual(j);
    expect(back.node?.shop).toEqual(j.node?.shop);
  });

  it.each([
    { version: 1, floors: 2, maxAct: 1, fixture: 'short' },
    { version: 2, floors: 2, maxAct: 1, fixture: 'short' },
    { version: 2, floors: 2, maxAct: 2, fixture: 'short-act2' },
    { version: 2, floors: 3, maxAct: 2, fixture: 'act2' },
  ] as const)(
    'marks an unmarked $fixture save (version $version) as that fixture',
    ({ version, floors, maxAct, fixture }) => {
      const store = new MemStore();
      const j = newJourney(data, 'legacy', floors, { maxAct });
      for (const h of j.run.heroes) h.maxHp = h.hp + 250;
      const saved: Record<string, unknown> = { ...j, version };
      if (version === 1) for (const k of ['act', 'maxAct', 'totalFloorsCleared']) delete saved[k];
      store.setItem(SAVE_KEY, JSON.stringify(saved));
      expect(loadJourney(data, store)).toMatchObject({ fixture, maxAct });
    },
  );

  it('does not take a normal save for a fixture', () => {
    const j = newJourney(data, 'normal', 2);
    for (const h of j.run.heroes) h.maxHp = h.hp + 40;
    expect(loadFrom(j).fixture).toBeUndefined();
  });

  it('drops finished, corrupt, stale and unknown-content saves', () => {
    const store = new MemStore();
    expect(loadJourney(data, store)).toBeNull();
    store.setItem(SAVE_KEY, '{nope');
    expect(loadJourney(data, store)).toBeNull();
    const j = newJourney(data, 'x');
    saveJourney(j, store);
    expect(loadJourney(data, store)).not.toBeNull();
    j.run.deck[0].cardId = 'ghostCard';
    store.setItem(SAVE_KEY, JSON.stringify(j));
    expect(loadJourney(data, store)).toBeNull();
    j.run.deck[0].cardId = 'voltShot';
    j.status = 'lost';
    saveJourney(j, store);
    expect(store.getItem(SAVE_KEY)).toBeNull();
    saveJourney(newJourney(data, 'y'), store);
    clearSave(store);
    expect(store.getItem(SAVE_KEY)).toBeNull();
  });
});
