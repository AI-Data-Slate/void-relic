import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GAME_DATA as data } from '../src/data';

const GROUPS = ['head', 'arms', 'weapon', 'torso'] as const;
const ids = [...Object.keys(data.content.heroes), ...Object.keys(data.content.enemies)];
const read = (id: string): string => readFileSync(`public/art/${id}.svg`, 'utf8');

describe('puppet art files', () => {
  it('ships exactly one case-exact SVG for each of the 21 definitions', () => {
    expect(ids).toHaveLength(21);
    expect(readdirSync('public/art').sort()).toEqual(ids.map((id) => `${id}.svg`).sort());
  });

  it.each(ids)('%s is safe, transparent, right-facing ink with the named groups', (id) => {
    const svg = read(id);
    expect(svg).toMatch(/^\s*<svg[\s>]/);
    expect(svg).toContain('viewBox="-10 10 120 150"');
    for (const g of GROUPS) expect(svg.match(new RegExp(`id="${g}"`, 'g')), g).toHaveLength(1);
    // Nothing executable, remote or absolute: Pages serves under /void-relic/.
    expect(svg).not.toMatch(/<script|<image|<foreignObject|xlink:href|href=|@import|<style/i);
    expect(svg).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(svg).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg)/i);
    expect(svg).not.toContain('/void-relic/');
    // No paint-server references or ids that could collide with page defs.
    expect(svg).not.toMatch(/\burl\(/i);
    expect(svg).not.toMatch(/\bid="(?!(head|arms|weapon|torso|legs)")/);
    expect(svg).not.toMatch(/<rect\b/i);
  });

  it.each(Object.keys(data.content.enemies))('%s is labelled with its name', (id) => {
    const { name } = data.content.enemies[id];
    expect(read(id)).toContain(`aria-label="${name}"`);
    expect(read(id)).toContain(`<title>${name}</title>`);
  });

  it('the Choir and the unsealed Chorus share the containment frame, only one glows', () => {
    const choir = read('archivistChoir');
    const chorus = read('unsealedChorus');
    expect(choir).not.toEqual(chorus);
    expect(data.content.enemies.archivistChoir.nextPhase?.enemy).toBe('unsealedChorus');
    for (const frameInk of ['#3a3e45', '#2c2f35', '#6fa89d']) {
      expect(choir).toContain(frameInk);
      expect(chorus).toContain(frameInk);
    }
    for (const coreInk of ['#5bc2b8', '#8a4044']) {
      expect(chorus).toContain(coreInk);
      expect(choir).not.toContain(coreInk);
    }
  });

  it('the two boss phases are distinct art that share the same shell palette', () => {
    const warden = read('vaultWarden');
    const nest = read('vaultNest');
    expect(warden).not.toEqual(nest);
    expect(data.content.enemies.vaultWarden.nextPhase?.enemy).toBe('vaultNest');
    for (const shellInk of ['#3a3e45', '#2c2f35', '#a98347']) {
      expect(warden).toContain(shellInk);
      expect(nest).toContain(shellInk);
    }
    // The nest is the only one with exposed flesh and eyes.
    expect(nest).toContain('#8a4044');
    expect(warden).not.toContain('#8a4044');
  });
});
