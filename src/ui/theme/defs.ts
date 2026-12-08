/**
 * Shared SVG filter definitions: the grit stack from the art direction.
 * Mounted once in the document; effects are referenced by id from CSS/markup.
 */
export function gritDefs(): string {
  return `
<svg class="grit-defs" aria-hidden="true" width="0" height="0" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="grit-film" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.72" numOctaves="3" seed="7" result="noise"/>
      <feColorMatrix in="noise" type="saturate" values="0" result="mono"/>
      <feComponentTransfer in="mono" result="grain">
        <feFuncA type="linear" slope="0.16"/>
      </feComponentTransfer>
      <feBlend in="SourceGraphic" in2="grain" mode="multiply"/>
    </filter>
    <filter id="grit-ink" x="-20%" y="-20%" width="140%" height="140%">
      <feMorphology in="SourceAlpha" operator="dilate" radius="1.2" result="outline"/>
      <feFlood flood-color="#0b0a09" result="ink"/>
      <feComposite in="ink" in2="outline" operator="in" result="stroke"/>
      <feMerge><feMergeNode in="stroke"/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <radialGradient id="grit-vignette" cx="50%" cy="46%" r="72%">
      <stop offset="55%" stop-color="#000000" stop-opacity="0"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.82"/>
    </radialGradient>
    <filter id="grit-hit-flash" x="-20%" y="-20%" width="140%" height="140%">
      <feColorMatrix in="SourceGraphic" type="matrix"
        values="1 0 0 0 0.9  0 0 0 0 0.1  0 0 0 0 0.1  0 0 0 1 0"/>
    </filter>
  </defs>
</svg>`;
}
