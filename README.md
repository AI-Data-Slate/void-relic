# Void Relic

A gothic roguelike deckbuilder starring the AI Data Slate cast. Adept Ferrum Vox, his self-damaging
battle automaton Bastion and the skull drone Os Capitis Nine board a derelict void ship. Fight a
bio-horror swarm and the ship's still-loyal defense systems, then take the artifact from the Vault
Warden. One seeded run: airlock to vault, or death.

**Play it:** <https://ai-data-slate.github.io/void-relic/>

## How to play

1. **New Run** starts from the title screen; enter a seed for a replayable run, or leave it blank for
   a random one. **Continue** resumes the last saved run from `localStorage`.
2. The map shows three lanes of nodes across 12–15 floors. Click any lit node: **Fight**, **Elite**,
   **Event**, **Salvage Shop**, **Shrine** (rest / upgrade) or the final **Vault** boss. Each path
   guarantees a shop and a shrine before the vault.
3. In combat, three heroes share one deck. Each card belongs to a hero; rank 1 (Bastion), 2
   (Ferrum) and 3 (Nine) matter for melee range and enemy targeting. You get 3 energy and draw 5
   cards per turn. Click a card, then click a target; enemy intents are shown above their heads.
4. Bastion hits hard but pays **Recoil** (lost Integrity, ignores block) and builds **Heat** — at 5
   he overheats. Ferrum **repairs** machines, Nine injects flesh and buffers. A hero at 0 HP is
   downed and their cards become unplayable Grief until the fight ends. Hits raise the **Dread**
   meter; at 100 a hero gains an affliction for the fight.
5. Win a fight to pick a card / scrap / relic reward. Take the artifact from the Vault Warden to
   win the run; a party wipe ends it with a run summary.

### Controls

- **Mouse:** click a card (then a target, for targeted cards), click **End Turn**. Clicking a
  no-target card a second time plays it. `Esc` cancels targeting.
- **Keyboard:** `1`–`9` / `0` select a card by hand slot, arrows or `Tab` move the target, `Enter`
  plays, `Esc` cancels, `E` ends the turn.
- **Details:** `I` toggles enemy information. While aiming with the panel open, `Tab` and `Shift+Tab`
  also reach **Close details**. When it has focus, arrows still move the target, but `Enter` or
  `Space` closes the panel without playing or cancelling the card.
- Node, shop, event, shrine, reward and ending screens are all mouse-driven.

## Development

```sh
npm ci
npm run dev              # Vite dev server
npm run check            # lint + typecheck + unit tests + IP gate + data gate
npm run build            # tsc --noEmit && vite build
npm run test             # vitest run
npm run check:ip         # banned-franchise-term gate
npm run check:data       # validate every card/enemy/event/relic id and reference
npm run sim              # offline seeded balance simulation
npx playwright test      # e2e; install chromium first with npx playwright install chromium
```

Run heavy commands off the control host with `skrun -- '<command>'` (e.g. `skrun -- 'npm ci &&
npm run check'`). Module boundaries, the ≤400 LOC rule and "where new X belongs" are in
[ARCHITECTURE.md](ARCHITECTURE.md); design and balance targets are in [PLAN.md](PLAN.md).

### Verification

`node live-check.mjs` drives the deployed Pages URL with Playwright: it loads the title screen,
starts a seeded run, wins the first fight with real clicks and returns to the map, saving
screenshots under `test-results/`. CI runs `npm run check` and all Playwright tests on every PR.

## Art pipeline

All art is original. The three party puppets (`public/art/bastion.svg`, `ferrum.svg`, `nine.svg`)
are hand-authored vector SVGs written directly as path data in a text editor: no tracing, no
generated or AI-produced media, no third-party assets and no paid services. Each is a
transparent, right-facing drawing in `viewBox="-10 10 120 150"` with ink contours, two-value
shading and brass light edges, built from the named groups `head`, `arms`, `weapon`, `torso`
(plus `legs` on Bastion). The existing CSS rig animates those group ids, so the files carry no
scripts, animation, external references, filters or gradient/paint ids.

`src/ui/combat/puppet.ts` fetches `art/<defId>.svg` through `BASE_URL` (so `/void-relic/` on
Pages). If a file is missing or the host answers with a non-SVG page, it falls back to a generated
palette silhouette with the same group names. The fallback keeps the game playable but is not
final art: `e2e/party-art.spec.ts` asserts the three heroes load the shipped files (HTTP 200, no
`placeholder` class) and saves in-game screenshots to `test-results/party-art-*`.

Enemies, defenses and bosses still use the generated fallback until their own SVGs ship.

## Credits

Cast and world: **AI Data Slate** — Adept Ferrum Vox, Bastion and Os Capitis Nine, the Brood, the
ship defense systems and the Vault Warden. Game design and code: the Void Relic contributors.
Party puppet art (Bastion, Ferrum, Nine): hand-authored by the Void Relic contributors, MIT like
the rest of the repository. The look is inspired by gothic ink illustration; no third-party game
assets, names or text are used.

## License

MIT. See [LICENSE](LICENSE) (© 2026 AI Data Slate).
