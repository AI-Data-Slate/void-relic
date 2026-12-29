import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { SCENE_IDS, type SceneId } from '../src/ui/scenes/loader';

const SCENES_DIR = 'public/scenes';
const SHIP_ART_FILE = 'src/ui/map/ship-art.ts';
const MAX_TOTAL_BYTES = 1_572_864;

const REQUIRED_NON_EVENTS: readonly SceneId[] = [
  'shop-idle',
  'shop-deal',
  'shrine',
  'reward',
  'interlude',
  'ending-vault',
  'ending-core',
  'ending-defeat',
];

const allEventIds = [...data.events, ...data.act2.events].map((ev) => ev.id);
const requiredSceneIds = [...allEventIds, ...REQUIRED_NON_EVENTS];

describe('place scene illustrations', () => {
  it('maps every Act I & Act II event, non-event place, and ending to a scene SVG', () => {
    expect(allEventIds).toHaveLength(10);
    expect(requiredSceneIds).toHaveLength(18);
    expect([...SCENE_IDS].sort()).toEqual([...requiredSceneIds].sort());
    expect(readdirSync(SCENES_DIR).sort()).toEqual(
      requiredSceneIds.map((id) => `${id}.svg`).sort(),
    );
  });

  it.each(requiredSceneIds)('%s is non-empty, valid SVG, and free of external refs', (id) => {
    const file = join(SCENES_DIR, `${id}.svg`);
    expect(existsSync(file)).toBe(true);
    const svg = readFileSync(file, 'utf8');
    expect(svg.length).toBeGreaterThan(200);
    expect(svg).toMatch(/^\s*<svg[\s>]/);
    expect(svg).toMatch(/<\/svg>\s*$/);
    expect(svg).toMatch(/viewBox="0 0 \d+ \d+"/);
    expect(svg).not.toMatch(/<script|<image|<foreignObject|xlink:href|href=|@import|<style/i);
    expect(svg).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
    expect(svg).not.toContain('/void-relic/');
  });

  it('stays well within the 1.5 MB raw scene + ship-art asset budget', () => {
    const scenesBytes = readdirSync(SCENES_DIR).reduce(
      (sum, name) => sum + statSync(join(SCENES_DIR, name)).size,
      0,
    );
    const shipArtBytes = statSync(SHIP_ART_FILE).size;
    const total = scenesBytes + shipArtBytes;
    expect(scenesBytes).toBeGreaterThan(0);
    expect(shipArtBytes).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });
});

describe('loadScene runtime guards', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.resetModules();
  });

  it('refuses redirects, non-SVG MIME types, and invalid markup without poisoning cache', async () => {
    const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const redirected = {
      ok: true,
      redirected: true,
      headers: new Headers({ 'content-type': 'image/svg+xml' }),
      text: async () => validSvg,
    };
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(redirected)
      .mockResolvedValueOnce(
        new Response(validSvg, { headers: { 'content-type': 'text/html; charset=utf-8' } }),
      )
      .mockResolvedValueOnce(new Response(validSvg))
      .mockResolvedValueOnce(
        new Response('<svg viewBox="0 0 10 10">', { headers: { 'content-type': 'image/svg+xml' } }),
      )
      .mockResolvedValueOnce(
        new Response(validSvg, { headers: { 'content-type': 'image/svg+xml; charset=utf-8' } }),
      );
    vi.stubGlobal('fetch', mockFetch);

    const { loadScene } = await import('../src/ui/scenes/loader');
    expect(await loadScene('shrine')).toBe('');
    expect(await loadScene('shrine')).toBe('');
    expect(await loadScene('shrine')).toBe('');
    expect(await loadScene('shrine')).toBe('');
    expect(await loadScene('shrine')).toBe(validSvg);
    // Cached after valid load
    expect(await loadScene('shrine')).toBe(validSvg);
    expect(mockFetch).toHaveBeenCalledTimes(5);
    expect(mockFetch.mock.calls[0]?.[1]).toEqual({ redirect: 'error' });
  });

  it('rejects XML parse errors via DOMParser without poisoning cache', async () => {
    const malformed = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><broken</svg>';
    const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    class FakeDOMParser {
      parseFromString(markup: string) {
        const bad = markup.includes('<broken');
        return {
          getElementsByTagName: (tag: string) => (tag === 'parsererror' && bad ? [{}] : []),
          documentElement: { localName: bad ? 'parsererror' : 'svg' },
        };
      }
    }
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(malformed, { headers: { 'content-type': 'image/svg+xml' } }),
      )
      .mockResolvedValueOnce(
        new Response(validSvg, { headers: { 'content-type': 'image/svg+xml' } }),
      );
    vi.stubGlobal('DOMParser', FakeDOMParser);
    vi.stubGlobal('fetch', mockFetch);

    const { loadScene } = await import('../src/ui/scenes/loader');
    expect(await loadScene('shop-deal')).toBe('');
    expect(await loadScene('shop-deal')).toBe(validSvg);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('evicts text and blob caches when image decode fails or returns zero width', async () => {
    const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const mockFetch = vi
      .fn()
      .mockImplementation(
        async () => new Response(validSvg, { headers: { 'content-type': 'image/svg+xml' } }),
      );
    const created: string[] = [];
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => {
      const next = `blob:test-${created.length + 1}`;
      created.push(next);
      return next;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });

    const decodeOutcomes: Array<'reject' | 'zero' | 'ok'> = ['reject', 'zero', 'ok', 'ok'];
    const makeImg = () => {
      const img = {
        src: '',
        className: '',
        alt: '',
        draggable: false,
        naturalWidth: 0,
        setAttribute: vi.fn(),
        decode: vi.fn(async () => {
          const mode = decodeOutcomes.shift() ?? 'ok';
          if (mode === 'reject') throw new Error('decode failed');
          img.naturalWidth = mode === 'zero' ? 0 : 640;
        }),
      };
      return img;
    };
    const makeSlot = () => {
      const slot = {
        dataset: {} as Record<string, string>,
        children: [] as unknown[],
        setAttribute: vi.fn(),
        replaceChildren: vi.fn((...nodes: unknown[]) => {
          slot.children = nodes;
        }),
      };
      return slot as unknown as HTMLElement & { children: unknown[] };
    };
    vi.stubGlobal('document', { createElement: () => makeImg() });
    vi.stubGlobal('fetch', mockFetch);

    const { hasScene, mountScene, preloadScene } = await import('../src/ui/scenes/loader');

    expect(await preloadScene('shop-deal')).toBe(false);
    expect(hasScene('shop-deal')).toBe(false);
    expect(revoked).toEqual(['blob:test-1']);

    expect(await preloadScene('shop-deal')).toBe(false);
    expect(hasScene('shop-deal')).toBe(false);
    expect(revoked).toEqual(['blob:test-1', 'blob:test-2']);

    expect(await preloadScene('shop-deal')).toBe(true);
    expect(hasScene('shop-deal')).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(3);

    // Mount succeeds from cached blob URL without refetching.
    const slot = makeSlot();
    const settled = await new Promise<boolean>((resolve) => {
      mountScene(slot, 'shop-deal', 'Salvage Shop', { onSettled: resolve });
    });
    expect(settled).toBe(true);
    expect(slot.children).toHaveLength(1);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('evicts cached blob and text entries when mountScene decode fails later', async () => {
    const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const mockFetch = vi
      .fn()
      .mockImplementation(
        async () => new Response(validSvg, { headers: { 'content-type': 'image/svg+xml' } }),
      );
    let urlIdx = 0;
    const revoked: string[] = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:late-${++urlIdx}`);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation((url) => {
      revoked.push(url);
    });

    const decodeOutcomes: Array<'reject' | 'ok'> = ['ok', 'reject', 'ok', 'ok'];
    vi.stubGlobal('document', {
      createElement: () => {
        const img = {
          src: '',
          className: '',
          alt: '',
          draggable: false,
          naturalWidth: 0,
          setAttribute: vi.fn(),
          decode: vi.fn(async () => {
            if ((decodeOutcomes.shift() ?? 'ok') === 'reject') {
              throw new Error('late decode failure');
            }
            img.naturalWidth = 640;
          }),
        };
        return img;
      },
    });
    vi.stubGlobal('fetch', mockFetch);

    const { hasScene, mountScene, preloadScene } = await import('../src/ui/scenes/loader');
    const makeSlot = () => {
      const slot = {
        dataset: {} as Record<string, string>,
        setAttribute: vi.fn(),
        replaceChildren: vi.fn(),
      };
      return slot as unknown as HTMLElement;
    };

    expect(await preloadScene('shrine')).toBe(true);
    expect(hasScene('shrine')).toBe(true);

    const firstMount = await new Promise<boolean>((resolve) => {
      mountScene(makeSlot(), 'shrine', 'Shrine', { onSettled: resolve });
    });
    expect(firstMount).toBe(false);
    expect(hasScene('shrine')).toBe(false);
    expect(revoked).toEqual(['blob:late-1']);

    // Retry re-fetches cleanly and recovers.
    const secondMount = await new Promise<boolean>((resolve) => {
      mountScene(makeSlot(), 'shrine', 'Shrine', { onSettled: resolve });
    });
    expect(secondMount).toBe(true);
    expect(hasScene('shrine')).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('recovers when URL.createObjectURL throws once', async () => {
    const validSvg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>';
    const mockFetch = vi
      .fn()
      .mockImplementation(
        async () => new Response(validSvg, { headers: { 'content-type': 'image/svg+xml' } }),
      );
    vi.spyOn(URL, 'createObjectURL')
      .mockImplementationOnce(() => {
        throw new Error('blob error');
      })
      .mockImplementationOnce(() => 'blob:recovered');
    vi.stubGlobal('fetch', mockFetch);

    const { hasScene, preloadScene } = await import('../src/ui/scenes/loader');
    expect(await preloadScene('reward')).toBe(false);
    expect(hasScene('reward')).toBe(false);
    expect(await preloadScene('reward')).toBe(true);
    expect(hasScene('reward')).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
