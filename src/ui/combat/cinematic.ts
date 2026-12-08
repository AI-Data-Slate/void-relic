/** Show the boss phase-change beat. The banner stays briefly, then fades; no input is blocked. */
export function playPhaseCinematic(root: HTMLElement, name: string, spawns = 0): void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const banner = root.querySelector<HTMLElement>('[data-testid="phase-banner"]');
  if (!banner) return;
  root.dataset.phaseSeen = 'true';
  banner.textContent =
    `The shell breaks — ${name} emerges` + (spawns ? ` · ${spawns} Brood burst out` : '');
  banner.hidden = false;
  banner.classList.remove('phase-show');
  void banner.offsetWidth;
  banner.classList.add('phase-show');
  const hold = reduced ? 1400 : 2600;
  window.setTimeout(() => {
    banner.hidden = true;
    banner.classList.remove('phase-show');
  }, hold);
}
