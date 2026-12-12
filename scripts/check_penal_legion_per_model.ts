/**
 * "The entire squad may receive one of the following upgrades per model" (Penal Legion Squad, GH#336): the weapon is on EVERY model, once
 * each. It used to print 1x on the squad row and 2x on the Penal Custodian's.
 *   npx tsx scripts/check_penal_legion_per_model.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
console.warn = () => {};
let failed = 0;
const ok = (c: boolean, m: string) => { if (!c) { failed++; console.log('FAIL', m); } else console.log('ok  ', m); };
(async () => {
  const data: any = await (FACTION_LOADERS as any).imperial_guard();
  const u = data.units['Penal Legion Squad'];
  const counts = (size: number, ci: number) => {
    const r: any = resolveUnitProfile(
      { id: 'e', unitName: 'Penal Legion Squad', slot: u.slot, size, mark: null, traits: [], optionQty: { 0: { [ci]: 1 } }, armory: [], powers: [], prayers: [], pacts: [], modelSizes: null } as any,
      u, { ...useArmyStore.getState(), data, traitPool: [] } as any, data);
    const m = new Map<string, number>();
    for (const g of r.weaponGroups) for (const w of g.weapons) m.set(`${g.label}|${w.name}`, g.countOverrides?.get(w.name) ?? g.count);
    return m;
  };
  for (const size of [10, 15]) {
    const lg = counts(size, 1);
    ok(lg.get('Penal Legionnaire|Lasgun') === size - 1, `size ${size}, Lasgun: ${size - 1} on the Legionnaires`);
    ok(lg.get('Penal Custodian|Lasgun') === 1, `size ${size}, Lasgun: 1 on the Custodian (not 2)`);
    const cp = counts(size, 0);
    ok(cp.get('Penal Legionnaire|Close combat weapon') === size - 1 && cp.get('Penal Legionnaire|Las pistol') === size - 1, `size ${size}, CCW + Las pistol: ${size - 1} each`);
    ok(cp.get('Penal Custodian|Close combat weapon') === 1 && cp.get('Penal Custodian|Las pistol') === 1, `size ${size}, CCW + Las pistol: 1 each on the Custodian`);
  }
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
