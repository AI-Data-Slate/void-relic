import type { GameData } from './types';

const KINDS = ['meleePlating', 'broodFrenzy', 'onNthCardPlay', 'dreadThreshold'] as const;

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}

export function validateElites(data: GameData, problems: string[]): void {
  for (const [id, e] of Object.entries(data.content.enemies)) {
    const where = `enemy '${id}'`;
    if (!e.eliteRule) {
      if (e.tier === 'elite') problems.push(`${where}: elite needs an eliteRule`);
      continue;
    }
    const r = e.eliteRule;
    if (!r.id || !r.name || !r.summary) problems.push(`${where}: eliteRule needs id/name/summary`);
    if (!KINDS.includes(r.kind as (typeof KINDS)[number])) {
      problems.push(`${where}: eliteRule has bad kind '${String(r.kind)}'`);
      continue;
    }
    const need = (field: string, ok: (n: number) => boolean): void => {
      if (!isInt(r[field as keyof typeof r]) || !ok(r[field as keyof typeof r] as number))
        problems.push(`${where}: eliteRule.${field} is invalid for ${r.kind}`);
    };
    if (r.kind === 'meleePlating') {
      need('startTurnBlock', (n) => n > 0);
      need('damageDelta', (n) => n < 0);
      need('blockGain', (n) => n > 0);
    } else if (r.kind === 'broodFrenzy') {
      need('chipOnAllyDeath', (n) => n > 0);
      need('frenzyMinAllies', (n) => n >= 1);
      need('strengthGain', (n) => n > 0);
    } else if (r.kind === 'onNthCardPlay') {
      need('threshold', (n) => n >= 1);
      need('blockGain', (n) => n > 0);
    } else {
      need('startTurnBlock', (n) => n > 0);
      need('threshold', (n) => n >= 0);
      need('damageBonus', (n) => n > 0);
    }
  }
}
