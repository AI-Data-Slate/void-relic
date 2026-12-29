import type { GameData } from '../../data';
import { INTERLUDE_DREAD_REDUCTION, advanceToAct2, pickInterludeRelic } from '../../game/journey';
import type { Journey } from '../../game/types';
import { button, esc, h } from '../dom';
import { relicIcon } from '../relic-icons';
import { nodeFrame, type Act } from './frame';

/** Between acts: what the party recovered, one relic of three, then down to Act II. */
export function interludeScreen(j: Journey, data: GameData, act: Act): HTMLElement {
  const interlude = j.node?.interlude;
  if (!interlude) throw new Error('interludeScreen: no interlude');
  const { root, panel } = nodeFrame(j, data, 'interlude', 'Vault Breached', 'interlude');
  root.classList.add('interlude-screen');
  delete root.dataset.node;
  panel.dataset.node = 'interlude';

  const { pickedRelic: picked, dreadReduced } = interlude;
  // Dread cannot fall below zero, so say what was actually shed when it was less.
  const shed = dreadReduced < INTERLUDE_DREAD_REDUCTION ? ` (${dreadReduced} shed)` : '';
  panel.append(
    h(
      'p',
      'story',
      'The Warden is broken and the vault lies open. Something older hums beneath it. The party binds its wounds before the descent.',
    ),
    h(
      'ul',
      'interlude-recovery',
      `<li><b>+${interlude.healedPct}% HP/Integrity</b></li><li><b>-${INTERLUDE_DREAD_REDUCTION} Dread</b>${shed}</li>`,
    ),
    h('h3', '', picked ? 'Relic claimed' : 'Claim one relic'),
  );

  const row = h('div', 'interlude-relics');
  for (const id of interlude.relicChoices) {
    const r = data.relics.find((x) => x.id === id);
    if (!r) continue;
    const card = button('', 'interlude-relic', () => {
      if (pickInterludeRelic(data, j, id)) act.commit();
    });
    card.dataset.relicId = id;
    card.disabled = !!picked;
    card.setAttribute('aria-pressed', String(picked === id));
    card.innerHTML = `${relicIcon(r.icon)}<b>${esc(r.name)}</b><span>${esc(r.text)}</span><i>${esc(r.flavour)}</i>`;
    row.append(card);
  }
  panel.append(row);

  const descend = button('Descend to Act II', 'continue', () => {
    if (advanceToAct2(data, j)) act.commit();
  });
  descend.disabled = !picked && interlude.relicChoices.length > 0;
  panel.append(descend);
  if (descend.disabled) {
    const note = document.createElement('p');
    note.className = 'relic-note';
    note.textContent = 'Choose a relic above to unlock the descent.';
    panel.append(note);
  }
  if (picked) queueMicrotask(() => descend.focus());
  return root;
}
