/**
 * What an Armory item costs for a model, and which weapons it can be bought for.
 * Split out of ArmoryModal.tsx without changing a line of logic.
 */
import type { Unit, ArmoryItem } from '../types/data';
import { weaponBaseName } from '../utils/weaponName';
import { givesMasterCrafted, namedWeaponsBlockedBy, weaponTargetKind } from '../engine/equipMods';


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

export function parsePrice(v: number | null | undefined | string): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return isNaN(n) ? null : n;
}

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

/**
 * Eldar's general Armory ("Armory" sheet, Eldar ENG.ods) prices character buyers from two
 * separate columns, "POINTS PSYKER"/"POINTS AUTARCH" (e.g. Witchblade is Psyker-only, Aspect
 * armor is Autarch-only) — the parser mapped these onto the generic `p_unit`/`p_char` fields
 * (Psyker→p_unit, Autarch→p_char) since that's all 2 numeric slots the schema had, which means
 * a SQUAD buyer (e.g. a Warlocks unit, is_psyker:true) already prices correctly off `p_unit` by
 * accident — but a lone CHARACTER buyer (Autarch/Farseer/Spiritseer/Wraithseer) needs to pick
 * the column matching ITS OWN role, not always prefer p_char (`cp ?? up`) like every other
 * faction does. Scoped to Eldar only — every other faction's p_unit/p_char keep their normal
 * squad/character meaning.
 *
 * Craftworld/Ynnari sub-armories are a DIFFERENT sheet shape: a single "POINTS CHARACTER"
 * column (parsed into `p_char`, `p_unit` never present at all — no key, not even null) meant
 * for ANY character regardless of role. Blindly preferring `p_unit` for a psyker made every
 * Craftworld/Ynnari item unbuyable to a Farseer/Spiritseer/Wraithseer (Discord: "Psyker
 * characters cannot take Craftworld Armory items"). Distinguished from a genuine
 * psyker-vs-autarch restriction (general Armory's own "-" cells, which the parser stores as an
 * explicit `p_unit: null` / `p_char: null` — a real "not available to this role") by checking
 * key PRESENCE, not just truthiness: `'p_unit' in arm` is false only when the sheet never had
 * that column for this item at all, so falling back to whatever price DOES exist is safe there
 * and only there. Exarch Powers (single "POINTS" column too, same shape) are unaffected either
 * way — they're filtered out of every Eldar character's list entirely, further down.
 */
export function resolveEldarCharPrice(arm: ArmoryItem, unit: Unit): number | null {
  const preferred = unit.is_psyker ? arm.p_unit : arm.p_char;
  const fallback = unit.is_psyker ? arm.p_char : arm.p_unit;
  const preferredKey = unit.is_psyker ? 'p_unit' : 'p_char';
  if (preferred == null && !(preferredKey in arm)) return parsePrice(fallback);
  return parsePrice(preferred);
}

/** The weapons a weapon-target item may be pointed at: "One melee weapon..." only the melee ones, "One ranged weapon..." only the others. */
export function targetsFor(arm: ArmoryItem, all0: string[], melee: string[], notMasterCraftable: string[] = []): string[] {
  // "Can not be applied to named weapons: ..." (the Crusade weapon of the Horus Heresy books): those weapons are not offered.
  const blocked = namedWeaponsBlockedBy(arm.desc);
  // An item that hands out "Master-crafted" is never offered a grenade or an Ammo(x) weapon (Core Rules, Master-crafted).
  if (givesMasterCrafted(arm)) for (const n of notMasterCraftable) blocked.add(weaponBaseName(n).toLowerCase());
  const all = blocked.size ? all0.filter(w => !blocked.has(weaponBaseName(w).toLowerCase())) : all0;
  const kind = weaponTargetKind(arm.desc);
  if (kind === 'all') return all;
  const m = new Set(melee);
  return all.filter(w => (kind === 'melee') === m.has(w));
}
