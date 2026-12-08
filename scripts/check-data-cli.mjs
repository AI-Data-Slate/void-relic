// Placeholder for a later content card: this stub validates that the data gate is wired into `npm run check`.
import { checkData } from './check-data.mjs';

const problems = checkData();
if (problems.length > 0) {
  console.error('Data gate failed:\n' + problems.join('\n'));
  process.exit(1);
}
console.log('Data gate: clean (stub)');
