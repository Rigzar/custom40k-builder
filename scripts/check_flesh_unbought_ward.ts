/**
 * R'shar (Discord): "Honor Guard isn't getting The Flesh is Weak." Its datasheet prints the Bladeguard upgrade's rule text
 * ("The model gains the Warded ability") beside the innate rules, and the store read that raw list, so an UNBOUGHT upgrade
 * counted as a ward save the unit already had and the trait was skipped. The Legion of the Damned (Daemon = 5+ ward) is the
 * control: it must keep NOT receiving it.
 *   npx tsx scripts/check_flesh_unbought_ward.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
(async () => {
  const sm: Any = await (FACTION_LOADERS as Any)['space_marines']();
  useArmyStore.getState().setData(sm);
  for (const n of ['Honor Guard', 'Kill Team Veterans', 'Legion of the Damned']) useArmyStore.getState().addUnit(n, sm.units[n].slot);
  useArmyStore.getState().setTraitPool(['The Flesh is Weak']);
  const has = (n: string) => ((useArmyStore.getState().army as Any[]).find(e => e.unitName === n)?.traits ?? []).some((t: Any) => t.name === 'The Flesh is Weak');
  ok(has('Honor Guard'), 'Honor Guard (Bladeguard not bought) receives The Flesh is Weak');
  ok(has('Kill Team Veterans'), 'Kill Team Veterans receive it (control)');
  ok(!has('Legion of the Damned'), 'Legion of the Damned does not: the Daemon ability is already a 5+ ward save (correct)');
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
