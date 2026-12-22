/** GH#255: a Crusaders unit is free of the Elite slot for each Missionary OR Preacher (Sororitas 1.2). Only the Preacher was counted.
 *  2026-12-22: the Arco-flagellants print the very same "Concession" line and were never exempt; the free slot is now read from that sentence
 *  (src/engine/textLimits.ts), so both units are asserted here.
 *    npx tsx scripts/check_crusaders_missionary.ts */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeFreeSlotAdjustments } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['adeptus_sororitas']();
  const e = (id: string, unitName: string): Any => ({ id, unitName, size: 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  let f = 0;
  const free = (army: Any[]) => computeFreeSlotAdjustments(army, d, getArchetypeRule('', undefined), { pointLimit: 3000, engagement: 'pitched', army } as Any).elites;
  for (const unit of ['Crusaders', 'Arco-flagellants']) {
    if (free([e('c', unit)]) !== 0) { f++; console.log(`  WRONG ${unit} alone should still occupy an Elite slot`); }
    if (free([e('c', unit), e('m', 'Missionary')]) !== 1) { f++; console.log(`  WRONG a Missionary should free one ${unit} unit`); }
    if (free([e('c', unit), e('c2', unit), e('m', 'Missionary')]) !== 1) { f++; console.log(`  WRONG one Missionary frees only one of two ${unit}`); }
    if (free([e('c', unit), e('p', 'Preacher')]) !== 1) { f++; console.log(`  WRONG the Preacher must still free one ${unit}`); }
  }
  // each HQ frees ONE unit of each kind, so a Preacher with one Crusaders and one Arco-flagellants frees both
  if (free([e('c', 'Crusaders'), e('a', 'Arco-flagellants'), e('p', 'Preacher')]) !== 2) { f++; console.log('  WRONG a Preacher frees one Crusaders AND one Arco-flagellants'); }
  console.log(f ? `\n${f} FAILURE(S)` : '\nOK  Missionary and Preacher both free a Crusaders and an Arco-flagellants unit');
  process.exit(f ? 1 : 0);
})();
