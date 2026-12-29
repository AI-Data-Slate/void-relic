import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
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
