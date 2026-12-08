import type { GameEvent } from '../../engine';
import { playPhaseCinematic } from './cinematic';

/** Damage at or above this shakes the screen. */
export const BIG_HIT = 10;
const STAGGER_MS = 170;

export const reducedMotion = (): boolean =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function unitEl(root: HTMLElement, id: unknown): HTMLElement | null {
  return typeof id === 'string'
    ? (Array.from(root.querySelectorAll<HTMLElement>('.unit')).find((e) => e.dataset.uid === id) ??
        null)
    : null;
}

function float(root: HTMLElement, id: unknown, text: string, cls: string, delay: number): void {
  const host = unitEl(root, id);
  if (!host) return;
  window.setTimeout(() => {
    const n = document.createElement('div');
    n.className = `float ${cls}`;
    n.textContent = text;
    n.setAttribute('aria-hidden', 'true');
    host.append(n);
    window.setTimeout(() => n.remove(), 1500);
  }, delay);
}

function pulse(el: HTMLElement | null, cls: string, delay: number, ms = 450): void {
  if (!el || reducedMotion()) return;
  window.setTimeout(() => {
    el.classList.remove(cls);
    void el.offsetWidth; // restart the animation
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), ms);
  }, delay);
}

export function shake(stage: HTMLElement, delay: number): void {
  pulse(stage, 'shake', delay, 420);
}

/** Turn engine events into floating numbers, lunges, hit flashes and screen shake. */
export function playEvents(root: HTMLElement, stage: HTMLElement, events: GameEvent[]): void {
  let t = 0;
  const tick = (): number => {
    const at = t;
    t += STAGGER_MS;
    return at;
  };
  for (const [i, ev] of events.entries()) {
    const amount = typeof ev.amount === 'number' ? ev.amount : 0;
    switch (ev.type) {
      case 'play':
        pulse(unitEl(root, ev.owner), 'lunge', 0, 500);
        break;
      case 'damage': {
        const at = tick();
        const src = unitEl(root, ev.source);
        if (src && ev.source !== ev.id) pulse(src, 'lunge', at, 500);
        pulse(unitEl(root, ev.id), 'hit', at + 120);
        float(root, ev.id, `-${amount}`, amount >= BIG_HIT ? 'dmg big' : 'dmg', at + 120);
        if (amount >= BIG_HIT) shake(stage, at + 120);
        break;
      }
      case 'recoil':
      case 'bleed':
        pulse(unitEl(root, ev.id), 'hit', t);
        float(root, ev.id, `-${amount}`, 'dmg self', tick());
        break;
      case 'block':
        if (ev.gained) float(root, ev.id, `+${amount} block`, 'block', tick());
        else if (ev.shredded) float(root, ev.id, `-${amount} block`, 'shred', tick());
        else if (amount > 0) float(root, ev.id, `${amount} blocked`, 'block', tick());
        break;
      case 'heal':
      case 'repair':
        float(root, ev.id, `+${amount}`, 'heal', tick());
        break;
      case 'status':
        float(root, ev.id, `+${String(ev.status)}`, 'status', tick());
        break;
      case 'overheat':
        float(root, ev.id, 'OVERHEAT', 'dmg big', tick());
        shake(stage, t);
        break;
      case 'immune':
        float(root, ev.id, 'immune', 'status', tick());
        break;
      case 'down':
      case 'death':
        shake(stage, tick());
        break;
      case 'dread':
        if (amount > 0) pulse(root.querySelector<HTMLElement>('.dread'), 'throb', t, 600);
        break;
      case 'phase': {
        const spawns = events.slice(i + 1).filter((e) => e.type === 'spawn').length;
        playPhaseCinematic(root, String(ev.name ?? 'the nest'), spawns);
        break;
      }
      default:
        break;
    }
  }
}
