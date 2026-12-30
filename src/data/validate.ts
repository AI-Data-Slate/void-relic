import type { EnemyDef, Intent } from '../engine/types';
import type { EncounterDef } from '../engine/encounter';
import {
  RELIC_ICON_IDS,
  type EncounterTables,
  type EventDef,
  type FloorBandDef,
  type GameData,
  type RelicDef,
  type RunEffect,
} from './types';
import { validateCards } from './validate-cards';
import { validateOp } from './validate-ops';
import { validateElites } from './validate-elites';

const ID_RE = /^[a-z][A-Za-z0-9]*$/;
const TRIGGERS = ['onCardPlay', 'onExhaust', 'onOverheat', 'onEnemyDeath', 'onDreadGain'];
const RANGES = ['melee', 'ranged', 'none'];
const MODIFIERS = ['scrapPct', 'recoilReduction', 'repairBonus', 'shrineDread', 'startDraw'];

function validateHeroes(data: GameData, problems: string[]): void {
  const ranks = new Set<number>();
  for (const [id, h] of Object.entries(data.content.heroes)) {
    if (h.id !== id) problems.push(`hero '${id}': key does not match id`);
    if (![1, 2, 3].includes(h.rank)) problems.push(`hero '${id}': bad rank ${h.rank}`);
    if (ranks.has(h.rank)) problems.push(`hero '${id}': rank ${h.rank} already taken`);
    ranks.add(h.rank);
    if (!(h.maxHp > 0)) problems.push(`hero '${id}': maxHp must be positive`);
  }
  if (Object.keys(data.content.heroes).length !== 3) problems.push('expected exactly 3 heroes');
  const ids = new Set<string>();
  for (const a of data.content.afflictions) {
    if (ids.has(a.id)) problems.push(`affliction '${a.id}': duplicate id`);
    ids.add(a.id);
  }
  if (ids.size === 0) problems.push('no afflictions defined (Dread needs at least one)');
}

function validateIntent(
  e: EnemyDef,
  it: Intent,
  seen: Set<string>,
  data: GameData,
  problems: string[],
): void {
  const where = `enemy '${e.id}' intent '${it.id}'`;
  if (seen.has(it.id)) problems.push(`${where}: duplicate intent id`);
  seen.add(it.id);
  if (!it.name) problems.push(`${where}: missing name`);
  if (it.mode === 'rank' && !(it.ranks && it.ranks.length))
    problems.push(`${where}: rank mode needs ranks`);
  if (it.ops.length === 0) problems.push(`${where}: no ops`);
  const hasChosen = it.mode !== 'all';
  for (const op of it.ops) {
    validateOp(op, { where, content: data.content, hasChosen, problems });
  }
  if (
    it.mode === 'ally' &&
    !it.ops.every((o) => !('target' in o) || o.target === 'chosen' || o.target === 'self')
  ) {
    problems.push(`${where}: ally mode should act on the chosen ally`);
  }
  if (
    it.mode === 'self' &&
    it.ops.some(
      (o) => 'target' in o && o.target === 'chosen' && o.op !== 'applyStatus' && o.op !== 'block',
    )
  ) {
    problems.push(`${where}: self mode ops should target self`);
  }
}

function validateEnemies(data: GameData, problems: string[]): void {
  const seen = new Set<string>();
  for (const [id, e] of Object.entries(data.content.enemies)) {
    if (e.id !== id) problems.push(`enemy '${id}': key does not match id`);
    if (!ID_RE.test(id)) problems.push(`enemy '${id}': id must be camelCase`);
    if (!(e.maxHp > 0)) problems.push(`enemy '${id}': maxHp must be positive`);
    if (!e.tier) problems.push(`enemy '${id}': missing tier`);
    if (e.pattern.length === 0) problems.push(`enemy '${id}': empty pattern`);
    for (const it of e.pattern) validateIntent(e, it, seen, data, problems);
    if (e.nextPhase) {
      const next = data.content.enemies[e.nextPhase.enemy];
      if (!next) problems.push(`enemy '${id}': nextPhase '${e.nextPhase.enemy}' missing`);
      else if (next.nextPhase)
        problems.push(`enemy '${id}': phase chain deeper than 2 is not supported`);
      for (const s of e.nextPhase.spawn ?? []) {
        if (!data.content.enemies[s.enemy])
          problems.push(`enemy '${id}': phase spawn '${s.enemy}' missing`);
      }
    }
  }
}

function slotEnemies(enc: EncounterDef): string[] {
  return [...enc.slots.map((s) => s.enemy), ...(enc.ambush ? [enc.ambush.enemy] : [])];
}

interface ActRules {
  /** Prefix for problem messages ('' for Act I). */
  prefix: string;
  firstEliteFloor: number;
  /** The floor bands must reach at least `minLastFloor - 1`. */
  minLastFloor: number;
  eventCount: number;
  scumCount: number;
}

function validateEncounters(data: GameData, problems: string[]): void {
  const { content, encounters } = data;
  for (const [id, enc] of Object.entries(encounters)) {
    const where = `encounter '${id}'`;
    if (enc.id !== id) problems.push(`${where}: key does not match id`);
    if (enc.slots.length < 1 || enc.slots.length > 5)
      problems.push(`${where}: needs 1-5 starting enemies`);
    for (const s of enc.slots) {
      if (!content.enemies[s.enemy]) problems.push(`${where}: unknown enemy '${s.enemy}'`);
      if (![1, 2, 3].includes(s.rank)) problems.push(`${where}: bad rank ${s.rank}`);
    }
    if (enc.ambush) {
      if (!content.enemies[enc.ambush.enemy]) problems.push(`${where}: unknown ambush enemy`);
      if (!Number.isInteger(enc.ambush.turn) || enc.ambush.turn < 2)
        problems.push(`${where}: ambush turn must be >= 2`);
    }
  }
}

/** Every encounter and enemy must be reachable from some act. */
function validateOrphans(data: GameData, problems: string[]): void {
  const { content, encounters } = data;
  const used = new Set<string>();
  for (const tables of [data.tables, data.act2.tables]) {
    for (const list of [...Object.values(tables.fight), ...Object.values(tables.elite)])
      for (const w of list) used.add(w.id);
    used.add(tables.boss);
  }
  // events may start fights
  for (const ev of [...data.events, ...data.act2.events]) {
    for (const ch of ev.choices) {
      for (const eff of ch.effects) if (eff.kind === 'fight') used.add(eff.encounter);
    }
  }
  for (const id of Object.keys(encounters)) {
    if (!used.has(id)) problems.push(`encounter '${id}': orphan (no table or event refers to it)`);
  }
  // no orphan enemies
  const enemyUse = new Set<string>();
  for (const enc of Object.values(encounters)) for (const e of slotEnemies(enc)) enemyUse.add(e);
  for (const e of Object.values(content.enemies)) {
    if (e.nextPhase) {
      enemyUse.add(e.nextPhase.enemy);
      for (const s of e.nextPhase.spawn ?? []) enemyUse.add(s.enemy);
    }
    for (const it of e.pattern)
      for (const op of it.ops) if (op.op === 'spawn') enemyUse.add(op.enemy);
  }
  for (const id of Object.keys(content.enemies)) {
    if (!enemyUse.has(id)) problems.push(`enemy '${id}': orphan (no encounter uses it)`);
  }
}

function validateTables(
  data: GameData,
  tables: EncounterTables,
  { prefix, firstEliteFloor }: ActRules,
  problems: string[],
): void {
  const { content, encounters } = data;
  const refs: Array<[string, string, 'normal' | 'elite' | 'boss']> = [];
  for (const [kind, bands] of [
    ['fight', tables.fight],
    ['elite', tables.elite],
  ] as const) {
    for (const [band, list] of Object.entries(bands)) {
      for (const w of list) {
        refs.push([`${prefix}tables.${kind}.${band}`, w.id, kind === 'fight' ? 'normal' : 'elite']);
        if (!(w.weight > 0))
          problems.push(`${prefix}tables.${kind}.${band}: weight of '${w.id}' must be positive`);
      }
    }
  }
  refs.push([`${prefix}tables.boss`, tables.boss, 'boss']);
  for (const [where, id, tier] of refs) {
    const enc = encounters[id];
    if (!enc) {
      problems.push(`${where}: unresolvable encounter '${id}'`);
      continue;
    }
    const tiers = enc.slots.map((s) => content.enemies[s.enemy]?.tier);
    const has = (t: string) => tiers.includes(t as 'normal');
    if (tier === 'normal' && (has('elite') || has('boss')))
      problems.push(`${where}: '${id}' holds an elite/boss`);
    if (tier === 'elite' && !has('elite')) problems.push(`${where}: '${id}' has no elite enemy`);
    if (tier === 'elite' && has('boss')) problems.push(`${where}: '${id}' holds a boss`);
    if (tier === 'boss' && !has('boss')) problems.push(`${where}: '${id}' has no boss enemy`);
  }
  // the act boss fights in two phases
  const phased = encounters[tables.boss]?.slots.some((s) => {
    const first = content.enemies[s.enemy];
    const next = first?.nextPhase;
    return first?.tier === 'boss' && next && content.enemies[next.enemy]?.tier === 'boss';
  });
  if (!phased) problems.push(`${prefix}tables.boss: '${tables.boss}' needs a second boss phase`);
  for (const band of ['early', 'mid', 'late'] as const) {
    if (tables.fight[band].length === 0) problems.push(`${prefix}tables.fight.${band}: empty`);
  }
  if (tables.elite.early.length > 0)
    problems.push(`${prefix}tables.elite.early: no elites before floor ${firstEliteFloor}`);
  if (tables.elite.mid.length === 0 || tables.elite.late.length === 0)
    problems.push(`${prefix}tables.elite: mid and late need elites`);
}

/** Bands cover the floors below the boss contiguously. */
function validateBands(bands: FloorBandDef[], rules: ActRules, problems: string[]): void {
  const { prefix, firstEliteFloor, minLastFloor } = rules;
  if (bands.map((b) => b.band).join() !== 'early,mid,late')
    problems.push(`${prefix}floor bands must be early, mid, late in that order`);
  let next = 1;
  for (const b of bands) {
    if (b.from !== next || b.to < b.from)
      problems.push(`${prefix}floor band '${b.band}': gap or overlap at ${b.from}-${b.to}`);
    next = b.to + 1;
  }
  const early = bands.find((b) => b.band === 'early');
  if (early && early.to >= firstEliteFloor)
    problems.push(
      `${prefix}floor band early must end before floor ${firstEliteFloor} (no elite before it)`,
    );
  if (next < minLastFloor)
    problems.push(`${prefix}floor bands end at ${next - 1}; need to reach ${minLastFloor - 1}`);
}

function validateAct(
  data: GameData,
  tables: EncounterTables,
  bands: FloorBandDef[],
  events: EventDef[],
  rules: ActRules,
  problems: string[],
): void {
  validateTables(data, tables, rules, problems);
  validateBands(bands, rules, problems);
  validateEvents(data, events, rules, problems);
}

function checkEffect(eff: RunEffect, where: string, data: GameData, problems: string[]): void {
  const heroes = data.content.heroes;
  switch (eff.kind) {
    case 'hpPct':
    case 'hpFlat':
    case 'maxHp':
      if (eff.hero !== 'all' && !heroes[eff.hero])
        problems.push(`${where}: unknown hero '${eff.hero}'`);
      break;
    case 'relic':
      if (!data.relics.some((r) => r.id === eff.relic))
        problems.push(`${where}: unknown relic '${eff.relic}'`);
      break;
    case 'card': {
      const c = data.content.cards[eff.card];
      if (!c) problems.push(`${where}: unknown card '${eff.card}'`);
      break;
    }
    case 'fight':
      if (!data.encounters[eff.encounter])
        problems.push(`${where}: unknown encounter '${eff.encounter}'`);
      break;
    case 'scrap':
    case 'dread':
      if (!Number.isInteger(eff.amount))
        problems.push(`${where}: ${eff.kind} amount must be an integer`);
      break;
    default:
      break;
  }
}

function validateEvents(
  data: GameData,
  events: EventDef[],
  { prefix, eventCount, scumCount }: ActRules,
  problems: string[],
): void {
  const ids = new Set<string>();
  let scum = 0;
  for (const ev of events) {
    const where = `${prefix}event '${ev.id}'`;
    if (ids.has(ev.id)) problems.push(`${where}: duplicate id`);
    ids.add(ev.id);
    if (!ev.title || !ev.text) problems.push(`${where}: missing title or text`);
    if (ev.speaker === 'scumMaster') scum += 1;
    if (ev.choices.length < 2) problems.push(`${where}: needs at least 2 choices`);
    const cids = new Set<string>();
    for (const ch of ev.choices) {
      const cw = `${where} choice '${ch.id}'`;
      if (cids.has(ch.id)) problems.push(`${cw}: duplicate id`);
      cids.add(ch.id);
      if (!ch.label || !ch.result) problems.push(`${cw}: missing label or result`);
      let cost = 0;
      for (const eff of ch.effects) {
        checkEffect(eff, cw, data, problems);
        if (eff.kind === 'scrap' && eff.amount < 0) cost -= eff.amount;
      }
      if (cost > 0 && (ch.minScrap ?? 0) < cost)
        problems.push(`${cw}: costs ${cost} scrap but minScrap is ${ch.minScrap ?? 0}`);
    }
  }
  if (events.length !== eventCount)
    problems.push(`${prefix}expected ${eventCount} events, found ${events.length}`);
  if (scum !== scumCount)
    problems.push(`${prefix}expected ${scumCount} Scum Master events, found ${scum}`);
}

function validateTrigger(
  t: NonNullable<RelicDef['triggers']>[number],
  where: string,
  data: GameData,
  problems: string[],
): void {
  if (!TRIGGERS.includes(t.trigger)) problems.push(`${where}: unknown trigger '${t.trigger}'`);
  for (const k of ['every', 'perTurn'] as const) {
    const n = t[k];
    if (n !== undefined && !(Number.isInteger(n) && n >= 1))
      problems.push(`${where}: ${k} must be a positive integer`);
  }
  if (t.minCost !== undefined && !(Number.isInteger(t.minCost) && t.minCost >= 0))
    problems.push(`${where}: minCost must be a non-negative integer`);
  if (t.cardRange !== undefined && !RANGES.includes(t.cardRange))
    problems.push(`${where}: unknown cardRange '${t.cardRange}'`);
  if (t.trigger !== 'onCardPlay' && (t.minCost !== undefined || t.cardRange !== undefined))
    problems.push(`${where}: card filters only apply to onCardPlay`);
  if (t.owner !== undefined && !Object.hasOwn(data.content.heroes, t.owner))
    problems.push(`${where}: unknown owner '${t.owner}'`);
  if (!t.ops.length) problems.push(`${where}: trigger has no ops`);
  for (const op of t.ops) {
    validateOp(op, { where, content: data.content, hasChosen: false, problems });
  }
}

function validateRelicsShop(data: GameData, problems: string[]): void {
  const ids = new Set<string>();
  for (const r of data.relics) {
    const where = `relic '${r.id}'`;
    if (ids.has(r.id)) problems.push(`${where}: duplicate id`);
    ids.add(r.id);
    if (!r.name || !r.text || !r.flavour) problems.push(`${where}: missing name/text/flavour`);
    if (!RELIC_ICON_IDS.includes(r.icon)) problems.push(`${where}: unknown icon '${r.icon}'`);
    if (!r.combatStart?.length && !Object.keys(r.modifiers ?? {}).length && !r.triggers?.length)
      problems.push(`${where}: has no effect`);
    for (const t of r.triggers ?? []) validateTrigger(t, where, data, problems);
    for (const k of Object.keys(r.modifiers ?? {})) {
      if (!MODIFIERS.includes(k)) problems.push(`${where}: unknown modifier '${k}'`);
    }
    for (const op of r.combatStart ?? []) {
      validateOp(op, { where, content: data.content, hasChosen: false, problems });
    }
  }
  if (data.relics.length !== 14) problems.push(`expected 14 relics, found ${data.relics.length}`);
  const { shop } = data;
  const p = shop.cardPrice;
  if (!(p.common > 0 && p.common < p.uncommon && p.uncommon < p.rare))
    problems.push('shop: card prices must ascend by rarity');
  const rp = shop.relicPrice;
  if (!(rp.common > 0 && rp.common < rp.uncommon && rp.uncommon < rp.rare))
    problems.push('shop: relic prices must ascend by rarity');
  if (!(shop.removeCard.base > 0 && shop.removeCard.step >= 0))
    problems.push('shop: bad card-removal price');
  if (shop.scumMasterLines.length < 2) problems.push('shop: needs Scum Master lines');
  if (data.shrine.length < 3) problems.push('shrine: needs at least 3 options');
  const sids = new Set<string>();
  for (const s of data.shrine) {
    if (sids.has(s.id)) problems.push(`shrine '${s.id}': duplicate id`);
    sids.add(s.id);
    if (s.effects.length === 0) problems.push(`shrine '${s.id}': no effects`);
    for (const eff of s.effects) checkEffect(eff, `shrine '${s.id}'`, data, problems);
  }
}

/** Returns a list of problems; empty means the data is consistent. */
export function validateData(data: GameData): string[] {
  const problems: string[] = [];
  validateHeroes(data, problems);
  validateCards(data, problems);
  validateEnemies(data, problems);
  validateElites(data, problems);
  validateEncounters(data, problems);
  validateOrphans(data, problems);
  validateAct(
    data,
    data.tables,
    data.bands,
    data.events,
    {
      prefix: '',
      firstEliteFloor: 4,
      minLastFloor: 13,
      eventCount: 6,
      scumCount: 2,
    },
    problems,
  );
  const { act2 } = data;
  validateAct(
    data,
    act2.tables,
    act2.bands,
    act2.events,
    {
      prefix: 'act2.',
      firstEliteFloor: 3,
      minLastFloor: 10,
      eventCount: 4,
      scumCount: 1,
    },
    problems,
  );
  const shared = act2.events.filter((e) => data.events.some((x) => x.id === e.id));
  for (const e of shared) problems.push(`event '${e.id}': id used in both acts`);
  validateRelicsShop(data, problems);
  return problems;
}
