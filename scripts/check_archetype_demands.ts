/**
 * What an archetype DEMANDS of the units in it, through the store and the army check. Found 2026-12-26 while going through every Army Customisation
 * sheet: 1st Company never asked for its upgrades nor counted its characters and left Deathwing Knights out of the Troops, Forlorn Brothers let any
 * Dreadnought in, Exemplars of the Shrines never asked for two Exarch powers, Megafauna and Subterranean Assault for their HQ monster, Freeblade for
 * its one Scion and one Knight; and the compulsory weapon exchanges of the Chaos cults renamed the weapon without giving it its profile (an Inferno
 * combi-bolter with AP-1), or did nothing at all (Plaguehost's Blight grenades, since the sheets write "Frag grenades").
 *   npx tsx scripts/check_archetype_demands.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { weaponExchanges } from '../src/engine/archetypes/dataPatch';
import { computeUnitPoints, resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';

type Any = any;
const S = () => useArmyStore.getState() as Any, L = FACTION_LOADERS as Any;
console.warn = () => {};
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; console.log('  WRONG ' + msg); } };

/** An army of these units under the archetype, as the main army and as an ally; `then` changes it; what the check says that matches. */
async function says(faction: string, archetype: string, units: string[], re: RegExp, then: (side: string) => void = () => {}): Promise<[number, number]> {
  const out: number[] = [];
  for (const ally of [false, true]) {
    const d = await L[faction](); S().clearArmy();
    if (ally) { S().setData(await L[faction === 'imperial_guard' ? 'space_marines' : 'imperial_guard']()); S().setAlliedFaction(faction); S().setAlliedData(d); S().setAlliedArchetype(archetype); } else { S().setData(d); S().setArchetype(archetype); }
    for (const u of units) { if (!d.units[u]) throw new Error(`${faction} has no ${u}`); S().addUnit(u, d.units[u].slot, ally ? faction : undefined); }
    then(ally ? 'setAllied' : 'set');
    out.push(validateArmy(S(), S().data, S().alliedData).filter((x: Any) => x.type === 'error' && re.test(x.text)).length);
  }
  return out as [number, number];
}
const entry = (name: string) => S().army.find((e: Any) => e.unitName === name);
const is = (what: string, got: [number, number], want: number) => { ok(got[0] === want, `${what}: ${got[0]} errors, expected ${want}`); ok(got[1] === want, `${what}, as an ally: ${got[1]} errors, expected ${want}`); };
const upgrade = (name: string) => { const e = entry(name), g = resolveUnit(e, S().data)!.option_groups.findIndex((x: Any) => x.variant_link); S().setOptionQty(e.id, g, '__inline', 1); };

(async () => {
  is('1st Company: a Lieutenant who is no Captain', await says('space_marines', '1st Company', ['Lieutenant'], /Lieutenant must be upgraded to Captain/), 1);
  is('1st Company: the Captain', await says('space_marines', '1st Company', ['Lieutenant'], /must be upgraded/, () => upgrade('Lieutenant')), 0);
  is('1st Company: a second Ancient', await says('space_marines', '1st Company', ['Ancient', 'Ancient'], /1st Company.*Ancient/), 1);
  is('1st Company: Tactical Squads', await says('space_marines', '1st Company', ['Tactical Squad'], /1st Company.*Tactical Squad/), 1);
  is('1st Company: Deathwing Knights', await says('space_marines', '1st Company', ['Deathwing Knights'], /1st Company.*Deathwing/), 0);
  is('Forlorn Brothers: an Ironclad Dreadnought', await says('space_marines', 'Forlorn Brothers', ['Ironclad Dreadnought'], /Forlorn Brothers.*Ironclad/), 1);
  is('Forlorn Brothers: a Dreadnought', await says('space_marines', 'Forlorn Brothers', ['Dreadnought'], /Forlorn Brothers.*: Dreadnought|Forlorn Brothers.*Dreadnought /), 0);
  is('Legionnaire Warband: no veteran ability', await says('chaos_space_marines', 'Legionnaire Warband', ['Chaos Lieutenant', 'Legionnaires'], /Legionnaire Warband.*veteran ability/), 2);
  const powers = (...picks: number[]) => () => { upgrade('Dire Avengers'); const e = entry('Dire Avengers'), g = resolveUnit(e, S().data)!.option_groups.findIndex((x: Any) => /exarch power/i.test(x.header)); for (const i of picks) S().setOptionQty(e.id, g, i, 1); };
  is('Exemplars of the Shrines: one Exarch power', await says('eldar', 'Exemplars of the Shrines', ['Dire Avengers'], /must gain 2 Exarch powers/, powers(0)), 1);
  is('Exemplars of the Shrines: two', await says('eldar', 'Exemplars of the Shrines', ['Dire Avengers'], /must gain 2 Exarch powers/, powers(0, 1)), 0);
  for (const [a, hq, other] of [['Megafauna', 'Carnifex Brood', 'Hive Tyrant'], ['Subterranean Assault', 'Trygon', 'Hive Tyrant']] as const)
    is(`${a}: nobody as its HQ`, await says('tyranids', a, [other, hq], new RegExp(`${a}.*requires at least 1`)), 1);
  for (const [a, unit, group, choice] of [['Megafauna', 'Carnifex Brood', /Special Biomorph/, /^Regeneration/], ['Subterranean Assault', 'Trygon', /specialisation/, /^Trygon Prime/]] as const) {
    const promote = (upgrade: boolean) => () => { const e = entry(unit), u = resolveUnit(e, S().data)!, g = u.option_groups.findIndex((x: Any) => group.test(x.header));
      if (upgrade) S().setOptionQty(e.id, g, u.option_groups[g].choices.findIndex((c: Any) => choice.test(c.name)), 1); S().updateUnit(e.id, { archetypeHqUpgrade: true }); };
    is(`${a}: ${unit} with the upgrade, as its HQ`, await says('tyranids', a, [unit], new RegExp(`"${a}": requires at least 1`), promote(true)), 0);
    is(`${a}: ${unit} without the upgrade`, await says('tyranids', a, [unit], new RegExp(`"${a}": requires at least 1`), promote(false)), 1);
  }
  is('Freeblade: a Scion alone', await says('knight_households', 'Freeblade', ['Scion'], /Freeblade: a single Scion/), 1);
  is('Freeblade: one of each', await says('knight_households', 'Freeblade', ['Scion', 'Knight Paladin'], /Freeblade: a single Scion/), 0);

  // The exchanges the sheet makes compulsory: the profile of the codex's own Armories, and the price of the sentence.
  const csm = await L.chaos_space_marines(), armories = [csm.armory_general, ...Object.values(csm.armory_marks)].flatMap((a: Any) => a.weapons);
  const text = (a: string) => csm.archetypes.find((x: Any) => x.name === a).desc;
  ok(weaponExchanges(text('All is Dust')).length === 3 && weaponExchanges(text('Plaguehost')).length === 4, `the exchanges read are ${JSON.stringify([...weaponExchanges(text('All is Dust')), ...weaponExchanges(text('Plaguehost'))])}`);
  for (const d of csm.archetypes) ok(!/must upgrade|are exchanged with/i.test(d.desc) || weaponExchanges(d.desc).length > 0, `${d.name}: an exchange nobody reads`);
  for (const archetype of ['All is Dust', 'Plaguehost']) for (const ally of [false, true]) for (const [name, printed] of Object.entries(csm.units) as Any[]) {
    if (!printed.weapons.some((w: Any) => /^combi-(bolter|flamer|melta)|^frag grenades?$/i.test(w.name))) continue;
    const at = `${archetype}${ally ? ' (ally)' : ''}, ${name}`; S().clearArmy();
    if (ally) { S().setData(await L.orks()); S().setAlliedFaction('chaos_space_marines'); S().setAlliedData(csm); } else S().setData(csm);
    S().addUnit(name, printed.slot, ally ? 'chaos_space_marines' : undefined);
    const e = () => S().army[0], cost = (a: string) => computeUnitPoints(e(), resolveUnit(e(), S().data)!, a, 'Chaos Space Marines', 2500);
    printed.option_groups.forEach((g: Any, gi: number) => { if (printed.is_vehicle && g.choices.some((c: Any) => /^combi-/i.test(c.name))) g.choices.forEach((_: Any, ci: number) => S().setOptionQty(e().id, gi, ci, 1)); });
    const picked = JSON.stringify(e().optionQty), before = cost('');
    S()[ally ? 'setAlliedArchetype' : 'setArchetype'](archetype);
    ok(JSON.stringify(e().optionQty) === picked, `${at}: loses its options when the archetype is chosen`);
    const u = resolveUnit(e(), S().data)!, shown = resolveUnitProfile(e(), u, S(), S().data).weaponsToShow;
    for (const x of weaponExchanges(text(archetype))) {
      if (x.vehiclesOnly && !printed.is_vehicle) continue;
      if (x.to !== x.from) {
        ok(!u.weapons.some((w: Any) => w.name.toLowerCase().startsWith(x.from.toLowerCase())) && !new RegExp(`(^|[^\\w-])${x.from}`, 'i').test((u.equipped_with ?? '').split(x.to).join('')), `${at}: still has its ${x.from} (${u.equipped_with})`);
        const sold = armories.find((w: Any) => w.name.toLowerCase() === x.to.toLowerCase()), rows = sold.profiles ?? [sold];
        for (const w of shown.filter((y: Any) => y.name.startsWith(sold.name))) ok(rows.some((r: Any) => r.ap === w.ap && r.s === w.s && r.range === w.range && r.type === w.type), `${at}: ${w.name} is ${w.range} ${w.type} S${w.s} AP${w.ap}`);
      } else for (const w of shown.filter((y: Any) => y.name.startsWith(x.from))) ok(/Poison\(4\+\)/.test(w.abilities) === (!x.boltPartOnly || / - Bolter$/.test(w.name)), `${at}: ${w.name} has ${w.abilities}`);
    }
    if (printed.is_vehicle) {
      const paid = weaponExchanges(text(archetype)).filter(x => x.vehiclesOnly).reduce((sum, x) => sum + x.points * ((new RegExp(`(^|[^\\w-])${x.from}`, 'i').test(printed.equipped_with) ? 1 : 0)
        + printed.option_groups.flatMap((g: Any, gi: number) => g.choices.filter((c: Any, ci: number) => c.name === x.from && e().optionQty?.[gi]?.[ci])).length), 0);
      const mark = printed.option_groups.find((g: Any) => g.constraint.type === 'mark')?.choices.find((c: Any) => c.name === e().mark)?.points ?? 0;
      ok(cost(archetype) - before === paid + mark, `${at}: costs ${cost(archetype) - before} more, the sheet says ${paid} for the weapons and ${mark} for the Mark`);
    }
  }
  console.log(bad ? `${bad} wrong of ${n}` : `OK  ${n} checks: every archetype demands and exchanges what its sheet says, for the main army and the ally`);
  process.exit(bad ? 1 : 0);
})();
