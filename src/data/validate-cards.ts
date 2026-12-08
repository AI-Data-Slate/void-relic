import type { CardDef, Op } from '../engine/types';
import type { GameData } from './types';
import { opUsesX, validateOp } from './validate-ops';

const ID_RE = /^[a-z][A-Za-z0-9]*\+?$/;
const STARTER_SPLIT: Record<string, number> = { ferrum: 5, bastion: 5, nine: 4 };

function cardOps(def: CardDef): Op[] {
  return [...def.ops, ...(def.power?.ops ?? [])];
}

function validateCard(id: string, def: CardDef, data: GameData, problems: string[]): void {
  const { content } = data;
  const where = `card '${id}'`;
  if (def.id !== id) problems.push(`${where}: key does not match id '${def.id}'`);
  if (!ID_RE.test(id)) problems.push(`${where}: id must be camelCase (optionally ending in +)`);
  const owner = content.heroes[def.owner];
  if (!owner) problems.push(`${where}: unknown owner '${def.owner}'`);
  if (!def.name) problems.push(`${where}: missing name`);
  if (!def.text) problems.push(`${where}: missing rules text`);
  if (!def.flavour) problems.push(`${where}: missing flavour text`);
  if (!def.rarity) problems.push(`${where}: missing rarity`);

  // cost
  if (def.cost !== 'X' && (!Number.isInteger(def.cost) || def.cost < 0 || def.cost > 3)) {
    problems.push(`${where}: cost must be 0-3 or 'X' (got ${String(def.cost)})`);
  }
  const ops = cardOps(def);
  if (def.cost === 'X' && !ops.some(opUsesX)) problems.push(`${where}: X-cost card never uses X`);
  if (def.cost !== 'X' && ops.some(opUsesX)) problems.push(`${where}: uses X but is not X-cost`);

  // targets and ranks
  if (def.range === 'melee' && owner && owner.rank > 2) {
    problems.push(
      `${where}: melee card on rank-${owner.rank} hero '${def.owner}' can never be played`,
    );
  }
  if (def.targetKind && def.target !== 'ally')
    problems.push(`${where}: targetKind needs an ally target`);
  if (def.range !== 'none' && def.target === 'ally')
    problems.push(`${where}: attacks cannot target allies`);
  const usesChosen = def.ops.some(
    (o) => 'target' in o && (o.target === 'chosen' || o.target === 'chosenRank'),
  );
  if ((def.target === 'enemy' || def.target === 'ally') && !usesChosen) {
    problems.push(`${where}: asks for a ${def.target} target but no op uses it`);
  }
  if (def.target === 'none' && usesChosen)
    problems.push(`${where}: has an op on a target it never asks for`);
  if (def.target === 'self' && usesChosen)
    problems.push(`${where}: self card should use target 'self'`);
  for (const op of def.ops) {
    validateOp(op, {
      where,
      content,
      hasChosen: def.target === 'enemy' || def.target === 'ally',
      problems,
    });
    if (def.target === 'enemy' && 'target' in op && op.target === 'chosen') {
      if (op.op === 'heal' || op.op === 'repair')
        problems.push(`${where}: ${op.op} on an enemy target`);
    }
    if (def.target === 'ally' && 'target' in op && op.target === 'chosen') {
      if (op.op === 'repair' && def.targetKind !== 'machine') {
        problems.push(`${where}: repair needs targetKind 'machine'`);
      }
      if (op.op === 'heal' && def.targetKind !== 'flesh') {
        problems.push(`${where}: heal needs targetKind 'flesh'`);
      }
      if (op.op === 'damage') problems.push(`${where}: damage on an ally target`);
    }
  }
  if (def.power) {
    if (def.power.trigger !== 'turnStart' && def.power.trigger !== 'onRecoil') {
      problems.push(`${where}: unknown power trigger`);
    }
    if (def.power.ops.length === 0) problems.push(`${where}: power has no ops`);
    for (const op of def.power.ops) {
      validateOp(op, { where: `${where} power`, content, hasChosen: false, problems });
    }
    if (def.exhaust) problems.push(`${where}: powers exhaust automatically; drop the exhaust flag`);
  } else if (def.ops.length === 0) {
    problems.push(`${where}: no ops and no power`);
  }
  if (def.count !== undefined && (!Number.isInteger(def.count) || def.count < 0)) {
    problems.push(`${where}: bad starter count`);
  }
}

export function validateCards(data: GameData, problems: string[]): void {
  const { content, upgrades, pools } = data;
  for (const [id, def] of Object.entries(content.cards)) validateCard(id, def, data, problems);

  // upgrade pairs
  for (const [base, up] of Object.entries(upgrades)) {
    const b = content.cards[base];
    const u = content.cards[up];
    if (!b) problems.push(`upgrade '${base}': base card missing`);
    if (!u) problems.push(`upgrade '${base}': upgraded card '${up}' missing`);
    if (!b || !u) continue;
    if (u.upgradeOf !== base) problems.push(`upgrade '${up}': upgradeOf should be '${base}'`);
    if (u.owner !== b.owner) problems.push(`upgrade '${up}': owner changed`);
    if (u.cost !== 'X' && b.cost !== 'X' && u.cost > b.cost)
      problems.push(`upgrade '${up}': costs more than base`);
    if ((u.count ?? 0) !== 0) problems.push(`upgrade '${up}': must not be in the starter deck`);
    if (
      JSON.stringify({ o: u.ops, p: u.power, c: u.cost, e: u.exhaust }) ===
      JSON.stringify({ o: b.ops, p: b.power, c: b.cost, e: b.exhaust })
    ) {
      problems.push(`upgrade '${up}': identical to its base`);
    }
  }
  for (const [id, def] of Object.entries(content.cards)) {
    if (def.upgradeOf && upgrades[def.upgradeOf] !== id)
      problems.push(`card '${id}': not registered in upgrades`);
    if (!def.upgradeOf && !upgrades[id]) problems.push(`card '${id}': has no upgraded version`);
  }

  // starter deck: 14 cards, 5/5/4
  const split: Record<string, number> = {};
  let total = 0;
  for (const def of Object.values(content.cards)) {
    const n = def.count ?? 0;
    total += n;
    split[def.owner] = (split[def.owner] ?? 0) + n;
  }
  if (total !== 14) problems.push(`starter deck has ${total} cards, expected 14`);
  for (const [hero, n] of Object.entries(STARTER_SPLIT)) {
    if ((split[hero] ?? 0) !== n)
      problems.push(`starter deck: ${hero} has ${split[hero] ?? 0}, expected ${n}`);
  }

  // pools and orphans
  const pooled = new Set<string>();
  for (const rarity of ['common', 'uncommon', 'rare'] as const) {
    for (const id of pools[rarity]) {
      const def = content.cards[id];
      if (!def) problems.push(`pool ${rarity}: unknown card '${id}'`);
      else if (def.rarity !== rarity)
        problems.push(`pool ${rarity}: '${id}' has rarity ${def.rarity}`);
      else if (def.upgradeOf) problems.push(`pool ${rarity}: '${id}' is an upgrade`);
      if (pooled.has(id)) problems.push(`pool ${rarity}: '${id}' listed twice`);
      pooled.add(id);
    }
  }
  for (const [id, def] of Object.entries(content.cards)) {
    if (def.upgradeOf) continue;
    if (!pooled.has(id)) problems.push(`card '${id}': orphan (not in any reward pool)`);
  }
  for (const hero of Object.keys(content.heroes)) {
    const owned = Object.values(content.cards).filter(
      (c) => c.owner === hero && !c.upgradeOf,
    ).length;
    if (owned < 9) problems.push(`hero '${hero}': only ${owned} cards, expected at least 9`);
  }
}
