/**
 * What an Armory item costs for a model, and which weapons it can be bought for.
 * Split out of ArmoryModal.tsx without changing a line of logic.
 */
import type { ArmoryItem } from '../types/data';
import { weaponBaseName } from '../utils/weaponName';
import { parsePrice } from '../engine/itemPrice';
import { givesMasterCrafted, namedWeaponsBlockedBy, weaponIsKind, weaponTargetKind } from '../engine/equipMods';


/** Horus Heresy "Crusade weapon" (ᵀ, +10 pts): the item's own desc names 5 mutually-exclusive
 *  enhancements ("One melee weapon of the model gains one of the following: Chain / Charnabal /
 *  Nocturne masterwork / Phoenix / Solarite...") but was previously just a flat +10 pt buy with no
 *  way to say WHICH one — the model gained nothing (user report 2026-08-24: "no da opcion de
 *  elegir el bono que quieres"). Reuses the same chosenPower picker mechanism as Eldar's "Paragon
 *  of war" below — a fixed named pool is the same shape either way. The desc's own "Every
 *  enhancement in the army must be the same" is not cross-checked (no other army-wide "all X must
 *  match" purchase constraint is enforced anywhere else in this engine either); left as a manual
 *  table-rule for the player, same treatment as every other such army-wide consistency clause. */
export const CRUSADE_WEAPON_ENHANCEMENTS = ['Chain', 'Charnabal', 'Nocturne masterwork', 'Phoenix', 'Solarite'];

export { parsePrice };

/** An armory item whose point cost equals the weapon it enhances (the .ods prices it "Special").
 *  Holy weapon (Sororitas), Relic blade (SM), Cursed blade (CSM), Crescendo (Harlequins). The app
 *  can't compute a weapon-dependent cost, so it treats these as selectable at 0 pts and shows the
 *  price as "Special"; the item's own description states the true cost. */
export function isWeaponCostSpecial(desc?: string): boolean {
  // Items whose price is not a number on the sheet because it is decided by something else you
  // pick. Two shapes:
  //  · "...cost ... is the same as for the weapon that it enhances" (Holy weapon / Relic blade /
  //    Cursed blade) and "...cost is the same as the weapon that gets this equipment"
  //    (Harlequins Crescendo) — priced off a weapon.
  //  · Red Corsairs "Reaver Lord": "Select a single item from any Space Marine or Chaos Space
  //    Marine Armory for the stated cost" — priced off the item you choose (CSM 1.03).
  // Without the second case the item has no price, so it renders greyed out and unbuyable, which
  // is worse than showing "Special" and letting the player add the chosen item's cost by hand.
  return !!desc && (
    /cost\b[^.]*\bis the same as\b[^.]*\bweapon\b/i.test(desc) ||
    /\bfor the stated cost\b/i.test(desc) ||
    // Blood Ravens "I.O.U": "Select one weapon or equipment item from the (Legacy) Armory of any
    // other army" — same shape as the Reaver Lord, priced off the item it fetches.
    /\bselect one weapon or equipment item from the \(legacy\) armory of any other army\b/i.test(desc)
  );
}

/** What a veteran ability costs this buyer per Wound or Hull point (or in all, for a `flat_price` one); null = not sold to it. Read by the row and by the purchase. */
export function veteranPrice(arm: ArmoryItem, buyer: { isVehicle: boolean; isMonster: boolean; isChar: boolean }): number | null {
  if (arm.flat_price) return parsePrice(arm.p_unit);
  // Imperial Navy and Inquisition head this table "POINTS / POINTS CHARACTER"; every other codex "POINTS / POINTS MONSTROUS CREATURES & VEHICLES".
  if (arm.columns === 'unit/character') return parsePrice(buyer.isChar ? arm.p_char : arm.p_unit);
  return parsePrice(buyer.isVehicle || buyer.isMonster ? arm.p_veh : arm.p_unit);
}

/** A weapon the buyer carries, by the name its modes share, with a row for each mode. */
export interface ArmoryTarget { name: string; rows: { name: string; type?: string; range?: string; abilities?: string }[] }

// Core Rules, Master-crafted: "Can't be used on 'Grenade' type weapons or weapons with the 'Ammo(x)' ability" (TeCrisis, Discord).
const cannotBeMasterCrafted = (w: ArmoryTarget) => w.rows.some(r => /grenade/i.test(r.type ?? '') || /\bAmmo\(/i.test(r.abilities ?? ''));

/** The weapons a weapon-target item may be pointed at: "One melee weapon..." only the melee ones, "One Bolt weapon..." only those. */
export function targetsFor(arm: ArmoryItem, targets: ArmoryTarget[]): string[] {
  // "Can not be applied to named weapons: ..." (the Crusade weapon of the Horus Heresy books): those weapons are not offered.
  const blocked = namedWeaponsBlockedBy(arm.desc), masterCrafted = givesMasterCrafted(arm), kind = weaponTargetKind(arm.desc);
  return targets
    .filter(w => !blocked.has(weaponBaseName(w.name).toLowerCase()) && !(masterCrafted && cannotBeMasterCrafted(w)) && w.rows.some(r => weaponIsKind(r, kind)))
    .map(w => w.name);
}
