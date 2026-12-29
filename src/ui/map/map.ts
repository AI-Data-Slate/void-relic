import type { GameData } from '../../data';
import { reachableNodes, type MapNode, type NodeType } from '../../engine/map';
import type { Journey } from '../../game/types';
import { h } from '../dom';
import { gritDefs } from '../theme/defs';
import { runHud } from '../hud';
import { shipCutawaySvg } from './ship-art';

export const NODE_LABEL: Record<NodeType, string> = {
  fight: 'Fight',
  elite: 'Elite',
  event: 'Event',
  shop: 'Salvage Shop',
  shrine: 'Shrine',
  boss: 'Vault Warden',
};

const ACT_NAME = { 1: 'Act I \u00B7 The Derelict', 2: 'Act II \u00B7 The Reliquary Core' } as const;

export const actName = (act: 1 | 2): string => ACT_NAME[act];

/** The name a tile shows and announces; each act has its own boss. */
export function nodeLabel(type: NodeType, act: 1 | 2): string {
  return type === 'boss' && act === 2 ? 'The Archivist Choir' : NODE_LABEL[type];
}

/** One ink glyph per node type, drawn in a 24x24 box. */
const GLYPH: Record<NodeType, string> = {
  fight: '<path d="M5 19 L19 5 M13 5 H19 V11 M5 5 L19 19" />',
  elite: '<path d="M12 3 L15 10 L21 10 L16 14 L18 21 L12 17 L6 21 L8 14 L3 10 L9 10 Z" />',
  event: '<path d="M9 8 a3 3 0 1 1 4 3 q-1 1 -1 3 M12 18 v1" />',
  shop: '<path d="M4 9 H20 L18 20 H6 Z M8 9 V6 a4 4 0 0 1 8 0 V9" />',
  shrine: '<path d="M12 3 C16 8 17 11 12 20 C7 11 8 8 12 3 Z M12 20 V22" />',
  boss: '<path d="M4 20 V8 L8 12 L12 5 L16 12 L20 8 V20 Z M8 16 H16" />',
};

/** Act II summit crest: the sealed ring of the Choir. */
const CHOIR_GLYPH =
  '<circle cx="12" cy="13" r="8" /><circle cx="12" cy="13" r="3" /><path d="M12 1 V5 M3 5 L6 8 M21 5 L18 8 M12 16 V21" />';

const jitter = (id: string, axis: number): number => {
  let n = axis * 7919;
  for (const ch of id) n = (n * 31 + ch.charCodeAt(0)) % 9973;
  return (n % 41) / 10 - 2; // -2..+2 percent
};

/** Percent position of a node on the deck schematic (floor 1 at the bottom). */
export function nodePos(node: MapNode, floors: number): { x: number; y: number } {
  const x = node.floor === floors ? 50 : 18 + node.lane * 32;
  const y = 100 - ((node.floor - 0.5) / floors) * 100;
  return { x: x + jitter(node.id, 1), y: y + jitter(node.id, 2) * 0.4 };
}

/** The map: an inked deck schematic of the derelict. Reachable nodes are buttons. */
export function mapScreen(j: Journey, data: GameData, onEnter: (id: string) => void): HTMLElement {
  const root = h('main', 'map-screen');
  const floors = j.map.floors.length;
  const reach = new Set(reachableNodes(j.map, j.at).map((n) => n.id));
  const visited = new Set(j.visited);
  root.dataset.at = j.at ?? '';
  root.dataset.act = String(j.act);
  root.dataset.floors = String(floors);

  const allNodes = j.map.floors.flat();
  const lines: string[] = [];
  if (j.visited.length >= 1) {
    const firstVisitedNode = allNodes.find((n) => n.id === j.visited[0]);
    if (firstVisitedNode) {
      const pos = nodePos(firstVisitedNode, floors);
      lines.push(
        `<line x1="50" y1="99" x2="${pos.x}" y2="${pos.y}" class="edge walked entry-edge" data-from="entry" data-to="${firstVisitedNode.id}" />`,
      );
    }
  }
  for (const n of allNodes) {
    const a = nodePos(n, floors);
    for (const lane of n.next) {
      const t = j.map.floors[n.floor]?.find((m) => m.lane === lane);
      if (!t) continue;
      const b = nodePos(t, floors);
      const walked = visited.has(n.id) && visited.has(t.id);
      const open = n.id === j.at && reach.has(t.id);
      lines.push(
        `<line x1="${a.x}" y1="${a.y}" x2="${b.x}" y2="${b.y}" class="edge${walked ? ' walked' : open ? ' open' : ' future'}" data-from="${n.id}" data-to="${t.id}" />`,
      );
    }
  }
  const board = h('div', 'map-board');
  board.style.setProperty('--floors', String(floors));
  // Safe markup: shipCutawaySvg takes (1|2, int) and lines contain only numeric coords & map IDs.
  board.innerHTML = `${shipCutawaySvg(j.act, floors)}
    <svg class="map-ship" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${lines.join('')}
    </svg>`;
  for (const n of allNodes) {
    const p = nodePos(n, floors);
    const can = reach.has(n.id);
    const b = h(
      'button',
      `map-node type-${n.type}${can ? ' reachable' : ''}${visited.has(n.id) ? ' visited' : ''}${n.id === j.at ? ' here' : ''}`,
    );
    b.type = 'button';
    b.style.left = `${p.x}%`;
    b.style.top = `${p.y}%`;
    b.dataset.id = n.id;
    b.dataset.type = n.type;
    b.dataset.floor = String(n.floor);
    b.disabled = !can;
    b.setAttribute(
      'aria-label',
      `Floor ${n.floor}: ${nodeLabel(n.type, j.act)}${n.type === 'elite' ? ' — Elite — signature rule active' : ''}${can ? ' (reachable)' : ''}`,
    );
    if (n.type === 'elite') b.title = 'Elite — signature rule active';
    const glyph = n.type === 'boss' && j.act === 2 ? CHOIR_GLYPH : GLYPH[n.type];
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${glyph}</svg><span class="node-name">${nodeLabel(n.type, j.act)}</span>`;
    b.addEventListener('click', () => onEnter(n.id));
    board.append(b);
  }
  const scroller = h('div', 'map-scroll');
  const cueAhead = h(
    'p',
    'map-cue cue-ahead',
    `\u25B2 Floors ahead \u00B7 scroll up to preview the ${j.act === 2 ? 'Reliquary Core' : 'Vault'}`,
  );
  const cueBack = h('p', 'map-cue cue-back', '\u25BC Scroll down to return to your route');
  cueAhead.setAttribute('aria-hidden', 'true');
  cueBack.setAttribute('aria-hidden', 'true');
  scroller.append(cueAhead, board, cueBack);
  const legend = h(
    'p',
    'map-legend',
    `<strong class="map-act" data-testid="map-act">${actName(j.act)}</strong> Floor <b data-testid="floor">${j.at ? Number(j.at.split('-')[0]) : 0}</b> of ${floors} \u00B7 choose a lit node: arrow keys move between lit nodes, <b class="key">Enter</b> enters the focused one. Dim nodes are future floors; scroll up to preview them.`,
  );
  root.innerHTML = gritDefs();
  root.append(runHud(j, data), legend, scroller);
  root.addEventListener('keydown', (e) => keyNav(root, e));
  // Back cue: shown whenever the player's own position (the node they stand on, or the first
  // lit row at the start of a run) is not fully inside the scrollport.
  const syncCues = (): void => {
    const view = scroller.getBoundingClientRect();
    const anchor =
      root.querySelector<HTMLElement>('.map-node.here') ??
      root.querySelector<HTMLElement>('.map-node.reachable');
    const r = anchor?.getBoundingClientRect();
    scroller.toggleAttribute('data-more-ahead', scroller.scrollTop > 8);
    scroller.toggleAttribute(
      'data-away',
      !!r && (r.bottom > view.bottom - 4 || r.top < view.top + 4),
    );
  };
  scroller.addEventListener('scroll', syncCues, { passive: true });
  // Viewport resize / rotation changes the scrollport without a scroll event.
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(syncCues).observe(scroller);
  queueMicrotask(() => {
    const first = root.querySelector<HTMLElement>('.map-node.reachable');
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ block: 'center' });
    requestAnimationFrame(syncCues);
  });
  return root;
}

function keyNav(root: HTMLElement, e: KeyboardEvent): void {
  const step =
    e.key === 'ArrowRight' || e.key === 'ArrowDown'
      ? 1
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
        ? -1
        : 0;
  if (!step) return;
  const lit = Array.from(root.querySelectorAll<HTMLElement>('.map-node.reachable'));
  if (!lit.length) return;
  e.preventDefault();
  const at = lit.indexOf(document.activeElement as HTMLElement);
  lit[(at + step + lit.length) % lit.length].focus();
}
