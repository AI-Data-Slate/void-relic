import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '../src/engine';
import { LANES, MAX_LAG_MS, SLOT_MS, clearFloats, playEvents } from '../src/ui/combat/fx';

/** Just enough DOM for fx.ts (the suite runs under node). */
class FakeEl {
  className = '';
  textContent = '';
  dataset: Record<string, string> = {};
  children: FakeEl[] = [];
  parent: FakeEl | null = null;
  classes = new Set<string>();
  props = new Map<string, string>();
  style = { setProperty: (k: string, v: string) => this.props.set(k, v) };
  classList = {
    add: (c: string) => this.classes.add(c),
    remove: (c: string) => this.classes.delete(c),
  };
  offsetWidth = 0;
  constructor(public tag = 'div') {}
  detached = false;
  get isConnected(): boolean {
    return !this.top().detached;
  }
  top(): FakeEl {
    return this.parent ? this.parent.top() : this;
  }
  setAttribute(): void {}
  append(c: FakeEl): void {
    c.parent = this;
    this.children.push(c);
  }
  remove(): void {
    if (!this.parent) return;
    this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  floats(): FakeEl[] {
    return this.children.filter((c) => c.className.startsWith('float'));
  }
  all(): FakeEl[] {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  querySelectorAll(sel: string): FakeEl[] {
    if (sel === ':scope > .float') return this.floats();
    if (sel === '.unit') return this.all().filter((e) => e.className === 'unit');
    if (sel === '.float') return this.all().filter((e) => e.className.startsWith('float'));
    return [];
  }
  querySelector(): null {
    return null;
  }
}

let rootEl: FakeEl;
let stage: FakeEl;
const units: Record<string, FakeEl> = {};

function mount(ids: string[]): void {
  rootEl = new FakeEl('main');
  rootEl.dataset.phase = 'player';
  stage = new FakeEl();
  rootEl.append(stage);
  for (const id of ids) {
    const u = new FakeEl();
    u.className = 'unit';
    u.dataset.uid = id;
    stage.append(u);
    units[id] = u;
  }
}

const play = (events: Partial<GameEvent>[]): void =>
  playEvents(rootEl as never, stage as never, events as GameEvent[]);
const texts = (id: string): string[] => units[id].floats().map((f) => f.textContent);
const everShown = (id: string): string[] => shown.filter((s) => s.id === id).map((s) => s.text);

let shown: { id: string; text: string; at: number }[] = [];
const FLOAT_LIFE = 1500;

/** A controllable requestAnimationFrame: count pending callbacks and step them by hand. */
let rafQueue: Map<number, FrameRequestCallback>;
let rafSeq: number;
const flushRaf = (frames = 1): number => {
  let ran = 0;
  for (let f = 0; f < frames; f++) {
    const due = Array.from(rafQueue.entries());
    rafQueue.clear();
    for (const [, cb] of due) {
      cb(performance.now());
      ran++;
    }
  }
  return ran;
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.setSystemTime(0);
  shown = [];
  mount(['h1', 'h2', 'e1']);
  const g = globalThis as unknown as Record<string, unknown>;
  rafQueue = new Map();
  rafSeq = 0;
  g.requestAnimationFrame = (cb: FrameRequestCallback): number => {
    rafQueue.set(++rafSeq, cb);
    return rafSeq;
  };
  g.cancelAnimationFrame = (id: number): void => {
    rafQueue.delete(id);
  };
  g.window = {
    setTimeout,
    clearTimeout,
    matchMedia: () => ({ matches: false }),
    innerWidth: 390,
    innerHeight: 844,
  };
  g.document = {
    createElement: (tag: string) => {
      const el = new FakeEl(tag);
      // record when each float lands, and with what text
      const append = el.append.bind(el);
      el.append = append;
      return el;
    },
  };
  // observe floats as they are appended to units
  for (const [id, u] of Object.entries(units)) {
    const orig = u.append.bind(u);
    u.append = (c: FakeEl) => {
      orig(c);
      shown.push({ id, text: c.textContent, at: performance.now() });
    };
  }
});

afterEach(() => {
  vi.useRealTimers();
  const g = globalThis as unknown as Record<string, unknown>;
  delete g.window;
  delete g.document;
  delete g.requestAnimationFrame;
  delete g.cancelAnimationFrame;
});

describe('float slots', () => {
  it('queues colliding immune/block/bleed from successive calls instead of restarting at 0', () => {
    play([{ type: 'immune', id: 'h1' }]);
    play([{ type: 'block', id: 'h1', gained: true, amount: 5 }]);
    play([{ type: 'bleed', id: 'h1', amount: 2 }]);
    vi.advanceTimersByTime(5000);
    expect(shown.map((s) => s.text)).toEqual(['immune', '+5 block', '-2']);
    const gaps = shown.slice(1).map((s, i) => s.at - shown[i].at);
    for (const g of gaps) expect(g).toBeGreaterThanOrEqual(SLOT_MS);
  });

  it('keeps distinct recipients independent', () => {
    play([{ type: 'immune', id: 'h1' }]);
    play([{ type: 'immune', id: 'h2' }]);
    vi.advanceTimersByTime(200);
    expect(everShown('h1')).toEqual(['immune']);
    expect(everShown('h2')).toEqual(['immune']);
    expect(shown[0].at).toBe(shown[1].at);
  });

  it('merges like floats with a faithful total once the queue is too deep', () => {
    for (let i = 0; i < 12; i++) play([{ type: 'bleed', id: 'h1', amount: 1 }]);
    vi.advanceTimersByTime(5000);
    const vals = everShown('h1');
    const total = vals.reduce((n, s) => n + Number(s.replace('-', '')), 0);
    expect(total).toBe(12);
    expect(vals.length).toBeLessThan(12);
    expect(shown[shown.length - 1].at).toBeLessThanOrEqual(MAX_LAG_MS + SLOT_MS);
  });

  it('never merges distinct outcomes', () => {
    for (let i = 0; i < 6; i++) {
      play([
        { type: 'immune', id: 'h1' },
        { type: 'block', id: 'h1', gained: true, amount: 1 },
        { type: 'bleed', id: 'h1', amount: 1 },
      ]);
    }
    vi.advanceTimersByTime(8000);
    const vals = everShown('h1');
    expect(vals.some((v) => v.startsWith('immune'))).toBe(true);
    expect(vals.some((v) => v.includes('block'))).toBe(true);
    expect(vals.some((v) => /^-\d+$/.test(v))).toBe(true);
    const bleed = vals.filter((v) => /^-\d+$/.test(v));
    expect(bleed.reduce((n, s) => n + Number(s.slice(1)), 0)).toBe(6);
  });

  it('spreads simultaneous floats over lanes', () => {
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
    const first = units.h1.floats()[0];
    play([{ type: 'block', id: 'h1', gained: true, amount: 3 }]);
    vi.advanceTimersByTime(SLOT_MS + 10);
    const lanes = units.h1.floats().map((f) => f.props.get('--lane'));
    expect(first.props.get('--lane')).toBe('0');
    expect(lanes).toContain('1');
    expect(new Set(lanes).size).toBe(lanes.length);
    expect(Number(lanes[lanes.length - 1])).toBeLessThan(LANES);
  });

  it('expires floats after their life', () => {
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(100);
    expect(texts('h1')).toEqual(['immune']);
    vi.advanceTimersByTime(2000);
    expect(texts('h1')).toEqual([]);
  });
});

describe('cleanup', () => {
  it('drops queued floats when the fight is decided', () => {
    play([
      { type: 'bleed', id: 'h1', amount: 1 },
      { type: 'bleed', id: 'h2', amount: 1 },
      { type: 'immune', id: 'h1' },
    ]);
    vi.advanceTimersByTime(60);
    rootEl.dataset.phase = 'lost';
    vi.advanceTimersByTime(5000);
    expect(units.h1.floats().length + units.h2.floats().length).toBe(0);
    expect(shown.filter((s) => s.at > 60)).toEqual([]);
  });

  it('shows nothing and clears leftovers for a batch that arrives already decided', () => {
    play([{ type: 'bleed', id: 'h1', amount: 1 }]);
    vi.advanceTimersByTime(300);
    expect(texts('h1').length).toBe(1);
    rootEl.dataset.phase = 'lost';
    play([{ type: 'damage', id: 'h1', source: 'e1', amount: 30 }]);
    expect(texts('h1')).toEqual([]);
    vi.advanceTimersByTime(3000);
    expect(texts('h1')).toEqual([]);
  });

  it('rapid end-turn defeat: a wipe batch leaves no float over the result', () => {
    for (let i = 0; i < 4; i++) {
      play([
        { type: 'damage', id: 'h1', source: 'e1', amount: 8 },
        { type: 'block', id: 'h2', amount: 4 },
        { type: 'bleed', id: 'h1', amount: 2 },
      ]);
    }
    rootEl.dataset.phase = 'lost';
    play([
      { type: 'damage', id: 'h2', source: 'e1', amount: 40 },
      { type: 'death', id: 'h2' },
    ]);
    vi.advanceTimersByTime(6000);
    for (const id of ['h1', 'h2', 'e1']) expect(texts(id)).toEqual([]);
  });

  it('does nothing on a detached screen', () => {
    play([{ type: 'bleed', id: 'h1', amount: 1 }]);
    rootEl.detached = true;
    vi.advanceTimersByTime(3000);
    expect(shown.length).toBe(0);
  });

  it('clearFloats cancels pending and removes live floats', () => {
    play([{ type: 'immune', id: 'h1' }]);
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
    expect(texts('h1')).toEqual(['immune']);
    clearFloats(rootEl as never);
    expect(vi.getTimerCount()).toBe(0);
    expect(rafQueue.size).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(texts('h1')).toEqual([]);
    expect(shown.length).toBe(1);
  });

  it('cancels live removal timers even if the unit left the screen before teardown', () => {
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
    expect(texts('h1')).toEqual(['immune']);
    units.h1.remove();
    clearFloats(rootEl as never);
    expect(vi.getTimerCount()).toBe(0);
    expect(texts('h1')).toEqual([]);
  });

  it('stops watching frames once no float is alive, and restarts for the next burst', () => {
    // No layout in node: the watcher still runs, and must go quiet when the screen is empty.
    const seen: string[] = [];
    units.h1.querySelectorAll = (sel: string) => {
      if (sel === '.float') seen.push('scan');
      return FakeEl.prototype.querySelectorAll.call(units.h1, sel);
    };
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
    // Three bursts of labels over time: at most one loop may be alive at any moment.
    for (let burst = 0; burst < 3; burst++) {
      flushRaf(1);
      expect(rafQueue.size, `burst ${burst}: at most one frame requested`).toBeLessThanOrEqual(1);
      vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS);
    }
    // Let the last float expire, then run the loop dry: it must not request another frame.
    vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS);
    flushRaf(5);
    expect(rafQueue.size, 'the loop stops once no float is alive').toBe(0);
    // A fresh burst wakes it exactly once.
    play([{ type: 'bleed', id: 'h1', amount: 1 }]);
    vi.advanceTimersByTime(10);
    expect(rafQueue.size).toBe(1);
    flushRaf(1);
    expect(rafQueue.size).toBe(1);
  });

  it('clearFloats cancels the frame loop it started', () => {
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
    expect(rafQueue.size).toBe(1);
    clearFloats(rootEl as never);
    expect(rafQueue.size).toBe(0);
  });
});

describe('observers', () => {
  /** Every observer that is watching something right now, with what it does on a change. */
  let live: Map<object, (records: object[]) => void>;
  const g = globalThis as unknown as Record<string, unknown>;

  class Observer {
    constructor(private readonly onChange: (records: object[]) => void) {}
    observe(): void {
      live.set(this, this.onChange);
    }
    disconnect(): void {
      live.delete(this);
    }
  }
  class Mutations extends Observer {}

  beforeEach(() => {
    live = new Map();
    g.Element = class {};
    g.MutationObserver = Mutations;
    g.ResizeObserver = class extends Observer {};
  });

  afterEach(() => {
    delete g.Element;
    delete g.MutationObserver;
    delete g.ResizeObserver;
  });

  const burst = (): void => {
    play([{ type: 'immune', id: 'h1' }]);
    vi.advanceTimersByTime(10);
  };

  /** What a browser does after a change inside the screen. It needs no animation frame for that. */
  const changed = (): void => {
    for (const [observer, onChange] of [...live])
      if (observer instanceof Mutations && live.has(observer)) onChange([{ target: {} }]);
  };

  it('leaves none behind when the screen goes quiet, however often it does', () => {
    for (let n = 1; n <= 5; n++) {
      burst();
      expect(live.size, `burst ${n}: one set of observers`).toBe(3);
      vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS);
      flushRaf(3);
      expect(live.size, `quiet after burst ${n}`).toBe(0);
    }
  });

  it('ends all of them when the fight is decided, the screen goes away or floats are cleared', () => {
    const ends: Record<string, () => void> = {
      decided: () => (rootEl.dataset.phase = 'won'),
      gone: () => (rootEl.detached = true),
      cleared: () => clearFloats(rootEl as never),
    };
    for (const [how, end] of Object.entries(ends)) {
      rootEl.dataset.phase = 'player';
      rootEl.detached = false;
      vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS);
      burst();
      expect(live.size, how).toBe(3);
      end();
      flushRaf(3);
      expect(live.size, how).toBe(0);
      expect(rafQueue.size, how).toBe(0);
    }
  });

  it('ends all of them without another animation frame, as in a hidden tab', () => {
    const ends: Record<string, () => void> = {
      'the last word is gone': () => vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS),
      'its unit is gone': () => units.h1.remove(),
      'the fight is decided': () => (rootEl.dataset.phase = 'lost'),
      'the screen is gone, and then the last word': () => {
        rootEl.detached = true;
        vi.advanceTimersByTime(FLOAT_LIFE + SLOT_MS);
      },
    };
    for (const [how, end] of Object.entries(ends)) {
      mount(['h1', 'e1']);
      burst();
      expect(live.size, how).toBe(3);
      end();
      changed();
      expect(live.size, how).toBe(0);
      expect(rafQueue.size, `${how}: no frame is asked for any more`).toBe(0);
    }
  });

  it('keeps watching while another word is still up', () => {
    burst();
    vi.advanceTimersByTime(FLOAT_LIFE / 2);
    play([{ type: 'immune', id: 'e1' }]);
    vi.advanceTimersByTime(FLOAT_LIFE / 2 + 10);
    changed();
    expect(live.size).toBe(3);
    expect(rafQueue.size).toBe(1);
  });
});
