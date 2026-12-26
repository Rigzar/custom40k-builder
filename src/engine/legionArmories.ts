import type { ArmyState, RosterEntry } from '../types/army';
import type { FactionData } from '../types/data';
import { getArchetypeRule } from './archetypes';
import { hhLegionKey } from './codex_horus_heresy/legions';
import { unitLegaciesOf } from './points';
import { traitOpensLegionArmory } from './traitText';

/**
 * The Legacy armouries open to a unit, by the key they have in the codex: those of its Legacies, the one a Trait opens ("Select one Legion keyword.
 * This army has access to wargear and weapons from this Legion's armory", Horus Heresy Blackshields) and the one its archetype opens to everybody (Ynnari). `state` and `codex` are the unit's own detachment.
 */
export function legionArmoryKeys(item: RosterEntry, state: Pick<ArmyState, 'archetype' | 'legacy' | 'legacy2' | 'legacy3' | 'traitPool' | 'traitSubChoices'>, codex: FactionData): string[] {
  const own = unitLegaciesOf({ unitLegacy: item.unitLegacy }, state).map(name => codex.legacies.find(l => l.name === name)?.armory_key);
  const byTrait = (state.traitPool ?? []).filter(n => traitOpensLegionArmory(codex.traits.find(t => t.name === n)?.desc)).map(n => {
    const legion = state.traitSubChoices?.[n];
    return legion && Object.keys(codex.armory_legions).find(k => hhLegionKey(k) === hhLegionKey(legion));
  });
  return [...new Set([...own, ...byTrait, getArchetypeRule(state.archetype)?.sharedSupplementArmory].filter((k): k is string => !!k && k in codex.armory_legions))];
}
