/**
 * Generic "low-Movement units must embark" gate (ArchetypeRule.lowMoveMustEmbark — see
 * archetypes/base.ts for grounding). Used at catalog/add time to grey out units that can never
 * satisfy the requirement (Movement <12" and no transport option), per the rules-owner's
 * clarification: block selection, don't just show a note.
 */

import type { Unit } from '../types/data';
import type { ArchetypeRule } from './archetypes/base';

export function unitMovementInches(unit: Unit): number | null {
  const m = unit.models[0]?.stats.M;
  if (!m) return null;
  const n = parseInt(m.replaceAll('"', ''), 10);
  return Number.isNaN(n) ? null : n;
}

/** A unit can embark in a Dedicated Transport if its unit_type contains 'Infantry' (covers
 * 'Infantry' and 'Character Model, Infantry') but NOT 'Jump Pack' variants (jump packs prevent
 * embarking), and NOT the Monstrous types. Core Rules 1.264, Unit Types: Monstrous Creature and
 * Monstrous Infantry each state "Cannot enter transport vehicles." under Movement, so "Monstrous
 * Infantry" containing the word Infantry must not be read as permission - this comment used to
 * claim the opposite and list Monstrous Infantry as covered. Distinct from validators.ts's
 * strict-Infantry check (which requires exact "Infantry" for the AOP cap) — here we care about
 * physical embark capability. */
export function unitHasTransportOption(unit: Unit): boolean {
  return typeCanEmbark(unit.unit_type);
}

/** The same test on a bare unit-type string, so a selection's EFFECTIVE type (an option that sets or
 * adds a type) can be judged without a datasheet. */
export function typeCanEmbark(unitType: string): boolean {
  if (/jump[\s-]*pack/i.test(unitType)) return false;
  if (/monstrous|gargantuan/i.test(unitType)) return false;
  return unitType.toLowerCase().includes('infantry');
}

/** Returns a disabled-tooltip reason when `rule.lowMoveMustEmbark` blocks this unit from being
 * added at all (Movement <12" + no transport option), or null when the unit is selectable. */
export function lowMoveEmbarkBlockReason(unit: Unit, rule: ArchetypeRule | null): string | null {
  const gate = rule?.lowMoveMustEmbark;
  if (!gate) return null;
  if (gate.creatureOnly && unit.is_vehicle) return null;
  const m = unitMovementInches(unit);
  if (m === null || m >= 12) return null;
  if (unitHasTransportOption(unit)) return null;
  return `Movement ${m}" (<12") and no transport option — this archetype requires units with M<12" to start embarked.`;
}

/** Why an archetype with a Movement limit does not allow this unit (Artillery Company), or null. */
function tooFastBlockReason(unit: Unit, rule: ArchetypeRule | null): string | null {
  const max = rule?.maxMovement, m = unitMovementInches(unit);
  return max !== undefined && m !== null && m > max ? `Movement ${m}" - this archetype allows no unit with more than ${max}" Movement.` : null;
}

/** Why the archetype does not allow this unit because of how it moves, or null. The catalogue greys it out, the validator names it in the list. */
export const movementBlockReason = (unit: Unit, rule: ArchetypeRule | null): string | null =>
  lowMoveEmbarkBlockReason(unit, rule) ?? tooFastBlockReason(unit, rule) ?? mobilityEmbarkBlockReason(unit, rule);

const abilityTokens = (unit: Unit): string[] => (unit.abilities ?? []).flatMap(a => String(a).includes(':') ? [] : String(a).split(',')).map(t => t.trim().toLowerCase());
/** Anti-Grav on the datasheet's plain ability line, or a Flyer unit type. */
export function hasAntiGravOrIsFlyer(unit: Unit): boolean {
  return /flyer/i.test(unit.unit_type ?? '') || /anti-?grav/i.test(unit.unit_type ?? '') || abilityTokens(unit).some(t => /^anti-?grav/.test(t));
}

/** Why Angel's Wrath / Skyhunter Phalanx do not allow this unit (ArchetypeRule.everyUnitFliesOrEmbarks / onlyAntiGravVehicles), or null. */
export function mobilityEmbarkBlockReason(unit: Unit, rule: ArchetypeRule | null): string | null {
  if (!rule || (!rule.onlyAntiGravVehicles && !rule.everyUnitFliesOrEmbarks)) return null;
  if (hasAntiGravOrIsFlyer(unit)) return null;
  const isVehicle = !!unit.is_vehicle || /vehicle/i.test(unit.unit_type ?? '');
  if (rule.onlyAntiGravVehicles && isVehicle) return 'This archetype only allows vehicles with the Anti-Grav ability or the Flyer unit type.';
  if (rule.everyUnitFliesOrEmbarks && !unitHasTransportOption(unit)) return 'This archetype only allows units with Anti-Grav, Flyers, and units that can embark in a transport.';
  return null;
}
