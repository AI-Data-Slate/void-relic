import {
  BOLT,
  BONE,
  BRASS,
  FLARE,
  HOT,
  INK,
  RUST,
  STEEL,
  STEEL_DARK,
  STEEL_LIGHT,
  at,
  beam,
  burst,
  crawler,
  disc,
  dot,
  flame,
  gear,
  helm,
  hood,
  line,
  shape,
  tone,
} from './kit';

const COOLANT = '#6fb7d6';
const PLASMA = '#8fe3f2';
const GILT = '#f0cf86';

/** A brass cartridge standing on its rim; base at the origin, 11 wide, 32 high. */
const cartridge =
  shape('M-5.5-20Q-5-29 0-33Q5-29 5.5-20Z', STEEL) +
  shape('M-6-20H6V-3H-6Z', BRASS) +
  tone('M-5-19H-2V-4H-5Z', GILT) +
  shape('M-7-3H7V0H-7Z', BRASS);

/** A finned dart flying right with a smoke streak behind it. */
const dart =
  line('M-26-2H-12M-22 3H-12', INK, 1.8) +
  shape('M-12-4H5L13 0L5 4H-12Z', BRASS) +
  shape('M-12-4L-17-8V8L-12 4Z', RUST, 1.8) +
  tone('M-11-3H5L9-.8H-11Z', GILT);

export const FERRUM_ART: Record<string, string> = {
  // Coil pistol and one crooked streak of lightning.
  voltShot:
    shape('M12 24H26L23 42H11Z', '#6b4238') +
    shape('M4 9H40V25H4Z', BRASS) +
    tone('M5 10H39V14H5Z', GILT) +
    shape('M15 5H19V28H15ZM23 5H27V28H23ZM31 5H35V28H31Z', STEEL_DARK, 1.6) +
    disc(43, 17, 4.5, STEEL_LIGHT) +
    at(71, 17, shape(BOLT, FLARE), 1.25),

  // Spanner on the hub of a worn gear, a votive candle burning beside it.
  riteOfMending:
    gear(31, 24, 21, 10, STEEL) +
    shape('M25 20L31 17L37 20V28L31 31L25 28Z', STEEL_LIGHT, 1.6) +
    at(
      33,
      23,
      shape('M11-4H46Q51-4 51 0Q51 4 46 4H11L6 10Q-3 12-10 7L1 5V-5L-10-7Q-3-12 6-10Z', BRASS) +
        tone('M10-3H46Q49-3 49.5-0.5H10Z', GILT),
      1.05,
      -20,
    ) +
    shape('M75 27H90V46H75Z', BONE) +
    line('M79 28V34M86 28V32', INK, 1.6) +
    at(82.5, 26, flame(), 0.85),

  // Open hymnal with a flame standing on the page.
  litanyOfIgnition:
    shape('M50 40Q34 32 14 36V15Q34 11 50 20Q66 11 86 15V36Q66 32 50 40Z', RUST) +
    shape('M50 36Q35 28 18 32V12Q36 9 50 18Q64 9 82 12V32Q65 28 50 36Z', BONE) +
    line('M50 18V36', INK, 2) +
    line('M24 17Q33 16 40 19M24 22Q33 21 40 24M24 27Q32 26 39 28', '#6d5c43', 1.6) +
    line('M76 17Q67 16 60 19M76 22Q67 21 60 24M76 27Q68 26 61 28', '#6d5c43', 1.6) +
    at(50, 28, flame(), 1.4),

  // A dome of light over an ally; shots bend away from it.
  ward:
    tone('M22 42Q22 2 50 2Q78 2 78 42Z', FLARE) +
    at(50, 24, helm(), 1) +
    line('M22 42Q22 2 50 2Q78 2 78 42', INK, 5) +
    line('M22 42Q22 2 50 2Q78 2 78 42', BRASS, 2.4) +
    line('M30 15L39 6M70 15L61 6M24 30H31M76 30H69', BRASS, 2) +
    shape('M2 10L10 14L14 10L16 21L5 20L8 17L0 14Z', STEEL_DARK, 1.6) +
    shape('M98 10L90 14L86 10L84 21L95 20L92 17L100 14Z', STEEL_DARK, 1.6) +
    line('M8 42H92', INK, 2.2),

  // Three darts loosed at once, spreading, none of them aimed.
  volley:
    at(36, 9, dart, 1, -9) +
    at(48, 23, dart, 1.05) +
    at(36, 37, dart, 1, 9) +
    at(82, 22, crawler(), 1, -90),

  // Three cartridges swollen with charge, sparks jumping between them.
  overchargeRounds:
    at(24, 42, cartridge, 1.15) +
    at(50, 42, cartridge, 1.15) +
    at(76, 42, cartridge, 1.15) +
    at(37, 21, shape('M-9-2L0-7L-1-1L9-4L0 6L1 1Z', FLARE, 1.8)) +
    at(63, 21, shape('M-9-2L0-7L-1-1L9-4L0 6L1 1Z', FLARE, 1.8)) +
    line('M12 8L16 13M88 8L84 13M8 22H14M92 22H86', INK, 2.2),

  // Valve wheel open, coolant pouring out, steam lifting off.
  coolantFlush:
    shape('M0 19H62V33H0Z', STEEL) +
    tone('M0 20H61V24H0Z', STEEL_LIGHT) +
    shape('M8 16H14V36H8Z', STEEL_DARK) +
    line('M34 20V13', INK, 4) +
    disc(34, 9, 7.5, 'none', 5) +
    line('M34 2V16M27 9H41', RUST, 2.4) +
    `<circle cx="34" cy="9" r="7.5" fill="none" stroke="${RUST}" stroke-width="2.4"/>` +
    shape('M62 16H68V36H62Z', STEEL_DARK) +
    shape('M68 19Q88 19 90 46H72Q74 34 68 33Z', COOLANT) +
    tone('M69 21Q82 22 85 38Q79 27 69 26Z', '#d6eff7') +
    line('M78 13Q74 8 79 4M88 15Q84 9 89 4M97 18Q93 12 97 7', INK, 2.2),

  // Welding mask down, torch on the seam, sparks jumping.
  emergencyWeld:
    shape('M36 34H120V60H36Z', STEEL) +
    tone('M36 35H120V38H36Z', STEEL_LIGHT) +
    shape('M2 14Q3-2 20-2Q37-2 38 14V31Q34 43 20 46Q6 43 2 31Z', STEEL_DARK) +
    tone('M5 14Q6 2 16 0.5V6H5.5Z', STEEL) +
    shape('M8 12H32V24H8Z', HOT) +
    tone('M11 14.5H20L15 21.5H11Z', FLARE) +
    burst(61, 31, 17, 7.5, 8, FLARE) +
    shape('M61 31L66 15L76 23Z', COOLANT, 1.8) +
    shape('M65 16L73 8L83 17L75 24Z', STEEL_DARK) +
    shape('M76 7L93-8L105 4L84 19Z', BRASS) +
    line('M46 12L50 17M57 4L59 11M85 29L93 26', RUST, 3),

  // The adept preaching: gear for a halo, sound rolling out both ways.
  machineSermon:
    gear(50, 20, 19.5, 12, BRASS, BRASS) +
    disc(50, 20, 12.5, GILT, 1.8) +
    at(50, 24, hood(), 1.05) +
    line('M22 12Q15 22 22 33M12 7Q3 22 12 38', INK, 2.6) +
    line('M78 12Q85 22 78 33M88 7Q97 22 88 38', INK, 2.6),

  // Staff overloaded: a swelling orb and a solid column of plasma.
  plasmaDischarge:
    tone('M36 22L104 2V42Z', PLASMA) +
    line('M36 20L104 1M36 24L104 43', INK, 2.2) +
    tone('M40 22L104 15V29Z', '#f4fdff') +
    beam('M-4 38L26 25', '#a8824c', 3.4) +
    shape('M20 20L30 15L37 28L27 33Z', BRASS) +
    line('M8 28L13 31L11 35', INK, 1.8) +
    burst(42, 22, 17, 11, 9, PLASMA) +
    dot(42, 22, 7, '#f4fdff') +
    line('M56 5L62 1M58 40L64 44M24 7L29 11', INK, 2),
};
