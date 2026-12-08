import type { GameData } from '../../data';
import type { Journey } from '../../game/types';
import { h } from '../dom';
import { runHud } from '../hud';
import { gritDefs } from '../theme/defs';

/** What a node screen can ask the app to do. `commit` saves the run and re-renders. */
export interface Act {
  commit(): void;
  /** Leave the node (back to the map). */
  leave(): void;
}

export interface Frame {
  root: HTMLElement;
  /** Parchment panel the screen fills in. */
  panel: HTMLElement;
}

export function nodeFrame(j: Journey, data: GameData, kind: string, title: string): Frame {
  const root = h('main', `node-screen node-${kind}`);
  root.dataset.node = kind;
  root.innerHTML = gritDefs();
  const panel = h('section', 'node-panel parchment-card');
  panel.append(h('h2', 'node-title', title));
  root.append(runHud(j, data), panel);
  return { root, panel };
}
