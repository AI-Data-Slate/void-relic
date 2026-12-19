import { sfx as appSfx, type Sfx } from './sfx';

export interface SoundToggle {
  el: HTMLButtonElement;
  /** Stop following the shared preference (call when the screen is torn down). */
  destroy(): void;
}

/**
 * The accessible Sound switch used on the title and combat screens. A real button with
 * `aria-pressed`, so it reads "Sound: On, toggle button" and works with Space/Enter. The click is
 * the user gesture that creates/resumes the single audio context. Every instance follows the
 * shared preference, so two screens can never disagree.
 */
export function soundToggle(sfx: Sfx = appSfx): SoundToggle {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'sound-toggle';
  el.setAttribute('data-testid', 'sound-toggle');

  const sync = (): void => {
    if (!sfx.supported) {
      el.textContent = 'Sound: unavailable';
      el.setAttribute('aria-disabled', 'true');
      el.removeAttribute('aria-pressed');
      el.dataset.state = 'unavailable';
      return;
    }
    el.textContent = sfx.enabled ? 'Sound: On' : 'Sound: Off';
    el.setAttribute('aria-pressed', String(sfx.enabled));
    el.dataset.state = sfx.enabled ? 'on' : 'off';
  };
  sync();

  el.addEventListener('click', () => {
    if (sfx.supported) sfx.setEnabled(!sfx.enabled);
  });
  // Enter is bound globally for combat (play card / continue). Keep it, and Space, local to the
  // button so keyboard users can flip the switch without also playing a card.
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') e.stopPropagation();
  });

  let seen = false;
  const off = sfx.subscribe(() => {
    // Screens are replaced wholesale: once this button was attached and is not any more, stop.
    if (el.isConnected) seen = true;
    else if (seen) return off();
    sync();
  });
  return { el, destroy: off };
}
