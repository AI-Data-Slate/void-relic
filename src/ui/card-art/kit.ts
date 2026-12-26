/**
 * Drawing kit for the card illustrations: a 100x45 stage, thick ink outlines and flat tones.
 * Every shape is original and hand-placed; nothing here loads or links to anything.
 */
export const INK = '#14110e';
export const STEEL = '#6a707b';
export const STEEL_DARK = '#3a3e45';
export const STEEL_LIGHT = '#b9bec4';
export const BONE = '#efe6cc';
export const HOT = '#e8a33d';
export const FLARE = '#fff0b8';
export const BRASS = '#c9962f';
export const RUST = '#b5532b';
export const TEAL = '#3f8f86';
export const GLOW = '#7fe0d0';
export const ROBE = '#6b4238';
export const BLOOD = '#a3261f';

type Pt = [number, number];
const r1 = (n: number): string => String(Math.round(n * 10) / 10);

/** Filled shape with the standard ink outline. */
export const shape = (d: string, fill: string, width = 2): string =>
  `<path d="${d}" fill="${fill}" stroke-width="${width}"/>`;
/** Flat tone without an outline (highlights and shadows). */
export const tone = (d: string, fill: string): string =>
  `<path d="${d}" fill="${fill}" stroke="none"/>`;
/** Open stroke. */
export const line = (d: string, color = INK, width = 2): string =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
/** A bright stroke with an ink edge, so it reads on light and dark. */
export const beam = (d: string, color: string, width: number): string =>
  line(d, INK, width + 2.6) + line(d, color, width);
export const disc = (x: number, y: number, r: number, fill: string, width = 2): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke-width="${width}"/>`;
export const dot = (x: number, y: number, r: number, fill = INK): string =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="none"/>`;

/** Place a group: move, scale, turn. */
export const at = (x: number, y: number, body: string, scale = 1, turn = 0): string =>
  `<g transform="translate(${x} ${y})${turn ? ` rotate(${turn})` : ''}${scale !== 1 ? ` scale(${scale})` : ''}">${body}</g>`;
/** Mirror a group about its own origin. */
export const flip = (body: string): string => `<g transform="scale(-1 1)">${body}</g>`;

const poly = (pts: Pt[]): string => `M${pts.map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}Z`;

/** Jagged impact star. */
export function burst(x: number, y: number, outer: number, inner: number, n: number, fill: string) {
  const pts: Pt[] = [];
  for (let i = 0; i < n * 2; i++) {
    const r = i % 2 ? inner : outer * (i % 4 ? 0.82 : 1);
    const a = (Math.PI * i) / n - Math.PI / 2;
    pts.push([x + r * Math.cos(a), y + r * Math.sin(a)]);
  }
  return shape(poly(pts), fill);
}

/** Toothed wheel with a hub hole. */
export function gear(x: number, y: number, r: number, teeth: number, fill: string, hub = INK) {
  const pts: Pt[] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    for (const [k, rad] of [
      [-0.32, r * 0.76],
      [-0.2, r],
      [0.2, r],
      [0.32, r * 0.76],
    ]) {
      const a = (i + k) * step;
      pts.push([x + rad * Math.cos(a), y + rad * Math.sin(a)]);
    }
  }
  return shape(poly(pts), fill) + disc(x, y, r * 0.32, hub, 1.5);
}

/** The skull drone, about 28 wide, centred on its brow. `closed` shuts the eyes, `shout` drops the jaw. */
export function skull(mood: 'stare' | 'closed' | 'shout' = 'stare'): string {
  const jawDrop = mood === 'shout' ? 7 : 0;
  const eyes =
    mood === 'closed'
      ? line('M-10 1Q-6 5-2 1M3 1Q7 5 11 1', INK, 2.4)
      : tone('M-11-3L-2-4L-1 3L-6 6L-11 3Z', INK) +
        tone('M3-4L11-3L11 3L7 6L2 3Z', INK) +
        dot(-5.5, 1, 2.2, GLOW) +
        dot(6.5, 1, 2.2, GLOW);
  return (
    (jawDrop ? tone('M-7 9H8V18H-7Z', INK) : '') +
    shape(`M-7 ${10 + jawDrop}H8L6 ${16 + jawDrop}H-5Z`, TEAL) +
    shape('M-14 0Q-14-15 0-15Q15-15 15 0Q15 7 10 9V12H-8V9Q-14 7-14 0Z', BONE) +
    eyes +
    line('M-3.5 9V12M1 9V12M5.5 9V12', INK, 1.5) +
    tone('M-1 6H2L.5 3Z', INK)
  );
}

/** The automaton's square fist, knuckles right; about 34 wide, centred. */
export function fist(fill = RUST): string {
  return (
    shape('M-19-7H-8V8H-19Z', STEEL_DARK) +
    shape('M-9-11L10-12L16-8V8L10 12L-9 11Z', fill) +
    tone('M-8-10L10-11L14.5-7.5V-6H-8Z', '#df8a5c') +
    line('M4-6H16M4 0H16M4 6H16M4-11V11', INK, 1.8) +
    shape('M-6-1H7L8 4L5 7H-6Z', fill, 1.8)
  );
}

/** The automaton's helm and shoulders from the front, about 40 wide; the visor sits at the origin. */
export function helm(visor = HOT): string {
  return (
    shape('M-21 18L-19 6L-9 3H9L19 6L21 18Z', RUST) +
    tone('M-18 7L-9 4.2H9L18 7V9H-18Z', '#df8a5c') +
    shape('M-10 9L-11-4Q-8-12 0-12Q8-12 11-4L10 9Z', STEEL) +
    tone('M-9-4Q-7-10.5 0-10.8V-4Z', STEEL_LIGHT) +
    shape('M-8-3H8V2H-8Z', visor, 1.8)
  );
}

/** The adept: a hooded bust, about 24 wide, eyes at the origin. */
export function hood(): string {
  return (
    shape('M-15 20Q-13 8-7 7H7Q13 8 15 20Z', ROBE) +
    shape('M-9 9Q-13-9 0-14Q13-9 9 9Q0 14-9 9Z', ROBE) +
    tone('M-8 5Q-10-7 0-12Q-5-5-5 6Z', '#93604f') +
    shape('M-5.5 5Q-7-6 0-8Q7-6 5.5 5Q0 9-5.5 5Z', INK, 1) +
    dot(-2.4, 0, 1.3, HOT) +
    dot(2.4, 0, 1.3, HOT)
  );
}

/** A hostile crawler seen from above: hooked legs, big jaws, red eyes. About 34 wide. */
export function crawler(): string {
  return (
    line('M-8-1L-15-6L-18 1M-8 5L-15 8L-14 15M8-1L15-6L18 1M8 5L15 8L14 15', INK, 3) +
    shape('M-1-9Q-10-10-9-20Q-5-14 0-13Q5-14 9-20Q10-10 1-9Z', BONE, 1.8) +
    shape('M0-12Q11-11 11 1Q10 12 0 15Q-10 12-11 1Q-11-11 0-12Z', '#6d7e46') +
    tone('M-2 0H-8.5Q-8 9-2 12Z', '#a8b878') +
    line('M-10-1H10', INK, 1.8) +
    dot(-4.5, -5.5, 2.8, '#ff5a3c') +
    dot(4.5, -5.5, 2.8, '#ff5a3c')
  );
}

export const SHIELD = 'M-13-14Q0-10 13-14V2Q12 12 0 18Q-12 12-13 2Z';

/** Lightning streak from left to right, about 40 long, centred. */
export const BOLT = 'M-20-3L-4-8L-6-1L6-6L3 1L20-2L3 9L5 3L-8 8L-5 2Z';

/** Tongue of fire, tip up, base at the origin; 14 wide, 20 high. */
export const flame = (): string =>
  shape('M0 0Q-9-2-7-9Q-6-13-2-20Q0-14 3-13Q4-15 4-17Q9-9 7-5Q6-1 0 0Z', HOT, 1.8) +
  tone('M0-1.5Q-4-3-3-7Q-1-9-1-12Q4-8 3.5-4Q3-2 0-1.5Z', FLARE);
