import {
  BLOOD,
  BONE,
  FLARE,
  HOT,
  INK,
  RUST,
  SHIELD,
  STEEL,
  STEEL_DARK,
  STEEL_LIGHT,
  at,
  burst,
  crawler,
  disc,
  dot,
  fist,
  flame,
  helm,
  hood,
  line,
  shape,
  skull,
  tone,
} from './kit';

const rivets = (pts: [number, number][]): string => pts.map(([x, y]) => dot(x, y, 1.3)).join('');

export const BASTION_ART: Record<string, string> = {
  // A steam ram: cylinder, polished rod, square head, the dent it makes.
  pistonStrike:
    burst(82, 22, 20, 9, 9, FLARE) +
    shape('M4 9H38V36H4Z', RUST) +
    tone('M5 10H37V15H5Z', '#df8a5c') +
    line('M13 9V36M29 9V36') +
    shape('M38 14H43V31H38Z', STEEL_DARK) +
    shape('M43 19H62V26H43Z', STEEL_LIGHT) +
    shape('M62 6H75V39H62Z', STEEL) +
    tone('M63 7H67V38H63Z', STEEL_LIGHT) +
    line('M46 10H57M48 36H57', INK, 1.8),

  // A great riveted shield thrust forward, two smaller allies sheltering behind it.
  plateUp:
    at(19, 21, hood(), 1) +
    at(41, 20, skull(), 0.85) +
    shape('M53 3Q70-3 87 3V31Q84 42 70 47Q56 42 53 31Z', RUST) +
    tone('M55 4.5Q61 2 69 1.2V44.5Q58 40 55 30Z', '#df8a5c') +
    line('M54 19H86M70 1V46', INK, 2.4) +
    disc(70, 19, 8, STEEL) +
    disc(70, 19, 3.2, STEEL_LIGHT, 1.6) +
    rivets([
      [59, 9],
      [81, 9],
      [60, 31],
      [80, 31],
    ]) +
    line('M92 9L98 6M93 20H100M92 31L98 34', INK, 2.4),

  // The fist goes straight through a wall.
  siegeFist:
    shape('M58-3H86V48H58Z', '#8d8474') +
    line('M58 9H86M58 34H86M70-3V9M78 34V48M66 34V48', INK, 1.6) +
    burst(66, 22, 23, 12, 10, FLARE) +
    at(48, 22, fist(), 1.45) +
    shape('M84 8L92 5L95 12L88 15Z', '#b5ab97', 1.8) +
    shape('M86 27L95 25L97 33L89 35Z', '#b5ab97', 1.8) +
    line('M3 12H16M1 22H14M3 32H16', INK, 2),

  // Barrel on an armoured shoulder, muzzle flash, shell away.
  shoulderCannon:
    shape('M4 46L8 31Q22 22 38 31L42 46Z', RUST) +
    tone('M9 32Q22 24.5 37 32L38 35H8Z', '#df8a5c') +
    shape('M20 21H31V32H20Z', STEEL_DARK) +
    shape('M8 7H46V23H8Z', STEEL) +
    tone('M9 8H45V12H9Z', STEEL_LIGHT) +
    shape('M46 4H55V26H46Z', STEEL_DARK) +
    shape('M56 15L64 5L65 11L76 8L70 15L76 22L65 19L64 25Z', HOT) +
    tone('M57 15L63 10L68 15L63 20Z', FLARE) +
    shape('M80 10H88Q96 11 97 15Q96 19 88 20H80Z', STEEL_DARK),

  // Furnace grille thrown open, fire jetting out to both sides.
  thermalVent:
    at(36, 27, flame(), 1.75, -90) +
    at(64, 27, flame(), 1.75, 90) +
    at(37, 13, flame(), 1.15, -62) +
    at(63, 13, flame(), 1.15, 62) +
    shape('M36 3H64L68 9V38L64 43H36L32 38V9Z', RUST) +
    tone('M37 4.5H63L66 9H34Z', '#df8a5c') +
    shape('M38 13H62V37H38Z', INK) +
    tone('M40 15H60V19H40ZM40 23H60V27H40ZM40 31H60V35H40Z', HOT) +
    tone('M45 16H55V18H45ZM45 24H55V26H45ZM45 32H55V34H45Z', FLARE),

  // Rocket-driven uppercut: exhaust behind the elbow, the crawler already airborne.
  haymakerProtocol:
    at(17, 38, flame(), 1.7, -122) +
    at(45, 26, shape('M-34-7H-10V8H-34Z', STEEL) + fist(), 1.45, -26) +
    at(86, 15, crawler(), 0.95, 40) +
    line('M68 6L72-1M74 32L80 38M62 38L65 46', INK, 2.6),

  // Feet anchored, shield planted, nothing gets by.
  bulwarkStance:
    line('M-30 41H130', INK, 2) +
    shape('M12 41L16 25H30L34 41Z', STEEL) +
    shape('M66 41L70 25H84L88 41Z', STEEL) +
    tone('M17.5 26.5H22L20 39.5H14Z', STEEL_LIGHT) +
    tone('M71.5 26.5H76L74 39.5H68Z', STEEL_LIGHT) +
    shape('M10 36H36V42H10ZM64 36H90V42H64Z', STEEL_DARK) +
    at(50, 11, helm(), 0.9) +
    at(
      50,
      25,
      shape(SHIELD, RUST) + tone('M-11-11.5Q-5-10 0-10V15Q-10 10-11 2Z', '#df8a5c'),
      1.12,
    ) +
    line('M50 14V43M36 24H64', INK, 2.2) +
    line('M6 8L12 14M94 8L88 14M2 20H9M98 20H91', INK, 2.2),

  // Warning lamp blazing, every threat turning towards it.
  tauntBeacon:
    tone('M42 20L6-2V12ZM58 20L94-2V12ZM42 22L4 26V38ZM58 22L96 26V38Z', FLARE) +
    shape('M34 32H66L70 44H30Z', STEEL_DARK) +
    shape('M38 27H62V33H38Z', RUST) +
    shape('M39 27V17Q40 5 50 5Q60 5 61 17V27Z', BLOOD) +
    tone('M42 25V17Q43 8.5 50 8V25Z', '#e2604a') +
    dot(50, 18, 5, FLARE) +
    shape('M4 14L18 14V8L28 19L18 30V24H4Z', RUST, 1.8) +
    shape('M96 14L82 14V8L72 19L82 30V24H96Z', RUST, 1.8),

  // Fuse lit on its own head: the automaton cracking open in front of the blast.
  selfDestructOverride:
    burst(50, 25, 56, 29, 9, HOT) +
    at(50, 27, helm('#ff5a3c'), 1.4) +
    line('M44 11L48 17L43 21M58 32L54 37L60 41L56 48M38 36L43 41', INK, 2.4) +
    line('M50 10Q50 3 58 4Q66 6 69 1', INK, 5) +
    line('M50 10Q50 3 58 4Q66 6 69 1', BONE, 2) +
    burst(74, 4, 13, 5.5, 8, FLARE),
};
