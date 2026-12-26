import { DREAD_MAX } from '../engine/combat';
import type { GameData } from '../data';
import { heroMaxHp } from '../game/effects';
import type { Journey } from '../game/types';
import { cardTile } from './cardtile';
import { button, esc, h } from './dom';
import { relicIcon } from './relic-icons';

/** Run status bar: heroes, Dread, scrap, relics, deck button. */
export function runHud(j: Journey, data: GameData): HTMLElement {
  const bar = h('header', 'run-hud');
  const heroes = j.run.heroes
    .map((x) => {
      const max = heroMaxHp(data, j, x.id);
      const pct = Math.round((x.hp / max) * 100);
      return `<span class="hud-hero hero-${x.id}" data-hero="${x.id}"><b>${esc(data.content.heroes[x.id].name)}</b>
        <span class="hp-bar"><i style="width:${pct}%"></i></span><span class="hp-num">${x.hp}/${max}</span></span>`;
    })
    .join('');
  const relics = j.relics
    .map((id) => {
      const r = data.relics.find((x) => x.id === id);
      return `<span class="relic" title="${esc(`${r?.name ?? id}: ${r?.text ?? ''}`)}" data-relic="${id}">${r ? relicIcon(r.icon) : ''}${esc(r?.name ?? id)}</span>`;
    })
    .join('');
  bar.innerHTML = `
    <div class="hud-heroes">${heroes}</div>
    <div class="hud-stats">
      <span class="hud-dread" title="Dread">Dread <b data-testid="dread">${j.run.dread}</b>/${DREAD_MAX}</span>
      <span class="hud-scrap" title="Scrap">Scrap <b data-testid="scrap">${j.scrap}</b></span>
    </div>
    <div class="hud-relics" aria-label="Relics">${relics || '<em>No relics</em>'}</div>`;
  bar.append(
    button(`Deck (${j.run.deck.length})`, 'deck-button', () =>
      document.body.append(deckOverlay(j, data)),
    ),
  );
  bar.querySelector('.deck-button')?.setAttribute('data-testid', 'deck-count');
  return bar;
}

/** Full-screen deck list. Closes on the button or Escape. */
export function deckOverlay(j: Journey, data: GameData): HTMLElement {
  const root = h('div', 'deck-overlay');
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Deck');
  const grid = h('div', 'deck-grid');
  grid.dataset.testid = 'deck-list';
  const cards = [...j.run.deck].sort(
    (a, b) =>
      a.owner.localeCompare(b.owner) ||
      data.content.cards[a.cardId].name.localeCompare(data.content.cards[b.cardId].name),
  );
  for (const c of cards) grid.append(cardTile(data, c.cardId));
  const close = (): void => {
    document.removeEventListener('keydown', onKey);
    root.remove();
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') close();
  };
  document.addEventListener('keydown', onKey);
  root.append(
    h('h2', '', `Deck \u00B7 ${j.run.deck.length} cards`),
    grid,
    button('Close', 'close-deck', close),
  );
  return root;
}
