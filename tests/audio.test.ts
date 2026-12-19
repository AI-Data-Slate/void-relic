import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../src/engine';
import { cuesFor } from '../src/ui/audio/cues';
import { SFX_KEY, loadPref, savePref } from '../src/ui/audio/pref';
import { MAX_VOICES, MIN_GAP_MS, createSfx } from '../src/ui/audio/sfx';
import { VOICES } from '../src/ui/audio/synth';

const ev = (type: string, extra: Record<string, unknown> = {}): GameEvent =>
  ({ type, ...extra }) as GameEvent;

/** Minimal Web Audio double: records every node, start/stop, connect/disconnect. */
class FakeParam {
  value = 0;
  setValueAtTime(): void {}
  linearRampToValueAtTime(): void {}
  exponentialRampToValueAtTime(): void {}
}
class FakeNode {
  connected = true;
  started = false;
  stopped = false;
  onended: (() => void) | null = null;
  gain = new FakeParam();
  frequency = new FakeParam();
  type = '';
  buffer: unknown = null;
  connect(n: FakeNode): FakeNode {
    this.connected = true;
    return n;
  }
  disconnect(): void {
    this.connected = false;
  }
  start(): void {
    this.started = true;
  }
  stop(): void {
    this.stopped = true;
  }
}
class FakeCtx {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  nodes: FakeNode[] = [];
  resumes = 0;
  rejectResume = false;
  make(): FakeNode {
    const n = new FakeNode();
    this.nodes.push(n);
    return n;
  }
  createGain = () => this.make();
  createOscillator = () => this.make();
  createBufferSource = () => this.make();
  createBiquadFilter = () => this.make();
  createBuffer = (_c: number, len: number) => ({ getChannelData: () => new Float32Array(len) });
  resume(): Promise<void> {
    this.resumes++;
    return this.rejectResume ? Promise.reject(new Error('blocked')) : Promise.resolve();
  }
}

function rig(opts: { store?: Record<string, string> | null; startAt?: number } = {}) {
  const ctxs: FakeCtx[] = [];
  let t = opts.startAt ?? 1000;
  const mem = opts.store === undefined ? {} : opts.store;
  const store =
    mem === null
      ? null
      : {
          getItem: (k: string) => mem[k] ?? null,
          setItem: (k: string, v: string) => void (mem[k] = v),
        };
  const sfx = createSfx({
    createContext: () => {
      const c = new FakeCtx();
      ctxs.push(c);
      return c as unknown as BaseAudioContext;
    },
    store,
    now: () => t,
    listenForGesture: false,
  });
  return { sfx, ctxs, mem, advance: (ms: number) => (t += ms) };
}

describe('event → cue mapping', () => {
  it('maps commit, hit and block to one cue each', () => {
    const out = cuesFor([
      ev('play', { owner: 'h1' }),
      ev('damage', { id: 'e1', amount: 6 }),
      ev('damage', { id: 'e2', amount: 6 }),
      ev('block', { id: 'h1', amount: 5, gained: true }),
      ev('block', { id: 'h2', amount: 3, gained: true }),
    ]);
    expect(out.map((s) => s.cue)).toEqual(['card', 'impact', 'block']);
  });

  it('plays an absorbed hit as block, not impact', () => {
    const out = cuesFor([
      ev('damage', { id: 'h1', amount: 0 }),
      ev('block', { id: 'h1', amount: 4 }),
    ]);
    expect(out.map((s) => s.cue)).toEqual(['block']);
  });

  it('ignores shredded block and bookkeeping events', () => {
    expect(
      cuesFor([ev('block', { id: 'e1', amount: 4, shredded: true }), ev('draw'), ev('turnStart')]),
    ).toEqual([]);
  });

  it('plays only the ending cue when the fight is decided', () => {
    expect(cuesFor([ev('play'), ev('damage', { amount: 9 }), ev('win')]).map((s) => s.cue)).toEqual(
      ['win'],
    );
    expect(cuesFor([ev('damage', { amount: 9 }), ev('lose')]).map((s) => s.cue)).toEqual(['loss']);
    expect(cuesFor([ev('win'), ev('lose')]).map((s) => s.cue)).toEqual(['loss']);
  });
});

describe('preference', () => {
  it('defaults to off and survives denied storage', () => {
    expect(loadPref({ getItem: () => null, setItem: () => undefined })).toBe(false);
    const denied = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    expect(loadPref(denied)).toBe(false);
    expect(() => savePref(denied, true)).not.toThrow();
    expect(loadPref(null)).toBe(false);
  });

  it('stores only the sound flag, under its own key', () => {
    const { sfx, mem } = rig();
    sfx.setEnabled(true);
    expect(mem).toEqual({ [SFX_KEY]: 'on' });
    sfx.setEnabled(false);
    expect(mem).toEqual({ [SFX_KEY]: 'off' });
    expect(SFX_KEY).toBe('void-relic:sfx:v1');
  });

  it('starts on only from a stored "on"', () => {
    expect(rig({ store: { [SFX_KEY]: 'on' } }).sfx.enabled).toBe(true);
    expect(rig({ store: {} }).sfx.enabled).toBe(false);
    expect(rig({ store: { [SFX_KEY]: 'garbage' } }).sfx.enabled).toBe(false);
  });
});

describe('consent and context lifetime', () => {
  it('creates no context until the user turns sound on, and only one ever', () => {
    const { sfx, ctxs } = rig();
    sfx.playEvents([ev('play'), ev('damage', { amount: 4 })]);
    expect(ctxs).toHaveLength(0);
    expect(sfx.stats().started).toBe(0);
    sfx.setEnabled(true);
    sfx.setEnabled(false);
    sfx.setEnabled(true);
    expect(ctxs).toHaveLength(1);
    expect(sfx.stats().contexts).toBe(1);
  });

  it('a stored "on" still waits for a gesture before creating a context', () => {
    const { sfx, ctxs } = rig({ store: { [SFX_KEY]: 'on' } });
    sfx.playEvents([ev('play')]);
    expect(ctxs).toHaveLength(0);
  });

  it('resumes a suspended context on the gesture', () => {
    const { sfx, ctxs } = rig();
    sfx.setEnabled(true);
    expect(ctxs[0]!.resumes).toBe(0); // created running: nothing to resume
    ctxs[0]!.state = 'suspended';
    sfx.setEnabled(false);
    sfx.setEnabled(true);
    expect(ctxs[0]!.resumes).toBe(1);
  });
});

describe('silent failure', () => {
  it('rejected resume leaves play silent but harmless', async () => {
    const ctxs: FakeCtx[] = [];
    const sfx = createSfx({
      createContext: () => {
        const c = new FakeCtx();
        c.state = 'suspended';
        c.rejectResume = true;
        ctxs.push(c);
        return c as unknown as BaseAudioContext;
      },
      store: null,
      listenForGesture: false,
    });
    expect(() => sfx.setEnabled(true)).not.toThrow();
    await Promise.resolve();
    expect(() => sfx.playEvents([ev('play'), ev('win')])).not.toThrow();
    expect(sfx.stats().started).toBe(0);
    expect(sfx.enabled).toBe(true);
  });

  it('a throwing or null context factory never breaks play', () => {
    const boom = createSfx({
      createContext: () => {
        throw new Error('nope');
      },
      store: null,
      listenForGesture: false,
    });
    expect(() => boom.setEnabled(true)).not.toThrow();
    expect(() => boom.playEvents([ev('play')])).not.toThrow();
    const none = createSfx({ createContext: () => null, store: null, listenForGesture: false });
    expect(() => none.setEnabled(true)).not.toThrow();
    expect(() => none.playEvents([ev('play')])).not.toThrow();
    expect(none.stats().started).toBe(0);
  });

  it('unsupported Web Audio reports supported=false and stays silent', () => {
    const sfx = createSfx({ store: null, listenForGesture: false });
    // node has no AudioContext
    expect(sfx.supported).toBe(false);
    sfx.setEnabled(true);
    sfx.playEvents([ev('play')]);
    expect(sfx.stats().contexts).toBe(0);
  });

  it('denied storage still lets the toggle work for this page', () => {
    const { sfx, ctxs } = rig({ store: null });
    sfx.setEnabled(true);
    expect(sfx.enabled).toBe(true);
    expect(ctxs).toHaveLength(1);
  });
});

describe('bounded voices and cleanup', () => {
  it('suppresses a duplicate burst inside the minimum gap', () => {
    const { sfx, advance } = rig();
    sfx.setEnabled(true);
    sfx.play('card');
    sfx.play('card');
    expect(sfx.stats().started).toBe(VOICES.card);
    advance(MIN_GAP_MS + 1);
    sfx.play('card');
    expect(sfx.stats().started).toBe(VOICES.card * 2);
  });

  it('never exceeds the voice ceiling, however hard it is hammered', () => {
    const { sfx, advance } = rig();
    sfx.setEnabled(true);
    let peak = 0;
    for (let i = 0; i < 200; i++) {
      advance(MIN_GAP_MS + 1);
      sfx.play((['card', 'impact', 'block', 'win', 'loss'] as const)[i % 5]!);
      peak = Math.max(peak, sfx.stats().active);
    }
    expect(peak).toBeLessThanOrEqual(MAX_VOICES);
  });

  it('releases and disconnects every node when sources end', () => {
    const { sfx, ctxs } = rig();
    sfx.setEnabled(true);
    sfx.play('impact');
    sfx.play('win');
    const ctx = ctxs[0]!;
    const srcs = ctx.nodes.filter((n) => n.started);
    expect(srcs.length).toBe(VOICES.impact + VOICES.win);
    expect(sfx.stats().active).toBe(srcs.length);
    for (const s of srcs) s.onended?.();
    expect(sfx.stats().active).toBe(0);
    expect(sfx.stats().ended).toBe(srcs.length);
    // every node except the master gain and destination is disconnected
    const leaked = ctx.nodes.filter((n) => n.connected && n.started);
    expect(leaked).toEqual([]);
  });

  it('mute stops sounding voices at once and blocks new ones', () => {
    const { sfx, ctxs, advance } = rig();
    sfx.setEnabled(true);
    sfx.play('loss');
    const ctx = ctxs[0]!;
    const srcs = ctx.nodes.filter((n) => n.started);
    expect(srcs.length).toBeGreaterThan(0);
    sfx.setEnabled(false);
    expect(srcs.every((s) => s.stopped && !s.connected)).toBe(true);
    expect(sfx.stats().active).toBe(0);
    const started = sfx.stats().started;
    advance(500);
    sfx.playEvents([ev('play'), ev('win')]);
    expect(sfx.stats().started).toBe(started);
    expect(ctx.nodes[0]!.gain.value).toBe(0); // master gain
  });

  it('unmuting after mute restores master gain and sounds again', () => {
    const { sfx, ctxs, advance } = rig();
    sfx.setEnabled(true);
    sfx.setEnabled(false);
    sfx.setEnabled(true);
    advance(500);
    sfx.play('block');
    expect(sfx.stats().started).toBe(VOICES.block);
    expect(ctxs[0]!.nodes[0]!.gain.value).toBeGreaterThan(0);
  });
});
