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
 * Put the banner in the first free strip of the screen: just under the HUD when there is room,
 * else docked to the very top, always clear of intents, name plates and health bars.
 */
function placeBanner(root: HTMLElement, banner: HTMLElement): void {
  const rootRect = root.getBoundingClientRect();
  const hudBottom =
    (root.querySelector('.hud')?.getBoundingClientRect().bottom ?? rootRect.top) - rootRect.top;
  banner.style.removeProperty('max-height');
  banner.style.removeProperty('padding');
  banner.style.removeProperty('font-size');
  banner.style.removeProperty('overflow');
  const bannerH = banner.getBoundingClientRect().height;
  const topOf = (sel: string): number =>
    Math.min(
      ...[...root.querySelectorAll<HTMLElement>(sel)]
        .filter((el) => el.getClientRects().length)
        .map((el) => el.getBoundingClientRect().top - rootRect.top),
    );
  const minUnitTop = Math.min(topOf('.unit .intent'), topOf('.unit .plate'));
  if (Number.isFinite(minUnitTop) && minUnitTop - hudBottom < bannerH + 8) {
    // Short viewport: dock compactly at the top edge, reserving 4px for `top` and 4px of air
    // below the box. Global border-box sizing makes max-height include padding; overflow:hidden
    // still guards against an unexpectedly tall wrapped line.
    const top = 4;
    const cap = Math.max(24, Math.floor(minUnitTop - top - 8));
    banner.style.top = `${top}px`;
    banner.style.maxHeight = `${cap}px`;
    banner.style.overflow = 'hidden';
    banner.style.padding = '0.2rem 0.6rem';
    banner.style.fontSize = 'clamp(0.75rem, 3vw, 1rem)';
  } else {
    banner.style.top = `${Math.round(hudBottom + 4)}px`;
  }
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
  placeBanner(root, banner);
  banner.classList.remove('phase-show');
  void banner.offsetWidth;
  banner.classList.add('phase-show');
  const hold = reduced ? 1400 : 2600;
  if (chorus) crackSeal(root, hold);

  // The viewport can change while the banner is still up (rotation, responsive devtools), and
  // the HUD can wrap when relics change. Keep clearing unit text for the whole visible window.
  // ResizeObserver and the window resize event are both frame-driven and can lag behind a
  // viewport change (measured: still carrying desktop geometry 120ms after a live resize), so
  // also re-measure on a timer: cheap for a 1-2.6s banner, and it converges regardless of
  // whether the compositor is producing frames.
  const reposition = (): void => {
    if (!banner.hidden) placeBanner(root, banner);
  };
  const observer = new ResizeObserver(reposition);
  observer.observe(root);
  const relics = root.querySelector('.combat-relics');
  if (relics) observer.observe(relics);
  window.addEventListener('resize', reposition);
  const poll = window.setInterval(reposition, 80);
  window.setTimeout(() => {
    banner.hidden = true;
    banner.classList.remove('phase-show');
    observer.disconnect();
    window.removeEventListener('resize', reposition);
    window.clearInterval(poll);
  }, hold);
}
