import { GAME_DATA, type GameData } from '../data';
import type { CombatState } from '../engine';
import { generateMap } from '../engine/map';
import { dailyDateKey, dailySeed, recordDailyRun } from '../game/daily';
import { chooseRandomSeed } from '../game/seed';
import {
  clearedFloors,
  enterNode,
  leaveNode,
  loseFight,
  newJourney,
  winFight,
} from '../game/journey';
import { relicSetup } from '../game/relics';
import { loadJourney, saveJourney } from '../game/save';
import type { Journey } from '../game/types';
import { CombatController } from './combat/controller';
import { mountCombat, type CombatScreen } from './combat/screen';
import { mapScreen } from './map/map';
import { eventScreen } from './nodes/event';
import type { Act } from './nodes/frame';
import { interludeScreen } from './nodes/interlude';
import { rewardScreen } from './nodes/reward';
import { shopScreen } from './nodes/shop';
import { shrineScreen } from './nodes/shrine';
import { titleScreen } from './title';

import { endingScreen, summaryScreen, type EndingStep } from './endings';

/**
 * Test-only fixtures, all with a boosted loadout: `short` is a 2-floor Act I, `short-act2` a
 * 2-floor Act I and Act II, and `act2` starts at the foot of a 3-floor Act II.
 */
export const DEBUG_ROUTES = ['short', 'short-act2', 'act2'] as const;
export type DebugRoute = (typeof DEBUG_ROUTES)[number];

/** The run router: title -> map -> node screens -> map, saving after every step. */
export function startApp(
  mount: HTMLElement,
  data: GameData = GAME_DATA,
  opts: { route?: DebugRoute } = {},
): void {
  let j: Journey | null = null;
  let combat: CombatScreen | undefined;
  let endStep: EndingStep = 'reveal';
  const { route } = opts;

  /**
   * Debug routes: short maps and a boosted loadout so a seeded fight-to-boss run fits an e2e test.
   * A Daily Voyage always plays by the normal rules, so the URL cannot change its challenge.
   */
  function makeJourney(seed: string, mode?: Pick<Journey, 'mode' | 'dailyDate'>): Journey {
    const fixture = mode?.mode === 'daily' ? undefined : route;
    const floors = fixture === 'act2' ? 3 : 2;
    const run = fixture
      ? newJourney(data, seed, floors, { ...mode, maxAct: fixture === 'short' ? 1 : 2 })
      : newJourney(data, seed, undefined, mode);
    if (fixture === 'act2') {
      run.act = 2;
      run.totalFloorsCleared = floors;
      run.map = generateMap(seed, floors, 2);
      // An Act II event is always on the way to the boss.
      for (const node of run.map.floors[1]) node.type = 'event';
    }
    if (fixture) {
      run.relics = [
        'emberLantern',
        'crackedOptic',
        'dampenerCoil',
        'surgeonsSigil',
        'broodGlassShard',
        'luckyTooth',
      ];
      for (const hero of run.run.heroes) {
        hero.maxHp = hero.hp + 250;
        hero.hp = hero.maxHp;
      }
    }
    return run;
  }

  const act: Act = {
    commit: () => {
      if (j) {
        saveJourney(j);
        // A run is committed once after it ends, so this is where it enters the ledger.
        if (j.status !== 'active') recordEnd(j);
      }
      render();
    },
    leave: () => {
      if (j && leaveNode(j)) act.commit();
    },
  };

  function begin(seed: string, mode?: Pick<Journey, 'mode' | 'dailyDate'>): void {
    j = makeJourney(seed, mode);
    endStep = 'reveal';
    act.commit();
  }

  function recordEnd(run: Journey): void {
    if (run.mode !== 'daily' || !run.dailyDate) return;
    recordDailyRun(run.dailyDate, {
      outcome: run.status === 'won' ? 'won' : 'lost',
      act: run.act,
      floors: clearedFloors(run),
      damageDealt: run.run.stats.damageDealt,
      seed: run.seed,
    });
  }

  function beginDaily(now = new Date()): void {
    begin(dailySeed(now), { mode: 'daily', dailyDate: dailyDateKey(now) });
  }

  function show(el: HTMLElement): void {
    combat?.destroy();
    combat = undefined;
    mount.replaceChildren(el);
    window.scrollTo(0, 0);
  }

  function title(): void {
    j = null;
    endStep = 'reveal';
    show(
      titleScreen({
        hasSave: loadJourney(data) !== null,
        onNew: (seed) => begin(seed || chooseRandomSeed()),
        onDaily: beginDaily,
        onContinue: () => {
          j = loadJourney(data);
          if (j) render();
          else title();
        },
      }),
    );
  }

  function fight(run: Journey): void {
    const node = run.node;
    const enc = node?.encounter ? data.encounters[node.encounter] : undefined;
    if (!node || !enc) return;
    // The fight works on a copy: reloading mid-fight replays it from the saved pre-fight state.
    const setup = (st: CombatState): void => {
      relicSetup(data, run)(st);
      // Debug route only: a strong opening loadout keeps the shortened run winnable.
      if (route && run.mode !== 'daily') {
        for (const u of st.units) {
          if (u.side === 'hero') u.statuses.strength = (u.statuses.strength ?? 0) + 12;
        }
      }
    };
    const ctl = new CombatController(data.content, enc, structuredClone(run.run), setup);
    const start = (): void => {
      combat?.destroy();
      combat = mountCombat(mount, ctl, () => undefined, {
        continueLabel: 'Continue',
        act: run.act,
        relics: run.relics.flatMap((id) => data.relics.find((r) => r.id === id) ?? []),
        onFinish: (won) => {
          if (won) winFight(data, run, ctl.run, ctl.st);
          else {
            run.run = ctl.run;
            loseFight(run, ctl.run, ctl.st);
          }
          act.commit();
        },
      });
    };
    start();
  }

  /** Show the reveal or the record. Viewing either one writes nothing. */
  function ending(run: Journey): void {
    const opts = {
      data,
      journey: run,
      step: endStep,
      onContinue: () => {
        endStep = 'summary';
        ending(run);
      },
      // Replaying a daily seed stays that day's Daily Voyage.
      onNewRun: (seed: string) => begin(seed, { mode: run.mode, dailyDate: run.dailyDate }),
      onNewRandom: () => begin(chooseRandomSeed()),
      onDaily: () => beginDaily(),
    };
    show(endStep === 'summary' ? summaryScreen(opts) : endingScreen(opts));
  }

  function render(): void {
    if (!j) return title();
    if (j.status !== 'active') return ending(j);
    const node = j.node;
    if (!node) {
      const run = j;
      show(
        mapScreen(run, data, (id) => {
          if (enterNode(data, run, id)) act.commit();
        }),
      );
      return;
    }
    switch (node.kind) {
      case 'fight':
      case 'elite':
      case 'boss':
        fight(j);
        return;
      case 'event':
        return show(eventScreen(j, data, act));
      case 'shop':
        return show(shopScreen(j, data, act));
      case 'shrine':
        return show(shrineScreen(j, data, act));
      case 'reward':
        return show(rewardScreen(j, data, act));
      case 'interlude':
        return show(interludeScreen(j, data, act));
    }
  }

  render();
}
