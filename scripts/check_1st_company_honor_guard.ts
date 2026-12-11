// R'shar: under 1st Company an Honor Guard taken as Troops must fill its Troops slot (it used to be a free Advisor, so it sat in
// Troops without counting). Assert the claim through the real validator, and that outside 1st Company it is still free.
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy, advisorExemptIds } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
let fails = 0;
const check = (ok: boolean, msg: string) => { console.log(ok ? 'ok  ' : 'FAIL', msg); if (!ok) fails++; };
(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['space_marines']();
  const S = () => useArmyStore.getState();
  S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(2000); S().setArchetype('1st Company');
  S().addUnit('Lieutenant', 'HQ'); S().addUnit('Honor Guard', 'Troops'); S().addUnit('Honor Guard', 'Troops');
  const msgs = (validateArmy(S() as Any, d) as Any[]).map(i => String(i.text));
  check(!msgs.some(m => /Need at least \d+ Troops/.test(m)), '1st Company: two Honor Guard in Troops meet the 2-Troops minimum (' + msgs.filter(m => /Troops/.test(m)).join(' | ') + ')');
  const ex = advisorExemptIds(S().army, d, getArchetypeRule('1st Company') as Any, undefined);
  check(S().army.filter(e => e.unitName === 'Honor Guard').every(e => !ex.has(e.id)), '1st Company: no Honor Guard is exempt');
  S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(2000);
  S().addUnit('Lieutenant', 'HQ'); S().addUnit('Honor Guard', 'Elites');
  const ex2 = advisorExemptIds(S().army, d, getArchetypeRule('') as Any, undefined);
  check(S().army.filter(e => e.unitName === 'Honor Guard').every(e => ex2.has(e.id)), 'no archetype: the Honor Guard is still a free Advisor');
  process.exit(fails ? 1 : 0);
})();
