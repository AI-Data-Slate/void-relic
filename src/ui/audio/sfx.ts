import type { GameEvent } from '../../engine';
import { cuesFor, type Cue } from './cues';
import { defaultStore, loadPref, savePref } from './pref';
import { LENGTH, VOICES, buildCue, type Voice } from './synth';

/** Hard ceiling on simultaneously sounding sources. A cue that would exceed it is dropped. */
export const MAX_VOICES = 8;
/** The same cue is not retriggered inside this window (ms): no stacked duplicate bursts. */
export const MIN_GAP_MS = 70;
const MASTER_GAIN = 0.3;

export interface SfxOptions {
  /** Build the single AudioContext. Return null when unsupported. */
  createContext?: () => BaseAudioContext | null;
  /** Preference storage; null behaves like denied storage. */
  store?: Pick<Storage, 'getItem' | 'setItem'> | null;
  /** Treat the context as running without checking `state` (offline rendering never "runs"). */
  assumeRunning?: boolean;
  now?: () => number;
  /** Arm a one-time gesture listener so a stored "on" can unlock the context. */
  listenForGesture?: boolean;
}

export interface Sfx {
  readonly enabled: boolean;
  /** False when the browser has no Web Audio. The toggle then reads "unavailable". */
  readonly supported: boolean;
  /** Turn sound on or off. Call from a real click/keypress: turning on creates/resumes the context. */
  setEnabled(on: boolean): void;
  play(cue: Cue, delay?: number): void;
  playEvents(events: readonly GameEvent[]): void;
  subscribe(fn: () => void): () => void;
  /** Counters for tests and the e2e probe. */
  stats(): { contexts: number; active: number; started: number; ended: number };
}

function defaultContext(): BaseAudioContext | null {
  const w = globalThis as unknown as Record<string, unknown>;
  const Ctor = (w.AudioContext ?? w.webkitAudioContext) as (new () => BaseAudioContext) | undefined;
  return Ctor ? new Ctor() : null;
}

function hasAudio(): boolean {
  const w = globalThis as unknown as Record<string, unknown>;
  return Boolean(w.AudioContext ?? w.webkitAudioContext);
}

export function createSfx(opts: SfxOptions = {}): Sfx {
  const store = opts.store === undefined ? defaultStore() : opts.store;
  const make = opts.createContext ?? defaultContext;
  const supported = opts.createContext ? true : hasAudio();
  const now = opts.now ?? ((): number => performance.now());
  const listeners = new Set<() => void>();
  const active = new Set<Voice>();
  const lastAt = new Map<Cue, number>();
  let enabled = loadPref(store);
  let ctx: BaseAudioContext | null = null;
  let master: GainNode | null = null;
  /** Context creation failed, or resume was rejected: stay silent, never retry in a loop. */
  let broken = false;
  let contexts = 0;
  let started = 0;
  let ended = 0;
  let armed = false;

  const emit = (): void => listeners.forEach((fn) => fn());

  function unlock(): void {
    if (!enabled || broken || !supported) return;
    try {
      if (!ctx) {
        ctx = make();
        if (!ctx) {
          broken = true;
          return;
        }
        contexts++;
        master = ctx.createGain();
        master.gain.value = MASTER_GAIN;
        master.connect(ctx.destination);
      }
      const c = ctx as AudioContext;
      if (!opts.assumeRunning && c.state === 'suspended' && typeof c.resume === 'function') {
        c.resume().catch(() => {
          broken = true; // resume rejected: play on, silently
        });
      }
    } catch {
      broken = true;
    }
  }

  function arm(): void {
    if (armed || opts.listenForGesture === false || typeof document === 'undefined') return;
    armed = true;
    const go = (e: Event): void => {
      if (!e.isTrusted) return;
      document.removeEventListener('pointerdown', go, true);
      document.removeEventListener('keydown', go, true);
      armed = false;
      unlock();
    };
    document.addEventListener('pointerdown', go, true);
    document.addEventListener('keydown', go, true);
  }

  function release(v: Voice): void {
    if (!active.delete(v)) return;
    ended++;
    v.src.onended = null;
    for (const n of v.nodes) {
      try {
        n.disconnect();
      } catch {
        /* already disconnected */
      }
    }
  }

  function silence(): void {
    for (const v of Array.from(active)) {
      try {
        v.src.stop();
      } catch {
        /* never started or already stopped */
      }
      release(v);
    }
    if (master) master.gain.value = 0;
  }

  function play(cue: Cue, delay = 0): void {
    try {
      if (!enabled || !ctx || !master || broken) return;
      if (!opts.assumeRunning && ctx.state !== 'running') return;
      const t = now();
      const prev = lastAt.get(cue);
      if (prev !== undefined && t - prev < MIN_GAP_MS) return;
      if (active.size + VOICES[cue] > MAX_VOICES) return;
      lastAt.set(cue, t);
      master.gain.value = MASTER_GAIN;
      for (const v of buildCue(ctx, cue, master, ctx.currentTime + Math.max(0, delay))) {
        active.add(v);
        started++;
        v.src.onended = () => release(v);
      }
    } catch {
      /* audio must never break play */
    }
  }

  const sfx: Sfx = {
    get enabled() {
      return enabled;
    },
    supported,
    setEnabled(on) {
      if (on === enabled && (!on || ctx)) return;
      enabled = on;
      savePref(store, on);
      if (on) unlock();
      else silence();
      emit();
    },
    play,
    playEvents(events) {
      if (!enabled) return;
      for (const s of cuesFor(events)) play(s.cue, s.at);
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    stats: () => ({ contexts, active: active.size, started, ended }),
  };
  if (enabled && supported) arm();
  return sfx;
}

/** The app-wide instance. */
export const sfx: Sfx = createSfx();

/**
 * Render one cue offline and measure it, optionally muting before the render starts.
 * Read-only probe for e2e; it never touches the live context or any game state.
 */
export async function renderProbe(
  cue: Cue,
  muteBeforeRender: boolean,
): Promise<{ peak: number; rms: number; nonzero: number; samples: number }> {
  const rate = 44100;
  const samples = Math.ceil(rate * (LENGTH[cue] + 0.3));
  const off = new OfflineAudioContext(1, samples, rate);
  const probe = createSfx({
    createContext: () => off,
    store: null,
    assumeRunning: true,
    listenForGesture: false,
  });
  probe.setEnabled(true);
  probe.play(cue);
  if (muteBeforeRender) probe.setEnabled(false);
  const data = (await off.startRendering()).getChannelData(0);
  let peak = 0;
  let sum = 0;
  let nonzero = 0;
  for (const x of data) {
    const a = Math.abs(x);
    if (a > peak) peak = a;
    if (a > 1e-6) nonzero++;
    sum += x * x;
  }
  return { peak, rms: Math.sqrt(sum / data.length), nonzero, samples: data.length };
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__vr_sfx_probe = renderProbe;
}
