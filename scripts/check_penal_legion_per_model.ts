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
  const counts = (size: number, ci: number, buys?: string) => {
    const r: any = resolveUnitProfile(
      { id: 'e', unitName: 'Penal Legion Squad', slot: u.slot, size, mark: null, traits: [], optionQty: { 0: { [ci]: 1 } }, armory: buys ? [{ id: 'a', section: 'weapons', itemName: buys, points: 1 }] : [], powers: [], prayers: [], pacts: [], modelSizes: { 'Penal Legionnaire': size - 1, 'Penal Custodian': 1 } } as any,
      u, { ...useArmyStore.getState(), data, traitPool: [] } as any, data);
    const m = new Map<string, number>();
    for (const g of r.weaponGroups) for (const w of g.weapons) { const n = g.countOverrides?.get(w.name) ?? g.count; m.set(`${g.label}|${w.name}`, n); m.set(w.name, (m.get(w.name) ?? 0) + n); }
    return m;
  };
  const picks: [number, string[]][] = [[1, ['Lasgun']], [0, ['Close combat weapon', 'Las pistol']]];
  for (const size of [10, 15]) for (const [ci, weapons] of picks) for (const w of weapons) {
    ok(counts(size, ci).get(w) === size, `size ${size}: ${size}x ${w}, one for every model`);
    // With something of his own the Custodian has a row of his own: 9 and 1, never 1 and 2.
    const apart = counts(size, ci, 'Chainsword');
    ok(apart.get(`Penal Custodian|${w}`) === 1 && apart.get(w) === size, `size ${size}, the Custodian buys a Chainsword: 1x ${w} on his row, ${size - 1} on the others`);
  }
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
