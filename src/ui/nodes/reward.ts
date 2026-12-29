import type { GameData } from '../../data';
import type { Journey } from '../../game/types';
import { button, h } from '../dom';
import { relicIcon } from '../relic-icons';
import { nodeFrame, type Act } from './frame';
import { pickerView } from './picker';

export function rewardScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const node = j.node;
  if (!node?.reward) throw new Error('rewardScreen: no reward');
  const { root, panel } = nodeFrame(j, data, 'reward', 'Salvage', 'reward');
  const relic = data.relics.find((r) => r.id === node.reward?.relic);
  panel.append(
    h(
      'p',
      'story',
      `The way is clear. You strip the wreckage: <b data-testid="reward-scrap">+${node.reward.scrap} scrap</b>.`,
    ),
  );
  if (relic) {
    const plaque = h('div', 'relic-showcase relic-found');
    plaque.dataset.relicId = relic.id;
    const emblem = h('div', 'relic-showcase-emblem');
    emblem.setAttribute('aria-hidden', 'true');
    emblem.innerHTML = relicIcon(relic.icon);
    const body = h('div', 'relic-showcase-body');
    const label = h('span', 'relic-showcase-label', 'Relic Found');
    const name = h('strong', 'relic-showcase-name', relic.name);
    const text = h('p', 'relic-showcase-text', relic.text);
    const flavour = h('p', 'relic-showcase-flavour', relic.flavour);
    body.append(label, name, text, flavour);
    plaque.append(emblem, body);
    panel.append(plaque);
  }
  const pick = node.picks[0];
  if (pick) panel.append(pickerView(j, data, pick, act));
  else panel.append(button('Continue', 'continue', act.leave));
  return root;
}
