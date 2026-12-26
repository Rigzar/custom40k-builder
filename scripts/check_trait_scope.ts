/**
 * Every restriction an army Trait states ("Only for Jump Pack units.") must be a wording the app can read, and the units it leaves out neither get
 * the Trait nor pay for it. Found 2026-12-25: T'au Turbo Jets was charged to units without jump packs, Orks Flyboyz to every vehicle, and the Walkers
 * of "Only for creature models and Walkers" were left out.
 *   npx tsx scripts/check_trait_scope.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { readTraitRestriction, traitClash, traitReaches, traitRestriction } from '../src/engine/traitScope';
import { validateArmy } from '../src/engine/validators';
import { armyResource } from '../src/engine/indexEffects';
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

  // Whole kinds of unit a Trait's sentence takes in or leaves out ("any creature unit (except Halflings and Ogryns)", "Vehicles ...").
  const reach = async (faction: string, trait: string) => { const c = await (FACTION_LOADERS as Any)[faction](), x = c.traits.find((y: Any) => y.name === trait), all = Object.values(c.units) as Any[]; const r = all.filter(u => traitReaches(x.desc, u, undefined, c)); return { veh: r.filter(u => u.is_vehicle).length, inf: r.filter(u => !u.is_vehicle).length, out: all.filter(u => !u.is_vehicle && !r.includes(u)).map(u => u.name) }; };
  let r = await reach('space_marines', 'Cursed Founding'); is('Cursed Founding: vehicles, creatures left out', [r.veh, r.inf > 40], [0, true]);
  r = await reach('imperial_guard', 'Abhuman Auxiliaries'); is('Abhuman Auxiliaries leaves out Ogryns and Halflings', [r.veh, r.out.length, r.out.includes('Ratlings'), r.out.filter(x => /gryn/i.test(x)).length], [0, 5, true, 4]);
  for (const [f, x] of [['imperial_guard', 'Jury-rigged repairs'], ['eldar', 'Students of Vaul'], ['orks', 'Big Red Button'], ['adeptus_mechanicus', 'Autosavant Spirits']]) { r = await reach(f, x); is(`${x}: only vehicles`, [r.inf, r.veh > 0], [0, true]); }

  // "Can't be combined with ...", and a second Legacy for the Traits that give one.
  const errors = async (faction: string, pool: string[]) => { S().clearArmy(); S().setData(await (FACTION_LOADERS as Any)[faction]()); S().setTraitPool(pool); return validateArmy(S(), S().data, null).filter((x: Any) => x.type === 'error').map((x: Any) => x.text).join('\n'); };
  const necrons = await (FACTION_LOADERS as Any).necrons(); is('Immovable Phalanx + Merciless Hunters', !!traitClash(['Immovable Phalanx', 'Merciless Hunters'], necrons.traits), true);
  is('...is an error of the army', /can't be combined/.test(await errors('necrons', ['Immovable Phalanx', 'Merciless Hunters'])), true);
  for (const [f, x] of [['space_marines', 'Expanded Armory'], ['genestealer_cults', 'Splinter Cult']]) is(`${x} asks for a second Legacy`, /second|two different/i.test(await errors(f, [x])), true);
  is('Path of Damnation asks for its Daemon weapon only once there is an army', /Path of Damnation: one model/.test(await errors('space_marines', ['Path of Damnation'])), false);
  const markers = 'For each started 500 points of game size, one "Ambush marker" may be set up', more = (await (FACTION_LOADERS as Any).genestealer_cults()).traits.filter((x: Any) => x.name === 'Subterranean Ambushers').map((x: Any) => x.desc);
  is('Ambush markers with Subterranean Ambushers', [['skirmish', 750], ['pitched', 2000], ['epic', 4000]].map(([e, p]: Any) => armyResource(markers, p, more, e)! - armyResource(markers, p)!), [1, 2, 3]);

  if (!bad) console.log(`OK  ${n} Trait restrictions read, and the units they leave out do not pay`);
  process.exit(bad ? 1 : 0);
})();
