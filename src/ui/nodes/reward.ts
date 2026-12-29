import type { GameData } from '../../data';
import type { Journey } from '../../game/types';
import { button, esc, h } from '../dom';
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
    panel.append(
      h(
        'p',
        'story relic-found',
        `${relicIcon(relic.icon)} Found a relic: <b>${esc(relic.name)}</b> \u2014 ${esc(relic.text)}`,
      ),
    );
  }
  const pick = node.picks[0];
  if (pick) panel.append(pickerView(j, data, pick, act));
  else panel.append(button('Continue', 'continue', act.leave));
  return root;
}
