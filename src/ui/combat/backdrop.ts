/** Torch-lit derelict corridor, layered SVG: far wall, ribs, pipes, floor, two torches, fog. */
export function backdropSvg(): string {
  const ribs = [90, 250, 430, 640, 880, 1140, 1400]
    .map(
      (x, i) =>
        `<rect x="${x}" y="0" width="${14 + i * 3}" height="470" fill="#0e0c0b" opacity="${0.55 + i * 0.05}"/>`,
    )
    .join('');
  return `<svg class="backdrop-svg" viewBox="0 0 1600 700" preserveAspectRatio="xMidYMid slice" aria-hidden="true" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="bd-wall" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0b0a09"/><stop offset="0.7" stop-color="#1b1612"/><stop offset="1" stop-color="#241b14"/>
    </linearGradient>
    <linearGradient id="bd-floor" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a1410"/><stop offset="1" stop-color="#070605"/>
    </linearGradient>
    <radialGradient id="bd-torch"><stop offset="0" stop-color="#e8a33d" stop-opacity="0.55"/><stop offset="1" stop-color="#e8a33d" stop-opacity="0"/></radialGradient>
    <radialGradient id="bd-fog" cx="50%" cy="100%" r="80%"><stop offset="0" stop-color="#6d7e46" stop-opacity="0.22"/><stop offset="1" stop-color="#6d7e46" stop-opacity="0"/></radialGradient>
  </defs>
  <rect width="1600" height="700" fill="url(#bd-wall)"/>
  ${ribs}
  <g opacity="0.8" fill="none" stroke="#3a2a1d" stroke-width="10">
    <path d="M0 120 H1600"/><path d="M0 160 H1600" stroke-width="5"/><path d="M0 330 H1600" stroke-width="7"/>
  </g>
  <g fill="#2a1d14"><rect x="520" y="200" width="150" height="190" rx="6"/><rect x="1010" y="215" width="120" height="175" rx="6"/></g>
  <g fill="#3b2f22"><rect x="534" y="214" width="122" height="14"/><rect x="1024" y="229" width="92" height="14"/></g>
  <path d="M0 470 L1600 470 L1600 700 L0 700 Z" fill="url(#bd-floor)"/>
  <g stroke="#2b2118" stroke-width="3" opacity="0.8">
    <path d="M0 520 H1600"/><path d="M0 590 H1600"/><path d="M800 470 L240 700"/><path d="M800 470 L1360 700"/><path d="M800 470 V700"/>
  </g>
  <g fill="#7e211c" opacity="0.5"><path d="M300 560 q20 -16 46 -2 q-10 26 -40 18 Z"/><path d="M1180 610 q22 -12 40 4 q-6 20 -34 14 Z"/></g>
  <g class="torch torch-left"><rect x="150" y="190" width="12" height="46" fill="#4a3826"/><circle class="torch-glow" cx="156" cy="180" r="170" fill="url(#bd-torch)"/><path d="M156 150 q-14 18 0 38 q14 -18 0 -38 Z" fill="#f4c46a"/></g>
  <g class="torch torch-right"><rect x="1438" y="190" width="12" height="46" fill="#4a3826"/><circle class="torch-glow" cx="1444" cy="180" r="170" fill="url(#bd-torch)"/><path d="M1444 150 q-14 18 0 38 q14 -18 0 -38 Z" fill="#f4c46a"/></g>
  <rect y="430" width="1600" height="270" fill="url(#bd-fog)"/>
</svg>`;
}
