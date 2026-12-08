import type { GameData } from '../../data';
import { chooseShrine } from '../../game/journey';
import { upgradableCards } from '../../game/effects';
import type { Journey } from '../../game/types';
import { button, esc, h } from '../dom';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

export function shrineScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const node = j.node;
  if (!node) throw new Error('shrineScreen: no active shrine');
  const { root, panel } = nodeFrame(j, data, 'shrine', 'Shrine');
  panel.append(
    h(
      'p',
      'story',
      'A cold alcove, a few candles somebody keeps lit. The ship is quieter here. Take one rite.',
    ),
  );
  if (!node.chosen) {
    const list = h('div', 'choices');
    for (const o of data.shrine) {
      const b = h('button', 'choice', `<b>${esc(o.label)}</b> <span>${esc(o.text)}</span>`);
      b.type = 'button';
      b.dataset.option = o.id;
      b.disabled = o.id === 'tune' && !upgradableCards(data, j).length;
      b.addEventListener('click', () => {
        if (chooseShrine(data, j, o.id)) act.commit();
      });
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
