import type { GameData, FloorBand } from '../data';
import { createRun, finishCombat } from '../engine/combat';
import { generateMap, reachableNodes } from '../engine/map';
import { rngInt, rngNext } from '../engine/rng';
import type { CombatState, RunState } from '../engine/types';
import { addCard, applyEffects, changeDread, relicMod, removeCard, upgradeCard } from './effects';
import { makeReward } from './rewards';
import { finishRemoval, makeShop } from './shop';
import { STARTING_SCRAP, type FightTier, type Journey } from './types';

/** Floors the party has stood on, across acts. The summary and the daily ledger both use this. */
export function clearedFloors(j: Journey): number {
  return (
    (j.totalFloorsCleared ?? 0) + new Set(j.visited.map((id) => Number(id.split('-')[0]))).size
  );
}

export function newJourney(
  data: GameData,
  seed: string,
  floorCount?: number,
  opts: Pick<Journey, 'mode' | 'dailyDate'> = {},
): Journey {
  return {
    ...opts,
    version: 1,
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

function bandFor(data: GameData, floor: number): FloorBand {
  return data.bands.find((b) => floor >= b.from && floor <= b.to)?.band ?? 'late';
}

function pickEncounter(data: GameData, j: Journey, tier: 'fight' | 'elite', floor: number): string {
  let band = bandFor(data, floor);
  let table = data.tables[tier][band];
  if (!table.length) {
    band = 'mid';
    table = data.tables[tier][band];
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
    j.node = { ...base, kind: 'boss', encounter: data.tables.boss };
  } else if (node.type === 'event') {
    j.node = {
      ...base,
      kind: 'event',
      eventId: data.events[rngInt(j.run.rng, data.events.length)].id,
    };
  } else if (node.type === 'shop') {
    j.node = { ...base, kind: 'shop', shop: makeShop(data, j) };
  } else {
    j.node = { ...base, kind: 'shrine' };
  }
  return true;
}

/** Close the current node screen and go back to the map. */
export function leaveNode(j: Journey): boolean {
  if (!j.node || j.node.picks.length) return false;
  j.node = null;
  return true;
}

/** Fight won: bank hp/dread, then open the reward (the boss ends the level instead). */
export function winFight(data: GameData, j: Journey, run: RunState, st: CombatState): void {
  const node = j.node;
  if (!node || !node.encounter) return;
  finishCombat(run, st);
  j.run = run;
  if (node.kind === 'boss') {
    j.status = 'won';
    j.node = null;
    return;
  }
  j.node = makeReward(data, j, node.kind as FightTier, node.bonusOffers ?? 0);
}

export function loseFight(j: Journey, run?: RunState, st?: CombatState): void {
  if (run && st) finishCombat(run, st);
  j.status = 'lost';
  j.node = null;
}

export function chooseEvent(data: GameData, j: Journey, choiceId: string): boolean {
  const node = j.node;
  const event = data.events.find((e) => e.id === node?.eventId);
  const choice = event?.choices.find((c) => c.id === choiceId);
  if (!node || !choice || node.chosen || j.scrap < (choice.minScrap ?? 0)) return false;
  node.chosen = choice.id;
  node.result = choice.result;
  applyEffects(data, j, node, choice.effects);
  return true;
}

export function chooseShrine(data: GameData, j: Journey, optionId: string): boolean {
  const node = j.node;
  const option = data.shrine.find((o) => o.id === optionId);
  if (!node || !option || node.chosen) return false;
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
  if (ok) j.node.picks.shift();
  return ok;
}
