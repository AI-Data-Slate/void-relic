import { findEvent, type ActDef, type FloorBand, type GameData } from '../data';
import { createRun, finishCombat, timedOut } from '../engine/combat';
import { generateMap, isFloorCount, reachableNodes } from '../engine/map';
import { rngInt, rngNext } from '../engine/rng';
import type { CombatState, RunState } from '../engine/types';
import {
  addCard,
  addRelic,
  applyEffects,
  canApply,
  changeDread,
  pruneStuckPicks,
  relicMod,
  removeCard,
  upgradeCard,
} from './effects';
import { makeReward } from './rewards';
import { bossBeaten } from './route';
import { finishRemoval, makeShop } from './shop';
import { DEFAULT_MAX_ACT, STARTING_SCRAP, type FightTier, type Journey } from './types';

export const INTERLUDE_HEAL_PCT = 40;
export const INTERLUDE_DREAD_REDUCTION = 30;
const INTERLUDE_RELICS = 3;

/** Floors the party has stood on, across acts. The summary and the daily ledger both use this. */
export function clearedFloors(j: Journey): number {
  // The interlude has already banked this act's floors.
  const current = j.node?.kind === 'interlude' ? 0 : actFloors(j);
  return j.totalFloorsCleared + current;
}

const actFloors = (j: Journey): number =>
  new Set(j.visited.map((id) => Number(id.split('-')[0]))).size;

/** Tables, bands and events of the act the run is in. */
function actData(data: GameData, j: Journey): Pick<ActDef, 'tables' | 'bands' | 'events'> {
  return j.act === 2 ? data.act2 : data;
}

export function newJourney(
  data: GameData,
  seed: string,
  floorCount?: number,
  opts: Partial<Pick<Journey, 'mode' | 'dailyDate' | 'maxAct'>> = {},
): Journey {
  return {
    ...opts,
    version: 2,
    act: 1,
    maxAct: opts.maxAct ?? DEFAULT_MAX_ACT,
    totalFloorsCleared: 0,
    actFloorCount: floorCount,
    seed,
    map: generateMap(seed, floorCount),
    at: null,
    visited: [],
    run: createRun(data.content, seed),
    scrap: STARTING_SCRAP,
    relics: [],
    removals: 0,
    node: null,
    status: 'active',
  };
}

function bandFor(act: Pick<ActDef, 'bands'>, floor: number): FloorBand {
  return act.bands.find((b) => floor >= b.from && floor <= b.to)?.band ?? 'late';
}

function pickEncounter(data: GameData, j: Journey, tier: 'fight' | 'elite', floor: number): string {
  const act = actData(data, j);
  let band = bandFor(act, floor);
  let table = act.tables[tier][band];
  if (!table.length) {
    band = 'mid';
    table = act.tables[tier][band];
  }
  let roll = rngNext(j.run.rng) * table.reduce((s, e) => s + e.weight, 0);
  for (const e of table) {
    roll -= e.weight;
    if (roll < 0) return e.id;
  }
  return table[0].id;
}

/** Step onto a reachable map node and open its screen. Returns false when the move is illegal. */
export function enterNode(data: GameData, j: Journey, id: string): boolean {
  if (j.status !== 'active' || j.node) return false;
  const node = reachableNodes(j.map, j.at).find((n) => n.id === id);
  if (!node) return false;
  j.at = node.id;
  j.visited.push(node.id);
  const base = { nodeId: node.id, picks: [] };
  if (node.type === 'fight' || node.type === 'elite') {
    j.node = { ...base, kind: node.type, encounter: pickEncounter(data, j, node.type, node.floor) };
  } else if (node.type === 'boss') {
    j.node = { ...base, kind: 'boss', encounter: actData(data, j).tables.boss };
  } else if (node.type === 'event') {
    const { events } = actData(data, j);
    j.node = { ...base, kind: 'event', eventId: events[rngInt(j.run.rng, events.length)].id };
  } else if (node.type === 'shop') {
    j.node = { ...base, kind: 'shop', shop: makeShop(data, j) };
  } else {
    j.node = { ...base, kind: 'shrine' };
  }
  return true;
}

/** Close the current node screen and go back to the map. */
export function leaveNode(j: Journey): boolean {
  // The interlude only ends through `advanceToAct2`.
  if (!j.node || j.node.kind === 'interlude' || j.node.picks.length) return false;
  j.node = null;
  return true;
}

/** Fight won: bank hp/dread, then open the reward (a boss ends the act instead). */
export function winFight(data: GameData, j: Journey, run: RunState, st: CombatState): void {
  const node = j.node;
  if (!node || !node.encounter) return;
  finishCombat(run, st);
  j.run = run;
  if (node.kind === 'boss') {
    if (j.act < j.maxAct) openInterlude(data, j, node.nodeId);
    else {
      j.status = 'won';
      j.node = null;
    }
    return;
  }
  const tier = node.kind as FightTier;
  j.node = makeReward(data, j, tier, node.bonusOffers ?? 0, node.bonusOfferSpecs);
}

/** Unowned relics to draft between acts: rare and uncommon first, commons only to fill up. */
function interludeRelics(data: GameData, j: Journey): string[] {
  const free = data.relics.filter((r) => !j.relics.includes(r.id));
  const pools = [
    free.filter((r) => r.rarity !== 'common'),
    free.filter((r) => r.rarity === 'common'),
  ];
  const out: string[] = [];
  for (const pool of pools) {
    while (out.length < INTERLUDE_RELICS && pool.length) {
      out.push(pool.splice(rngInt(j.run.rng, pool.length), 1)[0].id);
    }
  }
  return out;
}

function openInterlude(data: GameData, j: Journey, nodeId: string): void {
  const dread = j.run.dread;
  applyEffects(data, j, { nodeId, kind: 'interlude', picks: [] }, [
    { kind: 'hpPct', hero: 'all', pct: INTERLUDE_HEAL_PCT },
  ]);
  changeDread(j, -INTERLUDE_DREAD_REDUCTION);
  j.totalFloorsCleared += actFloors(j);
  j.node = {
    nodeId,
    kind: 'interlude',
    interlude: {
      relicChoices: interludeRelics(data, j),
      healedPct: INTERLUDE_HEAL_PCT,
      dreadReduced: dread - j.run.dread,
    },
    picks: [],
  };
}

/** Take one of the interlude's relics (once). */
export function pickInterludeRelic(data: GameData, j: Journey, relicId: string): boolean {
  const interlude = j.node?.kind === 'interlude' ? j.node.interlude : undefined;
  if (!interlude || interlude.pickedRelic || !interlude.relicChoices.includes(relicId))
    return false;
  if (!data.relics.some((r) => r.id === relicId)) return false;
  interlude.pickedRelic = relicId;
  addRelic(j, relicId);
  return true;
}

/** Leave the interlude for the foot of the Act II map. */
export function advanceToAct2(data: GameData, j: Journey, floorCount?: number): boolean {
  if (j.status !== 'active' || j.node?.kind !== 'interlude' || !data.act2) return false;
  if (j.act !== 1 || j.act >= j.maxAct || !bossBeaten(j)) return false;
  const floors = floorCount ?? j.actFloorCount;
  if (floors !== undefined && !isFloorCount(floors)) return false;
  j.map = generateMap(j.seed, floors, 2);
  j.act = 2;
  j.at = null;
  j.visited = [];
  j.node = null;
  return true;
}

export function loseFight(j: Journey, run?: RunState, st?: CombatState): void {
  if (run && st) finishCombat(run, st);
  if (st && timedOut(st)) j.timedOut = true;
  j.status = 'lost';
  j.node = null;
}

export function chooseEvent(data: GameData, j: Journey, choiceId: string): boolean {
  const node = j.node;
  const event = node?.eventId ? findEvent(data, node.eventId) : undefined;
  const choice = event?.choices.find((c) => c.id === choiceId);
  if (!node || !choice || node.chosen || j.scrap < (choice.minScrap ?? 0)) return false;
  if (!canApply(data, j, choice.effects)) return false;
  node.chosen = choice.id;
  node.result = choice.result;
  applyEffects(data, j, node, choice.effects);
  return true;
}

export function chooseShrine(data: GameData, j: Journey, optionId: string): boolean {
  const node = j.node;
  const option = data.shrine.find((o) => o.id === optionId);
  if (!node || !option || node.chosen || !canApply(data, j, option.effects)) return false;
  node.chosen = option.id;
  node.result = option.text;
  applyEffects(data, j, node, option.effects);
  const extra = relicMod(data, j, 'shrineDread');
  if (extra) changeDread(j, -extra);
  return true;
}

export type PickArg = { cardId?: string; iid?: number; skip?: boolean };

/** Resolve the first pending pick (card offer, removal or upgrade). */
export function resolvePick(data: GameData, j: Journey, arg: PickArg): boolean {
  const pick = j.node?.picks[0];
  if (!j.node || !pick) return false;
  if (arg.skip) {
    const skippable = pick.kind === 'offer' || (pick.kind === 'remove' && pick.cancellable);
    if (!skippable) return false;
    j.node.picks.shift();
    return true;
  }
  let ok = false;
  if (pick.kind === 'offer' && arg.cardId && pick.cards.includes(arg.cardId)) {
    addCard(data, j, arg.cardId);
    ok = true;
  } else if (pick.kind === 'remove' && arg.iid !== undefined) {
    ok = pick.price === undefined ? removeCard(j, arg.iid) : finishRemoval(j, arg.iid, pick.price);
  } else if (pick.kind === 'upgrade' && arg.iid !== undefined) {
    ok = upgradeCard(data, j, arg.iid);
  }
  if (ok) {
    j.node.picks.shift();
    // A removal can take the card a later pick needed.
    pruneStuckPicks(data, j);
  }
  return ok;
}
