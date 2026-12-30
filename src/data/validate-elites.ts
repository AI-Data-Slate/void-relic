import type { GameData } from './types';

const KINDS = ['meleePlating', 'broodFrenzy', 'onNthCardPlay', 'dreadThreshold'] as const;

function isInt(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n);
}
function nonBlank(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateElites(data: GameData, problems: string[]): void {
  for (const [id, e] of Object.entries(data.content.enemies)) {
    const where = `enemy '${id}'`;
    if (!e.eliteRule) {
      if (e.tier === 'elite') problems.push(`${where}: elite needs an eliteRule`);
      continue;
    }
    const r = e.eliteRule;
    if (!nonBlank(r.id) || !nonBlank(r.name) || !nonBlank(r.summary))
      problems.push(`${where}: eliteRule needs non-empty id/name/summary`);
    if (typeof r.kind !== 'string' || !(KINDS as readonly string[]).includes(r.kind)) {
      problems.push(`${where}: eliteRule has bad kind '${String(r.kind)}'`);
      continue;
    }
    const need = (field: string, ok: (n: number) => boolean): void => {
      if (
        !isInt((r as unknown as Record<string, unknown>)[field]) ||
        !ok((r as unknown as Record<string, number>)[field])
      )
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
      need('dreadAt', (n) => n >= 0);
      need('damageBonus', (n) => n > 0);
      if (isInt(r.dreadAt) && isInt(r.threshold) && r.dreadAt !== r.threshold)
        problems.push(`${where}: eliteRule.dreadAt must equal threshold`);
    }
  }
}
