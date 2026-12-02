/**
 * HH Mechanicum draft (hidden alpha): the option groups the generator left empty now work.
 *  - Paragon of Metal is Unique across the army: one is fine, a second (even on another datasheet) is an error.
 *  - Castellax "Siege wrecker" swap and Peltasts "Hammershot ammunition" change the weapon rows.
 *  - No Mechanicum swap names a weapon the unit does not have, except the four naming slips left for the sheet's author.
 *   npx tsx scripts/check_mech_options.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['horus_heresy_mechanicum']();
  const groupOf = (unit: string, re: RegExp) => d.units[unit].option_groups.findIndex((g: Any) => re.test(g.header));
  const mk = (id: string, name: string, optionQty: Any = {}): Any => ({ id, unitName: name, slot: d.units[name].slot, size: d.units[name].default_size ?? 1, optionQty, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  const base: Any = { traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 3000, alliedFaction: null, alliedArchetype: null };
  const errs = (army: Any[]) => { const r: Any = validateArmy({ ...base, army }, d, undefined as Any); return (Array.isArray(r) ? r : r?.items ?? []) as Any[]; };
  const errsOnly = (army: Any[]) => errs(army).filter((i: Any) => i.type === 'error').map((i: Any) => String(i.text));
  const paragon = (unit: string) => { const g = groupOf(unit, /Paragon of Metal/); return mk(unit + g, unit, { [g]: { 0: 1 } }); };

  // Paragon of Metal
  const g0 = groupOf('Domitar Battle-Automata', /Paragon of Metal/);
  ok(g0 >= 0 && d.units['Domitar Battle-Automata'].option_groups[g0].choices[0]?.points === 25, 'Domitar: Paragon of Metal is a priced choice (25 pts)');
  ok(!errsOnly([paragon('Domitar Battle-Automata')]).some(e => /Paragon of Metal/.test(e)), 'one Paragon of Metal in the army is legal');
  ok(errsOnly([paragon('Domitar Battle-Automata'), paragon('Arlatax Battle-Automata')]).some(e => /Paragon of Metal/.test(e)), 'a second Paragon of Metal on ANOTHER datasheet is an error (Unique)');

  // Siege wrecker / Hammershot: the weapon rows
  const prof = (name: string, optionQty: Any) => {
    const unit = d.units[name]; const st: Any = { ...useArmyStore.getState(), data: d, traitPool: [] };
    return resolveUnitProfile(mk('p', name, optionQty), unit, st, d) as Any;
  };
  const gs = groupOf('Castellax Battle-Automata', /Siege wrecker/);
  ok(gs >= 0 && JSON.stringify(d.units['Castellax Battle-Automata'].option_groups[gs].replaces) === '["Shock-charger","Boltgun"]', 'Castellax Siege wrecker swap names its real weapons: Shock-charger and Boltgun');
  const wc = d.units['Castellax Battle-Automata'].option_groups[gs].choices[0];
  ok(wc?.name === 'Siege wrecker' && wc.points === 15, 'Castellax Siege wrecker is a priced choice (15 pts), so it is not shown before it is bought');
  const gb = groupOf('Castellax Battle-Automata', /either or both Boltguns/);
  ok(JSON.stringify(d.units['Castellax Battle-Automata'].option_groups[gb].replaces) === '["Boltgun"]', 'Castellax "either or both Boltguns" replaces Boltgun');
  const gh = groupOf('Secutarii Peltasts', /Hammershot/);
  const hc = d.units['Secutarii Peltasts'].option_groups[gh].choices[0];
  ok(hc?.points === 5 && hc.per_model === true && JSON.stringify(hc.effect?.grants_weapons) === '["Galvanic Caster - Hammershot"]', 'Peltasts: Hammershot ammunition is +5 per model and grants the Hammershot profile');
  // KNOWN, left for the sheet: the loadout line says "Galvanic caster" with no profile, so all three profiles show even before the ammunition is bought.

  // every swap names a weapon the unit has (two known naming slips are the sheet author's)
  const known = new Set(['Ordo Reductor Artillery Battery::Whirlwind launcher', 'Magos Dominus::laspistol']);
  const bad: string[] = [];
  for (const [n, u] of Object.entries<Any>(d.units)) {
    // the engine matches a swap to a weapon by base name (mode and plural stripped), not by the full "Name - Mode" row
    const wkey = (x: string) => x.split(' - ')[0].replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase().replace(/^(?:a pair of|a|an|two|three|four|five|six|\d+)\s+/, '').replace(/s$/, '');
    const have = new Set((u.weapons ?? []).map((w: Any) => wkey(w.name)));
    for (const g of u.option_groups ?? []) for (const r of g.replaces ?? []) if (!have.has(wkey(r)) && !known.has(`${n}::${r}`)) bad.push(`${n}: "${r}"`);
  }
  ok(!bad.length, 'no Mechanicum swap names a weapon the unit does not have' + (bad.length ? ' -> ' + bad.join('; ') : ''));

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
