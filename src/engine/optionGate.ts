import type { RosterEntry } from '../types/army';
import type { Unit } from '../types/data';
import { getArchetypeRule } from './archetypes';

/**
 * Options a datasheet only has in some armies: with a Trait (IG "Close Combat Specialists"), an archetype or a Legacy (the Mechanicum's Servants of the
 * Warmaster), or never under one archetype ("Techmarines and Apothecaries cannot be promoted to a Forge Lord or a Primus Medicae"). Asked of a group
 * and of each choice, by the card (what is offered), the points (what is charged) and the live profile (what applies).
 * A Trait is only checked where the pool is known: the points of a unit are worked out without it.
 */
interface Gated { name?: string; variant_link?: string; requires_trait?: string; requires_archetype?: string; requires_legacy?: string }
export interface OptionGate { archetype: string | null | undefined; legacies: string[]; traitPool?: string[]; /** The unit's datasheet name, for what an archetype forbids by unit. */ unit: string }

const forbidden = (gate: OptionGate): string[] => {
  const ban = getArchetypeRule(gate.archetype ?? '')?.bannedChoices;
  return ban?.units.includes(gate.unit) ? ban.names : [];
};

export const optionOpen = (x: Gated | undefined, gate: OptionGate): boolean =>
  (!x?.requires_trait || !gate.traitPool || gate.traitPool.includes(x.requires_trait))
  && (!x?.requires_archetype || x.requires_archetype === gate.archetype)
  && (!x?.requires_legacy || gate.legacies.includes(x.requires_legacy))
  && !forbidden(gate).includes(x?.variant_link ?? x?.name ?? '');

const isGated = (g: Gated & { choices: Gated[] }): boolean =>
  !!(g.requires_trait || g.requires_archetype || g.requires_legacy) || g.choices.some(c => c.requires_archetype || c.requires_legacy);

/**
 * The entry without the picks its army does not open. They stay in the saved list (going back to the Trait or the archetype restores them) and
 * simply do not apply: dropped here, once, for the price and the live profile, so the weapons, the counts, the points and the card cannot disagree.
 */
export function withOpenOptions(item: RosterEntry, unit: Unit, gate: OptionGate): RosterEntry {
  if (!item.optionQty || (!unit.option_groups.some(isGated) && !forbidden(gate).length)) return item;
  const kept: RosterEntry['optionQty'] = {};
  for (const [gi, picks] of Object.entries(item.optionQty)) {
    const g = unit.option_groups[Number(gi)];
    if (optionOpen(g, gate)) kept[Number(gi)] = Object.fromEntries(Object.entries(picks).filter(([ci]) => optionOpen(g?.choices?.[Number(ci)], gate)));
  }
  return { ...item, optionQty: kept };
}
