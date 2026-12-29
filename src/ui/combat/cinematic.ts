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

/** Measure the live formation, including a wrapped relic strip. The compact banner uses the
 * header strip itself; neither placement needs to take space from the hand or move the stage. */
function placeBanner(root: HTMLElement, banner: HTMLElement): void {
  const top = root.getBoundingClientRect().top;
  const hud = (root.querySelector('.hud')?.getBoundingClientRect().bottom ?? top) - top;
  const first = Math.min(
    ...[...root.querySelectorAll('.unit .intent, .unit .plate')]
      .filter((el) => el.getClientRects().length)
      .map((el) => el.getBoundingClientRect().top - top),
  );
  banner.classList.remove('docked');
  banner.style.removeProperty('max-height');
  const dock = first - hud < banner.getBoundingClientRect().height + 8;
  banner.classList.toggle('docked', dock);
  if (dock) banner.style.maxHeight = `${Math.max(36, Math.floor(first - 8))}px`;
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
  const position = () => placeBanner(root, banner);
  position();
  // Recheck before paint, not on a timer. The banner is absolute and is not itself observed.
  const observer = new ResizeObserver(position);
  observer.observe(root);
  for (const el of root.querySelectorAll('.hud, .stage, .unit, .intent, .plate')) {
    observer.observe(el);
  }
  banner.classList.add('phase-show');
  const hold = reduced ? 1400 : 2600;
  if (chorus) crackSeal(root, hold);
  window.setTimeout(() => {
    observer.disconnect();
    banner.hidden = true;
    banner.classList.remove('phase-show');
  }, hold);
}
