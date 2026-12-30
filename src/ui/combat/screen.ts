import { DREAD_MAX, MAX_ENERGY, timedOut, type GameEvent } from '../../engine';
import type { RelicDef } from '../../data/types';
import { relicIcon } from '../relic-icons';
import { sfx } from '../audio/sfx';
import { soundToggle } from '../audio/toggle';
import { esc } from '../dom';
import { gritDefs } from '../theme/defs';
import { backdropSvg } from './backdrop';
import { failureText, type CardView, type CombatController } from './controller';
import { renderDetail, type DetailState } from './detail';
import { clearFloats, playEvents } from './fx';
import { bindHandCue, renderHand } from './hand';
import { dreadNote, dreadState, eliteRuleLine } from './hud-info';
import { bindKeys } from './keys';
import { createRelicCallout } from './relic-callout';
import { syncStage, type StageRefs } from './stage';

export interface CombatScreen {
  root: HTMLElement;
  /** Remove global listeners. */
  destroy(): void;
}

/** Mount the combat screen for `ctl` into `host`. `onRestart` rebuilds the same fight. */
export interface CombatFlow {
  /** Result-button label (default "Fight again"). */
  continueLabel?: string;
  /** When set, the result button / Enter calls this instead of `onRestart`. */
  onFinish?: (won: boolean) => void;
  /** Equipped relics, shown in the HUD strip. */
  relics?: RelicDef[];
  /** Picks the backdrop and ambient light (default Act I). */
  act?: 1 | 2;
}

export function mountCombat(
  host: HTMLElement,
  ctl: CombatController,
  onRestart: () => void,
  flow: CombatFlow = {},
): CombatScreen {
  const finish = (): void => {
    if (flow.onFinish) flow.onFinish(ctl.st.phase === 'won');
    else onRestart();
  };
  const root = document.createElement('main');
  root.className = 'combat';
  root.dataset.act = String(flow.act ?? 1);
  root.innerHTML = `
    ${gritDefs()}
    <div class="backdrop">${backdropSvg(flow.act ?? 1)}</div>
    <div class="torchlight" aria-hidden="true"></div>
    <header class="hud">
      <div class="hud-title"><span class="enc-name"></span><span class="turn"></span></div>
      <div class="dread" role="meter" aria-label="Dread" aria-valuemin="0" aria-valuemax="${DREAD_MAX}">
        <span class="dread-label">Dread</span>
        <div class="dread-bar"><div class="dread-fill"></div></div>
        <b class="dread-num"></b>
        <p class="dread-note"></p>
        <p class="dread-brief">At ${DREAD_MAX} Dread, a hero gains an Affliction.</p>
      </div>
      <ul class="combat-relics" aria-label="Relics"></ul>
      <div class="elite-rule-banner" data-testid="elite-rule-banner" hidden></div>
    </header>
    <section class="stage" aria-label="Battlefield">
      <div class="side heroes" aria-label="Party"></div>
      <div class="side enemies" aria-label="Enemies"></div>
    </section>
    <aside class="hud-detail" aria-label="Combat details" hidden>
      <div class="detail-body"></div>
      <button type="button" class="detail-close">Close details</button>
    </aside>
    <div class="status-line" role="status" aria-live="polite"></div>
    <div class="phase-banner" data-testid="phase-banner" role="status" aria-live="assertive" hidden></div>
    <div class="relic-callout" data-testid="relic-callout" role="status" aria-live="polite" hidden></div>
    <footer class="console">
      <div class="left-console">
        <div class="energy-orb" role="img"><b class="energy-now"></b><span>/${MAX_ENERGY}</span></div>
        <div class="pile">Draw <b class="n-draw"></b></div>
        <div class="pile">Discard <b class="n-discard"></b></div>
        <div class="pile">Exhaust <b class="n-exhaust"></b></div>
      </div>
      <div class="hand-wrap"><div class="hand" role="group" aria-label="Hand"></div></div>
      <button type="button" class="end-turn">End Turn <kbd>E</kbd></button>
    </footer>
    <div class="result" data-testid="result" hidden>
      <div class="result-card parchment-card">
        <h2 class="result-title"></h2>
        <p class="result-sub"></p>
        <button type="button" class="restart">Fight again</button>
      </div>
    </div>`;
  host.replaceChildren(root);
  const sound = soundToggle();
  root.querySelector('.hud-title')?.append(sound.el);

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel) as T;
  const strip = q('.combat-relics');
  strip.hidden = !flow.relics?.length;
  strip.innerHTML = (flow.relics ?? [])
    .map(
      (r) =>
        `<li class="combat-relic" data-relic-id="${r.id}"><button type="button" title="${esc(`${r.name}: ${r.text}`)}">${relicIcon(r.icon)}<span class="combat-relic-name">${esc(r.name)}</span></button></li>`,
    )
    .join('');
  const stage = q('.stage');
  const refs: StageRefs = { heroes: q('.heroes'), enemies: q('.enemies') };
  const statusLine = q('.status-line');
  const relicCallout = createRelicCallout(root, flow.relics);
  let selectedIid: number | null = null;
  let cursor: string | null = null;
  let views: CardView[] = [];
  const detail: DetailState = { all: false, open: new Set(), cardDismissed: false };
  const panel = q('.hud-detail');
  const close = q<HTMLButtonElement>('.detail-close');

  const selectedView = (): CardView | undefined => views.find((v) => v.card.iid === selectedIid);
  const targetIds = (): string[] => {
    const v = selectedView();
    if (!v) return [];
    const ok = new Set(ctl.targetsFor(v).map((u) => u.id));
    return Array.from(stage.querySelectorAll<HTMLElement>('.unit'))
      .map((e) => e.dataset.uid ?? '')
      .filter((id) => ok.has(id));
  };
  const say = (msg: string): void => {
    statusLine.textContent = msg;
  };

  function render(): void {
    const st = ctl.st;
    views = ctl.hand();
    if (selectedIid !== null && !selectedView()) selectedIid = null;
    root.dataset.phase = st.phase;
    root.dataset.turn = String(st.turn);
    q('.enc-name').textContent = ctl.enc.name;
    q('.turn').textContent = `Turn ${st.turn}`;
    q('.energy-now').textContent = String(st.energy);
    q('.energy-orb').setAttribute('aria-label', `Energy ${st.energy} of ${MAX_ENERGY}`);
    q('.n-draw').textContent = String(st.draw.length);
    q('.n-discard').textContent = String(st.discard.length);
    q('.n-exhaust').textContent = String(st.exhaust.length);
    const dread = q('.dread');
    dread.setAttribute('aria-valuenow', String(st.dread));
    q('.dread-fill').style.width = `${Math.min(100, (st.dread / DREAD_MAX) * 100)}%`;
    q('.dread-num').textContent = `${st.dread}/${DREAD_MAX}`;
    q<HTMLElement>('.dread-label').dataset.state = dreadState(st.dread);
    q('.dread-note').textContent = dreadNote(st.dread);
    dread.setAttribute('aria-valuetext', `${st.dread} of ${DREAD_MAX}, ${dreadState(st.dread)}`);
    const banner = q<HTMLElement>('.elite-rule-banner');
    const elite = st.units.find(
      (u) => u.side === 'enemy' && !u.dead && st.content.enemies[u.defId]?.eliteRule,
    );
    const bannerText = elite ? eliteRuleLine(st, elite) : null;
    banner.hidden = !bannerText;
    banner.textContent = bannerText ?? '';
    syncStage(refs, ctl);
    renderHand(q('.hand'), views, selectedIid);
    q<HTMLButtonElement>('.end-turn').disabled = st.phase !== 'player';
    markTargets();
    renderDetail(panel, root, st, selectedView(), detail);
    const over = st.phase === 'won' || st.phase === 'lost';
    const result = q('.result');
    result.hidden = !over;
    if (over) {
      q('.restart').textContent = flow.continueLabel ?? 'Fight again';
      result.dataset.outcome = st.phase;
      q('.result-title').textContent = st.phase === 'won' ? 'Victory' : 'Defeat';
      q('.result-sub').textContent =
        st.phase === 'won'
          ? `The way is clear after ${st.turn} turn${st.turn === 1 ? '' : 's'}.`
          : timedOut(st)
            ? `No end in sight after ${st.turn} turns. The party is forced to withdraw.`
            : 'The party falls in the dark.';
    }
  }

  function markTargets(): void {
    const ids = new Set(targetIds());
    if (cursor && !ids.has(cursor)) cursor = null;
    if (!cursor && ids.size) cursor = Array.from(ids)[0];
    root.dataset.targeting = ids.size ? 'true' : 'false';
    stage.querySelectorAll<HTMLElement>('.unit').forEach((el) => {
      const id = el.dataset.uid ?? '';
      el.classList.toggle('targetable', ids.has(id));
      el.classList.toggle('targeted', ids.has(id) && id === cursor);
    });
  }

  function act(events: GameEvent[]): void {
    selectedIid = null;
    cursor = null;
    render();
    playEvents(root, stage, events);
    const fired = events.filter((e) => e.type === 'relic').map((e) => String(e.name));
    if (fired.length) say(`${statusLine.textContent} Relic: ${[...new Set(fired)].join(', ')}.`);
    // A wrapping status line can move the plates. Measure the callout only
    // after the text is final: reduced motion shows it immediately.
    relicCallout.handle(events);
    sfx.playEvents(events);
  }

  /** The relic chip holding keyboard focus, if any. */
  const focusedRelic = (): HTMLElement | null => {
    const el = document.activeElement?.closest<HTMLElement>('.combat-relic');
    return el && root.contains(el) ? el : null;
  };
  // Touch has no hover tooltip: a tap (or Enter) reads the relic's rules into the status line.
  const readRelic = (el: HTMLElement | null): void => {
    const r = flow.relics?.find((x) => x.id === el?.dataset.relicId);
    if (r) say(`${r.name}: ${r.text}`);
  };

  function select(view: CardView): void {
    if (ctl.st.phase !== 'player') return;
    // Selecting a new card returns Enter to play instead of reading a relic or closing notes.
    if (focusedRelic() || document.activeElement === close) {
      (document.activeElement as HTMLElement).blur();
    }
    if (view.failure) {
      selectedIid = null;
      say(failureText(view));
      render();
      return;
    }
    selectedIid = view.card.iid;
    detail.cardDismissed = false;
    cursor = null;
    const touch = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    say(
      view.needsPick
        ? `${view.def.name}: ${touch ? 'tap a glowing target.' : 'choose a target (click, arrows/Tab, Enter).'}`
        : `${view.def.name}: ${touch ? 'tap it again to play.' : 'click it again or press Enter to play.'}`,
    );
    render();
  }

  function playSelected(targetId?: string): void {
    const view = selectedView();
    if (!view) return;
    const out = ctl.play(view, targetId);
    if (!out.ok) {
      say(failureText({ ...view, failure: out.reason ?? null }));
      return;
    }
    say(`${view.def.name} played.`);
    act(out.events);
  }

  function endTurn(): void {
    if (ctl.st.phase !== 'player') return;
    const out = ctl.endTurn();
    say('Enemies act.');
    act(out.events);
  }

  q('.hand').addEventListener('click', (e) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>('.card');
    const view = views.find((v) => String(v.card.iid) === el?.dataset.iid);
    if (!view) return;
    if (view.card.iid === selectedIid) {
      if (view.needsPick) {
        selectedIid = null;
        say('');
        render();
      } else playSelected();
    } else select(view);
  });
  // The intent button only opens or closes its detail (when no target is pending); it never
  // plays a card by itself.
  const toggleIntent = (uid: string): void => {
    if (detail.open.has(uid)) detail.open.delete(uid);
    else detail.open.add(uid);
    renderDetail(panel, root, ctl.st, selectedView(), detail);
  };
  const closeDetail = (): void => {
    // A card can stay selected while the player uncovers its targets.
    detail.cardDismissed = true;
    detail.all = false;
    detail.open.clear();
  };
  close.addEventListener('click', (e) => {
    closeDetail();
    renderDetail(panel, root, ctl.st, selectedView(), detail);
    if (e.detail === 0) root.querySelector<HTMLElement>('.card.selected')?.focus();
  });
  stage.addEventListener('click', (e) => {
    const info = (e.target as HTMLElement).closest<HTMLElement>('.intent-btn');
    const rulePill = (e.target as HTMLElement).closest<HTMLElement>('.badge.b-rule');
    // While a card waits for a target, a click anywhere on a targetable enemy picks it
    // (the intent button must not eat that click); details stay on the I key and Close.
    // Keyboard-synthesised clicks (detail 0, Space/Enter) still only toggle the detail.
    const picking =
      e.detail > 0 &&
      ((info ?? rulePill)?.closest('.unit')?.classList.contains('targetable') ?? false);
    if ((info || rulePill) && !picking) {
      e.stopPropagation();
      toggleIntent((info ?? rulePill)!.closest<HTMLElement>('.unit')?.dataset.uid ?? '');
      return;
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>('.unit');
    if (el?.classList.contains('targetable')) playSelected(el.dataset.uid);
  });
  strip.addEventListener('click', (e) => {
    readRelic((e.target as HTMLElement).closest<HTMLElement>('.combat-relic'));
  });
  const unbindCue = bindHandCue(q('.hand'));
  q('.end-turn').addEventListener('click', endTurn);
  q('.restart').addEventListener('click', finish);

  const unbind = bindKeys({
    selectCard(i) {
      if (views[i]) select(views[i]);
    },
    cycleTarget(step, viaTab) {
      const ids = targetIds();
      if (!ids.length) return false;
      let next = (cursor ? ids.indexOf(cursor) : -1) + step;
      // Tab visits Close between the last and first targets. Arrows only move the cursor.
      if (viaTab && document.activeElement === close) {
        q('.card.selected').focus();
        next = step > 0 ? 0 : ids.length - 1;
      } else if (viaTab && !panel.hidden && (next < 0 || next >= ids.length)) {
        close.focus();
        return true;
      }
      cursor = ids[(next + ids.length) % ids.length];
      markTargets();
      return true;
    },
    confirm() {
      // The combat key handler prevents Enter’s native button click.
      if (document.activeElement === close) {
        close.click();
        return;
      }
      // Enter on a focused intent button opens its detail instead of playing the card.
      const focused = document.activeElement?.closest<HTMLElement>('.intent-btn, .badge.b-rule');
      if (focused && root.contains(focused)) {
        toggleIntent(focused.closest<HTMLElement>('.unit')?.dataset.uid ?? '');
        return;
      }
      if (ctl.st.phase === 'won' || ctl.st.phase === 'lost') finish();
      else if (focusedRelic()) readRelic(focusedRelic());
      else if (selectedView())
        playSelected(selectedView()?.needsPick ? (cursor ?? undefined) : undefined);
    },
    cancel() {
      closeDetail();
      selectedIid = null;
      say('');
      render();
    },
    endTurn,
  });

  // I toggles every enemy's intent detail (keyboard route that works while targeting).
  const onInfoKey = (e: KeyboardEvent): void => {
    if (e.key.toLowerCase() !== 'i' || e.ctrlKey || e.metaKey || e.altKey) return;
    detail.all = !detail.all;
    detail.open.clear();
    renderDetail(panel, root, ctl.st, selectedView(), detail);
    say(detail.all ? 'Enemy intent details shown. Press I to hide.' : 'Intent details hidden.');
  };
  document.addEventListener('keydown', onInfoKey);

  render();
  say(`Turn 1. ${ctl.st.hand.length} cards drawn.`);

  // Read-only AI hook for e2e: returns the sim bot's recommended (iid, targetId) without
  // mutating state. Tests read it, then click/interact for real. Cleared on destroy.
  (window as unknown as Record<string, unknown>).__vr_ai_pick = () => ctl.aiPick();

  const destroy = (): void => {
    unbind();
    unbindCue();
    relicCallout.destroy();
    clearFloats(root);
    sound.destroy();
    document.removeEventListener('keydown', onInfoKey);
    delete (window as unknown as Record<string, unknown>).__vr_ai_pick;
  };

  return { root, destroy };
}
