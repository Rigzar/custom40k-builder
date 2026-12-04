/**
 * "Can not be the mandatory HQ selection" (Avatar of Khaine, Yncarne), "can't be a mandatory Troop selection" (Corsair Voidreavers) and
 * "Can't be a mandatory unit selection" (Tau Support Turrets): the unit fills its slot but never the AOP minimum. One sentence-reading rule
 * (cannotFillMandatory), through the real getSlotUsage. Canoptek Scarabs keep their own opt-in check and must be untouched.
 *   npx tsx scripts/check_cannot_be_mandatory.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { getSlotUsage } from '../src/engine/validators';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };
console.warn = () => {};
const L0 = console.log; console.log = (...a: unknown[]) => { if (!String(a[0]).startsWith('checking unitMatchesKeyword')) L0(...a); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const cases: [string, string, string][] = [
    ['eldar', 'Avatar of Khaine', 'HQ'],
    ['eldar', 'Yncarne', 'HQ'],
    ['eldar', 'Corsair Voidreavers', 'Troops'],
    ['tau_empire', 'Support Turrets', 'Troops'],
  ];
  for (const [key, name, slot] of cases) {
    const data: Any = await L[key]();
    const u = data.units[name];
    if (!u) { bad++; console.log('FAIL', key, name, 'missing'); continue; }
    const mk = (n: string, i: number): Any => ({ id: n + i, unitName: n, slot: data.units[n].slot, size: data.units[n].default_size ?? 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
    const ctrlName = Object.keys(data.units).find(n => n !== name && data.units[n].slot === slot && !/Avatar|Yncarne|Voidreavers|Turrets/.test(n))!;
    const call = (army: Any[], ex: boolean) => getSlotUsage(army, data, slot, null as Any, undefined, undefined, 'pitched', undefined, ex);
    eq(`${name} (${u.slot}) occupies the ${slot} slot`, u.slot, slot);
    eq(`${name}: counts when the slot is filled`, call([mk(name, 0)], false), 1);
    eq(`${name}: does not fill the mandatory minimum`, call([mk(name, 0)], true), 0);
    eq(`${name} + ${ctrlName}: minimum counts only the other unit`, call([mk(name, 0), mk(ctrlName, 1)], true), 1);
  }
  // Scarabs: still counted for the Fast Attack minimum when not opted in; the opt-in check is unchanged.
  const nec: Any = await L['necrons']();
  const sc = nec.units['Canoptek Scarabs'];
  const scEntry: Any = { id: 's0', unitName: 'Canoptek Scarabs', slot: sc.slot, size: sc.default_size ?? 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] };
  eq('Canoptek Scarabs not opted in still count for their own slot minimum', getSlotUsage([scEntry], nec, sc.slot, null as Any, undefined, undefined, 'pitched', undefined, true), 1);
  console.log(bad ? `${bad} FAILURES` : 'OK');
  process.exit(bad ? 1 : 0);
})();
