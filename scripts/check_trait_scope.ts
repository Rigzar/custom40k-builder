/**
 * Every restriction an army Trait states ("Only for Jump Pack units.") must be a wording the app can read, and the units it leaves out neither get
 * the Trait nor pay for it. Found 2026-12-25: T'au Turbo Jets was charged to units without jump packs, Orks Flyboyz to every vehicle, and the Walkers
 * of "Only for creature models and Walkers" were left out.
 *   npx tsx scripts/check_trait_scope.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { readTraitRestriction, traitRestriction } from '../src/engine/traitScope';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeWeaponGroups } from '../src/engine/weaponGroups';
import { useArmyStore } from '../src/store/army';

type Any = any;
const S = () => useArmyStore.getState() as Any;
let bad = 0, n = 0;
const is = (what: string, got: unknown, want: unknown) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log(`  WRONG ${what}: ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); } };

(async () => {
  for (const [key, load] of Object.entries(FACTION_LOADERS as Any)) {
    const d = await (load as Any)().catch(() => null);
    for (const t of d?.traits ?? []) {
      const r = traitRestriction(t.desc);
      // "Blackshields only" is the Legacy the Trait belongs to, not a kind of unit.
      if (r && r !== 'Blackshields' && !readTraitRestriction(r)) { bad++; console.log(`  WRONG ${key}: "${t.name}" states a restriction nobody reads: "${r}"`); }
      if (r) n++;
    }
  }
  const start = async (faction: string, trait: string, ...units: string[]) => {
    const d = await (FACTION_LOADERS as Any)[faction]();
    S().clearArmy(); S().setData(d);
    for (const u of units) S().addUnit(u, d.units[u].slot);
    S().setTraitPool([trait]);
    return d;
  };
  const price = (u: string) => S().army.find((e: Any) => e.unitName === u).traits.find((t: Any) => S().traitPool.includes(t.name))?.points ?? null;

  let d = await start('space_marines', 'Red Thirst', 'Dreadnought', 'Assault Squad', 'Rhino');
  is('Red Thirst: Dreadnought, Assault Squad, Rhino', ['Dreadnought', 'Assault Squad', 'Rhino'].map(price), [5, 5, null]);
  d = await start('tau_empire', 'Turbo Jets', 'Crisis Battlesuits', 'Strike Team');
  is('Turbo Jets: Crisis Battlesuits, Strike Team', ['Crisis Battlesuits', 'Strike Team'].map(price), [5, null]);
  is('Turbo Jets: +2 Movement', resolveUnitProfile(S().army[0], d.units['Crisis Battlesuits'], S(), d).traitStatMods.filter((m: Any) => m.stat === 'M').map((m: Any) => m.delta), [2]);
  await start('orks', 'Flyboyz', 'Fighta-Bommer', 'Battlewagon');
  is('Flyboyz: Fighta-Bommer, Battlewagon', ['Fighta-Bommer', 'Battlewagon'].map(price), [5, null]);

  const abilities = (e: Any, u: Any, weapon: RegExp, want = /Deflagrate\(5\+\)/) => computeWeaponGroups(u, e, resolveUnitProfile(e, u, S(), d))
    .flatMap((g: Any) => g.weapons.map((w: Any) => [w.name, [w.abilities, ...(g.traitMap?.get(w.name) ?? [])].join(', ')])).filter(([name]: Any) => weapon.test(name)).map(([, a]: Any) => want.test(a));
  d = await start('imperial_guard', 'Las Fusilade', 'Veterans');
  is('Las Fusilade: Lasgun', abilities(S().army[0], d.units['Veterans'], /^Lasgun$/), [true]);
  d = await start('tau_empire', 'Fire Caste Marksman', 'Strike Team');
  is('Fire Caste Marksman: Pulse rifle', abilities(S().army[0], d.units['Strike Team'], /^Pulse rifle$/), [true]);

  d = await start('dark_eldar', 'Merciless Razorkinᴷ', 'Kabalite Warriors');
  is('Merciless Razorkin: Splinter rifle', abilities(S().army[0], d.units['Kabalite Warriors'], /^Splinter rifle$/), [true]);
  d = await start('dark_eldar', 'Masters of Mutagensᶜᵒ', 'Wracks');
  is('Masters of Mutagens: Wrack blades', abilities(S().army[0], d.units['Wracks'], /^Wrack blades$/, /Precision\(5\+\)/), [true]);

  // The price follows what the unit buys, whichever way it is bought.
  d = await start('imperial_guard', 'Heavy Infantry', 'Company Command Squad');
  const before = price('Company Command Squad');
  const plate = d.armory_general.equipment.find((e: Any) => /4\+ armou?r save/i.test(e.desc ?? ''));
  S().addArmoryItem(S().army[0].id, { id: 'x', itemName: plate.name, source: d.armory_general.name, section: 'equipment', points: 1, isCharacter: false });
  is(`Heavy Infantry before and after buying ${plate.name}`, [before !== null, price('Company Command Squad')], [true, null]);
  S().removeArmoryItem(S().army[0].id, 'x');
  is('...and after giving it back', price('Company Command Squad'), before);

  if (!bad) console.log(`OK  ${n} Trait restrictions read, and the units they leave out do not pay`);
  process.exit(bad ? 1 : 0);
})();
