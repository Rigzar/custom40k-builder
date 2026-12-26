/**
 * Copies of an Armory item in a squad where every model may buy. Each copy is ONE model's: it costs that model's points and improves that model.
 * How many copies fit, and which models a purchase reaches, are answered here for the Armory window, the profile, the army check and the store.
 *
 * Four Chosen with one Daemonic essence paid 10 points and the card gave all four the extra Wound, because the bonuses of what the unit had bought
 * were added to its one profile row whatever the number of copies (a player's Alpha Legion list, 2026-12-26: "Chosen (x4, 432 points)" by hand).
 */
import type { ArmorySelection, RosterEntry } from '../types/army';
import type { ArmoryItem, FactionData, Unit } from '../types/data';
import { unitHasArmoryAccess } from '../data/armoryAccess';
import { armoryAccessorCount, armoryTypeHolders, championArmoryBuyers } from '../lib/battleProfile';
import { isSupportSystemGroup } from '../lib/supportSystems';
import { allowsMultipleCopies, isBiomorph, isMultipleAllowed, isPerWeaponPurchase, isUniqueItem, multiplesPerModel, weaponCopiesPerModel } from './equipMods';
import { isOrkKustomJob } from '../data/armoryColumns';
import { itemFamily } from './itemFamilies';
import { findArmoryItem } from './loadout';

/** How many models of the entry may buy from the Armory. */
export function armoryBuyers(unit: Unit, item: Pick<RosterEntry, 'size' | 'modelSizes'>): number {
  if (unit.is_vehicle) return item.size;
  if (!unitHasArmoryAccess(unit) && unit.armory_model_types?.length) return armoryTypeHolders(unit, item.modelSizes);
  if (unitHasArmoryAccess(unit) || (unit.option_groups ?? []).some(g => isSupportSystemGroup(g))) return armoryAccessorCount(unit, item.size);
  return championArmoryBuyers(unit, item.modelSizes);
}

/** How many copies of an item the whole army may hold: one of a "Unique" one. */
export function armyLimit(arm: ArmoryItem, traits: readonly string[] = []): number {
  // The foot of the Orks' table: "Every Kustom job is unique". "Waaagh! Coast Kustoms": "Each Kustom job can be taken one additional time".
  if (isOrkKustomJob(arm.name)) return traits.includes('Waaagh! Coast Kustoms') ? 2 : 1;
  return arm.army_limit ?? (isUniqueItem(arm) ? 1 : Infinity);
}

/** How many copies of an item the unit may hold: one per model that buys, unless the item says otherwise ("can be taken multiple times", "for each weapon"). */
export function copyLimit(arm: ArmoryItem, unit: Unit, item: Pick<RosterEntry, 'size' | 'modelSizes'>, traits: readonly string[] = []): number {
  if (isMultipleAllowed(arm.desc)) return Infinity;
  // A Biomorph and a veteran ability are one purchase for the whole unit: its size is in the price, never in the number of copies (GH#342).
  if (isBiomorph(arm.desc) || arm.category === 'veteran') return 1;
  if (isOrkKustomJob(arm.name)) return armyLimit(arm, traits);
  return Math.min(armyLimit(arm, traits), armoryBuyers(unit, item) * multiplesPerModel(arm.desc));
}

const itemKey = (a: ArmorySelection) => `${a.section}::${a.itemName}`;

/** A purchase with what was chosen for it: the weapon it is aimed at and the enhancement picked. */
export const selectionKey = (a: ArmorySelection) => [itemKey(a), a.targetWeapon ?? '', a.chosenPower ?? ''].join('::');

/** "Daemon weapon": one ability of its section for the weapon of the model that has it; "Greater Daemon weapon": two. */
const DAEMON_ABILITIES: Record<string, number> = { 'Daemon weapon': 1, 'Greater Daemon weapon': 2 };
export const daemonAbilityLimit = (armory: ArmorySelection[]): number => armory.reduce((n, a) => n + (a.section === 'equipment' ? DAEMON_ABILITIES[a.itemName] ?? 0 : 0), 0);

/** What the unit has bought beyond its limit: `n` copies of something that only `max` fit. */
export function surplusCopies(item: RosterEntry, unit: Unit, data: FactionData, traits: readonly string[] = []): { name: string; n: number; max: number; ids: string[] }[] {
  const groups = new Map<string, ArmorySelection[]>();
  const eachWeapon = (a: ArmorySelection) => { const desc = findArmoryItem(data, a, !!unit.is_vehicle)?.desc; return !!a.targetWeapon && isPerWeaponPurchase(desc) && !allowsMultipleCopies(desc); };
  for (const a of item.armory) { const key = eachWeapon(a) ? selectionKey(a) : itemKey(a); groups.set(key, [...(groups.get(key) ?? []), a]); }
  return [...groups.values()].flatMap(sels => {
    const arm = findArmoryItem(data, sels[0], !!unit.is_vehicle);
    // Bought for each weapon: as many as there are of that weapon, at most.
    const max = !arm ? Infinity : eachWeapon(sels[0]) ? Math.max(1, armoryBuyers(unit, item) * weaponCopiesPerModel(unit.equipped_with, sels[0].targetWeapon!)) : Math.max(1, copyLimit(arm, unit, item, traits));
    return sels.length > max ? [{ name: sels[0].itemName, n: sels.length, max, ids: sels.slice(max).map(a => a.id) }] : [];
  });
}

/** "The unit gains +1 Attack", "the model and its attached unit gain ...", "all models in the unit gain ...": one copy is enough for everybody. */
const GIVES_THE_UNIT = /(?:^|[.\n]\s*|-\s+|additionally,\s*)(?:the|this) unit\b[^.]*\bgains?\b|\b(?:attached|accompanied) unit\s+(?:gains?|receives?)\b|\ball models in the un[io]t\s+gains?\b/i;

/** Does its own text give it to the whole unit, whoever carries it? */
export const givesTheUnit = (desc: string | null | undefined): boolean => GIVES_THE_UNIT.test(desc ?? '');

/** Does one purchase improve every model that buys? It does when it is paid for all of them, or when its own text says so. */
export function reachesEveryBuyer(sel: ArmorySelection, arm: ArmoryItem | null | undefined, unit: Unit): boolean {
  if (sel.scaling === 'perWound' || (sel.scaling === 'perModel' && !unit.is_vehicle)) return true;
  return arm?.category === 'veteran' || isBiomorph(arm?.desc) || givesTheUnit(arm?.desc);
}

export interface Kit { count: number; items: ArmorySelection[] }

/**
 * The buyers grouped by what they carry, best equipped first: with two Bionics and one Power sword in a squad of five, one model has both, one
 * has Bionics, three have neither. The copies always go to the first models, so equal copies stay together.
 */
export function kitsOf(item: RosterEntry, unit: Unit, data: FactionData, buyers: number): Kit[] {
  const before = new Map<string, number>(), perDaemonWeapon = item.armory.some(a => a.itemName === 'Greater Daemon weapon') ? 2 : 1;
  const owned = item.armory.map(sel => {
    const arm = findArmoryItem(data, sel, !!unit.is_vehicle);
    // One armour and one item of a family per model: the second one is on another model. What is bought for each weapon goes with its weapon.
    const place = arm?.armourKeyword ? 'armour' : itemFamily(arm?.desc) ?? (sel.section === 'daemon_weapons' ? 'daemon ability' : isPerWeaponPurchase(arm?.desc) ? `${itemKey(sel)}::${sel.targetWeapon ?? ''}` : itemKey(sel)), nth = before.get(place) ?? 0;
    before.set(place, nth + 1);
    // The model this copy belongs to, counted from 1; 0 = everybody's.
    if (reachesEveryBuyer(sel, arm, unit)) return { sel, model: 0 };
    return { sel, model: Math.floor(nth / (sel.section === 'daemon_weapons' ? perDaemonWeapon : multiplesPerModel(arm?.desc))) + 1 };
  });
  const out: Kit[] = [];
  const last = Math.min(buyers, Math.max(0, ...owned.map(o => o.model)));
  // Model n holds the n-th copy of everything there are at least n copies of.
  const kitOf = (n: number) => owned.filter(o => o.model === 0 || o.model === n).map(o => o.sel);
  const names = (items: ArmorySelection[]) => items.map(selectionKey).sort().join('|');
  for (let n = 1; n <= last; n++) {
    const items = kitOf(n), previous = out[out.length - 1];
    if (previous && names(previous.items) === names(items)) previous.count++; else out.push({ count: 1, items });
  }
  if (buyers > last) out.push({ count: buyers - last, items: kitOf(0) });
  return out;
}
