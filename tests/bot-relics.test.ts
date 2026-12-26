import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { createCombat, createRun, heroFor, OVERHEAT_LIMIT } from '../src/engine/combat';
import type { ActiveRelicTrigger, CardDef, CombatState, Content } from '../src/engine/types';
import { scoreOption } from '../src/sim/bot';
import { testContent } from './fixtures';

/** The bot scores a relic by what the engine actually pays for the play, so each case here is
 *  "score with the relic" minus "score without it" for the same board. */
function relic(id: string): ActiveRelicTrigger[] {
  const r = data.relics.find((x) => x.id === id)!;
  return r.triggers!.map((t) => ({ ...t, id, name: r.name }));
}

function board(card: Partial<CardDef>, foes = 2, content: Content = testContent()): CombatState {
  content.cards.probe = {
    id: 'probe',
    name: 'probe',
    owner: 'bastion',
    cost: 0,
    range: 'none',
    target: 'none',
    ops: [],
    count: 0,
    ...card,
  };
  const st = createCombat(
    content,
    createRun(content, 'bot-relics'),
    Array.from({ length: foes }, (_, i) => ({ enemy: 'skitterling', rank: (i + 1) as 1 | 2 | 3 })),
  );
  st.hand = [{ iid: 999, cardId: 'probe', owner: 'bastion' }];
  return st;
}

function payoff(st: CombatState, id: string): number {
  const card = st.hand[0];
  const without = scoreOption({ ...st, relics: [] }, card, undefined);
  return scoreOption({ ...st, relics: relic(id) }, card, undefined) - without;
}

const aoe: Partial<CardDef> = { ops: [{ op: 'damage', target: 'allFoes', amount: 50 }] };

describe('bot relic scoring follows engine trigger order and suppression', () => {
  it('pays Vulture Claw nothing extra for the death that ends the fight', () => {
    const killing = (dying: number) => {
      const st = board(aoe, 3);
      st.units.filter((u) => u.side === 'enemy').forEach((u, i) => (u.hp = i < dying ? 1 : 500));
      return payoff(st, 'vultureClaw');
    };
    expect(killing(1)).toBeGreaterThan(0);
    expect(killing(2)).toBeGreaterThan(killing(1));
    // A third payout would add to the score. A survivor also takes the granted Strength.
    expect(killing(3)).toBeLessThanOrEqual(killing(2));
  });

  it('credits nothing for a card-play or exhaust relic once the card ends the fight', () => {
    for (const [id, extra] of [
      ['bulwarkDynamo', { cost: 2 }],
      ['reliquaryCenser', { exhaust: true }],
    ] as const) {
      const st = board({ ...aoe, ...extra });
      st.units.filter((u) => u.side === 'enemy').forEach((u) => (u.hp = 1));
      st.units.filter((u) => u.side === 'hero').forEach((u) => (u.hp = 1));
      expect(payoff(st, id), id).toBe(0);
    }
  });

  it('credits no Slag Capacitor when the overheating card already ended the fight', () => {
    const st = board({ ops: [...aoe.ops!, { op: 'heat', target: 'self', amount: 1 }] });
    heroFor(st, 'bastion')!.heat = OVERHEAT_LIMIT - 1;
    st.units.filter((u) => u.side === 'enemy').forEach((u) => (u.hp = 1));
    expect(payoff(st, 'slagCapacitor')).toBe(0);
  });

  it('credits Censer for a power, which exhausts without saying so', () => {
    const st = board({ power: { trigger: 'turnStart', ops: [] } });
    st.units.filter((u) => u.side === 'hero').forEach((u) => (u.hp = 1));
    expect(payoff(st, 'reliquaryCenser')).toBeGreaterThan(0);
  });

  it('credits Metronome for the Dread a phase change raises', () => {
    const content = testContent();
    content.enemies.skitterling = {
      ...content.enemies.skitterling,
      nextPhase: { enemy: 'spit', dread: 10 },
    };
    const st = board(aoe, 1, content);
    st.units.filter((u) => u.side === 'enemy').forEach((u) => (u.hp = 1));
    expect(payoff(st, 'dreadMetronome')).toBeGreaterThan(0);
  });

  it('leaves the live combat untouched', () => {
    const st = board(aoe, 3);
    st.relics = relic('vultureClaw');
    const before = JSON.stringify({ ...st, content: null });
    scoreOption(st, st.hand[0], undefined);
    expect(JSON.stringify({ ...st, content: null })).toBe(before);
  });
});
