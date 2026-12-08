# Void Relic

A gothic roguelike deckbuilder starring the AI Data Slate cast. Adept Ferrum Vox, his self-damaging battle
automaton Bastion and the skull drone Os Capitis Nine board a derelict void ship. They fight a bio-horror swarm
and the ship's still-loyal defense systems to recover an artifact from the vault.

**Status:** planning. No playable build yet. See [PLAN.md](PLAN.md) for the design, the MVP scope and the build
cards.

- Stack (planned): Vite + TypeScript, pure-TS engine, DOM + SVG rendering, GitHub Pages.
- Art: layered SVG character puppets made with an image→SVG pipeline (Unlimited-SVG / vtracer) from original
  AI Data Slate art.
- All names, enemies and card text are original. CI rejects franchise terms.

License: MIT (code and original art).

## Development

```sh
npm ci
npm run dev
npm run check       # lint + typecheck + unit tests + IP gate + data gate
npx playwright test # e2e (requires npx playwright install chromium)
```

`npm run check:ip` scans game sources and docs for forbidden franchise terms; the definitions live in
`PLAN.md` and `scripts/banned-terms.mjs`, which are excluded from the scan.

## Deploy

Pushes to `main` build with `VITE_BASE=/void-relic/` and deploy to GitHub Pages via Actions.

## Combat screen (debug entry)

Until the map lands, open a fight directly: `/?fight=<encounterId>&seed=<seed>`, e.g.
`/?fight=swarmPack&seed=e2e-1`. Play with the mouse (click a card, click a target, End Turn) or the
keyboard (`1`-`9`/`0` select, arrows/Tab move the target, `Enter` plays, `Esc` cancels, `E` ends the turn).
Puppets load from `public/art/<id>.svg` and fall back to a generated placeholder with the same named groups.
