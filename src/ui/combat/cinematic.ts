/** Fracture lines of the containment seal, in a 100x100 box stretched over the battlefield. */
const CRACKS = `<svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">
  <path d="M50 38 L42 24 L45 14 L36 0 M50 38 L63 27 L61 16 L72 0 M50 38 L34 43 L22 36 L0 41 M50 38 L68 46 L79 42 L100 52 M50 38 L45 57 L52 70 L44 100 M42 24 L28 18 M68 46 L71 64 L84 78" />
</svg>`;

/** A brief flash of cracks across the screen; decorative and click-through. */
function crackSeal(root: HTMLElement, hold: number): void {
  const crack = document.createElement('div');
  crack.className = 'containment-crack';
  crack.setAttribute('aria-hidden', 'true');
  crack.innerHTML = CRACKS;
  root.append(crack);
  window.setTimeout(() => crack.remove(), hold);
}

/**
 * Show the boss phase-change beat for the enemy the boss turns `into`. The banner stays briefly,
 * then fades; no input is blocked.
 */
export function playPhaseCinematic(root: HTMLElement, into: string, spawns = 0): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const banner = root.querySelector<HTMLElement>('[data-testid="phase-banner"]');
  if (!banner) return;
  const chorus = into === 'unsealedChorus';
  root.dataset.phaseSeen = 'true';
  banner.textContent = chorus
    ? 'The seal shatters — The Unsealed Chorus wakes' +
      (spawns ? ` · ${spawns} Motes drift free` : '')
    : 'The shell breaks — The Nest Unbound emerges' +
      (spawns ? ` · ${spawns} Brood burst out` : '');
  banner.hidden = false;
  banner.classList.remove('phase-show');
  void banner.offsetWidth;
  banner.classList.add('phase-show');
  const hold = reduced ? 1400 : 2600;
  if (chorus) crackSeal(root, hold);
  window.setTimeout(() => {
    banner.hidden = true;
    banner.classList.remove('phase-show');
  }, hold);
}
