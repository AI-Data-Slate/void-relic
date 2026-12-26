import { describe, expect, it } from 'vitest';
import { buildCards } from '../src/data';

const { cards } = buildCards();
const text = (id: string): string => cards[id]!.text!;

describe('generated card text', () => {
  it('counts identical ops instead of repeating them', () => {
    expect(text('volley')).toBe('Deal 4 damage to a random enemy, 3 times.');
    expect(text('volley+')).toBe('Deal 5 damage to a random enemy, 3 times.');
  });

  it('names a chosen target once', () => {
    expect(text('medikit')).toBe('Heal 10 on a flesh ally. Remove Bleed and Corrode. Exhaust.');
    expect(text('coolantFlush')).toBe('Clear all Heat on a machine ally. Repair 3 on it.');
    expect(text('cauterise')).toBe('Remove Bleed from an ally. Give them 4 Block.');
  });

  it('keeps every number, trigger and limit of the longer cards', () => {
    expect(text('naniteCloud')).toBe('Turn start: Heal 3 and Repair 3 on all allies. Power.');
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
