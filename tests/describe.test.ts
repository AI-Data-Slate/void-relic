import { describe, expect, it } from 'vitest';
import { buildCards } from '../src/data';
import { describeOps } from '../src/data/describe';

const { cards } = buildCards();
const text = (id: string): string => cards[id]!.text!;

describe('generated card text', () => {
  it('counts identical ops, saying each random hit picks its own enemy', () => {
    expect(text('volley')).toBe('Deal 4 damage, 3 times, each to a random enemy.');
    expect(text('volley+')).toBe('Deal 5 damage, 3 times, each to a random enemy.');
  });

  it('says healing is for flesh allies and repair for machines', () => {
    expect(text('naniteCloud+')).toBe(
      'Turn start: Heal 5 on flesh allies and Repair 5 on machine allies. Power.',
    );
    expect(describeOps([{ op: 'heal', target: 'allAllies', amount: 2 }])).toBe(
      'Heal 2 on all flesh allies.',
    );
  });

  it('always says who is cleansed', () => {
    const cleanse = (target: 'self' | 'chosen' | 'randomFoe') =>
      (['bleed', 'corrode'] as const).map((status) => ({
        op: 'removeStatus' as const,
        target,
        status,
      }));
    expect(describeOps([{ op: 'block', target: 'chosen', amount: 4 }, ...cleanse('self')])).toBe(
      'Give an ally 4 Block. Remove Bleed and Corrode from self.',
    );
    expect(describeOps(cleanse('randomFoe'))).toBe(
      'Remove Bleed from a random enemy. Remove Corrode from a random enemy.',
    );
  });

  it('names a chosen target once', () => {
    expect(text('medikit')).toBe(
      'Heal 10 on a flesh ally. Remove Bleed and Corrode from them. Exhaust.',
    );
    expect(text('coolantFlush')).toBe('Clear all Heat on a machine ally. Repair 3 on it.');
    expect(text('cauterise')).toBe('Remove Bleed from an ally. Give them 4 Block.');
  });

  it('keeps every number, trigger and limit of the longer cards', () => {
    expect(text('naniteCloud')).toBe(
      'Turn start: Heal 3 on flesh allies and Repair 3 on machine allies. Power.',
    );
    expect(text('machineSermon')).toBe('On Recoil: Gain 2 Block. Power.');
    expect(text('thermalVent')).toBe('Deal 4 x Heat damage to all enemies. Lose all Heat.');
    expect(text('selfDestructOverride')).toBe(
      'Deal 10X damage to all enemies. Recoil 8X. Exhaust.',
    );
    expect(text('haymakerProtocol')).toBe(
      'Deal 34 damage. Recoil 10. Gain 2 Heat. Melee: ranks 1-2.',
    );
  });

  it('leaves no card repeating a sentence', () => {
    for (const card of Object.values(cards)) {
      const parts = card.text!.split('. ');
      expect(new Set(parts).size, `${card.id}: ${card.text}`).toBe(parts.length);
    }
  });
});
