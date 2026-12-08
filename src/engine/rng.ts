/** Seeded sfc32 RNG. State is plain data so it can be saved, restored and cloned. */
export interface RngState {
  a: number;
  b: number;
  c: number;
  d: number;
}

function xmur3(str: string): () => number {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return (h ^= h >>> 16) >>> 0;
  };
}

/** Next float in [0, 1). Mutates the state. */
export function rngNext(s: RngState): number {
  let { a, b, c, d } = s;
  const t0 = (a + b) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  d = (d + 1) | 0;
  const t = (t0 + d) | 0;
  c = (c + t) | 0;
  s.a = a;
  s.b = b;
  s.c = c;
  s.d = d;
  return (t >>> 0) / 4294967296;
}

export function seedRng(seed: number | string): RngState {
  const h = xmur3(String(seed));
  const s: RngState = { a: h(), b: h(), c: h(), d: h() };
  for (let i = 0; i < 15; i++) rngNext(s);
  return s;
}

/** Save a copy of the state (for save files or lookahead). */
export function saveRng(s: RngState): RngState {
  return { a: s.a, b: s.b, c: s.c, d: s.d };
}

/** Restore a saved state into `s` in place. */
export function restoreRng(s: RngState, saved: RngState): void {
  s.a = saved.a;
  s.b = saved.b;
  s.c = saved.c;
  s.d = saved.d;
}

/** Integer in [0, n). */
export function rngInt(s: RngState, n: number): number {
  return Math.floor(rngNext(s) * n);
}

export function rngPick<T>(s: RngState, items: readonly T[]): T {
  if (items.length === 0) throw new Error('rngPick: empty list');
  return items[rngInt(s, items.length)];
}

/** In-place Fisher-Yates shuffle. */
export function rngShuffle<T>(s: RngState, items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rngInt(s, i + 1);
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}
