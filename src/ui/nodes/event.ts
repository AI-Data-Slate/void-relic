import { findEvent, type GameData } from '../../data';
import { canApply } from '../../game/effects';
import { chooseEvent } from '../../game/journey';
import type { Journey } from '../../game/types';
import { button, esc, h } from '../dom';
import type { SceneId } from '../scenes/loader';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

export function eventScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const node = j.node;
  const ev = node?.eventId ? findEvent(data, node.eventId) : undefined;
  if (!node || !ev) throw new Error('eventScreen: no active event');
  const { root, panel } = nodeFrame(j, data, 'event', ev.title, ev.id as SceneId);
  const speaker = ev.speaker === 'scumMaster' ? '<p class="speaker">The Scum Master</p>' : '';
  panel.append(h('div', 'story', `${speaker}<p>${esc(ev.text)}</p>`));
  if (!node.chosen) {
    const list = h('div', 'choices');
    for (const c of ev.choices) {
      const poor = j.scrap < (c.minScrap ?? 0);
      const b = button(c.label, 'choice', () => {
        if (chooseEvent(data, j, c.id)) act.commit();
      });
      b.dataset.choice = c.id;
      b.disabled = poor || !canApply(data, j, c.effects);
      if (poor) b.title = `Needs ${c.minScrap} scrap`;
      else if (b.disabled) b.title = 'No card in the deck can take this';
      list.append(b);
    }
    panel.append(list);
    return root;
  }
  panel.append(h('p', 'outcome', esc(node.result ?? '')));
  const pick = node.picks[0];
  if (pick) panel.append(pickerView(j, data, pick, act));
  else panel.append(button('Continue', 'continue', act.leave));
  return root;
}
