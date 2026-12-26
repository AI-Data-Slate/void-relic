import { dailyDateKey, todayDailyRecord } from '../game/daily';
import { gritDefs } from './theme/defs';
import { STRINGS } from '../data/strings';
import { soundToggle } from './audio/toggle';

export interface TitleOpts {
  /** A resumable run is saved. */
  hasSave: boolean;
  /** Start a new run; `seed` is empty when the player left the field blank. */
  onNew(seed: string): void;
  onContinue(): void;
  /** Start today's (UTC) Daily Voyage. */
  onDaily(): void;
}

function dailyButton(): string {
  const today = new Date();
  const outcome = todayDailyRecord(today)?.outcome;
  const status = outcome === 'won' ? 'Cleared' : outcome === 'lost' ? 'Fallen' : 'Unplayed';
  return `<button class="begin-button daily-button" type="button">
          <span class="daily-name">Daily Voyage</span>
          <span class="daily-date">${dailyDateKey(today)}</span>
          <span class="daily-status" data-status="${status.toLowerCase()}">${status}</span>
        </button>`;
}

export function titleScreen(opts: TitleOpts): HTMLElement {
  const root = document.createElement('main');
  root.className = 'title-screen';
  root.innerHTML = `
    ${gritDefs()}
    <div class="title-inner">
      <div class="frame-banner parchment-card">
        <span class="card-seal" aria-hidden="true"></span>
        <span>Heraldic Record · Derelict Survey</span>
      </div>
      <h1 class="title-name torch-flicker">${STRINGS.title}</h1>
      <p class="title-tagline">${STRINGS.tagline}</p>
      <div class="title-card parchment-card">
        <svg class="title-sigil" viewBox="0 0 120 120" aria-hidden="true" filter="url(#grit-ink)">
          <circle cx="60" cy="60" r="42" fill="none" stroke="var(--rust)" stroke-width="3"/>
          <path d="M60 18 L74 52 L60 102 L46 52 Z" fill="var(--ink-soft)" stroke="var(--brass)" stroke-width="2"/>
          <circle cx="60" cy="56" r="9" fill="var(--torch)"/>
        </svg>
        <p class="title-card-text">A party boards the dark. Something aboard has been waiting.</p>
      </div>
      <div class="title-actions">
        ${opts.hasSave ? '<button class="begin-button continue-button" type="button">Continue</button>' : ''}
        <button class="begin-button new-button" type="button">${STRINGS.beginRun}</button>
        ${dailyButton()}
        <label class="seed-field">Seed
          <input class="seed-input" name="seed" type="text" autocomplete="off" spellcheck="false" placeholder="random" maxlength="40" />
        </label>
      </div>
      <p class="title-hint" role="status">${opts.hasSave ? 'A run is waiting in the dark.' : 'Leave the seed blank for a random run.'}</p>
    </div>`;
  const sound = document.createElement('div');
  sound.className = 'title-sound';
  sound.append(soundToggle().el);
  root.querySelector('.title-inner')?.append(sound);
  const input = root.querySelector<HTMLInputElement>('.seed-input');
  const start = (): void => opts.onNew(input?.value.trim() ?? '');
  root.querySelector('.new-button')?.addEventListener('click', start);
  root.querySelector('.continue-button')?.addEventListener('click', opts.onContinue);
  root.querySelector('.daily-button')?.addEventListener('click', opts.onDaily);
  input?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    // Swallow the keypress so it cannot also activate the node focused by the next screen.
    e.preventDefault();
    start();
  });
  return root;
}
