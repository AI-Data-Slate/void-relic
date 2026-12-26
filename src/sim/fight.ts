import {
  createEncounter,
  createRun,
  endEncounterTurn,
  finishCombat,
  playEncounterCard,
  rngInt,
  rngShuffle,
  seedRng,
  type CardInstance,
  type CombatState,
  type EncounterDef,
} from '../engine';
import type { GameData } from '../data/types';
import { relicSetup } from '../game/relics';
import type { Journey } from '../game/types';
import { chooseAction } from './bot';

export interface Entry {
  /** Party HP at fight start as a fraction of max (default 1). */
  hpFrac?: number;
  dread?: number;
  /** `drafted`: starter deck plus a seeded draft of reward cards and upgrades. */
  deck?: 'starter' | 'drafted';
  /** Size of the draft (defaults `DRAFT_PICKS` / `DRAFT_UPGRADES`). */
  picks?: number;
  upgrades?: number;
  /** Number of seeded relics the party holds. */
  relics?: number;
}

export interface FightResult {
  won: boolean;
  turns: number;
  /** HP lost to enemy attacks, Bleed and Recoil (not netted against healing). */
  damageTaken: number;
  /** Subset of `damageTaken` that the party inflicted on itself (Recoil, Overheat). */
  recoil: number;
  healed: number;
  downed: number;
  endDread: number;
}

export const DRAFT_PICKS = 8;
export const DRAFT_UPGRADES = 3;

/** A plausible mid-run deck: starter + seeded reward picks (no card thrice) + upgrades. */
export function draftDeck(
  data: GameData,
  seed: string,
  picks = DRAFT_PICKS,
  upgrades = DRAFT_UPGRADES,
): CardInstance[] {
  const rng = seedRng(`draft:${seed}`);
  const run = createRun(data.content, seed);
  const deck = run.deck;
  const pool = [...data.pools.common, ...data.pools.uncommon, ...data.pools.rare];
  const weights = [
    ...data.pools.common.map(() => 3),
    ...data.pools.uncommon.map(() => 2),
    ...data.pools.rare.map(() => 1),
  ];
  const total = weights.reduce((a, b) => a + b, 0);
  let iid = deck.length;
  for (let i = 0; i < picks; i++) {
    let roll = rngInt(rng, total);
    let k = 0;
    while (roll >= weights[k]) roll -= weights[k++];
    const id = pool[k];
    if (deck.filter((c) => c.cardId === id).length >= 2) {
      i -= 1;
      continue;
    }
    deck.push({ iid: iid++, cardId: id, owner: data.content.cards[id].owner });
  }
  const upgradable = deck.filter((c) => data.upgrades[c.cardId]);
  rngShuffle(rng, upgradable);
  for (const c of upgradable.slice(0, upgrades)) c.cardId = data.upgrades[c.cardId];
  return deck;
}

/** `count` distinct relics, chosen by the fight seed. */
export function draftRelics(data: GameData, seed: string, count: number): string[] {
  const ids = data.relics.map((r) => r.id);
  rngShuffle(seedRng(`relics:${seed}`), ids);
  return ids.slice(0, count);
}

export function runFight(
  data: GameData,
  enc: EncounterDef,
  seed: string,
  entry: Entry = {},
): FightResult {
  const run = createRun(data.content, seed);
  if (entry.deck === 'drafted') run.deck = draftDeck(data, seed, entry.picks, entry.upgrades);
  for (const h of run.heroes) {
    h.hp = Math.max(1, Math.round(data.content.heroes[h.id].maxHp * (entry.hpFrac ?? 1)));
  }
  run.dread = entry.dread ?? 0;
  const st = createEncounter(data.content, run, enc);
  // `relicSetup` reads nothing of the journey but its relics.
  if (entry.relics)
    relicSetup(data, { relics: draftRelics(data, seed, entry.relics) } as Journey)(st);
  let guard = 0;
  while (st.phase === 'player' && guard++ < 5000) {
    const pick = chooseAction(st);
    if (pick) {
      const res = playEncounterCard(st, pick.card, pick.targetId);
      if (!res.ok) endEncounterTurn(st, enc);
    } else {
      endEncounterTurn(st, enc);
    }
  }
  return summarise(st, run);
}

function summarise(st: CombatState, run: ReturnType<typeof createRun>): FightResult {
  const heroIds = new Set(st.units.filter((u) => u.side === 'hero').map((u) => u.id));
  let damageTaken = 0;
  let recoil = 0;
  let healed = 0;
  let downed = 0;
  for (const ev of st.log) {
    const id = String(ev.id ?? '');
    const amount = typeof ev.amount === 'number' ? ev.amount : 0;
    if (!heroIds.has(id)) continue;
    if (ev.type === 'damage' || ev.type === 'bleed') damageTaken += amount;
    else if (ev.type === 'recoil') {
      damageTaken += amount;
      recoil += amount;
    } else if (ev.type === 'heal' || ev.type === 'repair') healed += amount;
    else if (ev.type === 'down') downed += 1;
  }
  finishCombat(run, st);
  return {
    won: st.phase === 'won',
    turns: st.turn,
    damageTaken,
    recoil,
    healed,
    downed,
    endDread: st.dread,
  };
}
