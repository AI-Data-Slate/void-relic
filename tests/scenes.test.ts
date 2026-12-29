import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GAME_DATA as data } from '../src/data';
import { SCENE_IDS, type SceneId } from '../src/ui/scenes/loader';

const SCENES_DIR = 'public/scenes';
const MAX_TOTAL_BYTES = 1_572_864;

const REQUIRED_NON_EVENTS: readonly SceneId[] = [
  'shop-idle',
  'shop-deal',
  'shrine',
  'reward',
  'interlude',
];

const allEventIds = [...data.events, ...data.act2.events].map((ev) => ev.id);
const requiredSceneIds = [...allEventIds, ...REQUIRED_NON_EVENTS];

describe('place scene illustrations', () => {
  it('maps every Act I & Act II event and non-event place to a scene SVG', () => {
    expect(allEventIds).toHaveLength(10);
    expect(requiredSceneIds).toHaveLength(15);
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

  it('stays well within the 1.5 MB raw scene asset budget', () => {
    const total = readdirSync(SCENES_DIR).reduce(
      (sum, name) => sum + statSync(join(SCENES_DIR, name)).size,
      0,
    );
    expect(total).toBeGreaterThan(0);
    expect(total).toBeLessThanOrEqual(MAX_TOTAL_BYTES);
  });
});

describe('loadScene runtime guards', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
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
});
