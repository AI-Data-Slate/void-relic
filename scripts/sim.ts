// Seeded headless balance sim. `npm run sim` prints the report; `npm run sim -- --write` also
// regenerates docs/balance.md. Use `--fights N` for a quick run (the committed report uses 200).
import { writeFileSync } from 'node:fs';
import { GAME_DATA } from '../src/data';
import { FIGHTS_PER_BAND, bandSpecs, renderMarkdown, runAll, runBand } from '../src/sim/report';

const args = process.argv.slice(2);
const write = args.includes('--write');
const fightsArg = args.indexOf('--fights');
const fights = fightsArg >= 0 ? Number(args[fightsArg + 1]) : FIGHTS_PER_BAND;

const results = runAll(GAME_DATA, fights);
// The same boss fights with only the 14 starter cards: the worst-case, under-built party.
const starterOnly = bandSpecs(GAME_DATA)
  .filter((s) => s.id === 'boss' || s.id === 'act2-boss')
  .map((s) =>
    runBand(GAME_DATA, { ...s, id: `${s.id}-starter`, target: undefined }, fights, {
      ...s.entry,
      deck: 'starter',
    }),
  );
const md = renderMarkdown(results, starterOnly);
console.log(md);
if (write) {
  writeFileSync('docs/balance.md', md);
  console.log('wrote docs/balance.md');
}
