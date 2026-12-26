/**
 * An Armory item that improves ONE weapon must ask which one and must do something to it, in every codex that sells it. The sheets word it in several
 * ways, and an item whose wording is not recognised is charged for and does nothing (GH#356: Master-crafted weapon in four codices; the Orks' Ammo grot).
 *   npx tsx scripts/check_weapon_target_items.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
import { weaponIsKind, weaponTargetKind } from '../src/engine/equipMods';
import { targetsFor } from '../src/components/armoryPrices';
import { weaponBaseName } from '../src/utils/weaponName';
import { isMultipleAllowed, isPerWeaponPurchase, parseEnumerableWeaponChoices, requiresWeaponTarget } from '../src/engine/equipMods';
import { readChosenWeaponEffect } from '../src/engine/chosenWeaponText';

type Any = any;
const S = () => useArmyStore.getState() as Any;
/** Buy the item for a weapon of a unit of its codex and look at that weapon's row before and after. Null when no unit of the codex carries one. */
function changesARow(d: Any, section: string, source: string, it: Any): boolean | null {
  const kind = weaponTargetKind(it.desc); let tried = false;
  for (const [name, u] of Object.entries<Any>(d.units)) {
    if (!u.slot || !(u.weapons ?? []).some((w: Any) => weaponIsKind(w, kind))) continue;
    S().clearArmy(); S().setData(d); S().setEngagement('epic'); S().setPointLimit(9000); S().addUnit(name, u.slot);
    const e = S().army[0]; if (!e) continue;
    const row = (x: Any) => { const p: Any = resolveUnitProfile(x, u, S(), d); return p.weaponGroups.length ? p.weaponGroups.flatMap((g: Any) => g.weapons.map((w: Any) => [w.name, w.type, w.range, w.s, w.ap, w.d, w.abilities, ...(g.traitMap?.get?.(w.name) ?? []), ...(p.weaponTraitMap.get(w.name) ?? []), ...(p.championWeaponTraitMap?.get?.(w.name) ?? [])])) : p.weaponsToShow.map((w: Any) => [w.name, w.type, w.range, w.s, w.ap, w.d, w.abilities, ...(p.weaponTraitMap.get(w.name) ?? [])]); };
    const shown = (resolveUnitProfile(e, u, S(), d) as Any).weaponsToShow as Any[];
    const targets = targetsFor(it, [...new Set(shown.map(w => weaponBaseName(w.name)))].map(n => ({ name: n, rows: shown.filter(w => weaponBaseName(w.name) === n) })));
    for (const target of targets.slice(0, 3)) {
      const power = parseEnumerableWeaponChoices(it.desc)[0];
      const bought = { ...e, armory: [{ id: 'x', itemName: it.name, section, points: 1, source, targetWeapon: target, ...(power ? { chosenPower: power } : {}) }] };
      if (JSON.stringify(row(bought)) !== JSON.stringify(row(e))) return true;
      tried = true;
    }
  }
  return tried ? false : null;
}
// Items that speak of one weapon and improve none of the buyer's at list-building time. Anything else that does is a wording the reader does not know.
const NOT_AN_IMPROVEMENT = new Set(['Daemon weapon', 'Greater Daemon weapon',   // their abilities are chosen, and aimed, in the Daemon weapon picker
  'Purified weapon',                                                            // "Before setting up units, pick one of the purified powers"
  'Warpflame gargoyles', 'Xenotech implants', 'Armorium cherub', 'Machine spirit', 'Nightmare Shroud', 'More Dakka', 'Stormwrath Bolts', 'Castellan',   // used during the battle
  'Paradox of Dualityᴵ', 'I.O.U', 'XV85 Enforcer battlesuit', 'Tempest weapon', 'Stikkbombz launcha', 'Grenade harness', 'Vigil storm shield', 'Blizzard shield', 'Mek tools', 'Warsmith', 'Armatus Necrotechnika', 'Blessed Autosimulacra', 'Warp-fissure engine', 'Warping',
  'Improved targeting', 'Improved targeting scanner', 'Target lock', 'Target squig', 'We are legion', 'Nomadic Hunterᴵ']);

(async () => {
  let asked = 0, bad = 0, bought = 0;
  const say = (m: string) => { bad++; console.log(`  WRONG ${m}`); };
  for (const [key, load] of Object.entries(FACTION_LOADERS as Any)) {
    const d = await (load as Any)().catch(() => null); if (!d) continue;
    const seen = new Set<string>();
    for (const a of [d.armory_general, ...Object.values<Any>(d.armory_legions ?? {}), ...Object.values<Any>(d.armory_marks ?? {})].filter(Boolean)) {
      for (const it of (a.equipment ?? []) as Any[]) {
        const desc = String(it.desc ?? ''); if (seen.has(it.name + desc)) continue; seen.add(it.name + desc);
        const perWeapon = /each weapon\b/i.test(desc) && /purchased/i.test(desc), aimed = requiresWeaponTarget(desc);
        if (!aimed && !NOT_AN_IMPROVEMENT.has(it.name) && /\b(?:one|an?|single|select|choose)\b[^.]{0,40}\bweapon/i.test(desc) && !/^(?:the model|this model|all|the unit)\b[^.]*\bgains? an? /i.test(desc)) say(`${key}: "${it.name}" speaks of one weapon and asks for none: ${desc.slice(0, 130)}`);
        if (!perWeapon && !aimed) continue;
        asked++;
        if (!aimed) say(`${key}: "${it.name}" does not ask for a weapon: ${desc.slice(0, 130)}`);
        if (perWeapon && !(isPerWeaponPurchase(desc) && isMultipleAllowed(desc))) say(`${key}: "${it.name}" is bought once per weapon and the app allows one: ${desc.slice(0, 130)}`);
        if (aimed && it.name !== 'Crusade weapon') {
          const source = a === d.armory_general ? 'General' : a.name ?? it.source ?? 'General';
          const did = changesARow(d, 'equipment', source, it);
          if (did === false) say(`${key}: "${it.name}" was bought for a weapon and its row did not change: ${desc.slice(0, 130)}`);
          else if (did === null) console.log(`  note  ${key}: no unit carries a weapon "${it.name}" could improve`);
          else bought++;
        }
        // The Crusade weapon of the Horus Heresy books has a named list of its own (CRUSADE_WEAPON_EFFECTS).
        if (!readChosenWeaponEffect(desc) && !parseEnumerableWeaponChoices(desc).length && it.name !== 'Crusade weapon') say(`${key}: "${it.name}" does nothing to the weapon: ${desc.slice(0, 130)}`);
      }
    }
  }
  if (asked < 20) say(`only ${asked} items asked`);
  if (!bad) console.log(`OK  ${asked} items that improve one weapon ask which one and improve it (${bought} bought and seen on the weapon's row)`);
  process.exit(bad ? 1 : 0);
})();
