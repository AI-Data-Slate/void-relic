import {
  DREAD_MAX,
  OVERHEAT_DAMAGE,
  OVERHEAT_LIMIT,
  eliteAttackBonus,
  eliteRuleOf,
  evalValue,
  meleeTargets,
  type CardDef,
  type CombatState,
  type Intent,
  type IntentMode,
  type Op,
  type Unit,
} from '../../engine';

/**
 * Read-only HUD text derived from engine state and content. Nothing here mutates state,
 * rolls the RNG or simulates a turn: a random victim is described as a rule, never named.
 */

const MODE_SHORT: Record<IntentMode, string> = {
  front: 'Front hero',
  random: 'Random hero',
  lowestHp: 'Lowest-HP hero',
  rank: 'Hero in rank',
  all: 'All heroes',
  self: 'Itself',
  ally: 'Random ally',
};

/** Short, always-visible target rule ("who might this hit"). */
export function ruleShort(intent: Intent): string {
  if (intent.mode === 'rank') {
    const ranks = [...(intent.ranks ?? [])].sort().join(' or ');
    return `${MODE_SHORT.rank} ${ranks || '?'}`;
  }
  return MODE_SHORT[intent.mode];
}

/** Full sentence for the detail panel. The victim of a random pick is never named. */
export function ruleLong(intent: Intent): string {
  switch (intent.mode) {
    case 'front':
      return 'Targets the hero in rank 1 (the first standing hero if rank 1 is down or immune).';
    case 'random':
      return 'Targets one standing hero at random when it acts. The victim is not decided yet.';
    case 'lowestHp':
      return 'Targets the standing hero with the lowest HP at the moment it acts.';
    case 'rank': {
      const ranks = (intent.ranks ?? []).join(' or ');
      return `Targets one standing hero at random among rank ${ranks || '?'} when it acts (the first standing hero if none are there). The victim is not decided yet.`;
    }
    case 'all':
      return 'Hits every standing hero.';
    case 'self':
      return 'Affects only itself.';
    case 'ally':
      return 'Affects one other enemy at random (itself if it is alone).';
  }
}

/** True when every standing hero hovers: melee has no ground target left. */
const hoveredOnly = (heroes: Unit[]): boolean => heroes.length > 0 && heroes.every((u) => u.hovers);

/** Constraints that change who or what can be hit, read from the current board. */
export function constraints(st: CombatState, intent: Intent): string[] {
  const out: string[] = [];
  if (intent.mode === 'self' || intent.mode === 'ally') return out;
  const heroes = st.units.filter((u) => u.side === 'hero' && !u.downed);
  const hovering = heroes.filter((u) => u.hovers);
  if (intent.melee && hovering.length) {
    const names = hovering.map((u) => u.name).join(', ');
    out.push(
      hoveredOnly(heroes)
        ? `Melee: ${names} hovers, but with nobody on the ground this attack can reach ${names}.`
        : `Melee: ${names} hovers and cannot be hit while a grounded hero stands.`,
    );
  }
  if (intent.mode !== 'all') {
    const pool = intent.melee ? meleeTargets(heroes) : heroes;
    const taunter = pool.find((u) => (u.statuses.taunt ?? 0) > 0);
    if (taunter) out.push(`Taunt: ${taunter.name} draws this attack.`);
  }
  const guard = heroes.find((u) => (u.statuses.guard ?? 0) > 0);
  if (guard) out.push(`Guard: ${guard.name} can take one hit meant for an ally.`);
  if (intent.crit) out.push('Critical: each hit that lands also raises Dread.');
  return out;
}

const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** One line per op of the intent. Damage is per hit, before Block and Vulnerable. */
export function eliteRuleLine(st: CombatState, unit: Unit): string | null {
  const rule = eliteRuleOf(st, unit);
  if (!rule) return null;
  if (rule.kind === 'dreadThreshold') {
    const active = st.dread >= (rule.threshold ?? 0);
    const granted = !!st.eliteState?.granted?.[unit.id];
    if (granted && !active)
      return `${rule.name}: Active (Block granted at turn start; Dread now < ${rule.threshold ?? 0}) — ${rule.summary}`;
    return `${rule.name}: ${active ? 'Active' : 'Inactive'} (${active ? `+${rule.damageBonus ?? 0} dmg` : `Dread < ${rule.threshold ?? 0}`}) — ${rule.summary}`;
  }
  const fired = !!st.eliteState?.unitFires[unit.id];
  let state: string;
  if (rule.kind === 'meleePlating') {
    state = fired
      ? 'Spent (reaction used)'
      : unit.block > 0
        ? 'Active (shielded)'
        : 'Inactive (no Block)';
  } else if (rule.kind === 'onNthCardPlay') {
    const played = st.eliteState?.cardsPlayed ?? 0;
    const threshold = rule.threshold ?? 4;
    state = fired || played >= threshold ? 'Spent' : `${played}/${threshold} cards`;
  } else {
    const allies = st.units.filter((x) => x.side === 'enemy' && !x.dead && x.id !== unit.id).length;
    const active = allies >= (rule.frenzyMinAllies ?? 2);
    state = `${active ? 'Active' : 'Inactive'} (${allies} ${allies === 1 ? 'ally' : 'allies'})`;
  }
  return `${rule.name}: ${state} — ${rule.summary}`;
}

export function opLines(st: CombatState, unit: Unit, intent: Intent): string[] {
  const lines: string[] = [];
  const strength = (unit.statuses.strength ?? 0) + eliteAttackBonus(st, unit);
  const weak = (unit.statuses.weak ?? 0) > 0;
  for (const op of intent.ops) {
    switch (op.op) {
      case 'damage': {
        const base = evalValue(unit, 0, op.amount) + strength;
        const value = Math.max(0, Math.floor(weak ? base * 0.75 : base));
        const hits = op.hits && op.hits > 1 ? ` \u00D7 ${op.hits} hits` : '';
        const note = weak
          ? ' (reduced by Weak)'
          : strength
            ? ` (includes ${strength} Strength)`
            : '';
        lines.push(`Damage ${value}${hits} per target${note}, before Block and Vulnerable.`);
        break;
      }
      case 'block':
        lines.push(`Gains ${evalValue(unit, 0, op.amount)} Block.`);
        break;
      case 'applyStatus':
        lines.push(
          `Applies ${cap(op.status)} ${evalValue(unit, 0, op.stacks)} to ${op.target === 'self' ? 'itself' : 'each target it hits'}.`,
        );
        break;
      case 'spawn': {
        const name = st.content.enemies[op.enemy]?.name ?? op.enemy;
        lines.push(`Summons ${name} in rank ${op.rank ?? 1}${op.ambush ? ' (ambush)' : ''}.`);
        break;
      }
      case 'dread':
        lines.push(`Raises Dread by ${op.amount}.`);
        break;
      default:
        break;
    }
  }
  return lines;
}

export interface IntentDetail {
  title: string;
  skip: boolean;
  rule: string;
  lines: string[];
}

/** Everything the detail panel says about one enemy's telegraphed action. */
export function intentDetail(st: CombatState, unit: Unit): IntentDetail | null {
  const intent = unit.intent;
  if (!intent || unit.dead) return null;
  const title = `R${unit.rank} ${unit.name}: ${intent.name}`;
  if ((unit.statuses.stun ?? 0) > 0 || (unit.statuses.overheat ?? 0) > 0) {
    return {
      title,
      skip: true,
      rule: 'Skips its action',
      lines: [
        'Stunned: it does nothing on the next enemy phase.',
        ...(eliteRuleLine(st, unit) ? [eliteRuleLine(st, unit) as string] : []),
      ],
    };
  }
  const summonOnly = intent.ops.every((o) => o.op === 'spawn');
  return {
    title,
    skip: false,
    rule: summonOnly ? 'Summons' : ruleShort(intent),
    lines: [
      ...opLines(st, unit, intent),
      ...(eliteRuleLine(st, unit) ? [eliteRuleLine(st, unit) as string] : []),
      ruleLong(intent),
      ...constraints(st, intent),
    ],
  };
}

// ---- Dread -------------------------------------------------------------------------

export function dreadState(dread: number): string {
  if (dread <= 0) return 'Calm';
  if (dread < 50) return 'Uneasy';
  if (dread < 80) return 'Rising';
  return 'Critical';
}

/** Dread in words: the number, the state, and what happens at 100. Never colour alone. */
export function dreadNote(dread: number): string {
  const left = DREAD_MAX - dread;
  const base = `${dreadState(dread)}. Every hit on a hero adds 2; it fades 5 per turn.`;
  return `${base} ${left > 0 ? `${left} more` : 'Full'}: a hero gains an Affliction (Dread then drops 20).`;
}

// ---- cards: Recoil, Heat, modified cost -------------------------------------------------

export interface CardNotes {
  /** Why the printed cost differs from the paid cost, if it does. */
  costNote: string;
  /** Resource consequences of playing the card (Recoil, Heat, overheat). Empty for plain cards. */
  lines: string[];
}

const has = (def: CardDef, kind: Op['op']): boolean => def.ops.some((o) => o.op === kind);

export function cardNotes(
  st: CombatState,
  def: CardDef,
  owner: Unit | undefined,
  cost: number | 'X',
): CardNotes {
  let costNote = '';
  if (owner?.affliction && typeof def.cost === 'number' && typeof cost === 'number') {
    if (cost !== def.cost) {
      const aff = st.content.afflictions.find((a) => a.id === owner.affliction);
      const name = aff?.name ?? owner.affliction;
      costNote = `Cost ${cost}: base ${def.cost}, ${cost > def.cost ? '+' : ''}${cost - def.cost} from ${name}.`;
    }
  }
  const lines: string[] = [];
  if (!owner || (!has(def, 'recoil') && !has(def, 'heat'))) return { costNote, lines };

  const unit = isMachineLabel(owner);
  let hp = owner.hp;
  let heat = owner.heat;
  let overheats = false;
  const cut = st.mods?.recoilReduction ?? 0;
  const x = def.cost === 'X' ? st.energy : 0;
  for (const op of def.ops) {
    if (op.op === 'recoil') {
      const raw = evalValue(owner, x, op.amount);
      const amount = raw > 0 && cut ? Math.min(raw, Math.max(1, raw - cut)) : raw;
      const how =
        typeof op.amount === 'object' && op.amount.perX
          ? ` (${op.amount.perX} per energy spent)`
          : '';
      lines.push(
        `Recoil ${amount}${how}: ${owner.name} loses ${amount} ${unit}. Block does not stop it${cut ? `; relics already reduce it by ${cut} (never below 1)` : ''}.`,
      );
      hp -= amount;
    } else if (op.op === 'heat' && op.target === 'self') {
      const gain = evalValue(owner, x, op.amount);
      const next = Math.min(OVERHEAT_LIMIT, heat + gain);
      lines.push(
        `Heat ${heat}/${OVERHEAT_LIMIT} \u2192 ${next >= OVERHEAT_LIMIT ? `${OVERHEAT_LIMIT}/${OVERHEAT_LIMIT}` : `${next}/${OVERHEAT_LIMIT}`}.`,
      );
      if (next >= OVERHEAT_LIMIT) {
        overheats = true;
        hp -= OVERHEAT_DAMAGE;
        lines.push(
          `OVERHEAT: Heat resets to 0, ${owner.name} takes ${OVERHEAT_DAMAGE} damage that ignores Block, and skips the next turn.`,
        );
        heat = 0;
      } else heat = next;
    }
  }
  if (!overheats && heat > 0) {
    lines.push(
      `At ${OVERHEAT_LIMIT} Heat: overheat (reset to 0, ${OVERHEAT_DAMAGE} damage, skip next turn).`,
    );
  }
  if (hp <= 0) lines.push(`Warning: this would leave ${owner.name} at 0 ${unit}, downed.`);
  return { costNote, lines };
}

function isMachineLabel(u: Unit): string {
  return u.kind === 'machine' ? 'INT' : 'HP';
}
