/**
 * An Armory item that improves ONE weapon must ask which one and must do something to it, in every codex that sells it. The sheets word it in several
 * ways, and an item whose wording is not recognised is charged for and does nothing (GH#356: Master-crafted weapon in four codices; the Orks' Ammo grot).
 *   npx tsx scripts/check_weapon_target_items.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { isMultipleAllowed, isPerWeaponPurchase, parseEnumerableWeaponChoices, requiresWeaponTarget } from '../src/engine/equipMods';
import { readChosenWeaponEffect } from '../src/engine/chosenWeaponText';

type Any = any;
(async () => {
  let asked = 0, bad = 0;
  const say = (m: string) => { bad++; console.log(`  WRONG ${m}`); };
  for (const [key, load] of Object.entries(FACTION_LOADERS as Any)) {
    const d = await (load as Any)().catch(() => null); if (!d) continue;
    const seen = new Set<string>();
    for (const a of [d.armory_general, ...Object.values<Any>(d.armory_legions ?? {}), ...Object.values<Any>(d.armory_marks ?? {})].filter(Boolean)) {
      for (const it of (a.equipment ?? []) as Any[]) {
        const desc = String(it.desc ?? ''); if (seen.has(it.name + desc)) continue; seen.add(it.name + desc);
        const perWeapon = /each weapon\b/i.test(desc) && /purchased/i.test(desc), aimed = requiresWeaponTarget(desc);
        if (!perWeapon && !aimed) continue;
        asked++;
        if (!aimed) say(`${key}: "${it.name}" does not ask for a weapon: ${desc.slice(0, 130)}`);
        if (perWeapon && !(isPerWeaponPurchase(desc) && isMultipleAllowed(desc))) say(`${key}: "${it.name}" is bought once per weapon and the app allows one: ${desc.slice(0, 130)}`);
        // The Crusade weapon of the Horus Heresy books has a named list of its own (CRUSADE_WEAPON_EFFECTS).
        if (!readChosenWeaponEffect(desc) && !parseEnumerableWeaponChoices(desc).length && it.name !== 'Crusade weapon') say(`${key}: "${it.name}" does nothing to the weapon: ${desc.slice(0, 130)}`);
      }
    }
  }
  if (asked < 20) say(`only ${asked} items asked`);
  if (!bad) console.log(`OK  ${asked} items that improve one weapon ask which one and improve it`);
  process.exit(bad ? 1 : 0);
})();
