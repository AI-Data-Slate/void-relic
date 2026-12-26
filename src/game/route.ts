/** What the walked route proves about where the party stands. Saves and act transitions share it. */
import { findNode, type MapNode } from '../engine/map';
import type { Journey } from './types';

/** The tiles walked, when `visited` is a route up from floor 1 that ends where the party stands. */
export function routeTaken(j: Journey): MapNode[] | null {
  if (j.at !== (j.visited.at(-1) ?? null)) return null;
  const path: MapNode[] = [];
  for (const id of j.visited) {
    const n = findNode(j.map, id);
    const prev = path.at(-1);
    if (!n || n.floor !== path.length + 1 || (prev && !prev.next.includes(n.lane))) return null;
    path.push(n);
  }
  return path;
}

/** True once the whole route is walked, its fights are won and its floors are banked. */
export function bossBeaten(j: Journey): boolean {
  const path = routeTaken(j);
  const top = path?.at(-1);
  if (!path || top?.type !== 'boss' || path.length !== j.map.floors.length) return false;
  const fights = path.filter((n) => ['fight', 'elite', 'boss'].includes(n.type)).length;
  return j.run.fights >= fights && j.totalFloorsCleared === path.length;
}
