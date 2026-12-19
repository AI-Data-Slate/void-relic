import type { GameEvent } from '../../engine';

/** The five original UI cues. Nothing else makes sound. */
export type Cue = 'card' | 'impact' | 'block' | 'win' | 'loss';

export interface Scheduled {
  cue: Cue;
  /** Seconds after the batch starts. Roughly tracks the FX hit stagger so sound lands with the flash. */
  at: number;
}

const OFFSET: Record<Cue, number> = { card: 0, impact: 0.12, block: 0.2, win: 0.1, loss: 0.1 };

/**
 * Map one batch of engine events to cues. Pure and order-independent: at most one cue per kind
 * per batch (a six-hit burst is one impact, not six), and a decided fight plays only its ending
 * cue. Every cue accompanies visible feedback (floats, flashes, the result dialog); none is the
 * only signal.
 */
export function cuesFor(events: readonly GameEvent[]): Scheduled[] {
  let ended: Cue | null = null;
  const seen = new Set<Cue>();
  for (const ev of events) {
    const amount = typeof ev.amount === 'number' ? ev.amount : 0;
    switch (ev.type) {
      case 'win':
        ended = ended ?? 'win';
        break;
      case 'lose':
        ended = 'loss'; // a loss outranks a win in the same batch
        break;
      case 'play':
        seen.add('card');
        break;
      case 'damage':
        if (amount > 0) seen.add('impact');
        break;
      case 'block':
        if (!ev.shredded && (ev.gained || amount > 0)) seen.add('block');
        break;
      default:
        break;
    }
  }
  const out: Cue[] = ended
    ? [ended]
    : (['card', 'impact', 'block'] as const).filter((c) => seen.has(c));
  return out.map((cue) => ({ cue, at: OFFSET[cue] }));
}
