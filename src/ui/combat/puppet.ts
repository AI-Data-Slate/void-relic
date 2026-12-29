/**
 * SVG puppets. A puppet is `public/art/<id>.svg`; when that file is missing (final art lands
 * separately) a generated silhouette with the same named groups stands in, so CSS animations
 * on `#head`, `#torso`, `#weapon` work for both.
 */

type Shape = 'bot' | 'robed' | 'skull' | 'bug' | 'turret' | 'pylon' | 'drone' | 'brute' | 'nest';

const SHAPES: Record<string, Shape> = {
  bastion: 'bot',
  ferrum: 'robed',
  nine: 'skull',
  skitterling: 'bug',
  spitter: 'bug',
  burrower: 'bug',
  carapaceBrute: 'brute',
  broodMother: 'nest',
  sentryTurret: 'turret',
  arcPylon: 'pylon',
  purgeVent: 'pylon',
  wardenDrone: 'drone',
  vaultWarden: 'nest',
  censorMote: 'drone',
  reliquaryHound: 'bug',
  conduitWraith: 'drone',
  ossifiedKnight: 'brute',
  psalmWeaver: 'robed',
  archivistChoir: 'pylon',
  unsealedChorus: 'nest',
};

const PALETTE: Record<string, [string, string]> = {
  bastion: ['#5b5f66', '#a98347'],
  ferrum: ['#4a2f2a', '#e8a33d'],
  nine: ['#cfc4a8', '#6fa89d'],
};

function palette(id: string, shape: Shape): [string, string] {
  if (PALETTE[id]) return PALETTE[id];
  if (shape === 'bug' || shape === 'brute' || shape === 'nest') return ['#3d4a28', '#8fa05a'];
  return ['#3b3a3c', '#b4532a'];
}

function body(shape: Shape, main: string, accent: string): string {
  switch (shape) {
    case 'bot':
      return `<g id="legs"><rect x="30" y="118" width="16" height="30" fill="${main}"/><rect x="54" y="118" width="16" height="30" fill="${main}"/></g>
        <g id="torso"><rect x="22" y="62" width="56" height="62" rx="6" fill="${main}"/><rect x="34" y="76" width="32" height="12" fill="${accent}"/></g>
        <g id="arm-back"><rect x="10" y="70" width="14" height="40" rx="4" fill="${main}"/></g>
        <g id="weapon"><rect x="74" y="74" width="30" height="16" rx="3" fill="${accent}"/><rect x="100" y="76" width="14" height="12" fill="#2a2420"/></g>
        <g id="head"><rect x="32" y="40" width="36" height="24" rx="5" fill="${main}"/><rect x="40" y="48" width="20" height="6" fill="${accent}"/></g>`;
    case 'robed':
      return `<g id="torso"><path d="M30 64 L70 64 L84 150 L16 150 Z" fill="${main}"/><rect x="40" y="86" width="20" height="5" fill="${accent}"/></g>
        <g id="arm-back"><rect x="22" y="70" width="10" height="36" rx="4" fill="${main}"/></g>
        <g id="weapon"><rect x="80" y="28" width="5" height="116" fill="#7a5a34"/><circle cx="82" cy="24" r="8" fill="${accent}"/></g>
        <g id="head"><circle cx="50" cy="48" r="14" fill="#c9a98a"/><path d="M34 46 Q50 22 66 46 Z" fill="${main}"/></g>`;
    case 'skull':
      return `<g id="torso"><ellipse cx="50" cy="104" rx="16" ry="12" fill="${accent}" opacity="0.75"/></g>
        <g id="head"><ellipse cx="50" cy="66" rx="30" ry="28" fill="${main}"/><rect x="36" y="86" width="28" height="12" fill="${main}"/>
        <circle cx="39" cy="64" r="8" fill="#14110e"/><circle cx="61" cy="64" r="8" fill="#14110e"/><circle cx="39" cy="64" r="3" fill="${accent}"/><circle cx="61" cy="64" r="3" fill="${accent}"/></g>
        <g id="weapon"><rect x="76" y="92" width="22" height="6" fill="${accent}"/></g>`;
    case 'bug':
      return `<g id="legs"><path d="M20 120 L8 146 M36 124 L28 150 M64 124 L72 150 M80 120 L92 146" stroke="${main}" stroke-width="5" fill="none"/></g>
        <g id="torso"><ellipse cx="50" cy="104" rx="32" ry="22" fill="${main}"/><ellipse cx="50" cy="98" rx="20" ry="10" fill="${accent}" opacity="0.5"/></g>
        <g id="weapon"><path d="M22 96 L2 84 L16 108 Z" fill="${accent}"/></g>
        <g id="head"><circle cx="24" cy="96" r="12" fill="${main}"/><circle cx="20" cy="93" r="3" fill="#d6c05a"/></g>`;
    case 'brute':
      return `<g id="legs"><rect x="22" y="118" width="18" height="34" fill="${main}"/><rect x="60" y="118" width="18" height="34" fill="${main}"/></g>
        <g id="torso"><path d="M12 112 Q50 20 88 112 Z" fill="${main}"/><path d="M30 100 Q50 52 70 100" stroke="${accent}" stroke-width="5" fill="none"/></g>
        <g id="weapon"><path d="M8 100 L-6 70 L24 90 Z" fill="${accent}"/></g>
        <g id="head"><circle cx="40" cy="62" r="11" fill="${main}"/><circle cx="36" cy="60" r="3" fill="#d6c05a"/></g>`;
    case 'nest':
      return `<g id="torso"><ellipse cx="50" cy="96" rx="44" ry="50" fill="${main}"/><circle cx="34" cy="86" r="9" fill="${accent}" opacity="0.6"/><circle cx="62" cy="104" r="12" fill="${accent}" opacity="0.5"/></g>
        <g id="weapon"><path d="M14 70 L-4 44 M86 70 L104 44" stroke="${accent}" stroke-width="6" fill="none"/></g>
        <g id="head"><circle cx="50" cy="52" r="14" fill="${main}"/><circle cx="44" cy="50" r="3" fill="#d6c05a"/><circle cx="56" cy="50" r="3" fill="#d6c05a"/></g>`;
    case 'turret':
      return `<g id="torso"><rect x="26" y="108" width="48" height="40" fill="${main}"/><rect x="12" y="144" width="76" height="8" fill="#2a2420"/></g>
        <g id="head"><rect x="30" y="72" width="40" height="36" rx="6" fill="${main}"/><circle cx="50" cy="90" r="8" fill="${accent}"/></g>
        <g id="weapon"><rect x="-8" y="84" width="40" height="10" fill="${accent}"/></g>`;
    case 'pylon':
      return `<g id="torso"><path d="M36 150 L44 50 L56 50 L64 150 Z" fill="${main}"/></g>
        <g id="head"><circle cx="50" cy="40" r="16" fill="${accent}"/><circle cx="50" cy="40" r="7" fill="#f4e2b0"/></g>
        <g id="weapon"><path d="M34 90 L12 80 M66 90 L88 80" stroke="${accent}" stroke-width="4" fill="none"/></g>`;
    case 'drone':
      return `<g id="torso"><ellipse cx="50" cy="96" rx="30" ry="22" fill="${main}"/></g>
        <g id="head"><circle cx="50" cy="92" r="9" fill="${accent}"/></g>
        <g id="weapon"><rect x="18" y="112" width="64" height="6" fill="${accent}"/></g>`;
  }
}

export function placeholderSvg(id: string): string {
  const shape = SHAPES[id] ?? 'bug';
  const [main, accent] = palette(id, shape);
  return `<svg class="puppet-svg placeholder" viewBox="-10 10 120 150" role="img" aria-label="${id}" xmlns="http://www.w3.org/2000/svg" filter="url(#grit-ink)">${body(shape, main, accent)}</svg>`;
}

/** Every puppet is drawn on this sheet. Feet stand at y 150 to 154, with empty paper below. */
const SHEET = '-10 10 120 150';
const GROUNDED = '-10 10 120 144';

/** Twins are two of a kind, not copies: the second has a rusty coat, the third a pale one. */
const COATS: Record<string, { to: [number, number, number]; share: number }> = {
  '1': { to: [0x8c, 0x32, 0x1c], share: 0.34 },
  '2': { to: [0xd6, 0xca, 0xa6], share: 0.3 },
};
const OUTLINE = '#14110e';

/**
 * Stand a loaded puppet on the floor of its box, whatever the box's shape, and give a twin its
 * coat. Colours are mixed once in the markup: no filter has to run while the figure breathes.
 */
export function dressPuppet(svg: Element | null, variant = '0'): void {
  if (!svg) return;
  if (svg.getAttribute('viewBox') === SHEET) svg.setAttribute('viewBox', GROUNDED);
  svg.setAttribute('preserveAspectRatio', 'xMidYMax meet');
  const coat = COATS[variant];
  if (!coat) return;
  for (const el of svg.querySelectorAll('[fill], [stroke]')) {
    for (const attr of ['fill', 'stroke']) {
      const hex = el.getAttribute(attr) ?? '';
      if (!/^#[0-9a-f]{6}$/i.test(hex) || hex.toLowerCase() === OUTLINE) continue;
      const mixed = coat.to.map((to, i) => {
        const from = parseInt(hex.slice(1 + 2 * i, 3 + 2 * i), 16);
        return Math.round(from + (to - from) * coat.share)
          .toString(16)
          .padStart(2, '0');
      });
      el.setAttribute(attr, `#${mixed.join('')}`);
    }
  }
}

const cache = new Map<string, Promise<string>>();

/** Resolves to SVG markup for a unit: the shipped puppet when present, else the placeholder. */
export function loadPuppet(id: string): Promise<string> {
  let hit = cache.get(id);
  if (!hit) {
    const url = `${import.meta.env.BASE_URL}art/${encodeURIComponent(id)}.svg`;
    hit = fetch(url)
      .then(async (res) => {
        const text = res.ok ? await res.text() : '';
        // A static host may answer a missing file with the index page: only accept real SVG.
        return /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/i.test(text) ? text : placeholderSvg(id);
      })
      .catch(() => placeholderSvg(id));
    cache.set(id, hit);
  }
  return hit;
}
