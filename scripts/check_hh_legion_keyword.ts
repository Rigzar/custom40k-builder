/**
 * HH Legion rule (Index of the Legiones Astartes sheet): a unit that has a Legion keyword may not be in an army whose Legion is another one.
 * Through the real validateArmy. Legacy names and units come from the data, never from the test.
 *   npx tsx scripts/check_hh_legion_keyword.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';
console.warn = () => {};
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const data: Any = await (FACTION_LOADERS as Any).horus_heresy_loyal();
  const mk = (n: string, i: number): Any => ({ id: n + i, unitName: n, slot: data.units[n].slot, size: data.units[n].default_size ?? 1, mark: null, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [], modelSizes: null });
  const legacyOf = (legion: string) => data.legacies.find((l: Any) => (l.armory_key || '') === legion)?.name as string;
  const errs = (units: string[], legacy: string, archetype = '') => {
    const st: Any = { ...useArmyStore.getState(), data, army: units.map(mk), legacy, legacy2: '', legacy3: '', archetype, engagement: 'pitched' };
    return validateArmy(st, data, null).filter(i => i.type === 'error' && /does not match the Legion of the army|different Legions/.test(i.text));
  };
  console.log('faction', data.faction);
  const SOH = legacyOf('Sons of Horus'), EC = legacyOf("Emperor's Children"), NL = legacyOf('Night Lords');
  eq('Sons of Horus legacy + Kakophoni Squad (Emperor\'s Children): error', errs(['Kakophoni Squad'], SOH).length, 1);
  eq('Emperor\'s Children legacy + Kakophoni Squad: fine', errs(['Kakophoni Squad'], EC).length, 0);
  eq('Night Lords legacy + Terror Squad and Kakophoni Squad: only the Kakophoni', errs(['Terror Squad', 'Kakophoni Squad'], NL).map(e => /Kakophoni/.test(e.text)), [true]);
  eq('no legacy, Terror Squad alone: fine', errs(['Terror Squad'], '').length, 0);
  eq('no legacy, Terror Squad + Kakophoni Squad: the army has two Legions', errs(['Terror Squad', 'Kakophoni Squad'], '').length, 1);
  eq('a unit without a Legion keyword is always fine', errs(['Legion Tactical Squad'], SOH).length, 0);
  eq('Alpha Legion legacy + Headhunter Kill Team: fine', errs(['Headhunter Kill Team'], legacyOf('Alpha Legion')).length, 0);
  eq('Legion archetype Night Lords + Terror Squad, no legacy: fine', errs(['Terror Squad'], '', 'Night Lords').length, 0);
  eq('Legion archetype Night Lords + Kakophoni Squad, no legacy: error', errs(['Kakophoni Squad'], '', 'Night Lords').length, 1);
  process.exit(bad ? 1 : 0);
})();
