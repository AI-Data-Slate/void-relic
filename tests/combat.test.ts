import { describe, expect, it } from 'vitest';
import type { CardInstance, Unit } from '../src/engine/types';
import {
  DREAD_MAX,
  OVERHEAT_LIMIT,
  REPAIR_CAP,
  cardCost,
  createCombat,
  createRun,
  endTurn,
  enemies,
  evalValue,
  heroFor,
  heroes,
  heroesLeft,
  playCard,
  playFailure,
  raiseDread,
  spawnEnemy,
  unitById,
} from '../src/engine/combat';
import { testContent } from './fixtures';

function newCombat(seed = 'test') {
  const content = testContent();
  const run = createRun(content, seed);
  return { content, run, st: createCombat(content, run, [{ enemy: 'skitterling', rank: 1 }]) };
}

function cardIn(content: ReturnType<typeof testContent>, id: string): CardInstance {
  const def = content.cards[id];
  return { iid: 0, cardId: def.id, owner: def.owner };
}

function give(st: ReturnType<typeof createCombat>, card: CardInstance, energy = 3) {
  st.hand = [card];
  st.energy = energy;
}

describe('deck / draw', () => {
  it('starts the player turn with 5 cards and 3 energy', () => {
    const { st } = newCombat();
    expect(st.energy).toBe(3);
    expect(st.hand).toHaveLength(5);
  });

  it('the starter deck is a fresh shuffle each combat (deterministic per seed)', () => {
    const { st: s1 } = newCombat('golden');
    const { st: s2 } = newCombat('golden');
    expect(s1.draw.map((c) => c.cardId)).toEqual(s2.draw.map((c) => c.cardId));
  });
});

describe('energy / cost', () => {
  it('deducts a card cost from energy', () => {
    const { content, st } = newCombat();
    const c = cardIn(content, 'strike');
    give(st, c);
    const target = enemies(st)[0];
    const r = playCard(st, c, target.id);
    expect(r.ok).toBe(true);
    expect(st.energy).toBe(2);
  });

  it('declines a card that costs more than remaining energy', () => {
    const { content, st } = newCombat();
    const c = cardIn(content, 'siegeFist');
    give(st, c, 1);
    expect(playFailure(st, c, enemies(st)[0]?.id)).toBe('energy');
  });

  it('spends all energy on X cost and scales damage per X', () => {
    const { content, st } = newCombat();
    const c = cardIn(content, 'bigX');
    give(st, c, 3);
    const target = enemies(st)[0];
    target.hp = target.maxHp = 999;
    const hpBefore = target.hp;
    const r = playCard(st, c, target.id);
    expect(r.ok).toBe(true);
    expect(st.energy).toBe(0);
    expect(target.hp).toBe(hpBefore - 30);
  });

  it('perHeat scales damage off the actor heat', () => {
    const { content, st } = newCombat();
    const c = cardIn(content, 'thermalVent');
    const bastion = heroFor(st, 'bastion')!;
    bastion.heat = 2;
    give(st, c);
    const target = enemies(st)[0];
    const hpBefore = target.hp;
    playCard(st, c, target.id);
    expect(target.hp).toBe(hpBefore - 8);
  });
});

describe('ranges / rank legality', () => {
  it('melee is legal from rank 1–2, illegal from rank 3', () => {
    const { content, st } = newCombat();
    // meleeHit is owned by Bastion (rank 1) — legal.
    const bastionCard = cardIn(content, 'meleeHit');
    give(st, bastionCard);
    expect(playFailure(st, bastionCard, enemies(st)[0]?.id)).toBeNull();

    // A rank-3 hero holding a melee card is blocked.
    const nineCard: CardInstance = { iid: 999, cardId: 'meleeHit', owner: 'nine' };
    give(st, nineCard);
    expect(playFailure(st, nineCard, enemies(st)[0]?.id)).toBe('meleeRank');
  });

  it('ranged is legal from any rank', () => {
    const { content, st } = newCombat();
    const c = cardIn(content, 'strike'); // Ferrum rank 2, ranged
    give(st, c);
    expect(playFailure(st, c, enemies(st)[0]?.id)).toBeNull();
  });

  it('a hovering hero (Nine) is immune to melee-only enemy intents while someone stands', () => {
    const { st } = newCombat();
    const nine = heroFor(st, 'nine')!;
    const bastion = heroFor(st, 'bastion')!;
    // A melee-only intent (skitterling bite) must never target the hovering Nine
    // while Bastion and Ferrum are still on the ground.
    const foe = spawnEnemy(st, 'skitterling', 1);
    foe.intent = { ...st.content.enemies.skitterling.pattern[0], mode: 'random' };
    const nineHp = nine.hp;
    endTurn(st);
    expect(nine.hp).toBe(nineHp);
    expect(bastion.hp).toBeLessThan(bastion.maxHp);
    // When the last grounded hero is down, melee finally reaches the hovering Nine.
    const alone = newCombat();
    const os = heroFor(alone.st, 'nine')!;
    alone.st.units
      .filter((u) => u.side === 'hero' && u.id !== 'nine')
      .forEach((u) => (u.downed = true));
    const last = spawnEnemy(alone.st, 'skitterling', 1);
    last.intent = { ...alone.st.content.enemies.skitterling.pattern[0], mode: 'random' };
    const before = os.hp;
    endTurn(alone.st);
    expect(os.hp).toBeLessThan(before);
  });
});

describe('damage modifiers', () => {
  it('strength adds and vulnerable multiplies incoming', () => {
    const { content, st } = newCombat();
    const foe = enemies(st)[0];
    const h = heroFor(st, 'ferrum')!;
    h.statuses.strength = 2;
    foe.statuses.vulnerable = 2;
    const c = cardIn(content, 'strike');
    give(st, c);
    const before = foe.hp;
    playCard(st, c, foe.id);
    // (6 + 2) * 1.5 = 12
    expect(foe.hp).toBe(before - 12);
  });

  it('weak reduces outgoing damage', () => {
    const { content, st } = newCombat();
    const foe = enemies(st)[0];
    const h = heroFor(st, 'ferrum')!;
    h.statuses.weak = 1;
    const c = cardIn(content, 'strike');
    give(st, c);
    const before = foe.hp;
    playCard(st, c, foe.id);
    // 6 - ceil(6*0.25)=2 -> 4
    expect(foe.hp).toBe(before - 4);
  });

  it('block absorbs damage before HP', () => {
    const { content, st } = newCombat();
    const foe = enemies(st)[0];
    foe.block = 3;
    const c = cardIn(content, 'strike');
    give(st, c);
    const before = foe.hp;
    playCard(st, c, foe.id);
    // 6 dmg, 3 blocked, 3 hp
    expect(foe.hp).toBe(before - 3);
    expect(foe.block).toBe(0);
  });
});

describe('recoil / heat / overheat', () => {
  it('recoil ignores block', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.block = 999;
    const c = cardIn(content, 'siegeFist');
    give(st, c);
    const hpBefore = bastion.hp;
    const r = playCard(st, c, enemies(st)[0]?.id);
    expect(r.ok).toBe(true);
    expect(bastion.hp).toBe(hpBefore - 5); // Recoil 5
    expect(bastion.block).toBe(999); // untouched
  });

  it('heat is capped at OVERHEAT_LIMIT and triggers overheat', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    const c = cardIn(content, 'siegeFist');
    const foe = enemies(st)[0];
    foe.hp = foe.maxHp = 999;
    const hpBefore = bastion.hp;
    // Each Siege Fist adds 1 heat; need OVERHEAT_LIMIT plays to overflow.
    for (let i = 0; i < OVERHEAT_LIMIT; i++) {
      st.hand = [{ ...c, iid: 100 + i }];
      st.energy = 3;
      playCard(st, { ...c, iid: 100 + i }, foe.id);
    }
    expect(st.log.some((e) => e.type === 'overheat')).toBe(true);
    expect(bastion.heat).toBe(0); // reset
    expect(bastion.statuses.overheat).toBe(1); // stunned next turn
    // Overheat deals 6 direct damage on top of 5 recoils.
    expect(bastion.hp).toBe(hpBefore - (OVERHEAT_LIMIT * 5 + 6));
  });

  it('overheated hero skips the next turn only', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    const foe = enemies(st)[0];
    foe.hp = foe.maxHp = 999;
    const c = cardIn(content, 'siegeFist');
    for (let i = 0; i < OVERHEAT_LIMIT; i++) {
      st.hand = [{ ...c, iid: 100 + i }];
      st.energy = 3;
      playCard(st, { ...c, iid: 100 + i }, foe.id);
    }
    endTurn(st);
    expect(bastion.skipping).toBe(true);
    const card: CardInstance = { iid: 500, cardId: 'meleeHit', owner: 'bastion' };
    give(st, card);
    expect(playFailure(st, card, foe.id)).toBe('stunned');
    endTurn(st);
    expect(bastion.skipping).toBe(false);
  });
});

describe('repair / heal split', () => {
  it('repair restores machine integrity', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.hp = 10;
    const c = cardIn(content, 'repair');
    give(st, c);
    const r = playCard(st, c, bastion.id);
    expect(r.ok).toBe(true);
    expect(bastion.hp).toBe(17);
    expect(bastion.repaired).toBe(7);
  });

  it('repair respects the per-fight cap (no overheal)', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.hp = 10;
    bastion.repaired = REPAIR_CAP;
    const c = cardIn(content, 'repair');
    give(st, c);
    playCard(st, c, bastion.id);
    expect(bastion.hp).toBe(10);
  });

  it('repair never overheals past max HP', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.hp = bastion.maxHp - 1;
    const c = cardIn(content, 'repair');
    give(st, c);
    playCard(st, c, bastion.id);
    expect(bastion.hp).toBe(bastion.maxHp);
    expect(bastion.repaired).toBe(1);
  });

  it('heal does not target machines', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    const c = cardIn(content, 'inject'); // flesh-only
    give(st, c);
    expect(playFailure(st, c, bastion.id)).toBe('badTarget');
  });

  it('heal restores flesh HP', () => {
    const { content, st } = newCombat();
    const ferrum = heroFor(st, 'ferrum')!;
    ferrum.hp = 30;
    const c = cardIn(content, 'inject');
    give(st, c);
    const r = playCard(st, c, ferrum.id);
    expect(r.ok).toBe(true);
    expect(ferrum.hp).toBe(36);
  });
});

describe('downed -> Grief', () => {
  it('a downed hero cannot play cards (Grief)', () => {
    const { content, st } = newCombat();
    const ferrum = heroFor(st, 'ferrum')!;
    ferrum.downed = true;
    const c = cardIn(content, 'strike');
    give(st, c);
    expect(playFailure(st, c, enemies(st)[0]?.id)).toBe('grief');
  });

  it('a hero reaching 0 HP becomes downed', () => {
    const { st } = newCombat();
    const ferrum = heroFor(st, 'ferrum')!;
    ferrum.hp = 1;
    for (const e of enemies(st)) e.dead = true;
    const turret = spawnEnemy(st, 'turret', 1);
    turret.intent = {
      id: 't',
      name: 'Snipe',
      mode: 'rank',
      ranks: [2],
      ops: [{ op: 'damage', target: 'chosen', amount: 8 }],
    };
    endTurn(st);
    expect(ferrum.downed).toBe(true);
  });

  it('lose condition when all heroes are downed', () => {
    const { st } = newCombat();
    for (const h of heroes(st)) {
      h.downed = true;
      h.hp = 0;
    }
    endTurn(st);
    expect(st.phase).toBe('lost');
  });
});

describe('taunt / guard redirect', () => {
  it('taunt redirects a single-target enemy attack to the taunter', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.statuses.taunt = 1;
    const ferrum = heroFor(st, 'ferrum')!;
    const hpBefore = ferrum.hp;
    const foe = spawnEnemy(st, 'skitterling', 1);
    foe.intent = { ...st.content.enemies.skitterling.pattern[0] }; // 4 dmg front
    // Front target would be Bastion (rank 1) anyway; force a random/lower target instead.
    foe.intent.mode = 'random';
    void content;
    endTurn(st);
    // Taunt redirects to Bastion, so Ferrum takes none.
    expect(ferrum.hp).toBe(hpBefore);
    expect(bastion.statuses.taunt).toBeUndefined(); // consumed at turn end
  });

  it('guard redirects a hit aimed at an ally to the guard', () => {
    const { st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.statuses.guard = 1;
    bastion.block = 100;
    const ferrum = heroFor(st, 'ferrum')!;
    const hpBefore = ferrum.hp;
    const foe = spawnEnemy(st, 'skitterling', 1);
    foe.intent = { ...st.content.enemies.skitterling.pattern[0], mode: 'random' };
    // Make Ferrum rank the only hittable non-guard (Nine hovers melee-immune).
    endTurn(st);
    // The hit aimed at Ferrum redirects to Bastion's block.
    expect(ferrum.hp).toBe(hpBefore);
    expect(bastion.block).toBeLessThan(100);
  });
});

describe('statuses lifecycle', () => {
  it('round statuses lose one stack per round, not the whole status', () => {
    const { st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.statuses.strength = 3;
    bastion.statuses.vulnerable = 1;
    endTurn(st);
    expect(bastion.statuses.strength).toBe(2);
    expect(bastion.statuses.vulnerable).toBeUndefined();
  });

  it('weak on an enemy still applies to its attack this round', () => {
    const { st } = newCombat();
    const foe = enemies(st)[0];
    foe.statuses.weak = 1;
    const target = heroFor(st, 'bastion')!;
    const before = target.hp;
    endTurn(st);
    expect(before - target.hp).toBe(3); // 4 - ceil(4*0.25) = 3
  });

  it('enemy self-strength survives into its next attack', () => {
    const { st } = newCombat();
    for (const e of enemies(st)) e.dead = true;
    const turret = spawnEnemy(st, 'turret', 1);
    turret.step = 1; // Charge next
    turret.statuses = {};
    turret.intent = st.content.enemies.turret.pattern[1];
    endTurn(st); // Charge: +2 strength, applied this enemy turn so it does not decay yet
    expect(turret.statuses.strength).toBe(2);
  });

  it('a debuff applied by an enemy intent survives into the next player turn', () => {
    const { st } = newCombat();
    for (const e of enemies(st)) e.dead = true;
    const spit = spawnEnemy(st, 'spit', 1);
    spit.intent = st.content.enemies.spit.pattern[0];
    endTurn(st);
    expect(st.phase).toBe('player');
    const afflicted = heroes(st).filter((h) => (h.statuses.corrode ?? 0) > 0);
    expect(afflicted).toHaveLength(1);
    expect(afflicted[0].statuses.corrode).toBe(1);
  });

  it('an enemy-applied debuff then decays after the following enemy turn', () => {
    const { st } = newCombat();
    for (const e of enemies(st)) e.dead = true;
    const spit = spawnEnemy(st, 'spit', 1);
    spit.intent = st.content.enemies.spit.pattern[0];
    endTurn(st);
    const hit = heroes(st).find((h) => (h.statuses.corrode ?? 0) > 0)!;
    endTurn(st); // held before this enemy turn, so it decays now (re-hit may restack)
    const stacks = hit.statuses.corrode ?? 0;
    expect(stacks).toBeLessThanOrEqual(1);
  });

  it('hand is discarded at end of turn and redrawn to 5', () => {
    const { st } = newCombat();
    const total = st.draw.length + st.hand.length;
    for (const e of enemies(st)) e.hp = e.maxHp = 999;
    endTurn(st);
    expect(st.hand).toHaveLength(5);
    // Deck conservation: nothing is created or destroyed across piles.
    expect(st.draw.length + st.discard.length + st.hand.length).toBe(total);
  });

  it('negative dread reduces the meter', () => {
    const { content, st } = newCombat();
    st.dread = 50;
    const c = cardIn(content, 'calming');
    give(st, c);
    playCard(st, c);
    expect(st.dread).toBe(35);
  });

  it('corrode shreds block gained and decays', () => {
    const { content, st } = newCombat();
    const bastion = heroFor(st, 'bastion')!;
    bastion.statuses.corrode = 3;
    const c = cardIn(content, 'shield'); // 7 block
    give(st, c);
    playCard(st, c, bastion.id);
    expect(bastion.block).toBe(4);
    endTurn(st);
    expect(bastion.statuses.corrode).toBe(2);
  });

  it('multi-hit stops once the target is dead (one death event)', () => {
    const { content, st } = newCombat();
    const foe = enemies(st)[0];
    foe.hp = 3;
    const c = cardIn(content, 'volley');
    give(st, c);
    playCard(st, c, foe.id);
    expect(st.log.filter((e) => e.type === 'death')).toHaveLength(1);
  });

  it('taunt does not redirect area attacks', () => {
    const { st } = newCombat();
    for (const e of enemies(st)) e.dead = true;
    const foe = spawnEnemy(st, 'skitterling', 1);
    foe.intent = {
      id: 'aoe',
      name: 'Sweep',
      mode: 'all',
      ops: [{ op: 'damage', target: 'allFoes', amount: 3 }],
    };
    heroFor(st, 'bastion')!.statuses.taunt = 1;
    const ferrum = heroFor(st, 'ferrum')!;
    const before = ferrum.hp;
    endTurn(st);
    expect(before - ferrum.hp).toBe(3);
  });

  it('an overheated enemy skips one turn, then recovers', () => {
    const { st } = newCombat();
    const foe = enemies(st)[0];
    foe.statuses.overheat = 1;
    const bastion = heroFor(st, 'bastion')!;
    const before = bastion.hp;
    endTurn(st);
    expect(bastion.hp).toBe(before);
    expect(foe.statuses.overheat).toBeUndefined();
  });

  it('hero stun loses one stack per skipped turn', () => {
    const { st } = newCombat();
    const ferrum = heroFor(st, 'ferrum')!;
    ferrum.statuses.stun = 2;
    for (const e of enemies(st)) e.hp = e.maxHp = 999;
    endTurn(st);
    expect(ferrum.skipping).toBe(true);
    expect(ferrum.statuses.stun).toBe(1);
  });

  it('unit ids cannot collide', () => {
    const { st } = newCombat();
    const a = spawnEnemy(st, 'skitterling', 1);
    const b = spawnEnemy(st, 'skitterling', 2);
    expect(a.id).not.toBe(b.id);
    expect(a.id).toContain('#');
  });

  it('bleed ticks then decrements', () => {
    const { st } = newCombat();
    const foe = enemies(st)[0];
    foe.statuses.bleed = 3;
    const before = foe.hp;
    endTurn(st);
    if (!foe.dead) {
      expect(foe.statuses.bleed).toBe(2);
    } else {
      expect(foe.hp).toBeLessThan(before);
    }
  });

  it('stun decrements each turn', () => {
    const { st } = newCombat();
    const foe = enemies(st)[0];
    foe.statuses.stun = 2;
    endTurn(st);
    if (!foe.dead) expect(foe.statuses.stun).toBe(1);
  });
});

describe('dread / afflictions', () => {
  it('dread rises toward the cap and triggers an affliction at 100', () => {
    const { st } = newCombat();
    raiseDread(st, 500);
    // Affliction grants immediately at 100 and eases dread back, so it lands below max.
    expect(st.dread).toBeLessThanOrEqual(DREAD_MAX);
    expect(heroes(st).some((h) => h.affliction)).toBe(true);
  });

  it('reaching max dread grants an affliction and eases back', () => {
    const { st } = newCombat();
    raiseDread(st, DREAD_MAX);
    const afflicted = heroes(st).filter((h) => h.affliction);
    expect(afflicted.length).toBe(1);
    expect(st.dread).toBeLessThanOrEqual(DREAD_MAX - 20);
  });
});

describe('victory', () => {
  it('wins when all enemies are dead', () => {
    const { st } = newCombat();
    for (const e of enemies(st)) {
      e.dead = true;
      e.hp = 0;
    }
    // Any turn resolution realises there are no enemies.
    endTurn(st);
    expect(st.phase).toBe('won');
  });
});

describe('event log', () => {
  it('emits ordered, typed events', () => {
    const { content, st } = newCombat();
    const foe = enemies(st)[0];
    const c = cardIn(content, 'strike');
    give(st, c);
    playCard(st, c, foe.id);
    const types = st.log.map((e) => e.type);
    expect(types).toContain('play');
    expect(types).toContain('damage');
    expect(st.log.every((e) => typeof e.type === 'string')).toBe(true);
  });
});

describe('helpers', () => {
  it('cardCost', () => {
    const { content, st } = newCombat();
    expect(cardCost(st, cardIn(content, 'strike'))).toBe(1);
    expect(cardCost(st, cardIn(content, 'bigX'))).toBe(0);
  });

  it('evalValue perX and perHeat', () => {
    const actor = { heat: 3 } as Unit;
    expect(evalValue(actor, 2, { perX: 10 })).toBe(20);
    expect(evalValue(actor, 0, { perHeat: 4 })).toBe(12);
    expect(evalValue(actor, 0, 7)).toBe(7);
  });

  it('unitById resolves units', () => {
    const { st } = newCombat();
    expect(unitById(st, 'bastion')).toBe(heroFor(st, 'bastion'));
    expect(heroesLeft(st)).toBe(3);
  });
});
