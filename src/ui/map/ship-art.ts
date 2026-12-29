/**
 * Original layered ink cutaway ship & vault schematics for the map screen.
 * Aspect-matched to 400x96 per floor band so circular portholes, rivets,
 * containment rings, and cupola arches stay undistorted across 2..15 floors.
 */

const W = 400;
const BAND_H = 96;
const LANES = [72, 200, 328] as const;

const fmt = (n: number): string => (Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2))));

function act1Defs(): string {
  return `<defs>
    <linearGradient id="s1-hull" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#2c2219"/>
      <stop offset="0.14" stop-color="#19130f"/>
      <stop offset="0.5" stop-color="#1d1611"/>
      <stop offset="0.86" stop-color="#18120e"/>
      <stop offset="1" stop-color="#2a2017"/>
    </linearGradient>
    <linearGradient id="s1-plate" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#53402f"/>
      <stop offset="0.5" stop-color="#30251c"/>
      <stop offset="1" stop-color="#1d1611"/>
    </linearGradient>
    <linearGradient id="s1-brass" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#6f5027"/>
      <stop offset="0.5" stop-color="#c99d56"/>
      <stop offset="1" stop-color="#6a4c25"/>
    </linearGradient>
    <radialGradient id="s1-vault" cx="50%" cy="54%" r="54%">
      <stop offset="0" stop-color="#e8a33d" stop-opacity="0.34"/>
      <stop offset="0.52" stop-color="#9e5a24" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#19130f" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="s1-breach" cx="50%" cy="96%" r="52%">
      <stop offset="0" stop-color="#f2b857" stop-opacity="0.46"/>
      <stop offset="0.45" stop-color="#9a4b26" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#19130f" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="s1-exhaust" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#d98938" stop-opacity="0.36"/>
      <stop offset="1" stop-color="#14110e" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="s1-port" cx="38%" cy="35%" r="65%">
      <stop offset="0" stop-color="#f5c975" stop-opacity="0.42"/>
      <stop offset="0.65" stop-color="#6a4522" stop-opacity="0.38"/>
      <stop offset="1" stop-color="#1c140e" stop-opacity="0.9"/>
    </radialGradient>
    <pattern id="s1-grate" width="8" height="8" patternUnits="userSpaceOnUse">
      <path d="M0 8 L8 0 M-2 2 L2 -2 M6 10 L10 6" stroke="#3a2c20" stroke-width="0.9" opacity="0.5"/>
    </pattern>
    <linearGradient id="s1-spine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#a98347" stop-opacity="0.24"/>
      <stop offset="1" stop-color="#5c3e1f" stop-opacity="0.1"/>
    </linearGradient>
  </defs>`;
}

function act2Defs(): string {
  return `<defs>
    <linearGradient id="s2-hull" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#182a29"/>
      <stop offset="0.15" stop-color="#0d1717"/>
      <stop offset="0.5" stop-color="#101d1c"/>
      <stop offset="0.85" stop-color="#0c1515"/>
      <stop offset="1" stop-color="#172827"/>
    </linearGradient>
    <linearGradient id="s2-plate" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2c4f4c"/>
      <stop offset="0.5" stop-color="#182e2d"/>
      <stop offset="1" stop-color="#0d1919"/>
    </linearGradient>
    <linearGradient id="s2-trim" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#255450"/>
      <stop offset="0.5" stop-color="#6dd4c9"/>
      <stop offset="1" stop-color="#234e4a"/>
    </linearGradient>
    <radialGradient id="s2-sanctum" cx="50%" cy="50%" r="54%">
      <stop offset="0" stop-color="#7ef2e5" stop-opacity="0.34"/>
      <stop offset="0.5" stop-color="#2c7b74" stop-opacity="0.18"/>
      <stop offset="1" stop-color="#0c1515" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="s2-shaft" cx="50%" cy="96%" r="50%">
      <stop offset="0" stop-color="#6ee0d4" stop-opacity="0.44"/>
      <stop offset="0.5" stop-color="#1f5e59" stop-opacity="0.22"/>
      <stop offset="1" stop-color="#0c1515" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="s2-optic" cx="40%" cy="38%" r="65%">
      <stop offset="0" stop-color="#9cf7ed" stop-opacity="0.48"/>
      <stop offset="0.6" stop-color="#276e68" stop-opacity="0.38"/>
      <stop offset="1" stop-color="#091313" stop-opacity="0.92"/>
    </radialGradient>
    <pattern id="s2-alcove" width="10" height="10" patternUnits="userSpaceOnUse">
      <path d="M0 10 V0 H10" fill="none" stroke="#244542" stroke-width="0.7" opacity="0.45"/>
    </pattern>
  </defs>`;
}

function rivetsRow(xs: readonly number[], y: number, fill: string, r = 1.6): string {
  return xs.map((x) => `<circle cx="${fmt(x)}" cy="${fmt(y)}" r="${r}" fill="${fill}"/>`).join('');
}

function porthole(cx: number, cy: number, r: number, glass: string, rim: string): string {
  return `<g>
    <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r + 2.4)}" fill="#1f1a15" stroke="#0b0a09" stroke-width="1.4"/>
    <circle cx="${fmt(cx)}" cy="${fmt(cy)}" r="${fmt(r)}" fill="url(#${glass})" stroke="${rim}" stroke-width="1.2"/>
    <path d="M${fmt(cx - r * 0.45)} ${fmt(cy - r * 0.35)} A${fmt(r * 0.6)} ${fmt(r * 0.6)} 0 0 1 ${fmt(cx + r * 0.25)} ${fmt(cy - r * 0.55)}" fill="none" stroke="#fff0c8" stroke-width="1" stroke-linecap="round" opacity="0.5"/>
  </g>`;
}

function derelictBand(f: number, floors: number): string {
  const yTop = (floors - f) * BAND_H;
  const yMid = yTop + 48;
  const yBot = yTop + BAND_H;
  const isBoss = f === floors;
  const isEntry = f === 1;
  const parts: string[] = [];

  if (isBoss) {
    // Vault cupola crown at the summit of The Derelict (centered on floor mid yMid).
    parts.push(`<g class="cutaway-boss">
      <ellipse cx="200" cy="${yMid}" rx="146" ry="44" fill="url(#s1-vault)"/>
      <path d="M36 ${yBot} C36 ${yTop + 26}, 96 ${yTop + 10}, 200 ${yTop + 8} C304 ${yTop + 10}, 364 ${yTop + 26}, 364 ${yBot} Z" fill="#17110d" fill-opacity="0.72" stroke="#a98347" stroke-width="2"/>
      <path d="M58 ${yBot} C58 ${yTop + 34}, 110 ${yTop + 18}, 200 ${yTop + 16} C290 ${yTop + 18}, 342 ${yTop + 34}, 342 ${yBot}" fill="none" stroke="#6c4e2a" stroke-width="1.5" stroke-dasharray="6 4"/>
      <circle class="boss-chamber" cx="200" cy="${yMid}" r="42" fill="#120e0b" fill-opacity="0.58" stroke="#a98347" stroke-width="2"/>
      <circle cx="200" cy="${yMid}" r="34" fill="none" stroke="#d9aa5d" stroke-width="1.1" opacity="0.55"/>
      <path d="M128 ${yBot} L152 ${yTop + 22} M272 ${yBot} L248 ${yTop + 22} M200 ${yTop + 8} V${yTop + 16}" stroke="#7a5a30" stroke-width="2.2"/>
      <path d="M96 ${yBot - 6} H304" stroke="#5e4424" stroke-width="1.4"/>
      ${porthole(88, yMid + 16, 7.5, 's1-port', '#a98347')}
      ${porthole(312, yMid + 16, 7.5, 's1-port', '#a98347')}
      ${rivetsRow([118, 146, 254, 282], yTop + 24, '#a98347', 1.4)}
      ${rivetsRow([160, 178, 222, 240], yTop + 14, '#c99d56', 1.4)}
      <path d="M196 ${yTop + 8} L200 1 L204 ${yTop + 8}" fill="#a98347" stroke="#0b0a09" stroke-width="1.1"/>
    </g>`);
  } else {
    // Three recessed chamber bays aligned with node lanes (72, 200, 328).
    const bays = LANES.map((cx, i) => {
      const bayW = 92;
      const x0 = cx - bayW / 2;
      const y0 = yTop + 14;
      const bayH = 68;
      const lit = (f + i) % 3 === 0 ? 0.16 : 0.08;
      return `<g>
        <path d="M${x0} ${y0 + bayH} V${y0 + 10} L${x0 + 10} ${y0} H${x0 + bayW - 10} L${x0 + bayW} ${y0 + 10} V${y0 + bayH} Z"
          fill="#110d0a" fill-opacity="0.72" stroke="#5b4328" stroke-width="1.4"/>
        <path d="M${x0 + 6} ${y0 + bayH - 4} V${y0 + 13} L${x0 + 13} ${y0 + 6} H${x0 + bayW - 13} L${x0 + bayW - 6} ${y0 + 13} V${y0 + bayH - 4} Z"
          fill="url(#s1-grate)" opacity="0.45"/>
        <ellipse cx="${cx}" cy="${y0 + 18}" rx="32" ry="14" fill="#e8a33d" opacity="${lit}"/>
      </g>`;
    }).join('');

    // Inter-bay support pillars & pipe risers.
    const pillars = [136, 264]
      .map(
        (px) => `<g>
          <rect x="${px - 5}" y="${yTop + 8}" width="10" height="80" fill="#281f17" stroke="#0b0a09" stroke-width="1.2"/>
          <line x1="${px}" y1="${yTop + 10}" x2="${px}" y2="${yBot - 10}" stroke="#7f5f34" stroke-width="1.4" opacity="0.65"/>
          <rect x="${px - 8}" y="${yTop + 8}" width="16" height="5" fill="#473625" stroke="#0b0a09" stroke-width="1"/>
          <rect x="${px - 8}" y="${yBot - 13}" width="16" height="5" fill="#473625" stroke="#0b0a09" stroke-width="1"/>
        </g>`,
      )
      .join('');

    // Cross-bracing and portholes varied by floor index.
    const deco =
      f % 2 === 0
        ? `${porthole(25, yMid, 5.5, 's1-port', '#9c783f')}${porthole(375, yMid, 5.5, 's1-port', '#9c783f')}
           <path d="M132 ${yTop + 16} L140 ${yMid} L132 ${yBot - 16} M268 ${yTop + 16} L260 ${yMid} L268 ${yBot - 16}" fill="none" stroke="#6c4d2a" stroke-width="1.1" opacity="0.55"/>`
        : `<circle cx="136" cy="${yMid}" r="6.5" fill="#1e1712" stroke="#9e7a43" stroke-width="1.3"/>
           <circle cx="136" cy="${yMid}" r="2.2" fill="#e8a33d" opacity="0.55"/>
           <circle cx="264" cy="${yMid}" r="6.5" fill="#1e1712" stroke="#9e7a43" stroke-width="1.3"/>
           <circle cx="264" cy="${yMid}" r="2.2" fill="#e8a33d" opacity="0.55"/>`;

    parts.push(`<g class="cutaway-deck">${bays}${pillars}${deco}</g>`);
  }

  // Horizontal deck bulkhead separating floor f from f+1 (skip above boss).
  if (!isBoss) {
    parts.push(`<g class="cutaway-bulkhead">
      <rect x="16" y="${yTop - 5}" width="368" height="10" fill="url(#s1-plate)" stroke="#0b0a09" stroke-width="1.5"/>
      <line x1="20" y1="${yTop}" x2="380" y2="${yTop}" stroke="url(#s1-brass)" stroke-width="1.4" opacity="0.72"/>
      ${rivetsRow([28, 60, 108, 136, 168, 200, 232, 264, 292, 340, 372], yTop, '#a98347', 1.3)}
    </g>`);
  }

  // Entry deck base: breached boarding airlock centered at exact route origin (50%, 99%).
  if (isEntry) {
    const hatchY = yBot * 0.99;
    const hy = fmt(hatchY);
    parts.push(`<g class="cutaway-entry">
      <ellipse cx="200" cy="${hy}" rx="122" ry="26" fill="url(#s1-breach)"/>
      <rect x="14" y="${yBot - 16}" width="372" height="9" fill="url(#s1-plate)" stroke="#0b0a09" stroke-width="1.5"/>
      <line x1="24" y1="${yBot - 12}" x2="376" y2="${yBot - 12}" stroke="url(#s1-brass)" stroke-width="1.4" opacity="0.75"/>
      <path d="M52 ${yBot - 16} L40 ${yBot - 2} H112 L100 ${yBot - 16} Z" fill="#2c2219" stroke="#0b0a09" stroke-width="1.6"/>
      <path d="M45 ${yBot - 9} H107" stroke="#c99d56" stroke-width="1.3"/>
      <path d="M44 ${yBot - 2} L50 ${yBot - 1} H102 L108 ${yBot - 2} Z" fill="url(#s1-exhaust)"/>
      <path d="M300 ${yBot - 16} L288 ${yBot - 2} H360 L348 ${yBot - 16} Z" fill="#2c2219" stroke="#0b0a09" stroke-width="1.6"/>
      <path d="M293 ${yBot - 9} H355" stroke="#c99d56" stroke-width="1.3"/>
      <path d="M292 ${yBot - 2} L298 ${yBot - 1} H350 L356 ${yBot - 2} Z" fill="url(#s1-exhaust)"/>
      <g class="entry-hatch">
        <path d="M186 ${hy} L174 ${fmt(hatchY - 12)} M214 ${hy} L226 ${fmt(hatchY - 12)}" stroke="#a98347" stroke-width="2.2" stroke-linecap="round"/>
        <circle cx="200" cy="${hy}" r="14" fill="#1b120c" stroke="#c99d56" stroke-width="2.2"/>
        <circle cx="200" cy="${hy}" r="9" fill="#3a2315" stroke="#e8a33d" stroke-width="1.5"/>
        <circle class="entry-hatch-origin" cx="200" cy="${hy}" r="4" fill="#ffd470"/>
      </g>
      ${rivetsRow([32, 80, 128, 166, 234, 272, 320, 368], yBot - 11.5, '#c99d56', 1.3)}
    </g>`);
  }

  return parts.join('');
}

function derelictHull(floors: number): string {
  const h = floors * BAND_H;
  const shoulderY = Math.max(96, Math.round(h * 0.72));
  const ribs: string[] = [];
  for (let y = 104; y < h - 22; y += 32) {
    ribs.push(
      `<line x1="12" y1="${y}" x2="26" y2="${y}" stroke="#7d5d33" stroke-width="1.8"/>`,
      `<line x1="374" y1="${y}" x2="388" y2="${y}" stroke="#7d5d33" stroke-width="1.8"/>`,
    );
  }
  const bands = Array.from({ length: floors }, (_, idx) => derelictBand(idx + 1, floors)).join('');
  return `<svg class="map-cutaway" data-act="1" viewBox="0 0 ${W} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" filter="url(#grit-ink)">
    ${act1Defs()}
    <g class="hull-shell">
      <path d="M22 ${h - 2} L6 ${h - 2} L12 ${shoulderY} L14 96 Q14 14 200 6 Q386 14 386 96 L388 ${shoulderY} L394 ${h - 2} L378 ${h - 2} Z"
        fill="url(#s1-hull)" stroke="#a98347" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M30 ${h - 8} L24 ${shoulderY} L24 96 Q24 22 200 14 Q376 22 376 96 L376 ${shoulderY} L370 ${h - 8}"
        fill="none" stroke="#5e4323" stroke-width="1.4" opacity="0.8"/>
      <rect x="196" y="18" width="8" height="${Math.max(0, h - 34)}" fill="url(#s1-spine)"/>
      <path d="M32 98 V${h - 20} M368 98 V${h - 20}" stroke="#7c562c" stroke-width="3.2" opacity="0.45"/>
      <path d="M32 98 V${h - 20} M368 98 V${h - 20}" stroke="#c99d56" stroke-width="0.9" stroke-dasharray="14 26" opacity="0.55"/>
      ${ribs.join('')}
    </g>
    ${bands}
  </svg>`;
}

function reliquaryBand(f: number, floors: number): string {
  const yTop = (floors - f) * BAND_H;
  const yMid = yTop + 48;
  const yBot = yTop + BAND_H;
  const isBoss = f === floors;
  const isEntry = f === 1;
  const parts: string[] = [];

  if (isBoss) {
    // Circular Archivist Choir sanctum at the summit (centered on floor mid yMid).
    parts.push(`<g class="cutaway-boss">
      <ellipse cx="200" cy="${yMid}" rx="154" ry="46" fill="url(#s2-sanctum)"/>
      <path d="M34 ${yBot} C34 ${yTop + 26}, 96 ${yTop + 8}, 200 ${yTop + 6} C304 ${yTop + 8}, 366 ${yTop + 26}, 366 ${yBot} Z"
        fill="#0b1716" fill-opacity="0.74" stroke="#5bc2b8" stroke-width="2"/>
      <circle class="boss-chamber" cx="200" cy="${yMid}" r="42" fill="#091313" fill-opacity="0.65" stroke="#6dd4c9" stroke-width="2"/>
      <circle cx="200" cy="${yMid}" r="33" fill="none" stroke="#3c9189" stroke-width="1.3" stroke-dasharray="5 3"/>
      <circle cx="200" cy="${yMid}" r="22" fill="none" stroke="#8debe1" stroke-width="1.1" opacity="0.55"/>
      <path d="M200 ${yTop + 6} V${yTop + 16} M156 ${yMid} H134 M244 ${yMid} H266 M168 ${yTop + 22} L152 ${yTop + 10} M232 ${yTop + 22} L248 ${yTop + 10}" stroke="#5bc2b8" stroke-width="1.6" opacity="0.7"/>
      <circle cx="86" cy="${yMid + 16}" r="11" fill="#0d1d1c" stroke="#5bc2b8" stroke-width="1.5"/>
      <circle cx="86" cy="${yMid + 16}" r="4.5" fill="url(#s2-optic)"/>
      <circle cx="314" cy="${yMid + 16}" r="11" fill="#0d1d1c" stroke="#5bc2b8" stroke-width="1.5"/>
      <circle cx="314" cy="${yMid + 16}" r="4.5" fill="url(#s2-optic)"/>
      <circle cx="200" cy="${yTop + 6}" r="4.2" fill="#9be3da" stroke="#0b0a09" stroke-width="1"/>
      ${rivetsRow([112, 134, 266, 288], yBot - 10, '#5bc2b8', 1.3)}
    </g>`);
  } else {
    // Gothic-industrial archive & ossuary alcoves centered on yMid behind each lane.
    const alcoves = LANES.map((cx, i) => {
      const w = 90;
      const x0 = cx - w / 2;
      const y0 = yTop + 13;
      const ah = 70;
      const glow = (f + i) % 2 === 0 ? 0.14 : 0.08;
      return `<g>
        <path d="M${x0} ${y0 + ah} V${y0 + 20} Q${x0} ${y0}, ${cx} ${y0} Q${x0 + w} ${y0}, ${x0 + w} ${y0 + 20} V${y0 + ah} Z"
          fill="#091313" fill-opacity="0.76" stroke="#34756f" stroke-width="1.4"/>
        <path d="M${x0 + 7} ${y0 + ah - 4} V${y0 + 22} Q${x0 + 7} ${y0 + 7}, ${cx} ${y0 + 7} Q${x0 + w - 7} ${y0 + 7}, ${x0 + w - 7} ${y0 + 22} V${y0 + ah - 4} Z"
          fill="url(#s2-alcove)" opacity="0.55"/>
        <ellipse cx="${cx}" cy="${y0 + 20}" rx="30" ry="14" fill="#5bc2b8" opacity="${glow}"/>
      </g>`;
    }).join('');

    // Concentric containment ring motif behind each deck center.
    const ring = `<g opacity="0.5">
      <circle cx="200" cy="${yMid}" r="42" fill="none" stroke="#3a857e" stroke-width="1.2"/>
      <circle cx="200" cy="${yMid}" r="36" fill="none" stroke="#6dd4c9" stroke-width="0.9" stroke-dasharray="4 5"/>
    </g>`;

    const pillars = [136, 264]
      .map(
        (px) => `<g>
          <rect x="${px - 4.5}" y="${yTop + 8}" width="9" height="80" fill="#132524" stroke="#0b0a09" stroke-width="1.2"/>
          <line x1="${px}" y1="${yTop + 10}" x2="${px}" y2="${yBot - 10}" stroke="#5bc2b8" stroke-width="1.3" opacity="0.58"/>
          <circle cx="${px}" cy="${yMid}" r="6" fill="#0d1d1c" stroke="#5bc2b8" stroke-width="1.2"/>
          <circle cx="${px}" cy="${yMid}" r="2.2" fill="#8debe1" opacity="0.72"/>
        </g>`,
      )
      .join('');

    const optics = `${porthole(25, yMid, 5.2, 's2-optic', '#5bc2b8')}${porthole(375, yMid, 5.2, 's2-optic', '#5bc2b8')}`;
    parts.push(`<g class="cutaway-deck">${ring}${alcoves}${pillars}${optics}</g>`);
  }

  if (!isBoss) {
    parts.push(`<g class="cutaway-bulkhead">
      <rect x="16" y="${yTop - 5}" width="368" height="10" fill="url(#s2-plate)" stroke="#0b0a09" stroke-width="1.5"/>
      <line x1="20" y1="${yTop}" x2="380" y2="${yTop}" stroke="url(#s2-trim)" stroke-width="1.5" opacity="0.75"/>
      ${rivetsRow([28, 60, 108, 136, 168, 200, 232, 264, 292, 340, 372], yTop, '#7fdcd2', 1.25)}
    </g>`);
  }

  // Sub-deck descent shaft centered at exact route origin (50%, 99%).
  if (isEntry) {
    const hatchY = yBot * 0.99;
    const hy = fmt(hatchY);
    parts.push(`<g class="cutaway-entry">
      <ellipse cx="200" cy="${hy}" rx="122" ry="26" fill="url(#s2-shaft)"/>
      <rect x="14" y="${yBot - 15}" width="372" height="9" fill="url(#s2-plate)" stroke="#0b0a09" stroke-width="1.5"/>
      <line x1="24" y1="${yBot - 11}" x2="376" y2="${yBot - 11}" stroke="url(#s2-trim)" stroke-width="1.5" opacity="0.8"/>
      <rect x="170" y="${yBot - 22}" width="60" height="20" fill="#091a19" stroke="#5bc2b8" stroke-width="1.8"/>
      <path d="M176 ${yBot - 17} H224 M176 ${yBot - 12} H224 M176 ${yBot - 7} H224" stroke="#8debe1" stroke-width="1.2" opacity="0.75"/>
      <g class="entry-hatch">
        <circle cx="200" cy="${hy}" r="13.5" fill="#0a1f1e" stroke="#6dd4c9" stroke-width="2"/>
        <circle cx="200" cy="${hy}" r="8" fill="#1b4d49" stroke="#9cf7ed" stroke-width="1.4"/>
        <circle class="entry-hatch-origin" cx="200" cy="${hy}" r="3.5" fill="#c7fff8"/>
      </g>
      ${porthole(82, yBot - 10, 4.2, 's2-optic', '#5bc2b8')}
      ${porthole(318, yBot - 10, 4.2, 's2-optic', '#5bc2b8')}
    </g>`);
  }

  return parts.join('');
}

function reliquaryHull(floors: number): string {
  const h = floors * BAND_H;
  const coolantRings: string[] = [];
  for (let y = 104; y < h - 16; y += 32) {
    coolantRings.push(
      `<rect x="19" y="${y - 2}" width="11" height="4" rx="1" fill="#3a8a82" stroke="#0b0a09" stroke-width="0.9"/>`,
      `<rect x="370" y="${y - 2}" width="11" height="4" rx="1" fill="#3a8a82" stroke="#0b0a09" stroke-width="0.9"/>`,
    );
  }
  const midRings =
    floors >= 3
      ? `<g opacity="0.22" fill="none" stroke="#6dd4c9">
          <circle cx="200" cy="${h / 2}" r="146" stroke-width="2.2"/>
          <circle cx="200" cy="${h / 2}" r="122" stroke-width="1.2" stroke-dasharray="10 8"/>
        </g>`
      : '';
  const bands = Array.from({ length: floors }, (_, idx) => reliquaryBand(idx + 1, floors)).join('');
  return `<svg class="map-cutaway" data-act="2" viewBox="0 0 ${W} ${h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true" filter="url(#grit-ink)">
    ${act2Defs()}
    <g class="hull-shell">
      <path d="M18 ${h - 2} L12 96 Q12 12 200 4 Q388 12 388 96 L382 ${h - 2} Z"
        fill="url(#s2-hull)" stroke="#5bc2b8" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M30 ${h - 6} L24 96 Q24 20 200 12 Q376 20 376 96 L370 ${h - 6}"
        fill="none" stroke="#2d6e68" stroke-width="1.4" opacity="0.82"/>
      <line x1="24.5" y1="96" x2="24.5" y2="${h - 14}" stroke="#4db5ab" stroke-width="3.4" opacity="0.52"/>
      <line x1="375.5" y1="96" x2="375.5" y2="${h - 14}" stroke="#4db5ab" stroke-width="3.4" opacity="0.52"/>
      <line x1="24.5" y1="96" x2="24.5" y2="${h - 14}" stroke="#a8fff5" stroke-width="1" stroke-dasharray="8 20" opacity="0.45"/>
      <line x1="375.5" y1="96" x2="375.5" y2="${h - 14}" stroke="#a8fff5" stroke-width="1" stroke-dasharray="8 20" opacity="0.45"/>
      ${coolantRings.join('')}
      ${midRings}
    </g>
    ${bands}
  </svg>`;
}

/** Render the aspect-preserving cutaway ship (Act I) or Reliquary Core (Act II) SVG. */
export function shipCutawaySvg(act: 1 | 2, floors: number): string {
  const safeFloors = Math.max(1, Math.floor(floors));
  return act === 2 ? reliquaryHull(safeFloors) : derelictHull(safeFloors);
}
