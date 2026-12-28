import { describe, expect, it } from 'vitest';
import { GAME_DATA } from '../src/data';
import type { Intent, IntentMode, Unit } from '../src/engine';
import { OVERHEAT_DAMAGE, OVERHEAT_LIMIT, cardCost } from '../src/engine';
import { newCombat, type CombatController } from '../src/ui/combat/controller';
import {
  cardNotes,
  constraints,
  dreadNote,
  dreadState,
  intentDetail,
  ruleLong,
  ruleShort,
} from '../src/ui/combat/hud-info';

const fight = (id = 'swarmPack', seed = 'intent-hud'): CombatController =>
  newCombat(GAME_DATA.content, GAME_DATA.encounters, id, seed);

const enemy = (ctl: CombatController, i = 0): Unit =>
  ctl.st.units.filter((u) => u.side === 'enemy')[i];
const hero = (ctl: CombatController, id: string): Unit => {
  const u = ctl.st.units.find((x) => x.id === id);
  if (!u) throw new Error(`no hero ${id}`);
  return u;
};
const pattern = (enemyId: string, name: string): Intent => {
  const found = GAME_DATA.content.enemies[enemyId].pattern.find((i) => i.name === name);
  if (!found) throw new Error(`no intent ${name}`);
  return found;
};
/** Everything the HUD helpers could possibly disturb: state and the RNG stream. */
const snap = (ctl: CombatController): string => JSON.stringify(ctl.st);

/** Put a real intent from the content tables on the first enemy. */
function arm(ctl: CombatController, enemyId: string, name: string): Unit {
  const u = enemy(ctl);
  u.intent = pattern(enemyId, name);
  return u;
}

describe('target rules per Intent.mode', () => {
  const cases: [IntentMode, string, string, RegExp][] = [
    ['front', 'skitterling', 'Bite', /rank 1/],
    ['random', 'spitter', 'Acid Spit', /at random/],
    ['lowestHp', 'spitter', 'Weak-Point Gob', /lowest HP/],
    ['rank', 'burrower', 'Erupt', /rank 2 or 3/],
    ['all', 'arcPylon', 'Arc Surge', /every standing hero/],
    ['self', 'spitter', 'Gather', /only itself/],
    ['ally', 'wardenDrone', 'Shield Ally', /other enemy/],
  ];
  it.each(cases)('%s names the rule, never a victim', (mode, enemyId, name, long) => {
    const intent = pattern(enemyId, name);
    expect(intent.mode).toBe(mode);
    expect(ruleLong(intent)).toMatch(long);
    expect(ruleShort(intent).length).toBeGreaterThan(3);
    for (const text of [ruleLong(intent), ruleShort(intent)]) {
      expect(text).not.toMatch(/Bastion|Ferrum|Nine/);
    }
  });

  it('covers every mode the data uses', () => {
    const used = new Set<IntentMode>();
    for (const e of Object.values(GAME_DATA.content.enemies))
      for (const i of e.pattern) used.add(i.mode);
    expect([...used].sort()).toEqual(cases.map((c) => c[0]).sort());
  });

  it('states constraints from the board: melee vs hover, taunt, guard, crit', () => {
    const ctl = fight();
    const bite = pattern('skitterling', 'Bite');
    expect(constraints(ctl.st, bite).join(' ')).toMatch(
      /Nine hovers and cannot be hit while a grounded hero stands/,
    );
    hero(ctl, 'bastion').statuses.taunt = 1;
    expect(constraints(ctl.st, bite).join(' ')).toMatch(/Taunt: Bastion/);
    hero(ctl, 'ferrum').statuses.guard = 1;
    expect(constraints(ctl.st, bite).join(' ')).toMatch(/Guard: Adept Ferrum/);
    expect(constraints(ctl.st, pattern('sentryTurret', 'Fire')).join(' ')).toMatch(/Critical/);
    // Not applicable: the unit hits only itself or an ally.
    expect(constraints(ctl.st, pattern('spitter', 'Gather'))).toEqual([]);
  });
});

describe('intent chips and detail', () => {
  it('shows amount x hits for multi-hit attacks', () => {
    const ctl = fight();
    const u = arm(ctl, 'vaultWarden', 'Rail Volley');
    expect(ctl.intentChips(u)[0]).toMatchObject({ kind: 'attack', value: 6, hits: 2 });
    expect(ctl.intentChips(u)[0].text).toBe('6 \u00D72 dmg');
    expect(intentDetail(ctl.st, u)?.lines[0]).toMatch(/Damage 6 \u00D7 2 hits/);
  });

  it('names the status in compound attacks', () => {
    const ctl = fight();
    const u = arm(ctl, 'spitter', 'Acid Spit');
    const chips = ctl.intentChips(u);
    expect(chips.map((c) => c.kind)).toEqual(['attack', 'debuff']);
    expect(chips[1]).toMatchObject({ status: 'corrode', value: 2, text: 'Corrode 2' });
    const d = intentDetail(ctl.st, u);
    expect(d?.rule).toBe('Random hero');
    expect(d?.lines.join(' ')).toMatch(/Applies Corrode 2/);
  });

  it('distinguishes Bite from Acid Spit', () => {
    const ctl = fight('spitterNest');
    const bite = intentDetail(ctl.st, enemy(ctl, 0));
    const spitter = ctl.st.units.find((u) => u.defId === 'spitter') as Unit;
    const spit = intentDetail(ctl.st, spitter);
    expect(bite?.title).toMatch(/Bite/);
    expect(bite?.rule).toBe('Front hero');
    expect(spit?.title).toMatch(/Acid Spit/);
    expect(spit?.rule).toBe('Random hero');
  });

  it('distinguishes a summon', () => {
    const ctl = fight();
    const u = arm(ctl, 'broodMother', 'Birth Brood');
    expect(ctl.intentChips(u)[0]).toMatchObject({ kind: 'summon', text: 'Summons Skitterling' });
    const d = intentDetail(ctl.st, u);
    expect(d?.rule).toBe('Summons');
    expect(d?.lines[0]).toMatch(/Summons Skitterling in rank 1/);
  });

  it('distinguishes a skipped action (stun / overheat)', () => {
    const ctl = fight();
    const u = arm(ctl, 'skitterling', 'Bite');
    u.statuses.stun = 1;
    expect(ctl.intentChips(u)).toMatchObject([{ kind: 'skip', text: 'Skips' }]);
    expect(intentDetail(ctl.st, u)).toMatchObject({ skip: true, rule: 'Skips its action' });
    delete u.statuses.stun;
    u.statuses.overheat = 2;
    expect(ctl.intentChips(u)[0].kind).toBe('skip');
  });

  it('shown damage equals what the engine deals (Strength, Weak, hits)', () => {
    for (const [owner, name, strength, weak] of [
      ['vaultWarden', 'Rail Volley', 0, false],
      ['carapaceBrute', 'Slam', 3, false],
      ['carapaceBrute', 'Slam', 0, true],
      ['carapaceBrute', 'Gore', 2, true],
    ] as const) {
      const ctl = fight();
      const u = arm(ctl, owner, name);
      if (strength) u.statuses.strength = strength;
      if (weak) u.statuses.weak = 1;
      // Leave one legal victim and one attacker so the engine outcome is unambiguous.
      for (const o of ctl.st.units) if (o.side === 'enemy' && o.id !== u.id) o.dead = true;
      hero(ctl, 'ferrum').downed = true;
      hero(ctl, 'nine').downed = true;
      const bastion = hero(ctl, 'bastion');
      const shown = ctl.intentChips(u).find((c) => c.kind === 'attack');
      expect(shown).toBeDefined();
      const total = (shown?.value ?? 0) * (shown?.hits ?? 1);
      const before = bastion.hp;
      ctl.endTurn();
      expect(before - bastion.hp, `${owner} ${name}`).toBe(total);
    }
  });

  it('is read-only: no state change and no RNG draw', () => {
    const ctl = fight();
    const before = snap(ctl);
    for (const u of ctl.st.units) {
      ctl.intentChips(u);
      intentDetail(ctl.st, u);
    }
    ctl.hand();
    for (const v of ctl.hand()) cardNotes(ctl.st, v.def, v.owner, v.cost);
    dreadNote(ctl.st.dread);
    expect(snap(ctl)).toBe(before);
  });
});

describe('Bastion costs (Recoil, Heat, overheat)', () => {
  const siege = (ctl: CombatController) => {
    const bastion = hero(ctl, 'bastion');
    const def = GAME_DATA.content.cards.siegeFist;
    return { bastion, def, notes: () => cardNotes(ctl.st, def, bastion, def.cost) };
  };

  it('explains Recoil bypassing Block and Heat 0 -> 1 before play', () => {
    const ctl = fight();
    const { notes } = siege(ctl);
    const lines = notes().lines;
    expect(lines[0]).toMatch(/Recoil 5: Bastion loses 5 INT\. Block does not stop it/);
    expect(lines[1]).toBe(`Heat 0/${OVERHEAT_LIMIT} \u2192 1/${OVERHEAT_LIMIT}.`);
    expect(lines.join(' ')).toMatch(/overheat \(reset to 0, 6 damage, skip next turn\)/);
    expect(lines.join(' ')).not.toMatch(/OVERHEAT:/);
  });

  it('warns about the overheat threshold and matches the engine at Heat 4', () => {
    const ctl = fight();
    const { bastion, notes } = siege(ctl);
    bastion.heat = 4;
    const text = notes().lines.join(' ');
    expect(text).toMatch(/Heat 4\/5 \u2192 5\/5/);
    expect(text).toMatch(/OVERHEAT: Heat resets to 0, Bastion takes 6 damage that ignores Block/);
    expect(text).toMatch(/skips the next turn/);
    // Engine check on an identical fight: same card, same state, real play.
    const real = fight();
    const rb = hero(real, 'bastion');
    rb.heat = 4;
    rb.block = 20; // Recoil and overheat both ignore Block
    const view = real.hand().find((v) => v.def.id === 'siegeFist') ?? injectSiege(real);
    const hpBefore = rb.hp;
    const target = real.targetsFor(view)[0];
    expect(real.play(view, target.id).ok).toBe(true);
    expect(rb.hp).toBe(hpBefore - 5 - OVERHEAT_DAMAGE);
    expect(rb.heat).toBe(0);
    expect(rb.statuses.overheat).toBe(1);
    expect(OVERHEAT_DAMAGE).toBe(6);
  });

  it('matches the engine at Heat 0 (no overheat) and with relic-reduced Recoil', () => {
    for (const [cut, recoil] of [
      [0, 5],
      [2, 3],
      [10, 1],
    ] as const) {
      const ctl = fight();
      ctl.st.mods = { ...(ctl.st.mods ?? {}), recoilReduction: cut } as typeof ctl.st.mods;
      const { notes } = siege(ctl);
      expect(notes().lines[0]).toMatch(new RegExp(`^Recoil ${recoil}:`));
      const rb = hero(ctl, 'bastion');
      const before = rb.hp;
      const view = ctl.hand().find((v) => v.def.id === 'siegeFist') ?? injectSiege(ctl);
      ctl.play(view, ctl.targetsFor(view)[0].id);
      expect(before - rb.hp).toBe(recoil);
      expect(rb.heat).toBe(1);
    }
  });

  it('warns when Recoil would down Bastion', () => {
    const ctl = fight();
    const { bastion, notes } = siege(ctl);
    bastion.hp = 5;
    expect(notes().lines.join(' ')).toMatch(/would leave Bastion at 0 INT, downed/);
  });

  it('plain cards carry no notes', () => {
    const ctl = fight();
    const strike = GAME_DATA.content.cards.pistonStrike;
    expect(cardNotes(ctl.st, strike, hero(ctl, 'bastion'), strike.cost)).toEqual({
      costNote: '',
      lines: [],
    });
  });

  it('reports a modified cost from an Affliction and agrees with the engine', () => {
    const ctl = fight();
    const bastion = hero(ctl, 'bastion');
    bastion.affliction = 'terror';
    const view = ctl.hand().find((v) => v.owner?.id === 'bastion' && typeof v.cost === 'number');
    expect(view).toBeDefined();
    if (!view) return;
    expect(view.cost).toBe(cardCost(ctl.st, view.card));
    expect(view.cost).toBe((view.def.cost as number) + 1);
    expect(view.costNote).toMatch(/Terror/);
    // An unafflicted hero's card has no note.
    const other = ctl.hand().find((v) => v.owner?.id !== 'bastion' && typeof v.cost === 'number');
    expect(other?.costNote ?? '').toBe('');
  });

  it('never annotates an X-cost card', () => {
    const ctl = fight();
    const def = { ...GAME_DATA.content.cards.pistonStrike, cost: 'X' as const };
    expect(cardNotes(ctl.st, def, hero(ctl, 'bastion'), 'X').costNote).toBe('');
  });
});

describe('Dread text', () => {
  it('says zero in words, with the threshold and consequence', () => {
    expect(dreadState(0)).toBe('Calm');
    const t = dreadNote(0);
    expect(t).toMatch(/Calm/);
    expect(t).toMatch(/100 more/);
    expect(t).toMatch(/Affliction/);
  });
  it('escalates by state and ends at 100', () => {
    expect([1, 49, 50, 79, 80, 99].map(dreadState)).toEqual([
      'Uneasy',
      'Uneasy',
      'Rising',
      'Rising',
      'Critical',
      'Critical',
    ]);
    expect(dreadNote(99)).toMatch(/1 more/);
    expect(dreadNote(100)).toMatch(/Full/);
  });
});

/** Siege Fist may not be drawn on this seed; add a real instance without touching the deck. */
function injectSiege(ctl: CombatController) {
  const iid = 9001;
  ctl.st.hand.push({ iid, cardId: 'siegeFist', owner: 'bastion' });
  ctl.st.energy = 3;
  const v = ctl.hand().find((x) => x.card.iid === iid);
  if (!v) throw new Error('siegeFist not in hand');
  return v;
}
