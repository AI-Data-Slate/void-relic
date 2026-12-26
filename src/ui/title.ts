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
  /** Start the (UTC) Daily Voyage for the day the button shows. */
  onDaily(day: Date): void;
}

/**
 * Keep the Daily button on the current UTC day and ledger status while the title is up.
 * A click launches exactly the day that is shown.
 */
function bindDaily(root: HTMLElement, onDaily: (day: Date) => void): void {
  const button = root.querySelector<HTMLButtonElement>('.daily-button')!;
  const date = button.querySelector<HTMLElement>('.daily-date')!;
  const badge = button.querySelector<HTMLElement>('.daily-status')!;
  let shown = new Date();
  const refresh = (): void => {
    shown = new Date();
    const outcome = todayDailyRecord(shown)?.outcome;
    const status = outcome === 'won' ? 'Cleared' : outcome === 'lost' ? 'Fallen' : 'Unplayed';
    if (date.textContent !== dailyDateKey(shown)) date.textContent = dailyDateKey(shown);
    if (badge.textContent !== status) badge.textContent = status;
    badge.dataset.status = status.toLowerCase();
  };
  refresh();
  button.addEventListener('click', () => onDaily(shown));
  const listeners = new AbortController();
  const sync = (): void => {
    if (root.isConnected) return refresh();
    window.clearInterval(timer);
    listeners.abort();
  };
  const timer = window.setInterval(sync, 1000);
  document.addEventListener('visibilitychange', sync, { signal: listeners.signal });
  window.addEventListener('focus', sync, { signal: listeners.signal });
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
        <button class="begin-button daily-button" type="button">
          <span class="daily-name">Daily Voyage</span>
          <span class="daily-date"></span>
          <span class="daily-status"></span>
        </button>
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
  bindDaily(root, opts.onDaily);
  input?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    // Swallow the keypress so it cannot also activate the node focused by the next screen.
    e.preventDefault();
    start();
  });
  return root;
}
