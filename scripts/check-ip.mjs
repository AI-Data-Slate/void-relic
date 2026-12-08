// IP gate: scan game sources and docs for forbidden franchise terms.
// The banned-list definition (its file and the PLAN.md "IP rules" section where it is authored)
// is the only text excluded: it is the spec, not game content.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { BANNED_TERMS } from './banned-terms.mjs';

const ROOT = process.cwd();
const SCAN_DIRS = ['src', 'public', 'docs'];
const SCAN_ROOT_FILES = ['README.md', 'ARCHITECTURE.md', 'index.html'];
const SKIP_FILES = new Set(['banned-terms.mjs', 'PLAN.md']);
const SKIP_DIRS = new Set(['node_modules', 'dist', 'test-results', '.git', '.worktrees']);
const TEXT_EXT = /\.(md|ts|tsx|js|mjs|json|css|html|svg|txt|yml|yaml)$/i;

/** Strip the section of PLAN.md that defines the ban list, so the spec can name its own terms. */
export function stripDefinitionSection(text) {
  return (
    text
      .replace(/## IP rules \(enforced in CI\)[\s\S]*?(?=\n## )/g, '')
      // Party section's "Extra banned terms" definition line (and its continuation if wrapped).
      .replace(/^Extra banned terms \(`check:ip`\):[^\n]*(?:\n(?: {2}.+))?/gm, '')
  );
}

export function scanText(text) {
  const hits = [];
  const haystack = text.toLowerCase();
  for (const term of BANNED_TERMS) {
    const needle = term.toLowerCase();
    if (needle.length === 0) continue;
    let from = 0;
    for (;;) {
      const at = haystack.indexOf(needle, from);
      if (at === -1) break;
      hits.push({ term, index: at });
      from = at + needle.length;
    }
  }
  return hits.sort((a, b) => a.index - b.index);
}

export function collectFiles(root = ROOT) {
  const files = [];
  const walk = (dir) => {
    if (!existsSync(dir)) return;
    for (const entry of readdirSync(dir)) {
      if (SKIP_DIRS.has(entry)) continue;
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (TEXT_EXT.test(entry) && !SKIP_FILES.has(entry)) files.push(full);
    }
  };
  for (const dir of SCAN_DIRS) walk(join(root, dir));
  for (const name of SCAN_ROOT_FILES) {
    const full = join(root, name);
    if (existsSync(full)) files.push(full);
  }
  return files;
}

export function check(root = ROOT) {
  const violations = [];
  for (const file of collectFiles(root)) {
    const raw = readFileSync(file, 'utf8');
    const text = file.endsWith('PLAN.md') ? stripDefinitionSection(raw) : raw;
    for (const hit of scanText(text)) {
      const line = text.slice(0, hit.index).split('\n').length;
      violations.push(`${relative(root, file)}:${line} — banned term: ${hit.term}`);
    }
  }
  return violations;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const violations = check();
  if (violations.length > 0) {
    console.error('IP gate failed:\n' + violations.join('\n'));
    process.exit(1);
  }
  console.log('IP gate: clean');
}
