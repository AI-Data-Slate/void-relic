// Data gate: validates ids, references, costs, targets, rank rules, orphans and encounter tables.
// Run through vite-node so the TypeScript data modules load without a build step.
import { GAME_DATA } from '../src/data';
import { validateData } from '../src/data/validate';

const problems = validateData(GAME_DATA);
if (problems.length > 0) {
  console.error(`Data gate failed (${problems.length}):\n- ${problems.join('\n- ')}`);
  process.exit(1);
}
const c = GAME_DATA.content;
const base = Object.values(c.cards).filter((card) => !card.upgradeOf).length;
console.log(
  `Data gate: clean (${base} cards + ${Object.keys(GAME_DATA.upgrades).length} upgrades, ` +
    `${Object.keys(c.enemies).length} enemies, ${Object.keys(GAME_DATA.encounters).length} encounters, ` +
    `${GAME_DATA.events.length} Act I events, ${GAME_DATA.act2.events.length} Act II events, ` +
    `${GAME_DATA.relics.length} relics)`,
);
