/**
 * Generic "low-Movement units must embark" gate (ArchetypeRule.lowMoveMustEmbark — see
 * archetypes/base.ts for grounding). Used at catalog/add time to grey out units that can never
 * satisfy the requirement (Movement <12" and no transport option), per the rules-owner's
 * clarification: block selection, don't just show a note.
 */

import type { FactionData, Unit } from '../types/data';
import type { ArchetypeRule } from './archetypes/base';
import { say } from './say';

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
export function unitHasTransportOption(unit: Unit, codex?: FactionData): boolean {
  return typeCanEmbark(unit.unit_type) || (!!codex && Object.values(codex.units).some(t => canBoard(unit, unit.unit_type, t, codex)));
}

/** The same test on a bare unit-type string, so a selection's EFFECTIVE type (an option that sets or
 * adds a type) can be judged without a datasheet. */
export function typeCanEmbark(unitType: string): boolean {
  if (/jump[\s-]*pack/i.test(unitType)) return false;
  if (/monstrous|gargantuan/i.test(unitType)) return false;
  return unitType.toLowerCase().includes('infantry');
}

interface Seats { monstrousInfantry: boolean; monstrousCreature: boolean; named: string[] }

const singular = (name: string): string => name.toLowerCase().split(/\s+/).map(w => w.replace(/([^s])s$/, '$1')).join(' ');

/**
 * Who a transport carries BESIDES infantry, in its own words: "10 infantry models or 1 Dreadnought or 1 Ironclad Dreadnought" (Drop Pod), "12
 * Infantry models or 6 Monstrous Infantry models" (Wave Serpent), "15 infantry models, 1 Deff Dread, or 3 Killa Kans" (Kan). The datasheet is the
 * codex, so it goes before the Core Rules' "Cannot enter transport vehicles" of the monstrous types.
 */
export function seatsOf(transport: Unit): Seats | null {
  const line = (transport.abilities ?? []).map(String).find(a => /^transport:/i.test(a));
  const list = /transport capacity of ([^.]*)/i.exec(line ?? '')?.[1].split(/,?\s*\bexcluding\b/i)[0];
  if (!list) return null;
  const who = list.split(/\s*,\s*(?:or\s+)?|\s+or\s+|\s+and\s+/i).map(s => /^\d+\s+(.+)$/.exec(s.trim())?.[1] ?? '').filter(Boolean);
  return {
    monstrousInfantry: who.some(w => /^\(?monstrous\)? infantry\b/i.test(w)),
    monstrousCreature: who.some(w => /^monstrous creatures?\b/i.test(w)),
    named: who.filter(w => !/\bmodels?$|^monstrous\b/i.test(w)).map(singular),
  };
}

/** Does this transport take this unit? `unitType` is its effective type (an option may have changed it). */
export function canBoard(unit: Unit, unitType: string, transport: Unit, codex: FactionData): boolean {
  const seats = seatsOf(transport);
  if (!seats) return false;
  if (typeCanEmbark(unitType)) return true;
  if (/jump[\s-]*pack|flyer/i.test(unitType)) return false;
  if (seats.monstrousInfantry && /monstrous infantry/i.test(unitType)) return true;
  if (seats.monstrousCreature && /monstrous creature/i.test(unitType)) return true;
  const me = singular(unit.name);
  // The name is a datasheet ("Dreadnought", beside "Ironclad Dreadnought"); only where the codex has no such datasheet does it stand for a kind.
  return seats.named.some(n => Object.values(codex.units).some(u => singular(u.name) === n) ? me === n : me.endsWith(' ' + n));
}

/** Returns a disabled-tooltip reason when `rule.lowMoveMustEmbark` blocks this unit from being
 * added at all (Movement <12" + no transport option), or null when the unit is selectable. */
export function lowMoveEmbarkBlockReason(unit: Unit, rule: ArchetypeRule | null, codex?: FactionData): string | null {
  const gate = rule?.lowMoveMustEmbark;
  if (!gate) return null;
  if (gate.creatureOnly && unit.is_vehicle) return null;
  const m = unitMovementInches(unit);
  if (m === null || m >= 12) return null;
  if (unitHasTransportOption(unit, codex)) return null;
  return say('blockMustEmbark', { m });
}

/** Why an archetype with a Movement limit does not allow this unit (Artillery Company), or null. */
function tooFastBlockReason(unit: Unit, rule: ArchetypeRule | null): string | null {
  const max = rule?.maxMovement, m = unitMovementInches(unit);
  return max !== undefined && m !== null && m > max ? say('blockTooFast', { m, max }) : null;
}

/** Why the archetype does not allow this unit because of how it moves, or null. The catalogue greys it out, the validator names it in the list. */
export const movementBlockReason = (unit: Unit, rule: ArchetypeRule | null, codex?: FactionData): string | null =>
  lowMoveEmbarkBlockReason(unit, rule, codex) ?? tooFastBlockReason(unit, rule) ?? mobilityEmbarkBlockReason(unit, rule);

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
  if (rule.onlyAntiGravVehicles && isVehicle) return say('blockAntiGrav');
  if (rule.everyUnitFliesOrEmbarks && !unitHasTransportOption(unit)) return say('blockFlyOrEmbark');
  return null;
}
