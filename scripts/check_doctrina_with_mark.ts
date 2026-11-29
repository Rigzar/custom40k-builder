/**
 * A Mark of Chaos counts as a veteran ability (Chaos Index: "Counts as a veteran ability."). A Doctrina Imperative does NOT: no sheet and not
 * the Core Rules say so, the only place the words meet is the name of the Veteran Maniple trait. So a Magos or Tech-Priest of the Dark
 * Mechanicum may take a Mark AND its Doctrina (Rigzar, 2026-11-29; the case DemonGyro hit on 2026-11-27: with a Mark the Doctrina picker was empty).
 *   npx tsx scripts/check_doctrina_with_mark.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
import { vetPoolIsDoctrina } from '../src/engine/points';
type Any = any;

(async () => {
  const bad: string[] = [];
  const ok = (c: boolean, m: string) => { if (!c) bad.push(m); };
  const profile = (d: Any, un: string, archetype: string, mark: string | null) => {
    const u = d.units[un];
    const item: Any = { id: 'x', unitName: un, slot: u.slot, size: 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [], mark };
    const state: Any = { army: [item], traits: {}, traitPool: [], archetype, legacy: '', legacy2: '', hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: '' };
    return resolveUnitProfile(item, u, state, d) as Any;
  };

  const adm: Any = await (FACTION_LOADERS as Any).adeptus_mechanicus();
  for (const un of ['Magos', 'Tech-Priest', 'Skitarii Marshal', 'Skitarii Vanguard']) {
    ok(vetPoolIsDoctrina(adm.units[un]), `${un}: its veteran pick is the Doctrina Imperative`);
  }
  const plain = profile(adm, 'Magos', '', null);
  const withMark = profile(adm, 'Magos', 'Dark Mechanicum', 'Khorne');
  ok(plain.vetMax === 1, `Magos without a Mark has 1 Doctrina (got ${plain.vetMax})`);
  ok(withMark.markUsesVetSlot === false, 'a Mark does not take the Magos\'s Doctrina slot');
  ok(withMark.vetMax === 1, `Magos of the Dark Mechanicum with a Mark still has 1 Doctrina (got ${withMark.vetMax})`);

  // the Mark still takes a veteran slot where the unit's veteran abilities are real ones
  const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
  let checked = 0;
  for (const [un, u] of Object.entries<Any>(csm.units)) {
    if (vetPoolIsDoctrina(u) || !u.has_veteran_abilities || u.locked_mark || !u.option_groups.some((g: Any) => g.constraint.type === 'mark')) continue;
    const p = profile(csm, un, '', 'Khorne');
    checked++;
    ok(p.markUsesVetSlot === true, `${un}: a Mark takes a veteran slot`);
    ok(p.vetMax === Math.max(0, (u.veteran_max ?? 2) - 1), `${un}: vetMax ${p.vetMax} with a Mark, expected ${Math.max(0, (u.veteran_max ?? 2) - 1)}`);
  }
  ok(checked >= 3, `only ${checked} Chaos units checked, the check did not look at the data it should`);

  console.log(`${checked} Chaos units kept their Mark-takes-a-veteran-slot rule`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  a Mark and a Doctrina Imperative can be taken together; a Mark still costs a real veteran slot');
})();
