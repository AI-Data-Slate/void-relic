import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { cardArt, hasCardArt } from '../src/ui/card-art';

const ids = Object.keys(data.content.cards);

describe('card illustrations', () => {
  it('covers base and upgraded cards', () => {
    expect(ids.length).toBeGreaterThanOrEqual(62);
  });

  it.each(ids)('%s has its own picture', (id) => {
    expect(hasCardArt(id)).toBe(true);
    expect(cardArt(id)).toMatch(/<svg[^>]*aria-hidden="true"/);
    // A real picture, not a stub: several separate shapes.
    expect(cardArt(id).match(/<(path|circle)\b/g)!.length).toBeGreaterThan(4);
  });

  it('no two cards share a picture', () => {
    const seen = new Map<string, string>();
    for (const id of ids) {
      const svg = cardArt(id);
      expect(seen.get(svg), `${id} repeats ${seen.get(svg)}`).toBeUndefined();
      seen.set(svg, id);
    }
  });

  it('an upgraded card keeps the picture of its base card and adds a mark', () => {
    for (const [base, up] of Object.entries(data.upgrades)) {
      const drawing = cardArt(base).replace(/<\/svg>.*$/, '');
      expect(cardArt(up).startsWith(drawing), up).toBe(true);
      expect(cardArt(up)).toContain('card-art-plus');
      expect(cardArt(base)).not.toContain('card-art-plus');
    }
  });

  it.each(ids)('%s carries nothing external, executable or malformed', (id) => {
    const svg = cardArt(id);
    expect(svg).not.toMatch(/<script|<image|<foreignObject|<use|<style|href|@import|url\(/i);
    expect(svg).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(svg).not.toMatch(/https?:|\/\/|data:/i);
    expect(svg).not.toMatch(/\bid=/); // ids would collide when a card appears twice
    expect(svg).not.toMatch(/NaN|undefined|null/);
  });

  it('an unknown card has no picture rather than a broken one', () => {
    expect(hasCardArt('nope')).toBe(false);
    expect(cardArt('nope')).toBe('');
  });
});
