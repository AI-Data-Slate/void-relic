import type { GameData } from '../data';
import { drawToHand, heroes, resolveOp } from '../engine/combat';
import type { CombatMods, CombatState } from '../engine/types';
import { relicMod } from './effects';
import type { Journey } from './types';

/** Relic effects at the start of a fight: engine modifiers, combat-start ops, extra opening draw. */
export function relicSetup(data: GameData, j: Journey): (st: CombatState) => void {
  return (st) => {
    const mods: CombatMods = {
      recoilReduction: relicMod(data, j, 'recoilReduction'),
      repairBonus: relicMod(data, j, 'repairBonus'),
    };
    st.mods = mods;
    const reactive = j.relics.flatMap((id) => {
      const r = data.relics.find((x) => x.id === id);
      return (r?.triggers ?? []).map((t) => ({ ...t, id, name: r?.name ?? id }));
    });
    if (reactive.length) st.relics = reactive;
    const lead = heroes(st).find((u) => !u.downed);
    if (lead) {
      for (const id of j.relics) {
        for (const op of data.relics.find((r) => r.id === id)?.combatStart ?? []) {
          resolveOp(st, op, lead, {}, 0);
        }
      }
    }
    const extra = relicMod(data, j, 'startDraw');
    if (extra) drawToHand(st, extra);
  };
}
