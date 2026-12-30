import { describe, expect, it } from 'vitest';
import { createCombat, createRun, enemies, endTurn, playCard } from '../src/engine/combat';
import type { CardInstance, CombatState, Content } from '../src/engine/types';
import { buildGameData } from '../src/data';
import { ENCOUNTERS } from '../src/data/encounters';
import { validateElites } from '../src/data/validate-elites';
import { CombatController } from '../src/ui/combat/controller';
import { eliteRuleLine, intentDetail } from '../src/ui/combat/hud-info';

function contentWithTestCards(): Content {
  const content = buildGameData().content;
  content.cards.testMelee = {
    id: 'testMelee',
    name: 'Test Melee',
    owner: 'bastion',
    cost: 1,
    range: 'melee',
    target: 'enemy',
    count: 3,
    ops: [{ op: 'damage', target: 'chosen', amount: 8 }],
  };
  content.cards.testRanged = {
    id: 'testRanged',
    name: 'Test Ranged',
    owner: 'ferrum',
    cost: 1,
    range: 'ranged',
    target: 'enemy',
    count: 3,
    ops: [{ op: 'damage', target: 'chosen', amount: 8 }],
  };
  content.cards.testChip = {
    id: 'testChip',
    name: 'Test Chip',
    owner: 'ferrum',
    cost: 1,
    range: 'ranged',
    target: 'enemy',
    count: 5,
    ops: [{ op: 'damage', target: 'chosen', amount: 1 }],
  };
  content.cards.testCorrode = {
    id: 'testCorrode',
    name: 'Test Corrode',
    owner: 'ferrum',
    cost: 1,
    range: 'ranged',
    target: 'enemy',
    count: 1,
    ops: [{ op: 'applyStatus', target: 'chosen', status: 'corrode', stacks: 1 }],
  };
  return content;
}

function make(slots: Parameters<typeof createCombat>[2], seed = 'elite-test') {
  const content = contentWithTestCards();
  const run = createRun(content, seed);
  const st = createCombat(content, run, slots);
  for (const u of st.units) if (u.side === 'hero') u.hp = u.maxHp = 999;
  return { content, run, st };
}

function give(st: CombatState, cardId: string, energy = 5, iid = 1): CardInstance {
  const card: CardInstance = { iid, cardId, owner: st.content.cards[cardId].owner };
  st.hand = [card];
  st.energy = energy;
  return card;
}

describe('elite signature rules', () => {
  it('Reactive Plating: Turn-1 start Block, melee mitigation and replating, ranged bypass', () => {
    const { st } = make([
      { enemy: 'carapaceBrute', rank: 1 },
      { enemy: 'skitterling', rank: 2 },
    ]);
    const brute = enemies(st).find((u) => u.defId === 'carapaceBrute')!;
    expect(brute.block).toBe(6);
    expect(st.log.some((e) => e.type === 'eliteRule' && e.rule === 'reactive-plating')).toBe(true);
    const hpBefore = brute.hp;
    const r = playCard(st, give(st, 'testMelee'), brute.id);
    expect(r.ok).toBe(true);
    // 8 - 3 mitigation = 5, absorbed by Block 6: hp unchanged, then +2 replating (leftover 1 + 2).
    expect(brute.hp).toBe(hpBefore);
    expect(brute.block).toBe(3);
    // Second melee hit that turn: no mitigation, no replating (8 - 3 leftover Block).
    const r2 = playCard(st, give(st, 'testMelee', 3, 2), brute.id);
    expect(r2.ok).toBe(true);
    expect(brute.hp).toBe(hpBefore - 5);
    expect(brute.block).toBe(0);
    // Ranged hits are not mitigated: fresh 6 Block absorbs 6 of 8, hp drops 2.
    st.units.forEach((u) => (u.block = u.defId === 'carapaceBrute' ? 6 : u.block));
    const r3 = playCard(st, give(st, 'testRanged', 3, 3), brute.id);
    expect(r3.ok).toBe(true);
    expect(brute.block).toBe(0);
    expect(brute.hp).toBe(hpBefore - 7);
  });

  it('Reactive Plating: Corrode counterplay strips the start-turn Block', () => {
    const { st } = make([{ enemy: 'carapaceBrute', rank: 1 }]);
    const brute = enemies(st)[0];
    expect(brute.block).toBe(6);
    playCard(st, give(st, 'testCorrode'), brute.id);
    expect(brute.statuses.corrode).toBe(1);
    // Corrode shaves 1 off the +2 replating (and the start Block is untouched here):
    // 8-3=5 absorbed by 6 leaves 1, plus corroded replating 1 = 2.
    const hpBefore = brute.hp;
    playCard(st, give(st, 'testMelee', 3, 2), brute.id);
    expect(brute.hp).toBe(hpBefore);
    expect(brute.block).toBe(2);
  });

  it('Brood Frenzy: ally death chips through Block', () => {
    const { st } = make(ENCOUNTERS.motherAndBrood.slots);
    const mother = enemies(st).find((u) => u.defId === 'broodMother')!;
    expect(eliteRuleLine(st, mother)).toContain('Inactive (1 ally)');
    mother.block = 10;
    const motherHp = mother.hp;
    const skitter = enemies(st).find((u) => u.defId === 'skitterling')!;
    skitter.hp = 1;
    playCard(st, give(st, 'testRanged'), skitter.id);
    expect(skitter.dead).toBe(true);
    expect(mother.hp).toBe(motherHp - 4);
    expect(mother.block).toBe(10);
    expect(eliteRuleLine(st, mother)).toContain('Inactive (0 allies)');
  });

  it('Brood Frenzy reports a loss, not a +4 bonus, when an ally falls', () => {
    const { st } = make(ENCOUNTERS.motherAndBrood.slots);
    const skitter = enemies(st).find((u) => u.defId === 'skitterling')!;
    skitter.hp = 1;
    expect(playCard(st, give(st, 'testRanged'), skitter.id).ok).toBe(true);
    const trigger = st.log.find((e) => e.type === 'eliteRule' && e.rule === 'brood-frenzy');
    expect(trigger?.amount).toBe(-4);
  });

  it('Brood Frenzy: Strength stacks with allies and decays when cleared', () => {
    const { st } = make(ENCOUNTERS.motherCourt.slots);
    const mother = enemies(st).find((u) => u.defId === 'broodMother')!;
    expect(eliteRuleLine(st, mother)).toContain('Active (2 allies)');
    endTurn(st);
    expect(mother.statuses.strength).toBe(2); // +2 frenzy (decay applies next round)
    endTurn(st);
    expect(mother.statuses.strength).toBe(3); // +2 frenzy, -1 held decay
    // Clear every other enemy, then end a turn: decay only.
    for (const u of [...st.units]) {
      if (u.side === 'enemy' && !u.dead && u.id !== mother.id) u.hp = 1;
    }
    for (const u of [...st.units]) {
      if (u.side === 'enemy' && !u.dead && u.id !== mother.id)
        playCard(st, give(st, 'testRanged', 5, u.id.length + 9), u.id);
    }
    endTurn(st);
    expect(mother.statuses.strength ?? 0).toBe(2); // decay only after clearing summons
  });

  it('Crematory Rebuke: only the 4th card shields, and it shields against that card', () => {
    const { st } = make(ENCOUNTERS.custodianWatch.slots);
    const knight = enemies(st).find((u) => u.defId === 'ossifiedKnight')!;
    knight.hp = knight.maxHp = 999;
    const hpBefore = knight.hp;
    for (let i = 1; i <= 5; i++) {
      const r = playCard(st, give(st, 'testChip', 5, i), knight.id);
      expect(r.ok).toBe(true);
      if (i <= 3) expect(knight.block).toBe(0);
      if (i === 4) expect(knight.block).toBe(4); // 5 granted, 1 absorbed by card #4 itself
    }
    expect(knight.block).toBe(3); // card #5: no re-trigger
    expect(knight.hp).toBe(hpBefore - 3);
    // Turn reset: the 4th card shields again next turn.
    endTurn(st);
    const hp2 = knight.hp;
    for (let i = 1; i <= 4; i++) {
      const r = playCard(st, give(st, 'testChip', 5, 10 + i), knight.id);
      expect(r.ok).toBe(true);
      if (i <= 3) expect(knight.block).toBe(0);
      if (i === 4) expect(knight.block).toBe(4);
    }
    expect(knight.hp).toBe(hp2 - 3);
  });

  it('Dread Resonance: Block + live +2 chip at Dread 50, dropping below 50', () => {
    const content = contentWithTestCards();
    const run = createRun(content, 'weaver-test');
    run.dread = 50;
    const ctl = new CombatController(content, ENCOUNTERS.weaverChoir, run);
    const weaver = ctl.st.units.find((u) => u.defId === 'psalmWeaver')!;
    expect(weaver.block).toBe(5);
    const chips = ctl.intentChips(weaver);
    const dmg = chips.find((c) => c.kind === 'attack');
    expect(dmg).toBeDefined();
    const base = (weaver.intent!.ops.find((o) => o.op === 'damage') as { amount: number }).amount;
    expect(dmg!.value).toBe(base + 2);
    expect(intentDetail(ctl.st, weaver)!.lines.join(' ')).toContain(
      'Dread Resonance: Active (+2 dmg)',
    );
    ctl.st.dread = 49;
    expect(intentDetail(ctl.st, weaver)!.lines.join(' ')).toContain(
      'Dread Resonance: Active (Block granted at turn start; Dread now < 50)',
    );
    expect(eliteRuleLine(ctl.st, weaver)).toContain('Block granted at turn start');
    // Live drop: intent chip loses the +2 when Dread falls below 50.
    expect(ctl.intentChips(weaver).find((c) => c.kind === 'attack')!.value).toBe(base);
  });

  it('Dread Resonance: resolved attack adds the live +2 damage', () => {
    const slots = [{ enemy: 'psalmWeaver', rank: 1 as const }];
    const makeAt = (dread: number) => {
      const content = contentWithTestCards();
      const run = createRun(content, `weaver-attack-${dread}`);
      run.dread = dread;
      const st = createCombat(content, run, slots);
      for (const u of st.units) if (u.side === 'hero') u.hp = u.maxHp = 999;
      return st;
    };
    const hpLoss = (st: CombatState): number => {
      const before = st.units.filter((u) => u.side === 'hero').reduce((a, u) => a + u.hp, 0);
      endTurn(st);
      return before - st.units.filter((u) => u.side === 'hero').reduce((a, u) => a + u.hp, 0);
    };
    const high = hpLoss(makeAt(50));
    const low = hpLoss(makeAt(0));
    expect(high).toBe(low + 2);
  });

  it('rejects malformed eliteRule data on elites and non-elites', () => {
    const base = buildGameData();
    const clone = () => JSON.parse(JSON.stringify(base)) as typeof base;
    const cases: Array<[string, (data: ReturnType<typeof clone>) => void, string]> = [
      [
        'missing elite rule on elite',
        (d) => delete (d.content.enemies.carapaceBrute as { eliteRule?: unknown }).eliteRule,
        "enemy 'carapaceBrute': elite needs an eliteRule",
      ],
      [
        'blank id',
        (d) => {
          d.content.enemies.carapaceBrute!.eliteRule!.id = '   ';
        },
        "enemy 'carapaceBrute': eliteRule needs non-empty id/name/summary",
      ],
      [
        'non-string name',
        (d) => {
          (d.content.enemies.carapaceBrute!.eliteRule as unknown as { name: unknown }).name = 42;
        },
        "enemy 'carapaceBrute': eliteRule needs non-empty id/name/summary",
      ],
      [
        'bad kind',
        (d) => {
          (d.content.enemies.psalmWeaver!.eliteRule as unknown as { kind: unknown }).kind = 'bogus';
        },
        "enemy 'psalmWeaver': eliteRule has bad kind 'bogus'",
      ],
      [
        'non-string dreadAt',
        (d) => {
          (d.content.enemies.psalmWeaver!.eliteRule as unknown as { dreadAt: unknown }).dreadAt =
            '50';
        },
        "enemy 'psalmWeaver': eliteRule.dreadAt is invalid for dreadThreshold",
      ],
      [
        'dreadAt mismatch',
        (d) => {
          d.content.enemies.psalmWeaver!.eliteRule!.dreadAt = 60;
        },
        "enemy 'psalmWeaver': eliteRule.dreadAt must equal threshold",
      ],
      [
        'malformed rule on a non-elite',
        (d) => {
          d.content.enemies.skitterling!.eliteRule = {
            id: 'x',
            name: 'X',
            summary: '',
            kind: 'meleePlating',
            startTurnBlock: 1,
            damageDelta: -1,
            blockGain: 1,
          };
        },
        "enemy 'skitterling': eliteRule needs non-empty id/name/summary",
      ],
    ];
    for (const [label, mutate, expected] of cases) {
      const d = clone();
      mutate(d);
      const problems: string[] = [];
      validateElites(d, problems);
      expect(problems.join('\n'), label).toContain(expected);
    }
    const clean: string[] = [];
    validateElites(base, clean);
    expect(clean).toEqual([]);
  });

  it('is deterministic for the same seed', () => {
    const a = make(
      [
        { enemy: 'carapaceBrute', rank: 1 },
        { enemy: 'skitterling', rank: 2 },
      ],
      'det',
    );
    const b = make(
      [
        { enemy: 'carapaceBrute', rank: 1 },
        { enemy: 'skitterling', rank: 2 },
      ],
      'det',
    );
    expect(a.st.log).toEqual(b.st.log);
    expect(enemies(a.st).map((u) => u.block)).toEqual(enemies(b.st).map((u) => u.block));
  });
});
