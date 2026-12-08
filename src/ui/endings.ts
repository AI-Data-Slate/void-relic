import type { GameData } from '../data';
import type { Journey } from '../game/types';
import { cardTile } from './cardtile';
import { h } from './dom';
import { gritDefs } from './theme/defs';

export type EndingStep = 'reveal' | 'summary';

export interface EndingOpts {
  data: GameData;
  journey: Journey;
  step: EndingStep;
  onContinue(): void;
  onNewRun(seed: string): void;
}

const EPITAPHS = [
  'The dark keeps what it takes.',
  'Their names fade into the bulkheads.',
  'Dread outlasted the torchlight.',
  'The vault stays sealed. Nothing returns.',
];

/** Heralds tapestry placeholder: two ink heralds holding a frame around the relic. */
function heraldsFrame(): string {
  return `<svg class="heralds" viewBox="0 0 460 190" aria-hidden="true" filter="url(#grit-ink)">
    <path d="M20 172 H440 M36 172 V62 L74 32 L112 62 V172 M348 172 V62 L386 32 L424 62 V172"
      fill="none" stroke="var(--brass)" stroke-width="3" />
    <path d="M112 172 V28 H348 V172" fill="none" stroke="var(--rust)" stroke-width="3" />
    <g fill="var(--ink-soft)" stroke="var(--brass)" stroke-width="2">
      <circle cx="74" cy="52" r="15" /><path d="M56 172 L60 88 L88 88 L92 172 Z" />
      <circle cx="386" cy="52" r="15" /><path d="M368 172 L372 88 L400 88 L404 172 Z" />
    </g>
    <path d="M230 62 L254 104 L230 158 L206 104 Z" fill="var(--torch)" opacity="0.9" />
    <circle cx="230" cy="102" r="11" fill="var(--parchment)" />
  </svg>`;
}

/** Victory reveal or Dread-flavoured defeat. Both continue to the run summary. */
export function endingScreen(opts: EndingOpts): HTMLElement {
  const { journey: j, step } = opts;
  const won = j.status === 'won';
  const root = h('main', `end-screen end-${won ? 'victory' : 'defeat'}`);
  root.innerHTML = gritDefs();
  const card = h('section', 'end-card parchment-card');
  card.dataset.testid = 'ending';
  card.dataset.outcome = j.status;
  card.innerHTML = `
    <div class="herald-frame">${heraldsFrame()}</div>
    <h1 class="end-title">${won ? 'The Artifact Recovered' : 'The Party Is Lost'}</h1>
    <p class="end-flavour">${
      won
        ? 'The vault yields its relic. The Heralds bear witness.'
        : EPITAPHS[j.visited.length % EPITAPHS.length]
    }</p>
    <p class="end-seed">Seed <b>${j.seed}</b></p>
    <button type="button" class="begin-button end-continue">${
      step === 'reveal' ? 'Read the record' : 'New Run'
    }</button>`;
  card.querySelector('button')?.addEventListener('click', () => {
    if (step === 'reveal') opts.onContinue();
    else opts.onNewRun(j.seed);
  });
  root.append(card);
  return root;
}

/** Run summary: floors, fights, damage, deck, seed and a fresh run on the same seed. */
export function summaryScreen(opts: EndingOpts): HTMLElement {
  const { journey: j, data } = opts;
  const root = h(
    'main',
    `end-screen summary-screen end-${j.status === 'won' ? 'victory' : 'defeat'}`,
  );
  root.innerHTML = gritDefs();
  const card = h('section', 'end-card summary-card parchment-card');
  card.dataset.testid = 'run-summary';
  card.dataset.outcome = j.status;
  const stats = j.run.stats;
  const floors = new Set(j.visited.map((id) => Number(id.split('-')[0]))).size;
  card.innerHTML = `
    <h1 class="end-title">Heralds' Record</h1>
    <p class="end-flavour">${j.status === 'won' ? 'A run completed.' : 'A run ended in the dark.'}</p>
    <dl class="summary-stats">
      <div><dt>Floors cleared</dt><dd data-testid="summary-floors">${floors}</dd></div>
      <div><dt>Fights</dt><dd data-testid="summary-fights">${j.run.fights}</dd></div>
      <div><dt>Damage dealt</dt><dd data-testid="summary-dealt">${stats.damageDealt}</dd></div>
      <div><dt>Damage taken</dt><dd data-testid="summary-taken">${stats.damageTaken}</dd></div>
      <div><dt>Seed</dt><dd data-testid="summary-seed">${j.seed}</dd></div>
    </dl>
    <h2 class="summary-deck-title">Deck · ${j.run.deck.length} cards</h2>`;
  const grid = h('div', 'summary-deck');
  grid.dataset.testid = 'summary-deck';
  for (const cardInst of j.run.deck) grid.append(cardTile(data, cardInst.cardId));
  const button = h('button', 'begin-button end-new-run', 'New Run');
  button.type = 'button';
  button.addEventListener('click', () => opts.onNewRun(j.seed));
  card.append(grid, button);
  root.append(card);
  return root;
}
