/**
 * HH "Support Squad: The unit occupies its AOP slot, but cannot fill mandatory AOP slots" (Legion Tactical Support Squad).
 * Through the real getSlotUsage: it counts when the slot is filled (excludeSlotOptIns off) and not when the AOP minimum is checked (on).
 *   npx tsx scripts/check_support_squad_minimum.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { getSlotUsage } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const L: Any = FACTION_LOADERS;
  for (const key of ['horus_heresy_loyal', 'horus_heresy_traitor']) {
    const data: Any = await L[key]();
    const mk = (n: string, i: number): Any => ({ id: n + i, unitName: n, slot: data.units[n].slot, size: data.units[n].default_size ?? 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
    const tss = 'Legion Tactical Support Squad', tac = 'Legion Tactical Squad';
    if (!data.units[tss] || !data.units[tac]) { bad++; console.log('FAIL', key, 'unit missing'); continue; }
    const slot = data.units[tss].slot;
    eq(`${key}: Tactical Support Squad is in ${slot} as the sheet says`, data.units[tss].slot, data.units[tac].slot);
    const rule: Any = getArchetypeRule('Legiones Astartes');
    const army = [mk(tss, 0)];
    eq(`${key}: it occupies the slot`, getSlotUsage(army, data, slot, rule, undefined, undefined, 'pitched', undefined, false), 1);
    eq(`${key}: it does not fill the mandatory minimum`, getSlotUsage(army, data, slot, rule, undefined, undefined, 'pitched', undefined, true), 0);
    const both = [mk(tss, 0), mk(tac, 1)];
    eq(`${key}: with a Tactical Squad the minimum counts only that one`, getSlotUsage(both, data, slot, rule, undefined, undefined, 'pitched', undefined, true), 1);
    eq(`${key}: and the slot counts both`, getSlotUsage(both, data, slot, rule, undefined, undefined, 'pitched', undefined, false), 2);
  }
  process.exit(bad ? 1 : 0);
})();
