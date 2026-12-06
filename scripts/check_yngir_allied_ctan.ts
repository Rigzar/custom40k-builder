/** GH#332 (Sophtym): a C'tan Shard in an ALLIED Necron detachment that is Yngir stayed an Elite with 3 upgrades. npx tsx scripts/check_yngir_allied_ctan.ts */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { groupConstraint, resolveUnit } from '../src/engine/points';
import { getArchetypeRule, getEffectiveSlotFor } from '../src/engine/archetypes';
console.warn = () => {};
const L: any = FACTION_LOADERS; const S = () => useArmyStore.getState() as any;
let bad = 0; const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };
(async () => {
  const nec = await L['necrons'](); const sm = await L['space_marines']();
  const cap = () => { const st = S(); const e = st.army[0]; const u: any = resolveUnit(e, st.data!); const g = u.option_groups.find((x: any) => /upgrades/.test(x.header)); return groupConstraint(g, e, u).max; };
  S().clearArmy(); S().setData(sm); S().setAlliedFaction('necrons'); S().setAlliedData(nec); S().setAlliedArchetype('Yngir');
  S().addUnit("C'tan Shard", 'Elites', 'necrons');
  eq('shard added to a Yngir ally: flag, 5 upgrades, HQ', [S().army[0].ctanYngirUpgrade, cap(), getEffectiveSlotFor(S().army[0], getArchetypeRule('Yngir')!)], [true, 5, 'HQ']);
  S().setAlliedArchetype(''); eq('the ally leaves Yngir: flag off, 3 upgrades', [!!S().army[0].ctanYngirUpgrade, cap()], [false, 3]);
  S().setAlliedArchetype('Yngir'); eq('the ally picks Yngir after the shard was added: 5 again', cap(), 5);
  // the PRIMARY army's own shard is untouched by the ally's archetype
  S().clearArmy(); S().setData(nec); S().setArchetype(''); S().setAlliedFaction('space_marines'); S().setAlliedData(sm); S().addUnit("C'tan Shard", 'Elites');
  S().setAlliedArchetype('Yngir'); eq('an ally being Yngir does not touch the primary shard', !!S().army[0].ctanYngirUpgrade, false);
  console.log(bad ? `FAIL (${bad})` : 'OK'); process.exit(bad ? 1 : 0);
})();
