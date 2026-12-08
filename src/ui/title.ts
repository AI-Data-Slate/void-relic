import { gritDefs } from './theme/defs';
import { STRINGS } from '../data/strings';

export function titleScreen(): HTMLElement {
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
      <button class="begin-button" type="button">${STRINGS.beginRun}</button>
      <p class="title-hint" role="status">Run preparation is not yet available.</p>
    </div>`;
  const button = root.querySelector<HTMLButtonElement>('.begin-button');
  button?.addEventListener('click', () => {
    const hint = root.querySelector<HTMLElement>('.title-hint');
    if (hint) hint.textContent = 'The airlock stays sealed for now.';
  });
  return root;
}
