import { describe, expect, it } from 'vitest';
import {
  createCombat,
  createRun,
  endTurn,
  enemies,
  heroes,
  playCard,
  playFailure,
} from '../src/engine/combat';
import { testContent } from './fixtures';

/**
 * Golden test: a fixed seed and a fully scripted sequence of plays produce an
 * exact event-log snapshot. The determinism assert below guarantees the same
 * seed/widget script always reproduces the same log; the snapshot pins the
 * exact ordered event-type sequence, so an intentional engine change reads as a
 * deliberate diff to regenerate.
 */
function runGolden(seed = 'golden-seed'): Array<Record<string, unknown>> {
  const content = testContent();
  const run = createRun(content, seed);
  const st = createCombat(content, run, [
    { enemy: 'skitterling', rank: 1 },
    { enemy: 'skitterling', rank: 2 },
    { enemy: 'spit', rank: 3 },
  ]);

  // Scripted policy: for up to 12 player actions, play the first playable card
  // (preferring an enemy target), otherwise end the turn.
  // Scripted policy: for up to 40 steps, play the first legal card (targeting the
  // first living enemy, or the first living hero for ally cards); end the turn when
  // nothing is legal.
  for (let step = 0; step < 40 && st.phase === 'player'; step++) {
    const foe = enemies(st).find((e) => !e.dead);
    let played = false;
    for (const card of st.hand) {
      const def = st.content.cards[card.cardId];
      const ally = heroes(st).find(
        (h) => !h.downed && (!def.targetKind || h.kind === def.targetKind),
      );
      const targetId =
        def.target === 'none'
          ? undefined
          : def.target === 'enemy'
            ? foe?.id
            : def.target === 'self'
              ? card.owner
              : ally?.id;
      if (playFailure(st, card, targetId) === null) {
        playCard(st, card, targetId);
        played = true;
        break;
      }
    }
    if (!played) endTurn(st);
  }

  return st.log.map((e) => ({ ...e }));
}

describe('golden combat replay', () => {
  it('reproduces the identical event log for a fixed seed and script', () => {
    const a = runGolden();
    const b = runGolden();
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(20);
    expect(a.some((e) => e.type === 'play')).toBe(true);
    expect(a.some((e) => e.type === 'damage' || e.type === 'block')).toBe(true);
  });

  it('snapshot pins the exact ordered event-type sequence', () => {
    const snapshot = runGolden().map((e) => e.type);
    expect(snapshot).toMatchSnapshot();
  });
});
