/**
 * The most a counter option may hold. The unit card (its "+" button and the n/max badge), the store (what a smaller squad keeps) and the army
 * check read it here; each one had its own copy of the sum.
 */
import type { Unit, OptionGroup, FactionData } from '../types/data';
import { isAlliedEntry, type RosterEntry } from '../types/army';
import type { getArchetypeRule } from './archetypes';
import { groupConstraint, perOwnedWeaponCap, swarmControllersBonus } from './points';
import { hqSelections } from './slotUsage';
import { enforcerWeaponBonus, isSupportSystemGroup, supportSystemCap } from '../lib/supportSystems';
import { datasheetCopiesLeft } from './armoryCopies';
import { appliesTo, headerCopies, modelsForGroup, perNPool } from './swapPool';

/** The tick box of the same printed list (`one_of`) that is already bought, if any: it closes the others. */
export function takenFromSameList(unit: Unit, item: RosterEntry, gi: number): OptionGroup | undefined {
  const list = unit.option_groups[gi]?.one_of;
  return list ? unit.option_groups.find((g, i) => i !== gi && g.one_of === list && !!item.optionQty?.[i]?.['__inline']) : undefined;
}

/** "For every 5 models, two may ...": the allowance, never more than the models that can take it. */
export function perNCap(unit: Unit, item: RosterEntry, g: OptionGroup): number {
  const raw = (g.constraint.count_per_n ?? 1) * Math.floor(perNPool(unit, item, g) / (g.constraint.per_n ?? 1)) + enforcerWeaponBonus(unit, item, g);
  return appliesTo(g) && item.modelSizes ? Math.min(raw, modelsForGroup(unit, item, g)) : raw;
}

/** "Every model may ...": one per model that can take it, or one per weapon carried ("For every Helbrute fist ...", "swap each Scatter laser"). */
export function everyCap(unit: Unit, item: RosterEntry, g: OptionGroup): number {
  return perOwnedWeaponCap(unit, item, g) ?? modelsForGroup(unit, item, g) * headerCopies(unit, g);
}

/**
 * A SWAP CAPPED BY WHAT WAS BOUGHT. A Dreadnought's loadout line is "-": every arm comes from its "must pick two weapons" list, so "may swap
 * each Storm bolter" is capped by how many Storm bolters were PICKED (author, 2026-09-22). Null when the loadout line names the weapon.
 */
function boughtCopies(unit: Unit, item: RosterEntry, g: OptionGroup): number | null {
  const loadout = (unit.equipped_with ?? '').toLowerCase();
  if (!g.replaces?.length || g.replaces.some(w => loadout.includes(w.toLowerCase()))) return null;
  return Math.max(...g.replaces.map(w => unit.option_groups.reduce((sum, og, ogi) => og === g ? sum : sum
    + Object.entries(item.optionQty?.[ogi] ?? {}).reduce((s, [ci, qty]) =>
      ci !== '__inline' && og.choices?.[Number(ci)]?.name.toLowerCase().includes(w.toLowerCase()) ? s + (Number(qty) || 0) : s, 0), 0)));
}

/**
 * What the REST OF THE ARMY adds to a fixed maximum: the third drone of T'au Swarm Controllers, and "Select up to one weapon per HQ selection"
 * (the Inquisition's bombardments), which goes up with every HQ of the detachment. The unit card and the army check ask here.
 */
export function armyExtra(
  item: RosterEntry, g: OptionGroup, drones: ReadonlyArray<{ name: string }> | undefined, traitPool: readonly string[],
  army: { army: RosterEntry[]; data: FactionData; rule: ReturnType<typeof getArchetypeRule>; alliedFaction?: string },
): number {
  const perHq = /\bper HQ selection\b/i.test(g.header ?? '')
    ? Math.max(0, hqSelections(army.army, army.data, army.rule, isAlliedEntry(item, army.alliedFaction), army.alliedFaction) - 1) * (g.constraint.max ?? 1) : 0;
  return perHq + swarmControllersBonus(g, drones, traitPool);
}

/** The cap of any counter group, or null for a plain pick-one. `extra` is what an army rule adds to a fixed maximum (see armyExtra). */
export function optionGroupCap(
  unit: Unit, item: RosterEntry, g: OptionGroup, data: FactionData | null, traitPool: string[], extra = 0,
): number | null {
  if (data && isSupportSystemGroup(g)) return supportSystemCap(unit, item, data, traitPool);
  const c = groupConstraint(g, item, unit), left = datasheetCopiesLeft(unit, item, g);
  if (left !== null) return left;
  if (c.type === 'per_n') return perNCap(unit, item, g);
  if (c.type === 'every') return everyCap(unit, item, g);
  if (c.type !== 'fixed_max') return null;
  const max = (c.max ?? item.size) + extra + enforcerWeaponBonus(unit, item, g);
  const models = appliesTo(g) && item.modelSizes ? modelsForGroup(unit, item, g) : Infinity;
  return Math.min(max, models, boughtCopies(unit, item, g) ?? Infinity);
}
