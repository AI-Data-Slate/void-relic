# Void Relic — Architecture

This is the implementation map for [PLAN.md](PLAN.md). PLAN is the design spec; this file is the
code-owner contract: which layer a change belongs in, what each layer may import, and where a new
card/enemy/event/node type/puppet goes.

## Layering

```
src/engine  ← pure rules, no DOM, deterministic    (imports: only ./engine)
     ↑
src/data    ← static content + validators          (imports: ./data, ./engine types)
     ↑
src/game    ← run orchestration / save / effects   (imports: ./engine, ./data, ./game)
     ↑
src/ui      ← DOM + SVG rendering + input          (imports: everything above)
     ↑
src/main.ts ← bootstrap + debug entries
```

Rules:

- **`src/engine` is pure.** No `document`, `window`, `localStorage`, `fetch`, CSS imports, or
  side effects. Every function is a deterministic transform of its arguments (RNG state is passed
  in explicitly). Unit tests replay seeded fights through it.
- **`src/data` is inert description.** Tables and validators only; no game flow, no DOM. A data
  change must keep `npm run check:data` green and add/update golden tests when it alters play.
- **`src/game` owns run state and transitions** (journey, effects, rewards, shop, relics, save).
  It never touches the DOM; UI calls into it and re-renders from the returned state.
- **`src/ui` owns rendering and input only.** It may read state but must route every mutation
  through `src/game` / `src/engine` (the run router in `src/ui/app.ts` is the sole screen switch).
  `src/ui/combat/controller.ts` is the one adapter that owns a `CombatState` during a fight.
- **Combat HUD wording is derived, read-only text.** `src/ui/combat/hud-info.ts` turns
  `Intent.mode`/`ranks`, ops, statuses, Heat/Recoil and Dread into sentences (target _rules_, never a
  rolled victim); `detail.ts` renders the detail panel. Neither mutates state, draws RNG or
  simulates a turn. Bite/Acid Spit chips, the intent button and Dread note are covered by
  `tests/intent-hud.test.ts` and `e2e/intent-hud.spec.ts`.
- **Puppet art lives in `public/art/<id>.svg`**, never in TS source. `src/ui/combat/puppet.ts`
  resolves an id to its SVG and falls back to a generated silhouette with the same named groups.
- **Card pictures are small inline SVGs**, like the relic icons: `src/ui/card-art.ts` maps every card
  id to a drawing in `src/ui/card-art/` (one file per hero, shared shapes in `kit.ts`). An upgraded
  card reuses its base drawing plus a star. `src/ui/combat/card-art.css` gives a picture only the
  height the rules text leaves over, and hides it below 1.6rem and in short landscape.
  `tests/card-art.test.ts` and `e2e/card-art.spec.ts` cover it.
- **Combat layout is responsive CSS, not separate DOM.** Desktop rules live in `combat.css`,
  `stage.css` and `hand.css`; `compact.css` (loaded after `combat.css`) overrides them for
  phone portrait (`max-width: 640px`: enemy row above party row, hand row, then a fixed
  energy/End Turn row) and short landscape (`max-height: 520px`: side view kept, art shrunk).
  The hand is always a horizontal scroller (`.hand` inside `.hand-wrap`); `hand.ts` sets
  `data-more-left/right` on the wrapper for the overflow cue and keeps `scrollLeft` across
  re-renders. `e2e/mobile-combat.spec.ts` proves reachability with real touch gestures.
- **Combat floats are scheduled per unit, per screen** (`src/ui/combat/fx.ts`). Every
  `playEvents` call shares one slot clock per unit (`SLOT_MS` apart), so labels from successive
  calls queue instead of restarting at 0; labels alive together take vertical lanes. A queue more
  than `MAX_LAG_MS` deep merges like labels (same outcome kind, exact summed total, `×n` for
  count-only labels); distinct outcomes never merge. A float is dropped if the screen is detached
  or the fight is `won`/`lost` (the result dialog owns the screen), and reduced motion keeps
  the labels as fade-only with wider slots. Engine events are unchanged. `tests/fx.test.ts` and
  `e2e/combat-fx.spec.ts` (frames in `test-results/fx-frames`) cover it.
- **Sound is an optional UI layer** (`src/ui/audio/`, no music, no samples). `cues.ts` maps one batch
  of engine events to at most one cue per kind (`card`, `impact`, `block`, `win`, `loss`; an
  ending plays only its own cue); `synth.ts` builds each from original oscillator/noise envelopes
  with fixed-seed noise, never game RNG. `sfx.ts` owns the single `AudioContext`: default off,
  created or resumed only inside a real click/key (a stored "on" waits for the first gesture),
  at most `MAX_VOICES` sources alive, a `MIN_GAP_MS` debounce per cue, every source released and
  disconnected on `ended`, and mute stops and disconnects everything at once. Unsupported audio,
  denied storage, a failed construct or a rejected `resume()` fail silently; no cue is the only
  feedback (floats, flashes and the result dialog carry every event). The preference lives alone
  under `void-relic:sfx:v1`, never in the save. Hooks: `screen.ts` calls `sfx.playEvents` beside
  `fx.playEvents`, and `toggle.ts` renders the `aria-pressed` Sound button on the title and in
  the combat HUD. Engine, save schema and the FX scheduler are untouched. `tests/audio.test.ts`
  (mapping, bounds, cleanup, failure paths) and `e2e/audio.spec.ts` (real input, reload/Continue,
  mute mid-fight, OfflineAudioContext non-zero vs muted silence, toggle layout) cover it; the
  signal check proves the cues render, not how they sound.
- **`src/sim` and `scripts/` are offline tooling** (balance bot, reports, gates). They import
  engine/data, never UI.

### File size rule

**≤400 lines per source file** (TS/CSS/MJS, excluding tests, generated snapshots and lockfiles).
This is a hard budget for new code: split by responsibility before adding the 401st line.

Current exceptions on `main` (inherited from earlier cards; do not grow them):

| File                   | Lines | Split target                                         |
| ---------------------- | ----: | ---------------------------------------------------- |
| `src/engine/combat.ts` |   895 | `combat.ts` (state/turn loop), `ops.ts`, `status.ts` |
| `tests/combat.test.ts` |   591 | tests are exempt from the budget                     |

No other source file exceeds 400. The engine split is a follow-up refactor, not a blocker for MVP.

## Where new X belongs

| New thing     | Files to change                                                                                                                                                                                    | Tests / gates                                                                                                            |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| **Card**      | `src/data/cards.<hero>.ts` (definition) + `src/data/upgrades.ts` (upgraded form) + any new operation in `src/data/validate-ops.ts` / resolver in `src/engine/combat.ts`                            | `check:data` resolves ids/refs; golden replay in `tests/golden.test.ts`; balance sim (`npm run sim`) when numbers change |
| **Enemy**     | `src/data/enemies.<faction>.ts` (+ `src/data/enemy-kit.ts` for shared stat blocks) + `src/data/encounters.ts` to place it + `public/art/<id>.svg`                                                  | `check:data`; `tests/combat.test.ts` for any new status/intent; puppet screenshot                                        |
| **Event**     | `src/data/events.ts` (choices + `RunEffect[]`) and any new effect kind in `src/game/effects.ts`                                                                                                    | `tests/journey.test.ts`; e2e node walk in `e2e/run.spec.ts`                                                              |
| **Node type** | `src/engine/map.ts` (generation + reachability) → `src/game/types.ts` (`NodeState` variant) → `src/game/journey.ts` (enter/leave) → `src/ui/app.ts` (router case) → `src/ui/nodes/<name>.ts` + CSS | `tests/map.test.ts` connectivity across 500 seeds; `tests/journey.test.ts`; Playwright node walk                         |
| **Puppet**    | Drop `public/art/<id>.svg` with named groups (`head`, `arms`, `weapon`, `torso`) matching `src/ui/combat/puppet.ts`; rig manifest `<id>.rig.json` if animated                                      | Render in fight, screenshot + vision check; no white background group                                                    |

Anything touching `src/data/strings.ts` (game title, hero names, UI copy) is a string-only change;
do not duplicate names elsewhere.

## Debug entry (test-only fixture)

`src/main.ts` has one test-only query parameter, `route`:

- `/?route=short` builds a 2-floor boosted Act I run for the deterministic boss/ending tests
  (`e2e/endings.spec.ts`). The reference bot cannot reliably clear the full-length Vault Warden,
  so the win/loss screens need this fixture. It is not a player feature and is not documented as
  one in the README.
- `/?route=short-act2` is the same with both acts: 2 floors, the interlude, then 2 floors.
- `/?route=act2` starts boosted on floor 1 of a 3-floor Act II map whose floor 2 is all events.

A Daily Voyage ignores all three. The route only picks how a new run is built: the fixture is
saved with the run (`Journey.fixture`), so Continue keeps its rules whatever the URL says.

The old `/?fight=<encounterId>` single-fight entry was removed in the MVP integration card;
the four combat e2e tests now enter through the title screen and click the first fight node with
the seed `combat-map-2`. Do not add game logic that only works through `?route=short` — a
player-visible change must work from the title screen and be covered by a test that starts there.

## Verification gates

- `npm run check` — ESLint + Prettier, `tsc --noEmit`, Vitest (98 tests), IP gate, data gate.
- `npx playwright test` — 13 e2e tests with real pointer/keyboard input (no state-mutating hooks).
- CI runs both on every PR; Pages deploys on `main` with `VITE_BASE=/void-relic/`.
- Live smoke: `node live-check.mjs` waits for the deployed Pages build, starts a seeded run and wins
  the first fight through real clicks (see README "Verification").
