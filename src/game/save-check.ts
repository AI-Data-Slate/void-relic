/**
 * Shape and reference checks for a parsed save. Everything a screen, a transition or the engine reads
 * must be well formed and belong to the act and node it is used in; anything else drops the save.
 */
import type { ActDef, GameData } from '../data';
import { isFloorCount, type MapNode, type NodeType } from '../engine/map';
import { isCount } from './daily';
import { upgradableCards } from './effects';
import type { Journey, NodeState, PendingPick } from './types';

type Rec = Record<string, unknown>;

const RARITIES: unknown[] = ['common', 'uncommon', 'rare'];
const NODE_TYPES: NodeType[] = ['fight', 'elite', 'event', 'shop', 'shrine', 'boss'];
/** Far above anything an event queues; stops a corrupt count from hanging the reward roll. */
const MAX_BONUS = 10;

const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const list = (v: unknown, ok: (x: unknown) => boolean): boolean => Array.isArray(v) && v.every(ok);
const optional = (v: unknown, ok: (x: unknown) => boolean): boolean => v === undefined || ok(v);
const isText = (v: unknown): boolean => typeof v === 'string';
const isAmount = (v: unknown): boolean => Number.isFinite(v) && (v as number) >= 0;
const isBonus = (v: unknown): boolean => isCount(v) && v > 0 && v <= MAX_BONUS;

const isCard = (data: GameData, id: unknown): boolean =>
  typeof id === 'string' && Object.hasOwn(data.content.cards, id);
const isRelic = (data: GameData, id: unknown): boolean => data.relics.some((r) => r.id === id);

function validRun(data: GameData, j: Journey): boolean {
  const { run } = j;
  if (!isRec(run) || !isRec(run.rng) || !Array.isArray(run.deck) || !Array.isArray(run.heroes))
    return false;
  const heroIds = Object.keys(data.content.heroes);
  return (
    ['a', 'b', 'c', 'd'].every((k) => Number.isFinite((run.rng as unknown as Rec)[k])) &&
    run.heroes.length === heroIds.length &&
    heroIds.every((id) => run.heroes.some((h) => h?.id === id)) &&
    run.heroes.every((h) => isAmount(h.hp) && optional(h.maxHp, isAmount)) &&
    run.deck.length > 0 &&
    run.deck.every(
      (c) =>
        isCount(c?.iid) && isCard(data, c.cardId) && c.owner === data.content.cards[c.cardId].owner,
    ) &&
    isAmount(run.dread) &&
    isCount(run.nextIid) &&
    isCount(j.scrap) &&
    isCount(j.removals) &&
    list(j.relics, (r) => isRelic(data, r))
  );
}

function validMap(j: Journey): boolean {
  const floors: unknown = j.map?.floors;
  if (!Array.isArray(floors) || !isFloorCount(floors.length)) return false;
  const ids = new Set<unknown>();
  const shaped = floors.every(
    (row: unknown, i) =>
      Array.isArray(row) &&
      row.length > 0 &&
      row.every((n: MapNode) => {
        if (!isRec(n) || n.floor !== i + 1 || ![0, 1, 2].includes(n.lane)) return false;
        ids.add(n.id);
        return (
          n.id === `${n.floor}-${n.lane}` &&
          NODE_TYPES.includes(n.type) &&
          list(n.next, (l) => [0, 1, 2].includes(l as number))
        );
      }),
  );
  return shaped && (j.at === null || ids.has(j.at)) && list(j.visited, (id) => ids.has(id));
}

/** Acts the run is allowed to be in, and floors banked to match. */
function validActs(j: Journey): boolean {
  if (j.act !== 1 && j.act !== 2) return false;
  if ((j.maxAct !== 1 && j.maxAct !== 2) || j.act > j.maxAct) return false;
  if (!isCount(j.totalFloorsCleared) || !optional(j.actFloorCount, isFloorCount)) return false;
  if (j.node?.kind === 'interlude') return true; // checked with the interlude itself
  return j.act === 1 ? j.totalFloorsCleared === 0 : j.totalFloorsCleared > 0;
}

function onBossNode(j: Journey): boolean {
  const boss = j.map.floors[j.map.floors.length - 1][0];
  return boss.type === 'boss' && j.at === boss.id && j.node?.nodeId === boss.id;
}

function validEncounter(data: GameData, act: ActDefLike, node: NodeState): boolean {
  const id = node.encounter;
  if (typeof id !== 'string' || !Object.hasOwn(data.encounters, id)) return false;
  const { tables, events } = act;
  const inTable = (t: ActDef['tables']['fight']): boolean =>
    Object.values(t).some((band) => band.some((w) => w.id === id));
  if (node.kind === 'boss') return id === tables.boss;
  if (node.kind === 'elite') return inTable(tables.elite);
  // A plain fight comes from the map or from an event choice.
  return (
    inTable(tables.fight) ||
    events.some((e) =>
      e.choices.some((c) => c.effects.some((f) => f.kind === 'fight' && f.encounter === id)),
    )
  );
}

type ActDefLike = Pick<ActDef, 'tables' | 'events'>;

function validPick(data: GameData, j: Journey, node: NodeState, pick: PendingPick): boolean {
  if (!isRec(pick)) return false;
  const picking = (node.kind === 'event' || node.kind === 'shrine') && node.chosen !== undefined;
  switch (pick.kind) {
    case 'offer':
      return (
        (node.kind === 'reward' || (node.kind === 'event' && picking)) &&
        list(pick.cards, (id) => isCard(data, id)) &&
        pick.cards.length > 0
      );
    case 'remove':
      // The last card can never go, so such a pick could not be resolved.
      if (j.run.deck.length <= 1 && !pick.cancellable) return false;
      if (node.kind === 'shop') return isCount(pick.price) && pick.cancellable === true;
      return picking && pick.price === undefined && pick.cancellable === undefined;
    case 'upgrade':
      return picking;
    default:
      return false;
  }
}

function validShop(data: GameData, shop: NodeState['shop']): boolean {
  const item =
    (known: (id: string) => boolean) =>
    (x: unknown): boolean =>
      isRec(x) && known(x.id as string) && isCount(x.price) && typeof x.sold === 'boolean';
  return (
    isRec(shop) &&
    isText(shop.line) &&
    list(
      shop.cards,
      item((id) => isCard(data, id)),
    ) &&
    list(
      shop.relics,
      item((id) => isRelic(data, id)),
    )
  );
}

function validInterlude(data: GameData, j: Journey, it: NodeState['interlude']): boolean {
  if (!isRec(it) || !Array.isArray(it.relicChoices)) return false;
  const { relicChoices: choices, pickedRelic: picked } = it;
  const floors = new Set(j.visited.map((id) => id.split('-')[0])).size;
  return (
    j.act === 1 &&
    j.maxAct === 2 &&
    onBossNode(j) &&
    j.totalFloorsCleared === floors &&
    new Set(choices).size === choices.length &&
    choices.length <= 3 &&
    choices.every((r) => isRelic(data, r) && (r === picked || !j.relics.includes(r))) &&
    optional(picked, (p) => choices.includes(p as string) && j.relics.includes(p as string)) &&
    isCount(it.healedPct) &&
    isCount(it.dreadReduced)
  );
}

/** The open node screen: each kind carries its own payload and no other. */
function validNode(data: GameData, j: Journey): boolean {
  const node = j.node;
  if (node === null) return true;
  if (!isRec(node) || !isText(node.nodeId) || !Array.isArray(node.picks)) return false;
  const { kind } = node;
  const fight = kind === 'fight' || kind === 'elite' || kind === 'boss';
  const act = j.act === 2 ? data.act2 : data;
  const event = act.events.find((e) => e.id === node.eventId);

  // Payloads that belong to one kind only.
  if (!fight && (node.encounter !== undefined || node.bonusOffers !== undefined)) return false;
  if (!fight && node.bonusOfferSpecs !== undefined) return false;
  if (kind !== 'shop' && node.shop !== undefined) return false;
  if (kind !== 'reward' && node.reward !== undefined) return false;
  if (kind !== 'interlude' && node.interlude !== undefined) return false;
  // An event fight keeps the event it came from.
  if (node.eventId !== undefined && (!event || (kind !== 'event' && kind !== 'fight')))
    return false;

  const choices = kind === 'shrine' ? data.shrine : (event?.choices ?? []);
  if (!optional(node.chosen, (c) => choices.some((x) => x.id === c))) return false;
  if (!optional(node.result, isText)) return false;
  if (!node.picks.every((p) => validPick(data, j, node, p))) return false;
  const upgrades = node.picks.filter((p) => p.kind === 'upgrade').length;
  if (upgrades > upgradableCards(data, j).length) return false;

  switch (kind) {
    case 'fight':
    case 'elite':
    case 'boss':
      return (
        validEncounter(data, act, node) &&
        (kind !== 'boss' || onBossNode(j)) &&
        optional(node.bonusOffers, isBonus) &&
        optional(node.bonusOfferSpecs, (specs) =>
          list(specs, (s) => isRec(s) && RARITIES.includes(s.rarity) && isBonus(s.offered)),
        )
      );
    case 'event':
      return event !== undefined;
    case 'shop':
      return validShop(data, node.shop);
    case 'shrine':
      return true;
    case 'reward':
      return (
        isRec(node.reward) &&
        isCount(node.reward.scrap) &&
        optional(node.reward.relic, (r) => isRelic(data, r))
      );
    case 'interlude':
      return validInterlude(data, j, node.interlude);
    default:
      return false;
  }
}

/** True when a version 2 journey is safe to resume. */
export function validJourney(data: GameData, j: Journey): boolean {
  return validRun(data, j) && validMap(j) && validActs(j) && validNode(data, j);
}
