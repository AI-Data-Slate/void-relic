/**
 * Combat backdrops, one per act. Act I is the derelict ship bay, one static layered SVG (viewBox 1600×700, `xMidYMid slice`, so narrow
 * screens always keep the centre arch and wide ones keep both lineups).
 *
 * Reading order, back to front: far wall → recessed arch framing the central gap → curved ship
 * ribs → mid-depth pipework (restrained amber edge light, kept above head height) → quiet,
 * low-detail warm fields behind each lineup so dark silhouettes separate from the wall → deck
 * planes with seams and lit contact pools. Everything is original vector art, `aria-hidden`,
 * pointer-inert (see `.backdrop` in combat.css) and has no animation of its own.
 */

/** Deck horizon: units stand on or just below this line. */
const HORIZON = 370;

/**
 * Static deckwork: a grating let into the floor from side to side and a short railing at each
 * edge of the deck. One continuous strip, because anything standing apart near the middle ends
 * up under a figure and reads as its stand. No animation, no external references, no hit targets.
 */
function deckwork(metal: string, rim: string, rivet: string): string {
  const top = HORIZON + 26;
  const slots = Array.from({ length: 100 }, (_, i) => `M${i * 16 + 8} ${top + 3} l-3 10`).join(' ');
  const rivets = Array.from(
    { length: 10 },
    (_, i) => `<circle cx="${i * 160 + 80}" cy="${top + 21}" r="2" fill="${rivet}"/>`,
  ).join('');
  const grating = `<rect y="${top}" width="1600" height="16" fill="#080807"/><path d="M0 ${top} H1600 M0 ${top + 16} H1600" stroke="${metal}" stroke-width="2"/><path d="${slots}" stroke="${metal}" stroke-width="3"/>${rivets}`;
  // Two posts and two rails, running out of the picture's side. Short screens hide them
  // (stage-presence.css): there they would stick out between the name plates.
  const railings = [250, 1260]
    .map((x) => {
      const posts = [x, x + 80]
        .map(
          (at) =>
            `<rect x="${at}" y="${HORIZON - 46}" width="10" height="60" rx="3"/><rect x="${at - 4}" y="${HORIZON + 12}" width="18" height="6" rx="2"/>`,
        )
        .join('');
      return `<g class="bd-rail" fill="${metal}" stroke="#0b0a09" stroke-width="2"><rect x="${x - 6}" y="${HORIZON - 40}" width="102" height="6" rx="3"/><rect x="${x - 6}" y="${HORIZON - 18}" width="102" height="5" rx="2"/>${posts}<path d="M${x} ${HORIZON - 38} h90" stroke="${rim}" stroke-opacity="0.5"/></g>`;
    })
    .join('');
  // Dimmed with fill-opacity and stroke-opacity on purpose. `opacity` on this group would give it a
  // transparency layer as wide as the deck inside the backdrop's noise filter, which dropped a
  // 1440x900 fight from 60 to 15 frames a second in software rendering.
  return `<g class="bd-deckwork" fill-opacity="0.7" stroke-opacity="0.7"><path d="M0 ${HORIZON + 62} H1600" stroke="${rim}" stroke-width="1.5" opacity="0.45"/>${grating}${railings}</g>`;
}

/** A curved gothic rib: dark body with a thin inner amber edge. */
function rib(side: 'l' | 'r', from: number, lift: number): string {
  const s = side === 'l' ? 1 : -1;
  const x = (v: number): number => (side === 'l' ? v : 1600 - v);
  const d = `M${x(from)} ${HORIZON} C${x(from + 30)} 280 ${x(from + 100)} 120 ${x(from + 300 + lift)} -10`;
  return `<path d="${d}" fill="none" stroke="#0c0a09" stroke-width="30"/>
    <path d="${d}" fill="none" stroke="#e8a33d" stroke-width="2" opacity="0.16" transform="translate(${s * 11} 0)"/>`;
}

/** A horizontal pipe run with a lit upper edge and flange joints. */
function pipe(y: number, h: number, joints: number[]): string {
  const flanges = joints
    .map((x) => `<rect x="${x}" y="${y - 4}" width="12" height="${h + 8}" fill="#0f0c0a"/>`)
    .join('');
  return `<rect y="${y}" width="1600" height="${h}" fill="#1c1510"/>
    <rect y="${y}" width="1600" height="2" fill="#e8a33d" opacity="0.3"/>
    <rect y="${y + h - 2}" width="1600" height="2" fill="#050403" opacity="0.7"/>${flanges}`;
}

/** Wall sconce: small, warm, static. The big wash is the `.torchlight` layer in combat.css. */
function torch(side: 'left' | 'right', cx: number): string {
  return `<g class="torch torch-${side}"><rect x="${cx - 6}" y="150" width="12" height="40" fill="#3a2b1d"/>
    <circle class="torch-glow" cx="${cx}" cy="140" r="120" fill="url(#bd-torch)"/>
    <path d="M${cx} 112 q-12 16 0 34 q12 -18 0 -34 Z" fill="#f4c46a"/></g>`;
}

export function backdropSvg(act: 1 | 2 = 1): string {
  return act === 2 ? reliquaryCore() : derelictBay();
}

function derelictBay(): string {
  const ribs = [rib('l', 270, 0), rib('l', 420, 40), rib('r', 270, 0), rib('r', 420, 40)].join('');
  const archFar = `M650 ${HORIZON} V240 C650 150 740 100 800 70 C860 100 950 150 950 240 V${HORIZON} Z`;
  const archMid = `M610 ${HORIZON} V225 C610 125 720 70 800 34 C880 70 990 125 990 225 V${HORIZON} Z`;
  const archOut = `M570 ${HORIZON} V210 C570 100 690 40 800 4 C910 40 1030 100 1030 210 V${HORIZON} Z`;
  const seams = [HORIZON + 40, HORIZON + 90, HORIZON + 160, HORIZON + 250]
    .map((y) => `<path d="M0 ${y} H1600" stroke="#050403" stroke-width="3" opacity="0.55"/>`)
    .join('');
  const spokes = [400, 1200, 800, -100, 1700]
    .map((x) => `<path d="M800 ${HORIZON} L${x} 700"/>`)
    .join('');
  return `<svg class="backdrop-svg" viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bd-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0d0b0a"/><stop offset="0.55" stop-color="#211a13"/><stop offset="1" stop-color="#2c2117"/>
    </linearGradient>
    <linearGradient id="bd-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2d2318"/><stop offset="0.3" stop-color="#18120d"/><stop offset="1" stop-color="#070605"/>
    </linearGradient>
    <radialGradient id="bd-depth" cx="50%" cy="75%" r="70%">
      <stop offset="0" stop-color="#7a5a38"/><stop offset="0.6" stop-color="#3b2b1c"/><stop offset="1" stop-color="#1a130d"/>
    </radialGradient>
    <radialGradient id="bd-field"><stop offset="0" stop-color="#5e4630" stop-opacity="0.8"/><stop offset="0.65" stop-color="#40301f" stop-opacity="0.5"/><stop offset="1" stop-color="#40301f" stop-opacity="0"/></radialGradient>
    <radialGradient id="bd-pool"><stop offset="0" stop-color="#8a6a43" stop-opacity="0.5"/><stop offset="1" stop-color="#8a6a43" stop-opacity="0"/></radialGradient>
    <radialGradient id="bd-torch"><stop offset="0" stop-color="#e8a33d" stop-opacity="0.4"/><stop offset="1" stop-color="#e8a33d" stop-opacity="0"/></radialGradient>
    <radialGradient id="bd-fog" cx="50%" cy="100%" r="80%"><stop offset="0" stop-color="#6d7e46" stop-opacity="0.16"/><stop offset="1" stop-color="#6d7e46" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1600" height="700" fill="url(#bd-wall)"/>
  <g class="bd-arch">
    <path d="${archOut}" fill="#0f0c0a" stroke="#4a3624" stroke-width="4"/>
    <path d="${archMid}" fill="#17110d" stroke="#3a2a1b" stroke-width="3"/>
    <path d="${archFar}" fill="url(#bd-depth)" stroke="#6b4e30" stroke-width="2"/>
    <path d="M650 300 H950" stroke="#1a130d" stroke-width="3" opacity="0.4"/>
  </g>
  <g class="bd-ribs">${ribs}</g>
  <g class="bd-pipes" opacity="0.65">${pipe(100, 22, [330, 560, 1050, 1270])}${pipe(142, 10, [440, 1160])}${pipe(224, 14, [300, 1300])}</g>
  <ellipse class="bd-field" cx="480" cy="340" rx="360" ry="190" fill="url(#bd-field)"/>
  <ellipse class="bd-field" cx="1220" cy="340" rx="320" ry="190" fill="url(#bd-field)"/>
  ${torch('left', 300)}${torch('right', 1300)}
  <path d="M0 ${HORIZON} H1600 V700 H0 Z" fill="url(#bd-floor)"/>
  <path d="M0 ${HORIZON} H1600" stroke="#6b4e30" stroke-width="2" opacity="0.5"/>
  <g class="bd-seams">${seams}<g stroke="#050403" stroke-width="2" opacity="0.3">${spokes}</g></g>
  <ellipse cx="480" cy="${HORIZON + 22}" rx="330" ry="40" fill="url(#bd-pool)"/>
  <ellipse cx="1220" cy="${HORIZON + 22}" rx="300" ry="40" fill="url(#bd-pool)"/>
  <g fill="#7e211c" opacity="0.4"><path d="M300 560 q20 -16 46 -2 q-10 26 -40 18 Z"/><path d="M1180 620 q22 -12 40 4 q-6 20 -34 14 Z"/></g>
  ${deckwork('#4a3624', '#e8a33d', '#c89442')}
  <rect y="380" width="1600" height="320" fill="url(#bd-fog)"/>
</svg>`;
}

/** A gothic rib snapped part-way up: two lengths of dark stone with a cold inner edge. */
function brokenRib(side: 'l' | 'r', from: number, lift: number): string {
  const x = (v: number): number => (side === 'l' ? v : 1600 - v);
  const inner = side === 'l' ? 11 : -11;
  const lower = `M${x(from)} ${HORIZON} C${x(from + 20)} 310 ${x(from + 45)} 250 ${x(from + 80)} 200`;
  const upper = `M${x(from + 112)} 162 C${x(from + 160)} 105 ${x(from + 220 + lift)} 45 ${x(from + 290 + lift)} -10`;
  return [lower, upper]
    .map(
      (d) =>
        `<path d="${d}" fill="none" stroke="#060d0d" stroke-width="30"/><path d="${d}" fill="none" stroke="#5bc2b8" stroke-width="2" opacity="0.22" transform="translate(${inner} 0)"/>`,
    )
    .join('');
}

/** A containment ring hung from the vault roof, with its two chains. */
function ring(cx: number, cy: number, rx: number, ry: number): string {
  return `<path d="M${cx - rx * 0.7} 0 V${cy - ry * 0.7} M${cx + rx * 0.7} 0 V${cy - ry * 0.7}" stroke="#1d3a38" stroke-width="3" stroke-dasharray="10 5"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#060d0d" stroke-width="16"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#5bc2b8" stroke-width="2.5" opacity="0.5"/>
    <ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="none" stroke="#295a55" stroke-width="10" stroke-dasharray="3 26"/>`;
}

/** A vertical conduit: dark sleeve, lit core. */
function conduit(x: number): string {
  return `<rect x="${x - 9}" width="18" height="${HORIZON}" fill="#081312"/>
    <rect x="${x - 2}" width="4" height="${HORIZON}" fill="#5bc2b8" opacity="0.3"/>
    <path d="M${x - 13} 96 h26 M${x - 13} 250 h26" stroke="#295a55" stroke-width="7"/>`;
}

/** The Reliquary Core: containment rings and broken ribs around a sealed verdigris gate. */
function reliquaryCore(): string {
  const ribs = [
    brokenRib('l', 260, 0),
    brokenRib('l', 410, 40),
    brokenRib('r', 260, 0),
    brokenRib('r', 410, 40),
  ].join('');
  const seams = [HORIZON + 40, HORIZON + 90, HORIZON + 160, HORIZON + 250]
    .map((y) => `<path d="M0 ${y} H1600" stroke="#020606" stroke-width="3" opacity="0.6"/>`)
    .join('');
  const spokes = [400, 1200, 800, -100, 1700]
    .map((x) => `<path d="M800 ${HORIZON} L${x} 700"/>`)
    .join('');
  return `<svg class="backdrop-svg" viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bd2-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#050b0c"/><stop offset="0.55" stop-color="#0e2221"/><stop offset="1" stop-color="#163230"/>
    </linearGradient>
    <linearGradient id="bd2-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#19322f"/><stop offset="0.3" stop-color="#0b1817"/><stop offset="1" stop-color="#030707"/>
    </linearGradient>
    <radialGradient id="bd2-core" cx="50%" cy="60%" r="60%">
      <stop offset="0" stop-color="#5bc2b8" stop-opacity="0.75"/><stop offset="0.5" stop-color="#295a55"/><stop offset="1" stop-color="#0a1a19"/>
    </radialGradient>
    <radialGradient id="bd2-field"><stop offset="0" stop-color="#5f8f88" stop-opacity="0.8"/><stop offset="0.65" stop-color="#345f5a" stop-opacity="0.55"/><stop offset="1" stop-color="#345f5a" stop-opacity="0"/></radialGradient>
    <radialGradient id="bd2-pool"><stop offset="0" stop-color="#5bc2b8" stop-opacity="0.34"/><stop offset="1" stop-color="#5bc2b8" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1600" height="700" fill="url(#bd2-wall)"/>
  ${[90, 210, 1390, 1510].map(conduit).join('')}
  <g class="bd-arch">
    <circle cx="800" cy="205" r="205" fill="#060f0f" stroke="#295a55" stroke-width="5"/>
    <circle cx="800" cy="205" r="160" fill="url(#bd2-core)" stroke="#5bc2b8" stroke-width="2" opacity="0.9"/>
    <path d="M800 45 V${HORIZON} M662 125 L938 285 M938 125 L662 285" stroke="#081514" stroke-width="12"/>
    <circle cx="800" cy="205" r="52" fill="#081514" stroke="#5bc2b8" stroke-width="3"/>
    <path d="M800 162 L823 205 L800 248 L777 205 Z" fill="#5bc2b8" opacity="0.7"/>
  </g>
  <g class="bd-rings">${ring(800, 96, 290, 42)}${ring(330, 92, 130, 30)}${ring(1270, 92, 130, 30)}</g>
  <g class="bd-ribs">${ribs}</g>
  <ellipse class="bd-field" cx="480" cy="330" rx="360" ry="185" fill="url(#bd2-field)"/>
  <ellipse class="bd-field" cx="1220" cy="330" rx="320" ry="185" fill="url(#bd2-field)"/>
  <path d="M0 ${HORIZON} H1600 V700 H0 Z" fill="url(#bd2-floor)"/>
  <path d="M0 ${HORIZON} H1600" stroke="#5bc2b8" stroke-width="2" opacity="0.4"/>
  <g class="bd-seams">${seams}<g stroke="#020606" stroke-width="2" opacity="0.35">${spokes}</g></g>
  <ellipse cx="480" cy="${HORIZON + 22}" rx="330" ry="40" fill="url(#bd2-pool)"/>
  <ellipse cx="1220" cy="${HORIZON + 22}" rx="300" ry="40" fill="url(#bd2-pool)"/>
  <path d="M800 ${HORIZON} L770 430 L815 470 L780 560 L830 700" fill="none" stroke="#5bc2b8" stroke-width="3" opacity="0.35"/>
  ${deckwork('#295a55', '#5bc2b8', '#8ad9ce')}
</svg>`;
}
