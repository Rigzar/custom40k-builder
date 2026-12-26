/**
 * markMods.ts — the stat bonuses a Chaos Mark gives, in one place.
 *
 * GH#128: *"The extra Mark bonuses for Daemon Princes do not show up in the live profile (e.g. +1
 * Strength for Khorne)."* Two separate faults, in two separate copies of this table:
 *
 *  1. The codex says the bonus goes to "a character model OR MONSTROUS CREATURE", and the code
 *     tested `is_character` alone. The Chaos Daemons Daemon Prince is `is_monster: true,
 *     is_character: false`, and so are all four Greater Daemons — seven units in the faction were
 *     missing it.
 *  2. The printed card treated the character bonus as a REPLACEMENT for the general one, while the
 *     unit card added them. The sheet says "additionally", so they add: a Khorne character gets
 *     +1 Attack AND +1 Strength.
 *
 * SOURCE — Chaos Daemons 1.01, Index, verbatim:
 *   "Mark of Khorne*: The model gains +1 Attack. A character model or Monstrous Creature gains
 *    additionally +1 Strength. ..."
 *   "Mark of Nurgle*: ... +1 Toughness. A character model or Monstrous Creature gains additionally
 *    +1 Wound. ..."
 *   "Mark of Slaanesh*: ... +1 Initiative. A character model or Monstrous Creature additionally
 *    gains ... +2\" Movement. ..."
 *   "Mark of Tzeentch*: ... the \"Warded\" ability. A character model or Monstrous Creature becomes
 *    a psyker ..."  — no stat change, so Tzeentch has no entry here.
 */
import { countWarded } from '../engine/equipMods';
import { FACTION_INDEX_RULES } from '../data/factionIndexRules';
import type { Weapon } from '../types/data';

export interface MarkStatMod { stat: string; delta: number }

/** Everyone with the Mark gets this. */
const UNIVERSAL: Record<string, MarkStatMod | undefined> = {
  Khorne:   { stat: 'A', delta: 1 },
  Nurgle:   { stat: 'T', delta: 1 },
  Slaanesh: { stat: 'I', delta: 1 },
};

/** A character model OR Monstrous Creature gets this AS WELL. */
const GREATER: Record<string, MarkStatMod | undefined> = {
  Khorne:   { stat: 'S', delta: 1 },
  Nurgle:   { stat: 'W', delta: 1 },
  Slaanesh: { stat: 'M', delta: 2 },
};

/** Does this unit qualify for the second, bigger half of a Mark's bonus? */
export function takesGreaterMarkBonus(unit: { is_character?: boolean; is_monster?: boolean }): boolean {
  return !!unit.is_character || !!unit.is_monster;
}

/**
 * Every stat change this Mark gives this unit — the universal one, plus the character/Monstrous
 * Creature one when it applies. Vehicles get neither (their Mark benefits are not stat changes),
 * so callers skip them.
 */
export function markStatMods(
  mark: string | null | undefined,
  unit: { is_character?: boolean; is_monster?: boolean; is_vehicle?: boolean },
): MarkStatMod[] {
  if (!mark || unit.is_vehicle) return [];
  const out: MarkStatMod[] = [];
  const u = UNIVERSAL[mark];
  if (u) out.push(u);
  const g = takesGreaterMarkBonus(unit) ? GREATER[mark] : undefined;
  if (g) out.push(g);
  return out;
}

/** The sentences of a Mark in the Index: what every model gains, a character or Monstrous Creature besides, a psyker instead of that, and a vehicle. */
function markSentences(mark: string) {
  const text = FACTION_INDEX_RULES['Chaos Space Marines']?.find(r => r.name === `Mark of ${mark}`)?.text ?? '';
  const all = (text.match(/[^.]+\.(?=\s|$)/g) ?? []).map(s => s.trim()).filter(s => !/^Counts as a veteran ability/.test(s));
  const veh = all.findIndex(s => s.startsWith('Vehicles'));
  const creature = veh < 0 ? all : all.slice(0, veh);
  return { every: creature[0], greater: creature.find(s => s.startsWith('A character model')), psyker: creature.find(s => s.startsWith('If the model is already a psyker')), vehicle: veh < 0 ? '' : all.slice(veh).join(' ') };
}

/**
 * The line a unit's card prints for a Mark it was GIVEN (bought, or forced by the archetype): the sentences of the Index that are about this unit. One
 * text for every army that can give one: Chaos Space Marines and Chaos Daemons each had their own copy, and the Marks a Traitor Guard, Dark Mechanicum
 * or Chaos Knights unit buys had none, so its printed datasheet never said what the Mark does.
 */
export function markAbilityLine(
  mark: string, unit: { is_character?: boolean; is_monster?: boolean; is_vehicle?: boolean; abilities?: string[] | null },
  o: { hq: boolean; psyker: boolean },
): string | null {
  const says = markSentences(mark), tzeentch = mark === 'Tzeentch';
  if (!says.every) return null;
  // "A character model FROM THE HQ SLOT or a Monstrous Creature becomes a psyker ... If the model is already a psyker, instead ..."
  const greater = tzeentch ? (unit.is_character && o.hq) || unit.is_monster : takesGreaterMarkBonus(unit);
  const parts = unit.is_vehicle ? [tzeentch ? says.every : '', says.vehicle] : [says.every, greater ? (o.psyker && says.psyker) || says.greater : ''];
  // Warded is not said twice when the datasheet has it.
  const own = tzeentch && countWarded(unit.abilities ?? []) > 0 ? parts.slice(1) : parts;
  const line = own.filter(Boolean).join(' ');
  return line ? `Mark of ${mark}: ${line}` : null;
}

/**
 * "Vehicles get a Warpflamer weapon (Range: 9", Type: Assault 4, S: 4, AP: -1, Dmg: 1, Auto Hit, Sunder(1))": the row a vehicle with a bought Mark
 * of Tzeentch fires, read from the Index sentence. It was only ever a note next to the Mark, so no card, print or export had the weapon.
 */
export const MARK_VEHICLE_WEAPON: Weapon | null = (() => {
  const text = FACTION_INDEX_RULES['Chaos Space Marines']?.find(r => r.name === 'Mark of Tzeentch')?.text ?? '';
  const x = /Vehicles get an? (.+?) weapon \(Range: ([^,]+), Type: ([^,]+), S: ([^,]+), AP: ([^,]+), Dmg: ([^,]+), (.+?)\)\.(?:\s|$)/.exec(text);
  return x ? { name: x[1], range: x[2], type: x[3], s: x[4], ap: x[5], d: x[6], abilities: x[7] } : null;
})();

/** Does this Mark change any stat on this unit at all? Used to decide whether to show the note. */
export function hasMarkStatMods(
  mark: string | null | undefined,
  unit: { is_character?: boolean; is_monster?: boolean; is_vehicle?: boolean },
): boolean {
  return markStatMods(mark, unit).length > 0;
}

/**
 * Add `delta` to a printed stat value, in the three shapes stats are written in: a plain number
 * ("4"), an inches value ("6\"") and a roll target ("3+", floored at 2+ — the best the game
 * prints). Anything else, including "-", is returned untouched.
 *
 * Shared so the battle view applies a Mark exactly the way the unit card and the datacard do.
 */
export function applyStatDelta(value: string, delta: number): string {
  if (!value || value === '-' || value === '–') return value;
  if (/^\d+$/.test(value)) return String(parseInt(value, 10) + delta);
  const inch = value.match(/^(\d+)"$/);
  if (inch) return `${parseInt(inch[1], 10) + delta}"`;
  const save = value.match(/^(\d+)\+$/);
  if (save) return `${Math.max(2, parseInt(save[1], 10) + delta)}+`;
  return value;
}
