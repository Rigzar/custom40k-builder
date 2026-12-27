/**
 * The rows of a weapon table: how many models carry each one and what was added to it. The unit card, the battle view, both printed views and the
 * Tabletop Simulator export ask here, so none can show another number.
 */
import type { Weapon } from '../types/data';
import type { WeaponGroup } from '../engine/resolvedProfile';
import { mergeWeaponAbilities } from '../engine/abilityMerge';
import { traitsFor, weaponBaseName } from '../utils/weaponName';

type Counted = Partial<Pick<WeaponGroup, 'count' | 'countOverrides'>>;

/** The "3x" of a row; null = the group has no count of its own. */
export const carriersOf = (g: Counted, w: Weapon): number | null | undefined => w.carried?.count ?? g.countOverrides?.get(w.name) ?? g.count;

/** The abilities a row gets from Traits, wargear and purchases, on top of its own. */
export const gainsOf = (w: Weapon, traitMap: Map<string, string[]> | undefined): string[] => w.carried?.gains ?? traitsFor(traitMap, w.name);

/** The abilities column of a row, its own and the gained ones put together ("-" for none); `gained` holds the ones the bearer owes to something he has. */
export function abilitiesOf(w: Weapon, traitMap: Map<string, string[]> | undefined): { text: string; gained: Set<string> } {
  const { merged, improved, added } = mergeWeaponAbilities(w.abilities && w.abilities !== '-' ? w.abilities : '', gainsOf(w, traitMap));
  return { text: merged || '-', gained: new Set([...improved, ...added].map(a => a.toLowerCase().trim())) };
}

/** Are two rows profiles of the same weapon in the same hands ("Plasma gun - Standard" / "- Overcharged")? */
export const sameWeapon = (a: Pick<Weapon, 'name' | 'carried'>, b: Pick<Weapon, 'name' | 'carried'>): boolean =>
  weaponBaseName(a.name) === weaponBaseName(b.name) && a.carried?.set === b.carried?.set;
