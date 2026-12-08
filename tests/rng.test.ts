import { describe, expect, it } from 'vitest';
import {
  restoreRng,
  rngInt,
  rngNext,
  rngPick,
  rngShuffle,
  saveRng,
  seedRng,
} from '../src/engine/rng';

describe('rng', () => {
  it('produces deterministic output for the same seed', () => {
    const a = seedRng('void-relic');
    const b = seedRng('void-relic');
    const seqA = [rngNext(a), rngNext(a), rngNext(a)];
    const seqB = [rngNext(b), rngNext(b), rngNext(b)];
    expect(seqA).toEqual(seqB);
  });

  it('produces different output for different seeds', () => {
    const a = seedRng(1);
    const b = seedRng(2);
    expect([rngNext(a), rngNext(a)]).not.toEqual([rngNext(b), rngNext(b)]);
  });

  it('accepts numeric and string seeds identically by value', () => {
    const a = seedRng(42);
    const b = seedRng('42');
    expect(rngNext(a)).toBe(rngNext(b));
  });

  it('stays within [0, 1)', () => {
    const r = seedRng('bounds');
    for (let i = 0; i < 1000; i++) {
      const v = rngNext(r);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('save/restore reproduces the same subsequent sequence', () => {
    const r = seedRng('save-restore');
    const saved = saveRng(r);
    rngNext(r);
    rngNext(r);
    const afterTwo = rngNext(r);
    restoreRng(r, saved);
    rngNext(r);
    rngNext(r);
    expect(rngNext(r)).toBe(afterTwo);
  });

  it('rngInt returns integers in [0, n)', () => {
    const r = seedRng('int');
    for (let i = 0; i < 500; i++) {
      const v = rngInt(r, 6);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(6);
    }
  });

  it('rngPick picks uniformly-typed elements from a list', () => {
    const r = seedRng('pick');
    const items = ['a', 'b', 'c'] as const;
    for (let i = 0; i < 100; i++) {
      expect(items).toContain(rngPick(r, items));
    }
  });

  it('rngShuffle permutes without losing elements', () => {
    const r = seedRng('shuffle');
    const items = [1, 2, 3, 4, 5, 6, 7];
    const before = [...items];
    rngShuffle(r, items);
    expect(items).toHaveLength(before.length);
    expect([...items].sort()).toEqual([...before].sort());
  });

  it('rngShuffle is deterministic for a fixed seed', () => {
    const a = seedRng('shuffle-det');
    const b = seedRng('shuffle-det');
    const listA = [0, 1, 2, 3, 4, 5];
    const listB = [0, 1, 2, 3, 4, 5];
    rngShuffle(a, listA);
    rngShuffle(b, listB);
    expect(listA).toEqual(listB);
  });
});
