import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../src/data';
import {
  createCombat,
  createEncounter,
  createRun,
  endTurn,
  heroFor,
  type CombatState,
  type Unit,
} from '../src/engine';
import { constraints } from '../src/ui/combat/hud-info';

const nine = (st: CombatState): Unit => {
  const u = heroFor(st, 'nine');
  if (!u) throw new Error('Nine is not in this fight');
  return u;
};

/** Only Nine stands; everyone else is downed, as in a last-hero stand. */
function nineAlone(st: CombatState): Unit {
  for (const u of st.units) if (u.side === 'hero' && u.defId !== 'nine') u.downed = true;
  const os = nine(st);
  os.hp = os.maxHp = 999; // isolate "can it hit her" from "can it kill her"
  os.block = 0;
  return os;
}

describe('hovering last hero', () => {
  it('two Reliquary Hounds hurt a lone Nine and the fight ends in a loss, not a stalemate', () => {
    const run = createRun(GAME_DATA.content, 'hounds-vs-nine');
    const st = createEncounter(GAME_DATA.content, run, GAME_DATA.encounters.houndProwl);
    const os = nineAlone(st);
    os.hp = os.maxHp = 25; // real HP: the hounds must actually finish the fight
    const before = os.hp;
    for (let i = 0; i < 12 && st.phase === 'player'; i++) endTurn(st);
    expect(os.hp).toBeLessThan(before);
    expect(st.phase).toBe('lost');
    expect(
      st.log.some((e) => e.type === 'lose' && !('reason' in e && e.reason === 'turnLimit')),
    ).toBe(true);
  });

  it('melee intents still never hit Nine while Bastion stands', () => {
    const run = createRun(GAME_DATA.content, 'bastion-guards-nine');
    const st = createCombat(GAME_DATA.content, run, [{ enemy: 'reliquaryHound', rank: 1 }]);
    const os = nine(st);
    const hound = st.units.find((u) => u.side === 'enemy');
    if (!hound) throw new Error('no hound');
    // Force the hound's melee bite on every turn; Bastion stays standing.
    hound.intent = GAME_DATA.content.enemies.reliquaryHound.pattern[0];
    const before = os.hp;
    for (let i = 0; i < 6; i++) {
      hound.intent = GAME_DATA.content.enemies.reliquaryHound.pattern[0];
      endTurn(st);
      if (st.phase !== 'player') break;
    }
    expect(os.hp).toBe(before);
    expect(heroFor(st, 'bastion')!.hp).toBeLessThan(heroFor(st, 'bastion')!.maxHp);
  });

  it('the intent preview warns that melee reaches Nine when nobody stands', () => {
    const run = createRun(GAME_DATA.content, 'preview-nine-alone');
    const st = createEncounter(GAME_DATA.content, run, GAME_DATA.encounters.houndProwl);
    const os = nine(st);
    const bite = GAME_DATA.content.enemies.reliquaryHound.pattern[0];
    expect(bite.melee).toBe(true);
    expect(constraints(st, bite).join(' ')).toMatch(/cannot be hit while a grounded hero stands/);
    for (const u of st.units) if (u.side === 'hero' && u.id !== os.id) u.downed = true;
    const text = constraints(st, bite).join(' ');
    expect(text).toMatch(/Os Capitis Nine hovers/);
    expect(text).toMatch(/this attack can reach Os Capitis Nine/);
  });

  it('every encounter can hurt a lone Nine within one full round of its patterns', () => {
    for (const enc of Object.values(GAME_DATA.encounters)) {
      const run = createRun(GAME_DATA.content, `lone-nine:${enc.id}`);
      const st = createEncounter(GAME_DATA.content, run, enc);
      const os = nineAlone(st);
      const cycles = Math.max(
        1,
        ...st.units
          .filter((u) => u.side === 'enemy')
          .map((u) => GAME_DATA.content.enemies[u.defId].pattern.length),
      );
      const before = os.hp;
      for (let i = 0; i < cycles && st.phase === 'player'; i++) endTurn(st);
      expect(os.hp, `${enc.id} (${enc.name}) could not hit Nine`).toBeLessThan(before);
    }
  });
});
