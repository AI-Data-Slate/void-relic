import { describe, expect, it } from 'vitest';
import { BANNED_TERMS } from '../scripts/banned-terms.mjs';
import { check, scanText, stripDefinitionSection } from '../scripts/check-ip.mjs';
import { STRINGS } from '../src/data/strings';
import { gritDefs } from '../src/ui/theme/defs';

// The fixture term is assembled at runtime so this test file itself stays clean.
const fixtureTerm = BANNED_TERMS[0];

describe('IP gate', () => {
  it('flags a fixture containing one banned term', () => {
    expect(scanText(`A perfectly innocent line with ${fixtureTerm} in it.`)).toHaveLength(1);
  });

  it('does not flag clean text', () => {
    expect(scanText('The party boards a derelict void ship.')).toHaveLength(0);
  });

  it('strips the banned-list definition section from the spec', () => {
    const spec =
      '## Intro\nclean\n\n## IP rules (enforced in CI)\n' + fixtureTerm + '\n\n## Next\nclean\n';
    const stripped = stripDefinitionSection(spec);
    expect(stripped).not.toContain(fixtureTerm);
    expect(stripped).toContain('## Next');
  });

  it('finds no violations in the committed tree', () => {
    expect(check()).toEqual([]);
  });
});

describe('theme + strings', () => {
  it('exposes one rename point for the title', () => {
    expect(STRINGS.title).toBe('Void Relic');
  });

  it('ships the full grit filter stack', () => {
    const defs = gritDefs();
    for (const id of ['grit-film', 'grit-ink', 'grit-vignette', 'grit-hit-flash']) {
      expect(defs).toContain(`id="${id}"`);
    }
    expect(defs.toLowerCase()).toContain('feturbulence');
  });
});
