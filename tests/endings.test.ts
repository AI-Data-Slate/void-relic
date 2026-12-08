import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { createEncounter, finishCombat, playEncounterCard, type CardInstance } from '../src/engine';
import { newJourney } from '../src/game/journey';
import { reachableNodes } from '../src/engine/map';

describe('boss encounter', () => {
  it('the Vault Warden bursts into the nest phase with Brood and extra Dread', () => {
    const run = newJourney(data, 'boss-phase').run;
    const st = createEncounter(data.content, run, data.encounters.vaultWarden);
    const boss = st.units.find((u) => u.side === 'enemy');
    expect(boss?.defId).toBe('vaultWarden');
    if (!boss) return;
    boss.hp = 1;
    boss.block = 0;
    const card: CardInstance = { iid: 999, cardId: 'voltShot', owner: 'ferrum' };
    st.hand = [card];
    st.energy = 3;
    expect(playEncounterCard(st, card, boss.id).ok).toBe(true);
    expect(st.log.some((e) => e.type === 'phase' && e.into === 'vaultNest')).toBe(true);
    expect(boss.defId).toBe('vaultNest');
    expect(boss.hp).toBe(70);
    expect(st.units.filter((u) => u.side === 'enemy' && u.defId === 'skitterling')).toHaveLength(2);
    expect(st.dread).toBeGreaterThanOrEqual(12);
    expect(st.phase).toBe('player');
  });
});

describe('run stats', () => {
  it('banks damage dealt and taken from the combat log', () => {
    const run = newJourney(data, 'stats').run;
    const st = createEncounter(data.content, run, data.encounters.swarmPack);
    const enemy = st.units.find((u) => u.side === 'enemy');
    const hero = st.units.find((u) => u.side === 'hero');
    if (!enemy || !hero) throw new Error('missing combatants');
    st.log.push(
      { type: 'damage', id: enemy.id, source: hero.id, amount: 8 },
      { type: 'damage', id: hero.id, source: enemy.id, amount: 5 },
      { type: 'recoil', id: hero.id, amount: 2 },
    );
    finishCombat(run, st);
    expect(run.stats.damageDealt).toBe(8);
    expect(run.stats.damageTaken).toBe(7);
    expect(run.fights).toBe(1);
  });
});

describe('debug short route', () => {
  it('puts a fight and the boss on consecutive floors, entered with real input', () => {
    const j = newJourney(data, 'short-route', 2);
    expect(j.map.floors).toHaveLength(2);
    expect(j.map.floors[0].every((n) => n.type === 'fight')).toBe(true);
    expect(j.map.floors[1].map((n) => n.type)).toEqual(['boss']);
    const first = reachableNodes(j.map, null)[0];
    expect(first.next).toContain(1);
  });
});
