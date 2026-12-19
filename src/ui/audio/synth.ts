import type { Cue } from './cues';

/** One scheduled source plus the nodes that must be disconnected when it ends. */
export interface Voice {
  src: AudioScheduledSourceNode;
  nodes: AudioNode[];
}

/** Source count per cue; the manager uses it to bound simultaneous voices. */
export const VOICES: Record<Cue, number> = { card: 1, impact: 2, block: 2, win: 3, loss: 2 };

/** Cue lengths in seconds (the last voice is stopped by then). */
export const LENGTH: Record<Cue, number> = {
  card: 0.16,
  impact: 0.26,
  block: 0.22,
  win: 0.62,
  loss: 0.85,
};

const PEAK = 0.5;

/** Fixed-seed noise so a cue sounds the same every time and never touches game RNG. */
function noiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * 0.3);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  let s = 0x2f6e2b1;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    data[i] = (s / 0xffffffff) * 2 - 1;
  }
  return buf;
}

/** Click-free envelope: 4 ms attack, exponential decay to silence by `t0 + len`. */
function envelope(ctx: BaseAudioContext, t0: number, len: number, peak = PEAK): GainNode {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + len);
  return g;
}

function tone(
  ctx: BaseAudioContext,
  dest: AudioNode,
  type: OscillatorType,
  from: number,
  to: number,
  t0: number,
  len: number,
  peak?: number,
): Voice {
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(from, t0);
  if (to !== from) osc.frequency.exponentialRampToValueAtTime(to, t0 + len);
  const g = envelope(ctx, t0, len, peak);
  osc.connect(g).connect(dest);
  osc.start(t0);
  osc.stop(t0 + len + 0.02);
  return { src: osc, nodes: [osc, g] };
}

function noise(
  ctx: BaseAudioContext,
  dest: AudioNode,
  filter: BiquadFilterType,
  f0: number,
  f1: number,
  t0: number,
  len: number,
  peak?: number,
): Voice {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(f0, t0);
  f.frequency.exponentialRampToValueAtTime(f1, t0 + len);
  const g = envelope(ctx, t0, len, peak);
  src.connect(f).connect(g).connect(dest);
  src.start(t0);
  src.stop(t0 + len + 0.02);
  return { src, nodes: [src, f, g] };
}

/** Schedule one cue starting at `t0` into `dest`. Original oscillator/noise envelopes only. */
export function buildCue(ctx: BaseAudioContext, cue: Cue, dest: AudioNode, t0: number): Voice[] {
  switch (cue) {
    case 'card': // quick rising blip: a card committed
      return [tone(ctx, dest, 'triangle', 520, 780, t0, 0.14)];
    case 'impact': // low thump with a short filtered noise crack
      return [
        tone(ctx, dest, 'sine', 150, 48, t0, 0.24, 0.8),
        noise(ctx, dest, 'lowpass', 1800, 220, t0, 0.18, 0.45),
      ];
    case 'block': // two inharmonic partials: a metallic ping
      return [
        tone(ctx, dest, 'triangle', 660, 640, t0, 0.2, 0.4),
        tone(ctx, dest, 'sine', 1490, 1470, t0, 0.14, 0.25),
      ];
    case 'win': // rising triad
      return [392, 494, 588].map((f, i) => tone(ctx, dest, 'triangle', f, f, t0 + i * 0.12, 0.26));
    case 'loss': // slow falling growl
      return [
        tone(ctx, dest, 'sawtooth', 220, 82, t0, 0.8, 0.3),
        tone(ctx, dest, 'sine', 110, 41, t0, 0.8, 0.6),
      ];
  }
}
