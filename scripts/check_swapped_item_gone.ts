/**
 * Dave, 2026-12-02: a Contemptor upgraded with an Achillus dreadspear still printed "equipped with the Galatus shield" and kept the shield's
 * ability. Also: a bundle that names a Storm shield showed the blade and no shield (Custodian Guard).
 *   npx tsx scripts/check_swapped_item_gone.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };
(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['adeptus_custodes']();
  const run = (name: string, optionQty: Any, size: number): Any => { const u = d.units[name];
    const item: Any = { id: 'x', unitName: name, slot: u.slot, size, optionQty, armory: [], traits: [], powers: [], prayers: [], pacts: [] };
    const state: Any = { army: [item], traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null };
    return resolveUnitProfile(item, u, state, d); };
  const g = 'Galatus Contemptor Dreadnought';
  const base = run(g, {}, 1);
  eq('no swap: the datasheet line stays', base.equippedWithNow, undefined);
  eq('no swap: the shield ability is shown', base.upgradeLines.missing.some((l: string) => l.startsWith('Galatus shield:')), false);
  const sw = run(g, { 0: { 0: 1 } }, 1);
  eq('swapped: Galatus shield and warblade are gone from the line', /Galatus/.test(sw.equippedWithNow ?? ''), false);
  eq('swapped: the dreadspear and incinerators are named', /Achillus dreadspear; 2 Infernus incinerators/.test(sw.equippedWithNow ?? ''), true);
  eq('swapped: the shield ability line is hidden', sw.upgradeLines.missing.some((l: string) => l.startsWith('Galatus shield:')), true);
  const sw2 = run(g, { 0: { 0: 1 }, 1: { 0: 1 } }, 1);
  eq('one incinerator swapped again: 1 left plus the storm bolter', /Infernus incinerator; Lastrum storm bolter\./.test(sw2.equippedWithNow ?? ''), true);
  // Storm shield bundle
  const cg = run('Custodian Guard', { 2: { 0: 5 } }, 5);
  eq('Custodian Guard bundle: the Storm shield line is injected', cg.injectedAbilities.some((a: string) => /^Storm shield:.*Deflect/.test(a)), true);
  eq('Custodian Guard without the bundle: none', run('Custodian Guard', {}, 5).injectedAbilities.some((a: string) => /^Storm shield/.test(a)), false);
  process.exit(bad ? 1 : 0);
})();
