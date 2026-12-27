/**
 * What the options of a datasheet hand over. ONE reader for the weapon table, the live profile, the abilities list and the export: each of them
 * used to cut the option's name into weapons by itself and compare it its own way. The weapon table compared one of them letter by letter, so
 * "Las pistol and power sword" was not the squad's "Power sword" and the Lieutenant got one as soon as he had a row of his own (Birdy, 2026-12-28).
 *
 * A weapon is told apart by its `weaponKey` (capitals, count, plural and firing mode do not matter). No datasheet has two different weapons with
 * the same key; scripts/check_option_weapon_counts.ts keeps it that way.
 */
import type { Choice, OptionGroup, Unit } from '../types/data';
import { weaponBaseName, weaponKey, weaponMode, weaponsInChoice } from '../utils/weaponName';
import { additionalLoadout, loadoutClause, loadoutCopies, loadoutNames, weaponsInLoadout } from './loadoutText';

/**
 * The weapons ONE purchase of this choice hands over, with the copies of each: the ones it names, and the ones its data grants under another name (a
 * Servitor's "Heavy bolter" comes with a Shock charger) or its sentence adds ("A Foul Blightspawn is additionally equipped with: Plague sprayer"). Not a copy: ammunition for a weapon the model has ("Bastion-breacher shells" is a mode of its
 * Medusa siege cannon), and what the model it turns into starts with by a sentence of its own ("A Chronomancer is equipped with: Aeonstave").
 */
export function weaponsOfChoice(unit: Unit, weapons: { name: string }[], g: OptionGroup, choice: Choice): Map<string, number> {
  const out = weaponsInChoice(weapons, choice.name), own = loadoutClause(unit, choice.name);
  for (const name of [...(g.effect?.grants_weapons ?? []), ...(choice.effect?.grants_weapons ?? [])]) {
    const key = weaponKey(name);
    if (!out.has(key) && !weaponMode(name) && !loadoutNames(own, weaponBaseName(name))) out.set(key, 1);
  }
  const more = additionalLoadout(unit, choice.name);
  for (const w of weaponsInLoadout(weapons, more)) if (!out.has(weaponKey(w.name))) out.set(weaponKey(w.name), loadoutCopies(more, weaponBaseName(w.name)));
  return out;
}

