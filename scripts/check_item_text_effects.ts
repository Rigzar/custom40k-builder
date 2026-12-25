/**
 * What an Armory item prints is what the card shows. Every case buys the item through the store and reads the resolved profile. The effects are read
 * from the item's own text (chosenWeaponText.ts, weaponBoostText.ts, equipMods.ts); there is no list of item names to forget.
 *   npx tsx scripts/check_item_text_effects.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
type Any = any;
const mem = new Map(); (globalThis as Any).sessionStorage ??= { getItem: (k: Any) => mem.get(k) ?? null, setItem: (k: Any, v: Any) => { mem.set(k, v); }, removeItem: () => {} };
(async () => {
  const { useArmyStore } = await import('../src/store/army') as Any;
  const { resolveUnitProfile } = await import('../src/engine/resolver');
  const S = () => useArmyStore.getState() as Any;
  let bad = 0, asked = 0;
  /** `who` is a unit, or a weapon: the first character that carries it. */
  const buy = async (faction: string, who: string, item: string, extra: Any = {}) => {
    const d = await (FACTION_LOADERS as Any)[faction]();
    const unit = d.units[who] ? who : Object.keys(d.units).find(n => d.units[n].slot === 'HQ' && !d.units[n].is_vehicle && d.units[n].weapons?.some((w: Any) => w.name === who))!;
    const u = d.units[unit];
    const shelf = [d.armory_general, ...Object.values<Any>(d.armory_legions ?? {}), ...Object.values<Any>(d.armory_marks ?? {})].find(a => (a?.equipment ?? []).some((i: Any) => i.name === item));
    S().clearArmy(); S().setData(d); S().addUnit(unit, u.slot);
    const e = S().army[0], before: Any = resolveUnitProfile(e, u, S(), d);
    useArmyStore.setState({ army: [{ ...e, armory: [{ id: 'x', itemName: item, source: shelf?.name, section: 'equipment', points: 1, isCharacter: true, ...extra }] }] } as Any);
    return { before, after: resolveUnitProfile(S().army[0], u, S(), d) as Any };
  };
  const row = (p: Any, w: string) => p.weaponGroups.flatMap((g: Any) => g.weapons.map((x: Any) => ({ ...x, given: g.traitMap?.get?.(x.name) ?? [] }))).find((x: Any) => x.name === w);
  const is = (what: string, got: unknown, want: unknown) => { asked++; if (String(got) !== String(want)) { bad++; console.log(`  WRONG ${what}: ${got}, the sheet says ${want}`); } };
  const gives = (p: Any, w: string) => [...(p.weaponTraitMap.get(w) ?? []), ...(p.championWeaponTraitMap?.get(w) ?? [])].join();

  let r = await buy('chaos_daemons', 'Bloodmaster', 'Noxious touch'); is('Noxious touch', gives(r.after, 'Blade of blood'), 'Poison(2+)');
  r = await buy('chaos_daemons', 'Bloodmaster', 'Revoltingly Resilient'); is('Revoltingly Resilient', r.after.equipMods.grantedAbilities.join(), 'Regeneration(1)');
  r = await buy('orks', 'Head Honcho', 'Ammo grotᴹ', { targetWeapon: 'Stikkbombz' }); is('Ammo grot', gives(r.after, 'Stikkbombz'), 'Master-crafted');
  r = await buy('imperial_guard', 'Captain', 'Master-crafted weapon', { targetWeapon: 'Frag grenades' }); is('Master-crafted weapon (GH#356)', gives(r.after, 'Frag grenades'), 'Master-crafted');
  r = await buy('space_marines', 'Frag grenades', "Hunter's Eye"); is("Hunter's Eye", gives(r.after, 'Frag grenades'), 'Seeking');
  r = await buy('space_marines', 'Frag grenades', 'Auxiliary grenade launcher'); is('Auxiliary grenade launcher', row(r.after, 'Frag grenades')?.range, '24"');
  r = await buy('chaos_space_marines', 'Krak grenades', 'Sightless Helm');
  is('Sightless Helm, BS', r.after.equipMods.statDeltas.BS, 1);
  is('Sightless Helm, AP', row(r.after, 'Krak grenades')?.ap, parseInt(row(r.before, 'Krak grenades')?.ap, 10) - 1);
  r = await buy('tau_empire', 'Commander', 'No longer flesh and blood'); is('No longer flesh and blood', r.after.equipMods.statSets.LD, '10');
  r = await buy('tau_empire', 'Commander', 'Iridium armor plate'); is('Iridium armor plate, movement', r.after.equipMods.statDeltas.M, -6);

  // Upgrades bought as an option of the datasheet: the value the card prints.
  const stat = async (faction: string, unit: string, named: RegExp, choice: string | null, key: string, want: string) => {
    const d = await (FACTION_LOADERS as Any)[faction](), u = d.units[unit], gi = u.option_groups.findIndex((g: Any) => named.test(g.header));
    S().clearArmy(); S().setData(d); S().addUnit(unit, u.slot);
    const e = S().army[0], ci = choice === null ? '__inline' : u.option_groups[gi].choices.findIndex((c: Any) => c.name === choice);
    const item = { ...e, optionQty: { ...e.optionQty, [gi]: { [ci]: 1 } } };
    useArmyStore.setState({ army: [item] } as Any);
    is(`${unit}, ${choice ?? u.option_groups[gi].header.slice(0, 40)}: ${key}`, resolveUnitProfile(item, u, S(), d).optionStatSets?.[key], want);
  };
  await stat('imperial_navy', 'Voidsmen', /Carapace Armor/, 'Carapace Armor', 'SV', '4+');
  await stat('imperial_navy', 'Impressed Ogryns', /Carapace Armor/, 'Carapace Armor', 'SV', '4+');
  await stat('imperial_navy', 'Ratings', /Flak Armor/, 'Flak Armor', 'SV', '5+');
  await stat('orks', 'Cybork Slashas', /entire squad/, 'Eavy armor', 'SV', '4+');
  await stat('orks', 'Mekboy Junka', /Eavy plates/, null, 'FRONT', '12');
  await stat('orks', 'Mekboy Junka', /Eavy plates/, null, 'SIDE', '12');

  // A footnote of a weapon table is not a weapon, and every row has all its columns.
  for (const [key, load] of Object.entries(FACTION_LOADERS as Any)) {
    const d = await (load as Any)().catch(() => null); if (!d) continue;
    for (const u of Object.values<Any>(d.units)) for (const w of u.weapons ?? []) {
      asked++;
      const lost = ['range', 'type', 's', 'ap', 'd', 'abilities'].filter(k => typeof w[k] !== 'string');
      if (lost.length || /^\S? ?=/.test(w.name)) { bad++; console.log(`  WRONG ${key} / ${u.name}: "${w.name}" has no ${lost.join(', ') || 'weapon name'}`); }
    }
  }
  if (!bad) console.log(`OK  ${asked} item effects and weapon rows`);
  process.exit(bad ? 1 : 0);
})();
