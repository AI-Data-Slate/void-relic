import { rngInt, rngNext, seedRng, type RngState } from './rng';

/** Run map for one level: 3 lanes, 12-15 floors, the last floor is the vault boss. */
export type NodeType = 'fight' | 'elite' | 'event' | 'shop' | 'shrine' | 'boss';

export const LANES = 3;
export const MIN_FLOORS = 12;
export const MAX_FLOORS = 15;
/** No elite before this floor (1-based). */
export const FIRST_ELITE_FLOOR = 4;
export const ACT2_MIN_FLOORS = 10;
export const ACT2_MAX_FLOORS = 12;
export const FIRST_ELITE_FLOOR_ACT2 = 3;
/** The shortest map that can be built: an opening fight and the boss. */
export const MIN_ROUTE_FLOORS = 2;

/** A map length this game can build (short test routes included). */
export const isFloorCount = (n: unknown): boolean =>
  Number.isSafeInteger(n) && (n as number) >= MIN_ROUTE_FLOORS && (n as number) <= MAX_FLOORS;

export interface MapNode {
  id: string;
  /** 1-based floor. */
  floor: number;
  /** 0..2 (the boss sits in lane 1). */
  lane: number;
  type: NodeType;
  /** Lanes of the nodes on floor + 1 this node connects to. */
  next: number[];
}

export interface RunMap {
  floors: MapNode[][];
}

export const nodeId = (floor: number, lane: number): string => `${floor}-${lane}`;

export function allNodes(map: RunMap): MapNode[] {
  return map.floors.flat();
}

export function findNode(map: RunMap, id: string): MapNode | undefined {
  return allNodes(map).find((n) => n.id === id);
}

export function nodeAt(map: RunMap, floor: number, lane: number): MapNode | undefined {
  return map.floors[floor - 1]?.find((n) => n.lane === lane);
}

/** Nodes the party may enter next: all of floor 1 at the start, else the current node's exits. */
export function reachableNodes(map: RunMap, currentId: string | null): MapNode[] {
  if (!currentId) return map.floors[0];
  const cur = findNode(map, currentId);
  if (!cur) return [];
  return cur.next
    .map((lane) => nodeAt(map, cur.floor + 1, lane))
    .filter((n): n is MapNode => Boolean(n));
}

function pickType(rng: RngState, floor: number, last: number, firstElite: number): NodeType {
  const w: [NodeType, number][] = [
    ['fight', floor === 2 ? 60 : 46],
    ['event', floor === 2 ? 40 : 22],
  ];
  if (floor >= firstElite) w.push(['elite', 12]);
  if (floor >= 3) w.push(['shop', 8]);
  if (floor >= 4 && floor <= last - 3) w.push(['shrine', 10]);
  let roll = rngNext(rng) * w.reduce((s, [, n]) => s + n, 0);
  for (const [t, n] of w) {
    roll -= n;
    if (roll < 0) return t;
  }
  return 'fight';
}

function linkFloors(rng: RngState, map: RunMap, floor: number): void {
  const row = map.floors[floor - 1];
  const nextRow = map.floors[floor];
  for (const n of row) {
    const options = [n.lane - 1, n.lane, n.lane + 1].filter((l) => l >= 0 && l < LANES);
    n.next = [options[rngInt(rng, options.length)]];
    if (rngNext(rng) < 0.45) {
      const extra = options.filter((l) => !n.next.includes(l));
      n.next.push(extra[rngInt(rng, extra.length)]);
    }
  }
  // Every node on the next floor needs a way in.
  for (const t of nextRow) {
    if (row.some((n) => n.next.includes(t.lane))) continue;
    const feeders = row.filter((n) => Math.abs(n.lane - t.lane) <= 1);
    feeders[rngInt(rng, feeders.length)].next.push(t.lane);
  }
  for (const n of row) n.next.sort((a, b) => a - b);
}

/** A start-to-boss route that never visits `type`, as a list of nodes; null when none exists. */
export function pathAvoiding(map: RunMap, type: NodeType): MapNode[] | null {
  const prev = new Map<string, MapNode | null>();
  let frontier = map.floors[0].filter((n) => n.type !== type);
  for (const n of frontier) prev.set(n.id, null);
  for (let f = 1; f < map.floors.length; f++) {
    const seen = new Set<string>();
    const nextFront: MapNode[] = [];
    for (const n of frontier) {
      for (const lane of n.next) {
        const t = nodeAt(map, f + 1, lane);
        if (!t || t.type === type || seen.has(t.id)) continue;
        seen.add(t.id);
        prev.set(t.id, n);
        nextFront.push(t);
      }
    }
    frontier = nextFront;
  }
  const end = frontier[0];
  if (!end) return null;
  const path: MapNode[] = [];
  for (let cur: MapNode | null | undefined = end; cur; cur = prev.get(cur.id)) path.unshift(cur);
  return path;
}

/** Convert nodes until every route passes through at least one `type` node. */
function guarantee(rng: RngState, map: RunMap, type: NodeType, lo: number, hi: number): void {
  for (let guard = 0; guard < 200; guard++) {
    const path = pathAvoiding(map, type);
    if (!path) return;
    const spots = path.filter((n) => n.floor >= lo && n.floor <= hi);
    if (!spots.length) return;
    spots[rngInt(rng, spots.length)].type = type;
  }
}

export function generateMap(seed: string | number, floorCount?: number, act: 1 | 2 = 1): RunMap {
  const rng = seedRng(act === 2 ? `map:${seed}:act2` : `map:${seed}`);
  const [min, max, firstElite] =
    act === 2
      ? [ACT2_MIN_FLOORS, ACT2_MAX_FLOORS, FIRST_ELITE_FLOOR_ACT2]
      : [MIN_FLOORS, MAX_FLOORS, FIRST_ELITE_FLOOR];
  const total = floorCount ?? min + rngInt(rng, max - min + 1);
  const map: RunMap = { floors: [] };
  for (let f = 1; f <= total; f++) {
    const lanes = f === total ? [1] : [0, 1, 2];
    map.floors.push(
      lanes.map((lane) => ({
        id: nodeId(f, lane),
        floor: f,
        lane,
        next: [],
        type:
          f === 1
            ? 'fight'
            : f === total
              ? 'boss'
              : f === total - 1
                ? 'shrine' // a camp before the vault
                : pickType(rng, f, total, firstElite),
      })),
    );
  }
  for (let f = 1; f < total - 1; f++) linkFloors(rng, map, f);
  for (const n of map.floors[total - 2]) n.next = [1];
  guarantee(rng, map, 'shop', 3, total - 2);
  guarantee(rng, map, 'shrine', 4, total - 1);
  return map;
}
