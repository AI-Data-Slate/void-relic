# Void Relic — PLAN

Title: **Void Relic** (slug `void-relic`). Rename = one string in `src/data/strings.ts`.

## Summary
A roguelike deckbuilder starring the AI Data Slate cast. The party boards a derelict void ship, works through a
branching map of nodes and recovers an artifact from the ship's vault. The gritty, gothic look follows the
Darkest Dungeon style: side-view party lineup, heavy ink, torchlight, film grain. Card play follows Slay the Spire.
The MVP is one complete level, a full run from the airlock to the artifact (or death).

## Core loop
Map → pick next node → resolve (fight / event / shop / rest / boss) → reward (card, scrap, relic) → map.
Death ends the run. Taking the artifact from the boss wins it. Seeded RNG, so every run is replayable.

## Map (MVP level: "The Derelict")
- 3 lanes, 12–15 floors, Slay-the-Spire-style crossing paths. The final floor is the vault boss.
- Node types: Fight, Elite, Event, Salvage Shop, Shrine (rest/upgrade), Boss.
- Guarantees: at least 1 shop and 1 shrine before the boss on every path, and no elite before floor 4.

## Combat
- Energy 3/turn, draw 5, block resets each turn, intents shown above enemies.
- **Darkest-Dungeon twist (option B below):** 3 heroes in ranks 1–3 share one deck; each card belongs to a hero.
  - Rank matters: melee cards only from rank 1–2, some enemy attacks hit specific ranks.
  - A hero at 0 HP is downed and their cards turn into dead "Grief" cards.
- **Dread meter** (light stress): rises when heroes take hits, enemies crit or the party is ambushed.
  At 100 a hero gets one random affliction for the rest of the fight. Shrines lower it.
- Statuses (MVP): Block, Vulnerable, Weak, Bleed, Corrode (shreds block), Stun, Overheat (defense systems).

## Factions (original — see IP rules)
**The Brood** (organic swarm, bio-horror insects; generic, original names):
- Skitterling (swarm, low HP, comes in packs of 3)
- Spitter (ranged acid → Corrode)
- Burrower (ambush, appears mid-fight)
- Carapace Brute (elite: armored, enrages)
- Brood Mother (elite: spawns Skitterlings)

**Ship Defense Systems** (old, still-loyal machinery):
- Sentry Turret (charges for 1 turn, then fires a big shot)
- Arc Pylon (hits everyone, can be overloaded)
- Purge Vent (fire across a whole rank)
- Warden Drone (shields allies)

**Boss — The Vault Warden**: a defense intelligence fused with a brood nest.
- Phase 1: machine (turret protocols).
- Phase 2: the nest bursts out (brood spawns + bleed).
- Drops the Artifact.

## Party (Ian, 2026-12-08)
Formation: rank 1 = Bastion (front), rank 2 = Ferrum, rank 3 = Nine.
Heal triangle: Ferrum *repairs* machines (Bastion, Nine), Nine *injects* the flesh (Ferrum, light patch on
Bastion's organics). Nobody heals themselves cheaply, so losing one hero hurts.

### Adept Ferrum Vox — acolyte engineer (HP 48, rank 2)
Ranged weapons, repairs and buffs the bot. Asset: current candle-staff Ferrum art.
- S Volt Shot (1) — 6 dmg, ranged.
- S Rite of Mending (1) — Repair 7 to a machine ally.
- S Litany of Ignition (1) — Bastion gains 2 Strength this turn.
- S Ward (1) — 5 block to any ally.
- Volley (2) — 4×3 dmg spread across random enemies.
- Overcharge Rounds (1) — next 2 ranged attacks +4 dmg; exhaust.
- Coolant Flush (0) — Bastion loses all Heat; Repair 3.
- Emergency Weld (2) — Repair 14 to Bastion; exhaust.
- Machine Sermon (1, power) — whenever Bastion takes Recoil, Ferrum gains 2 block.
- Plasma Discharge (2) — 18 dmg, ranged; Ferrum takes 3 (rare).

### Bastion — compact siege automaton (Integrity 72, rank 1)
Original design: a waist-high armoured battle-robot with a fist and a shoulder cannon. Biggest damage in the party,
but its strong attacks hurt it and build Heat.
- **Recoil N**: Bastion loses N Integrity (ignores block).
- **Heat**: some attacks add Heat. At 5 Heat Bastion Overheats: stunned next turn, Heat resets, takes 6.
- **Integrity** is only restored by Ferrum's repairs or shrine rest (no flesh healing).
- S Piston Strike (1) — 8 dmg, melee.
- S Plate Up (1) — 7 block; Guard (absorbs the next hit aimed at an ally).
- S Siege Fist (2) — 20 dmg, melee; Recoil 5, +1 Heat.
- Shoulder Cannon (2) — 12 dmg to all of an enemy rank; +2 Heat.
- Thermal Vent (1) — deal Heat×4 dmg to all enemies, Heat → 0 (payoff card).
- Haymaker Protocol (3) — 34 dmg; Recoil 10, +2 Heat.
- Bulwark Stance (1, power) — start each turn with 4 block.
- Taunt Beacon (1) — all enemies target Bastion this turn; 6 block.
- Self-Destruct Override (X) — 10×X to all; Recoil 8×X (rare, emergency).

### Os Capitis Nine ("Bonehead") — skull-drone buffer/medic (HP 30, rank 3, hovers: immune to melee-only intents while a grounded hero stands; melee reaches him if he is the last hero standing)
Assets: existing Nine/skull art. Primary role **buff**, secondary heal, weak ranged.
Voice: hot-headed, impulsive, swears now and then; card flavour text in his voice.
- S Hype Burst (1) — an ally gains 3 Strength this turn (buff anchor).
- S Injector (1) — Heal 6 to Ferrum (or 3 to Bastion: patch, not repair).
- S Mark Target (0) — enemy gains 2 Vulnerable; max 2 per fight.
- Needle Ray (1) — 4 dmg, ranged; draw 1.
- Rally Squawk (1) — all allies gain 1 Strength for the fight; exhaust.
- Stim Shot (1) — an ally gains 1 energy next turn; that ally's next card costs 0.
- Medikit (2) — Heal 10 to Ferrum; remove 1 debuff; exhaust.
- Sensor Sweep (1) — reveal enemy intents 2 turns ahead; draw 2.
- Calming Hum (1) — reduce Dread by 15.
- Overwatch (1, power) — when an enemy loses all block, Nine deals 3 dmg.
- Cauterise (1) — stop Bleed on an ally; 4 block.
- Nanite Cloud (2) — Heal 3 to all allies each turn for 3 turns (rare).
Balance note: stacked buffs feed Bastion's big hits (Hype Burst + Siege Fist = 26), and Bastion pays for it in
Recoil, so it never becomes free damage. Strength buffs stay the same strength for every hero; Mark Target is capped.

### Starter deck (14): Ferrum 5, Bastion 5, Nine 4
Volt Shot ×2, Rite of Mending, Litany of Ignition, Ward, Piston Strike ×2, Plate Up ×2, Siege Fist, Hype Burst, Injector ×2, Mark Target.

### Balance targets (validated by the card-3 seeded sim)
- Baseline 6 dmg/energy, 5 block/energy.
- Bastion bursts at 7–10 dmg/energy, paid back as Recoil + Heat. One Rite of Mending (1 energy) roughly cancels one
  Siege Fist, so the "smash → repair" loop nets ≈ 7 dmg/energy: a bit better than baseline, never infinite.
- Repair has no overheal and a per-fight cap of 40 Integrity restored. This stops repair stalling.
- Starter run: normal fights in 3–5 turns, elites in 6–8 turns, boss in 10–14 turns.
- Party wipe chance with a "sensible" bot policy ≈ 25–40% at the boss.
- Downed hero: their cards become unplayable "Grief" until the fight ends; revive at 1 HP after the fight.

Extra banned terms (`check:ip`): kastelan, maniple, cybernetica, servo-skull, auspex, lasgun, las-. In-game Nine is a "skull drone"; the bot is just "Bastion".
- **Scum Master** — not in the party: sells gear at the Salvage Shop (his `money`/`smug` poses), and shows up in
  1–2 events.
- Heralds (parchment/tapestry) frame the title screen and run-summary screens.

## Art direction
- Gritty and gothic: desaturated base palette with brass, rust, blood red, sickly brood green and amber torchlight.
  Palette tokens come from the AI Data Slate brand tokens and are darkened for this game.
- Characters are layered SVG puppets with named groups (head, arms, weapon, torso).
  - Idle breathing, attack lunge, hit-flash and death are done with CSS/SVG transforms.
- Grit stack (shared, Card 1): SVG `feTurbulence` grain, ink-outline filter, vignette, torch flicker, screen shake.
  Respect `prefers-reduced-motion`.
- Cards: parchment frames with an ink border, rust corners and a hero-colour seal.
- **Art pipeline:**
  1. Source PNG: existing cast assets; new enemies made on local ComfyUI (free) in a "gritty ink painting" style.
  2. Unlimited-SVG overnight on a local 12 GB GPU (layered, editable) — vtracer as the fallback where fidelity matters.
  3. Cleanup script: strip the white background group, crop the viewBox, re-add dropped props, normalize group ids.
  4. Rig manifest (`*.rig.json`) per puppet.
- Paid art: none planned. Any paid image is owner-gated and ≤ $15/day.

## Stack
- Vite + TypeScript (strict).
- Pure-TS engine in `src/engine` (no DOM, deterministic, fully unit-tested).
- DOM + SVG rendering (no canvas engine): cards are DOM, characters are inline SVG.
- Vitest for unit tests. Playwright for e2e with **real pointer/keyboard input** + screenshots checked with
  vision_analyze.
- Save: `localStorage` (run state + seed).
- Deploy: GitHub Pages via Actions, `VITE_BASE`, plus a subpath smoke test.
- Heavy builds/tests run off the control host.

## IP rules (enforced in CI)
- Banned terms in code/data/text are checked by `npm run check:ip`, a grep gate:
  tyranid, zerg, xenomorph, genestealer, hormagaunt, termagant, carnifex, lictor, hive tyrant, zergling, hydralisk,
  overmind, facehugger, warhammer, 40k, adeptus, mechanicus, space hulk, darkest dungeon, slay the spire.
- All enemy designs, names and card text are original. "Void ship" / "derelict", never "space hulk".
- The style is inspired by Darkest Dungeon; no assets, UI or text are copied from it.

## MVP must-haves
1. A full run with a seeded map: Fight / Elite / Event / Shop / Shrine / Boss nodes.
2. Combat with a shared hero deck, ranks, intents, statuses and the Dread meter.
3. Content: ~30 cards (10 per hero), 9 enemies + boss, 6 events, 8 relics, shop + shrine.
4. Gritty SVG presentation: 3 party puppets, ≥6 enemy puppets, the grit filter stack, parchment cards.
5. Win (artifact) and loss screens with run summary; restart and continue a saved run.
6. Deployed to GitHub Pages; e2e plays a seeded run to the first fight win with real input.

## Non-goals (MVP)
- Multiple levels or acts.
- Meta-progression or unlocks.
- Audio beyond a few SFX.
- Mobile-first layout (desktop first; mobile just needs to be playable).
- Multiplayer.
- Paid art.

## Cards
| # | Title | Depends | Assignee | Route | Acceptance |
|---|---|---|---|---|---|
| 1 | Scaffold: Vite/TS, lint, Vitest, Playwright, CI, Pages, IP gate, grit theme tokens/filters | – | coder-claude | smart-v2 | `npm run check` green; Pages subpath smoke; `check:ip` fails on a seeded banned word |
| 2 | Engine core: RNG, run state, deck/draw/energy, ranks, statuses, intents, Dread | 1 | coder-claude | smart-frontier-v2 (complex) | Vitest ≥40 tests; golden seeded combat replay |
| 3 | Content data + validator: cards, Brood, defense systems, boss phases, events, relics | 2 | coder-claude | smart-v2 | `npm run check:data` validates every id/ref; balance sim of 200 seeded fights |
| 4 | Combat screen: lineup stage, hand, targeting, intents, damage/hit juice | 2 | coder-claude | smart-v2 | Playwright wins a seeded fight via mouse; screenshots vision-checked |
| 5 | Map + nodes: generator, map screen, event/shop/shrine/reward screens, save/continue | 3,4 | coder-claude | smart-v2 | Playwright walks map→event→shop→fight; reload resumes run |
| 6 | Art pipeline: batch SVG puppets (cast + enemies), cleanup + rig manifests | 1 | owner session (local GPU, overnight) | local | all puppets render, no white bg, groups named; contact sheet vision-checked |
| 7 | Boss + endings: Vault Warden 2-phase, artifact win, death, run summary | 3,4,5 | coder-claude | smart-v2 | Playwright seeded run reaches win and loss screens |
| 8 | Playtest QA gate: full seeded runs w/ real input, vision QA, balance pass | 6,7 | coder-claude | smart-frontier-v2 | report + fixes; no placeholder art visible |
| 9 | MVP integration, ARCHITECTURE.md lock, README, Pages deploy | 8 | coder-claude | smart-v2 | live Pages URL playable start→end |
