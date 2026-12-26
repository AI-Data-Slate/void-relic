import {
  BLOOD,
  BONE,
  BRASS,
  FLARE,
  GLOW,
  HOT,
  INK,
  STEEL,
  STEEL_DARK,
  STEEL_LIGHT,
  TEAL,
  at,
  beam,
  burst,
  crawler,
  disc,
  dot,
  line,
  shape,
  skull,
  tone,
} from './kit';

const FLESH = '#c9977a';

/** A glass dose with a brass cap; centred, 13 wide, 30 high. */
const ampoule =
  shape('M-6-9H6V12Q0 17-6 12Z', BONE) +
  tone('M-5-2H5V11.5Q0 15.5-5 11.5Z', GLOW) +
  shape('M-4-14H4V-9H-4Z', BRASS, 1.8) +
  line('M-3-5V8', '#ffffff', 1.5);

/** A tiny domed helper: one round eye, two feelers, four legs. About 18 wide. */
const mite =
  line('M-3-7L-6-12M3-7L6-12', INK, 1.8) +
  line('M-6 4L-9 10M-2 5L-3 11M2 5L3 11M6 4L9 10', INK, 1.8) +
  shape('M-9 5Q-10-8 0-8Q10-8 9 5Z', TEAL, 1.8) +
  disc(0, -1, 4, FLARE, 1.6) +
  dot(0, -1, 1.7);

/** One of the game's own cards: cost coin in the corner, picture, lines of text. */
const card =
  shape('M-9-12H9V13H-9Z', BONE) +
  tone('M-6-7H6V2H-6Z', TEAL) +
  line('M-5 5.5H5M-5 9H2', INK, 1.6) +
  disc(-8, -11, 4, HOT, 1.6);

/** A small raised pennant: up means stronger. */
const chevron = (fill: string): string => shape('M-8 5L0-6L8 5V11L0 1L-8 11Z', fill, 1.8);

export const NINE_ART: Record<string, string> = {
  // Screaming encouragement at point-blank range.
  hypeBurst:
    burst(70, 21, 27, 18, 11, HOT) +
    shape('M66 5H76L74 25H68Z', INK, 1) +
    dot(71, 32, 4.2) +
    at(27, 19, skull('shout'), 1.15) +
    line('M46 25L52 24M45 32L51 35M46 18L51 14', INK, 2.4),

  // Big syringe, plunger half home, one drop off the needle.
  injector:
    shape('M4 12H9V32H4Z', STEEL_DARK) +
    shape('M9 19H27V25H9Z', STEEL_LIGHT) +
    shape('M24 7H29V37H24Z', STEEL_DARK) +
    shape('M29 11H66V33H29Z', BONE) +
    tone('M40 12.5H65V31.5H40Z', GLOW) +
    shape('M37 12H41V32H37Z', STEEL_DARK, 1) +
    line('M47 12V18M53 12V18M59 12V18', INK, 1.8) +
    shape('M66 16H73V28H66Z', BRASS) +
    beam('M74 22H92', STEEL_LIGHT, 1.2) +
    shape('M95 25Q100 33 95 35Q90 33 95 25Z', GLOW, 1.6),

  // Crosshair settled on the ugly one.
  markTarget:
    at(50, 23, crawler(), 0.95) +
    `<circle cx="50" cy="22.5" r="20" fill="none" stroke="${INK}" stroke-width="5"/>` +
    `<circle cx="50" cy="22.5" r="20" fill="none" stroke="${BLOOD}" stroke-width="2.4"/>` +
    beam('M50-3V6M50 39V48M20 22.5H33M67 22.5H80', BLOOD, 2.4) +
    line('M8 10V4H16M92 10V4H84M8 35V41H16M92 35V41H84', INK, 2.4),

  // A needle-thin beam from one eye, straight into a crawler.
  needleRay:
    line('M34 22H74', INK, 4) +
    line('M34 22H74', GLOW, 2.4) +
    at(22, 20, skull(), 1.25) +
    dot(30, 21.5, 4.4, GLOW) +
    dot(30, 21.5, 2, '#ffffff') +
    at(83, 22, crawler(), 0.98, -90) +
    burst(66, 22, 9, 3.8, 8, FLARE),

  // Loudhailer blaring; the whole line steps up.
  rallySquawk:
    shape('M10 17H20V29H10Z', STEEL_DARK) +
    shape('M20 16L44 3V43L20 30Z', TEAL) +
    tone('M21 17L43 5.5V13L21 20Z', '#8ed0c4') +
    shape('M44 1H49V45H44Z', BRASS) +
    shape('M14 29H21L24 41H17Z', BRASS) +
    line('M55 15Q58 23 55 31', INK, 2.4) +
    at(69, 27, chevron(HOT), 0.95) +
    at(69, 14, chevron(HOT), 0.95) +
    at(88, 21, chevron(HOT), 0.95) +
    at(88, 8, chevron(HOT), 0.95) +
    at(88, 34, chevron(HOT), 0.95),

  // Two doses, one jolt of energy between them.
  stimShot:
    at(22, 22, ampoule, 1.2, -14) +
    at(78, 22, ampoule, 1.2, 14) +
    shape('M54-1L36 25H48L43 46L66 17H53L60-1Z', HOT) +
    tone('M54 2L41 22.5H51L48 36L61 19H50L57 2Z', FLARE),

  // Field case with a cross, bandage roll alongside.
  medikit:
    line('M34 11V5H54V11', INK, 5) +
    line('M34 11V5H54V11', BRASS, 1.8) +
    shape('M12 11H76V42H12Z', TEAL) +
    tone('M13 12H75V17H13Z', '#8ed0c4') +
    disc(44, 27, 12, BONE) +
    tone('M41 18H47V24H53V30H47V36H41V30H35V24H41Z', BLOOD) +
    shape('M17 20H24V25H17ZM64 20H71V25H64Z', BRASS, 1.8) +
    shape('M74 40V29Q74 24 84 24Q94 24 94 29V40Q94 44 84 44Q74 44 74 40Z', BONE) +
    line('M75 29Q84 35 93 29', INK, 1.8) +
    disc(84, 28, 3, FLESH, 1.6),

  // Scope with a sweeping wedge and blips; two cards come out of it.
  sensorSweep:
    disc(31, 22.5, 21, STEEL_DARK) +
    disc(31, 22.5, 16.5, '#12302d', 1.5) +
    tone('M31 22.5L31 6Q43 7 46.5 17Z', GLOW) +
    `<circle cx="31" cy="22.5" r="9" fill="none" stroke="${TEAL}" stroke-width="1.5"/>` +
    line('M31 6V39M14.5 22.5H47.5', TEAL, 1.3) +
    dot(23, 16, 2.3, HOT) +
    dot(38, 31, 2.3, HOT) +
    dot(25, 32, 1.9, HOT) +
    at(69, 24, card, 1.25, -10) +
    at(86, 24, card, 1.25, 12),

  // Eyes shut, a long slow note rolling out either side.
  calmingHum:
    `<circle cx="50" cy="21" r="21" fill="#e9f4ec" stroke="none"/>` +
    at(50, 20, skull('closed'), 1.2) +
    line('M2 16Q8 9 14 16T26 16M4 28Q10 21 16 28T28 28', TEAL, 3) +
    line('M98 16Q92 9 86 16T74 16M96 28Q90 21 84 28T72 28', TEAL, 3),

  // One unblinking eye above a levelled rifle, already firing.
  overwatch:
    shape('M2 33L24 31V38L8 46H2Z', '#6b4238') +
    shape('M31 38H40L37 49H29Z', '#6b4238') +
    shape('M23 30H50V40H23Z', STEEL_DARK) +
    shape('M50 32H80V37H50Z', STEEL) +
    burst(90, 34, 12, 5, 8, HOT) +
    shape('M10 13Q28-6 46-6Q64-6 82 13Q64 28 46 28Q28 28 10 13Z', BONE) +
    disc(46, 11, 12.5, TEAL) +
    disc(46, 11, 6, INK, 1) +
    dot(42.5, 7.5, 2.6, '#ffffff'),

  // A flat branding iron, glowing, pressed on a cut arm; it hisses.
  cauterise:
    shape('M-20 25H66Q70 20 77 23L93 26Q98 28 95 31Q98 34 94 37Q94 42 86 42L66 43H-20Z', FLESH) +
    tone('M-20 26.5H66L74 24.5L76 28H-20Z', '#e6bd9f') +
    line('M80 30H92M79 36H91', INK, 1.6) +
    shape('M10 35Q37 24 64 35Q37 46 10 35Z', BLOOD) +
    at(
      39,
      31,
      shape('M-3-8H3V-20H-3Z', STEEL_LIGHT) +
        shape('M-4.5-19H4.5V-44H-4.5Z', '#6b4238') +
        shape('M-13-9H13V1H-13Z', HOT) +
        tone('M-11.5-3.5H11.5V-0.5H-11.5Z', FLARE),
      1,
      16,
    ) +
    line('M20 22Q13 16 19 11T17 0M64 21Q57 15 63 10T61 0', INK, 2.6),

  // A mist of specks with a mending cross at its heart; two of the helpers up close.
  naniteCloud:
    shape(
      'M30 40Q17 40 20 28Q17 14 31 13Q37-1 50 3Q63-1 69 13Q83 14 80 28Q83 40 70 40Z',
      '#f4fbf6',
    ) +
    shape('M44 8H56V17H65V28H56V37H44V28H35V17H44Z', TEAL) +
    at(14, 24, mite, 1.25) +
    at(86, 24, mite, 1.25) +
    [
      [28, 20],
      [29, 32],
      [71, 20],
      [71, 32],
      [36, 11],
      [64, 11],
      [26, 5],
      [74, 5],
      [6, 6],
      [94, 6],
      [37, 34],
      [63, 34],
    ]
      .map(([x, y]) => dot(x, y, 1.9, INK))
      .join(''),
};
