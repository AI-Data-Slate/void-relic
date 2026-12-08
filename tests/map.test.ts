import { describe, expect, it } from 'vitest';
import {
  FIRST_ELITE_FLOOR,
  LANES,
  MAX_FLOORS,
  MIN_FLOORS,
  allNodes,
  generateMap,
  nodeAt,
  pathAvoiding,
  reachableNodes,
  type RunMap,
} from '../src/engine/map';

const SEEDS = Array.from({ length: 500 }, (_, i) => `seed-${i}`);

/** Count pairs of edges between the same two floors that cross. */
function crossings(map: RunMap): number {
  let n = 0;
  for (const row of map.floors.slice(0, -2)) {
    const edges = row.flatMap((a) => a.next.map((b) => [a.lane, b] as const));
    for (const [a1, b1] of edges) {
      for (const [a2, b2] of edges) if (a1 < a2 && b1 > b2) n++;
    }
  }
  return n;
}

describe('map generator', () => {
  it('is deterministic per seed and differs across seeds', () => {
    expect(generateMap('abc')).toEqual(generateMap('abc'));
    expect(JSON.stringify(generateMap('abc'))).not.toBe(JSON.stringify(generateMap('abd')));
  });

  it('has 12-15 floors, 3 lanes, a lone boss on the last floor (500 seeds)', () => {
    const counts = new Set<number>();
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      const n = map.floors.length;
      counts.add(n);
      expect(n).toBeGreaterThanOrEqual(MIN_FLOORS);
      expect(n).toBeLessThanOrEqual(MAX_FLOORS);
      for (const row of map.floors.slice(0, -1)) expect(row.map((x) => x.lane)).toEqual([0, 1, 2]);
      expect(map.floors[n - 1]).toHaveLength(1);
      expect(map.floors[n - 1][0].type).toBe('boss');
      expect(allNodes(map).filter((x) => x.type === 'boss')).toHaveLength(1);
    }
    expect([...counts].sort()).toEqual([12, 13, 14, 15]);
    expect(LANES).toBe(3);
  });

  it('wires every node in and out, with lane steps of at most 1 (500 seeds)', () => {
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      const last = map.floors.length;
      for (const node of allNodes(map)) {
        if (node.floor === last) continue;
        expect(node.next.length).toBeGreaterThan(0);
        for (const lane of node.next) {
          expect(nodeAt(map, node.floor + 1, lane)).toBeDefined();
          if (node.floor < last - 1) expect(Math.abs(lane - node.lane)).toBeLessThanOrEqual(1);
        }
        if (node.floor > 1) {
          const feeders = map.floors[node.floor - 2].filter((p) => p.next.includes(node.lane));
          expect(feeders.length).toBeGreaterThan(0);
        }
      }
    }
  });

  it('puts at least one shop and one shrine on every route to the boss (500 seeds)', () => {
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      expect(pathAvoiding(map, 'shop'), `shopless route in ${seed}`).toBeNull();
      expect(pathAvoiding(map, 'shrine'), `shrineless route in ${seed}`).toBeNull();
    }
  });

  it('keeps elites off floors 1-3, floor 1 all fights, a camp before the boss (500 seeds)', () => {
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      for (const node of allNodes(map)) {
        if (node.type === 'elite') expect(node.floor).toBeGreaterThanOrEqual(FIRST_ELITE_FLOOR);
      }
      expect(map.floors[0].every((x) => x.type === 'fight')).toBe(true);
      expect(map.floors[map.floors.length - 2].every((x) => x.type === 'shrine')).toBe(true);
    }
  });

  it('mixes node types and produces crossing paths on most seeds', () => {
    let crossed = 0;
    const seen = new Set<string>();
    for (const seed of SEEDS) {
      const map = generateMap(seed);
      if (crossings(map) > 0) crossed++;
      for (const node of allNodes(map)) seen.add(node.type);
    }
    expect([...seen].sort()).toEqual(['boss', 'elite', 'event', 'fight', 'shop', 'shrine']);
    expect(crossed).toBeGreaterThan(SEEDS.length * 0.9);
  });

  it('reachableNodes: all of floor 1 at the start, then the exits of the current node', () => {
    const map = generateMap('reach');
    expect(reachableNodes(map, null)).toHaveLength(3);
    const start = map.floors[0][1];
    const next = reachableNodes(map, start.id);
    expect(next.map((n) => n.lane)).toEqual(start.next);
    expect(next.every((n) => n.floor === 2)).toBe(true);
    expect(reachableNodes(map, 'nope')).toEqual([]);
  });
});
