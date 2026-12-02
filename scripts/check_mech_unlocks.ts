/**
 * HH Mechanicum draft (hidden alpha): the Dark Mechanicum archetype prices the four Orders of High Techno-Arcana the sheet leaves at "-".
 * Sheet intent (TeCrisis 2026-12-02): "-" in every price column = not shown by default; the condition that unlocks it gives the price.
 *   npx tsx scripts/check_mech_unlocks.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { getArchetypeRule } from '../src/engine/archetypes';
import { withArmoryUnlocks } from '../src/engine/armorySource';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['horus_heresy_mechanicum']();
  const find = (data: Any, n: string) => (data.armory_general.equipment as Any[]).find(x => x.name === n);
  const NAMES = ['Aethertek', 'Malamina', 'Malefikite', 'Nekrotek'];
  const rule = getArchetypeRule('Dark Mechanicum (HH)');
  const other = getArchetypeRule('Legio Cybernetica Battle Cohort');
  const u = withArmoryUnlocks(d, rule);

  ok(NAMES.every(n => find(d, n) && find(d, n).p_unit == null && find(d, n).p_char == null), 'sheet: the four Orders have no price in either column');
  ok(NAMES.every(n => find(u, n).p_unit === 15 && find(u, n).p_char === 15), 'Dark Mechanicum (HH): the four Orders cost 15');
  ok(NAMES.every(n => { const b = find(withArmoryUnlocks(d, other), n); return b.p_unit == null && b.p_char == null; }), 'another archetype: they stay unpriced (hidden)');
  ok(withArmoryUnlocks(d, null) === d, 'no archetype: data untouched (same object)');
  ok(find(u, 'Ordinator').p_unit === find(d, 'Ordinator').p_unit && find(u, 'Archmandrite').p_unit == null && find(u, 'Archmandrite').p_char === 15, 'other Orders keep the sheet prices');
  ok(withArmoryUnlocks(d, rule) === u, 'cached: same object on a second call');
  ok(find(d, 'Nekrotek').p_unit == null, 'original data not mutated');

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
