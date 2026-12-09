import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../src/data';
import { failureText, newCombat } from '../src/ui/combat/controller';
import { layoutOrder } from '../src/ui/combat/stage';
import { placeholderSvg } from '../src/ui/combat/puppet';

const fight = (id = 'swarmPack', seed = 'ui-test') =>
  newCombat(GAME_DATA.content, GAME_DATA.encounters, id, seed);

describe('combat controller', () => {
  it('starts with a full hand and telegraphed intents', () => {
    const ctl = fight();
    expect(ctl.hand()).toHaveLength(5);
    const enemies = ctl.st.units.filter((u) => u.side === 'enemy');
    expect(enemies).toHaveLength(3);
    for (const e of enemies) expect(ctl.intentChips(e).length).toBeGreaterThan(0);
    // Skitterling Bite: 4 damage to the front.
    expect(ctl.intentChips(enemies[0])[0]).toMatchObject({ kind: 'attack', value: 4 });
  });

  it('offers only legal targets and plays through the engine', () => {
    const ctl = fight();
    const view = ctl.hand().find((v) => v.def.target === 'enemy' && !v.failure);
    expect(view).toBeDefined();
    if (!view) return;
    const targets = ctl.targetsFor(view);
    expect(targets.length).toBeGreaterThan(0);
    expect(targets.every((u) => u.side === 'enemy')).toBe(true);
    const before = ctl.logLength;
    const out = ctl.play(view, targets[0].id);
    expect(out.ok).toBe(true);
    expect(out.events.length).toBe(ctl.logLength - before);
    expect(out.events.some((e) => e.type === 'play')).toBe(true);
    expect(ctl.st.hand.some((c) => c.iid === view.card.iid)).toBe(false);
  });

  it('explains why a card is unplayable', () => {
    const ctl = fight();
    ctl.st.energy = 0;
    const view = ctl.hand().find((v) => v.cost !== 0);
    expect(view?.failure).toBe('energy');
    expect(failureText(view as NonNullable<typeof view>)).toMatch(/energy/i);
    ctl.st.energy = 3;
    const bastion = ctl.st.units.find((u) => u.id === 'bastion');
    if (bastion) bastion.downed = true;
    const grief = ctl.hand().find((v) => v.def.owner === 'bastion');
    if (grief) expect(grief.failure).toBe('grief');
  });

  it('ends the turn, redraws and advances', () => {
    const ctl = fight();
    const out = ctl.endTurn();
    expect(out.ok).toBe(true);
    expect(ctl.st.turn).toBe(2);
    expect(ctl.hand()).toHaveLength(5);
    expect(out.events.some((e) => e.type === 'intent')).toBe(true);
  });

  it('lays heroes out rank 3..1 and enemies rank 1..n', () => {
    const ctl = fight();
    expect(layoutOrder(ctl.st.units, 'hero').map((u) => u.id)).toEqual([
      'nine',
      'ferrum',
      'bastion',
    ]);
    const ranks = layoutOrder(ctl.st.units, 'enemy').map((u) => u.rank);
    expect(ranks).toEqual([...ranks].sort());
  });

  it('rejects an unknown encounter', () => {
    expect(() => fight('nope')).toThrow(/Unknown encounter/);
  });

  it('telegraphs the Vault Warden defensive opener as a block, not an attack', () => {
    // The boss's lead intent (formerly mislabeled "Target Lock") must read as a
    // self-defensive move so the shield + number are unambiguous to the player.
    const warden = GAME_DATA.content.enemies.vaultWarden;
    expect(warden.pattern[0].name).not.toMatch(/target lock/i);
    const ctl = fight('vaultWarden');
    const boss = ctl.st.units.find((u) => u.side === 'enemy');
    expect(boss).toBeDefined();
    const chips = ctl.intentChips(boss!);
    expect(chips[0]).toMatchObject({ kind: 'block', value: 10, label: 'Defend' });
  });

  it('placeholder puppets carry the named groups the animations target', () => {
    for (const id of ['bastion', 'ferrum', 'nine', 'skitterling', 'sentryTurret', 'unknownThing']) {
      const svg = placeholderSvg(id);
      expect(svg).toContain('id="head"');
      expect(svg).toContain('id="weapon"');
    }
  });
});
