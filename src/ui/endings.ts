import type { GameData } from '../data';
import { clearedFloors } from '../game/journey';
import type { Journey } from '../game/types';
import { cardTile } from './cardtile';
import { button, esc, h } from './dom';
import { actName } from './map/map';
import { relicIcon } from './relic-icons';
import { mountScene, type SceneId } from './scenes/loader';
import { gritDefs } from './theme/defs';

export type EndingStep = 'reveal' | 'summary';

export interface EndingOpts {
  data: GameData;
  journey: Journey;
  step: EndingStep;
  onContinue(): void;
  onNewRun(seed: string): void;
}

export interface SummaryOpts extends EndingOpts {
  onNewRandom(): void;
  onDaily(): void;
}

const EPITAPHS = [
  'The dark keeps what it takes.',
  'Their names fade into the bulkheads.',
  'Dread outlasted the torchlight.',
  'The vault stays sealed. Nothing returns.',
];

/** Compact Heralds' Record header crest: warm brass (Act I), verdigris (Core), or dim iron (loss). */
function summaryCrest(j: Journey): string {
  const tone = trueVictory(j) ? 'core' : j.status === 'won' ? 'vault' : 'defeat';
  const accent = tone === 'core' ? '#5bc2b8' : tone === 'vault' ? '#e8a33d' : '#7e211c';
  const gem = tone === 'core' ? '#d9fffb' : tone === 'vault' ? '#fff3c4' : '#3a1a18';
  return `<div class="summary-crest summary-crest-${tone}" aria-hidden="true">
    <svg viewBox="0 0 240 40" focusable="false">
      <path d="M8 20 H88 M152 20 H232" stroke="var(--ink)" stroke-width="2" opacity="0.65"/>
      <path d="M26 20 H92 M148 20 H214" stroke="${accent}" stroke-width="1.6"/>
      <path d="M96 20 L120 4 L144 20 L120 36 Z" fill="#18120e" stroke="${accent}" stroke-width="2.2"/>
      <path d="M120 9 L134 20 L120 31 L106 20 Z" fill="${accent}" stroke="#0b0a09" stroke-width="1.2"/>
      <circle cx="120" cy="20" r="4" fill="${gem}"/>
      <circle cx="26" cy="20" r="2.6" fill="${accent}"/>
      <circle cx="214" cy="20" r="2.6" fill="${accent}"/>
    </svg>
  </div>`;
}

/** Winning Act II is the whole voyage; an Act I-only run ends at the vault. */
const trueVictory = (j: Journey): boolean => j.act === 2 && j.status === 'won';

/** Victory reveal or Dread-flavoured defeat. Both continue to the run summary. */
export function endingScreen(opts: EndingOpts): HTMLElement {
  const { journey: j, step } = opts;
  const won = j.status === 'won';
  const root = h('main', `end-screen end-${won ? 'victory' : 'defeat'}`);
  root.innerHTML = gritDefs();
  const card = h('section', 'end-card parchment-card');
  card.dataset.testid = 'ending';
  card.dataset.outcome = j.status;
  const sceneId: SceneId = trueVictory(j) ? 'ending-core' : won ? 'ending-vault' : 'ending-defeat';
  const sceneAlt = trueVictory(j)
    ? 'Silenced Archivist Choir sanctum with cracked containment rings and a glowing verdigris core relic.'
    : won
      ? 'Breached vault doors and the recovered relic held aloft beneath the Heralds arch in warm torchlight.'
      : 'Darkened bulkhead corridor with a guttering lantern and a fallen figure in shadow.';
  card.innerHTML = `
    <figure class="herald-frame"></figure>
    <h1 class="end-title">${
      trueVictory(j)
        ? 'The Core Is Silent'
        : won
          ? 'The Artifact Recovered'
          : j.timedOut
            ? 'The Party Withdraws'
            : 'The Party Is Lost'
    }</h1>
    <p class="end-flavour">${
      trueVictory(j)
        ? 'The Choir falls still and the Reliquary Core is yours. A true victory.'
        : won
          ? 'The vault yields its relic. The Heralds bear witness.'
          : j.timedOut
            ? 'The fight would not end. The voyage is abandoned at the turn limit.'
            : EPITAPHS[j.visited.length % EPITAPHS.length]
    }</p>
    <p class="end-act" data-testid="end-act">${actName(j.act)}</p>
    <p class="end-seed">Seed <b></b></p>
    <button type="button" class="begin-button end-continue">${
      step === 'reveal' ? 'Read the record' : 'New Run'
    }</button>`;
  card.querySelector('.end-seed b')!.textContent = j.seed;
  mountScene(card.querySelector<HTMLElement>('.herald-frame')!, sceneId, sceneAlt);
  card.querySelector('button')?.addEventListener('click', () => {
    if (step === 'reveal') opts.onContinue();
    else opts.onNewRun(j.seed);
  });
  root.append(card);
  return root;
}

const COST_BUCKETS = ['0', '1', '2', '3+', 'X'] as const;

function actionBar(opts: SummaryOpts): HTMLElement {
  const bar = h('div', 'summary-actions');
  const replay = button('New Run', 'begin-button end-new-run', () =>
    opts.onNewRun(opts.journey.seed),
  );
  replay.title = 'Replay this seed';
  bar.append(
    replay,
    button('Fresh Voyage', 'begin-button end-new-random', opts.onNewRandom),
    button('Daily Voyage', 'begin-button end-daily', opts.onDaily),
  );
  return bar;
}

function relicList({ data, journey }: EndingOpts): string {
  const items = journey.relics
    .flatMap((id) => data.relics.find((r) => r.id === id) ?? [])
    .map(
      (r) =>
        `<li title="${esc(`${r.name}: ${r.text}`)}">${relicIcon(r.icon)}<span><b>${esc(r.name)}</b><small>${esc(r.text)}</small></span></li>`,
    );
  return items.length
    ? `<ul class="summary-relics" data-testid="summary-relics">${items.join('')}</ul>`
    : '<p class="summary-none" data-testid="summary-relics">No relics claimed.</p>';
}

function costCurve({ data, journey }: EndingOpts): string {
  const counts = COST_BUCKETS.map(() => 0);
  for (const { cardId } of journey.run.deck) {
    const { cost } = data.content.cards[cardId];
    counts[cost === 'X' ? 4 : Math.min(cost, 3)]++;
  }
  const peak = Math.max(1, ...counts);
  return `<ol class="summary-curve" data-testid="summary-curve" aria-label="Energy cost curve">${COST_BUCKETS.map(
    (label, i) =>
      `<li data-cost="${label}" aria-label="Cost ${label}: ${counts[i]} cards"><b>${counts[i]}</b><span class="curve-bar" style="height:${(counts[i] / peak) * 2}rem"></span><span>${label}</span></li>`,
  ).join('')}</ol>`;
}

/** One tile per distinct card, with a ×N badge for duplicates. */
function stackedDeck({ data, journey }: EndingOpts): HTMLElement {
  const counts = new Map<string, number>();
  for (const { cardId } of journey.run.deck) counts.set(cardId, (counts.get(cardId) ?? 0) + 1);
  const grid = h('div', 'summary-deck');
  grid.dataset.testid = 'summary-deck';
  for (const [cardId, count] of counts) {
    const tile = cardTile(data, cardId);
    if (count > 1) {
      tile.append(h('span', 'deck-count', `×${count}`));
      tile.setAttribute('aria-label', `${tile.getAttribute('aria-label')} ${count} copies.`);
    }
    grid.append(tile);
  }
  return grid;
}

/** Run summary: replay actions first, then stats, relics, cost curve and the stacked deck. */
export function summaryScreen(opts: SummaryOpts): HTMLElement {
  const { journey: j } = opts;
  const root = h(
    'main',
    `end-screen summary-screen end-${j.status === 'won' ? 'victory' : 'defeat'}`,
  );
  root.innerHTML = gritDefs();
  const card = h('section', 'end-card summary-card parchment-card');
  card.dataset.testid = 'run-summary';
  card.dataset.outcome = j.status;
  const stats = j.run.stats;
  const daily =
    j.mode === 'daily'
      ? `<p class="summary-mode" data-testid="summary-mode">Daily Voyage · ${esc(j.dailyDate ?? '')}</p>`
      : '';
  card.innerHTML = `
    ${summaryCrest(j)}
    <h1 class="end-title">Heralds' Record</h1>
    <p class="end-flavour">${
      trueVictory(j)
        ? 'True victory. Both acts conquered.'
        : j.status === 'won'
          ? 'A run completed.'
          : 'A run ended in the dark.'
    }</p>
    ${daily}`;
  card.append(actionBar(opts));
  card.insertAdjacentHTML(
    'beforeend',
    `
    <dl class="summary-stats">
      <div><dt>Act reached</dt><dd data-testid="summary-act">${actName(j.act)}</dd></div>
      <div><dt>Floors cleared</dt><dd data-testid="summary-floors">${esc(String(clearedFloors(j)))}</dd></div>
      <div><dt>Fights</dt><dd data-testid="summary-fights">${esc(String(j.run.fights))}</dd></div>
      <div><dt>Damage dealt</dt><dd data-testid="summary-dealt">${esc(String(stats.damageDealt))}</dd></div>
      <div><dt>Damage taken</dt><dd data-testid="summary-taken">${esc(String(stats.damageTaken))}</dd></div>
      <div><dt>Seed</dt><dd data-testid="summary-seed">${esc(j.seed)}</dd></div>
    </dl>
    <h2 class="summary-deck-title">Relics · ${j.relics.length}</h2>
    ${relicList(opts)}
    <h2 class="summary-deck-title">Energy cost</h2>
    ${costCurve(opts)}
    <h2 class="summary-deck-title">Deck · ${j.run.deck.length} cards</h2>`,
  );
  card.append(stackedDeck(opts));
  root.append(card);
  return root;
}
