/**
 * A weapon row written "X - Mode" must still lose a model's copy when the swap names it "X (Mode)" (mattrubin, 2026-12-11):
 * an Intercessor Squad of 5 that buys one Heavy bolter carries 4 Bolt rifles, not 5.
 *   npx tsx scripts/check_replaces_spelling_counts.ts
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
  const data: any = await (FACTION_LOADERS as any).space_marines();
  const u = data.units['Intercessor Squad'];
  const gi = u.option_groups.findIndex((g: any) => /Alternatively, for every 5/.test(g.header));
  const ci = u.option_groups[gi].choices.findIndex((c: any) => c.name === 'Heavy bolter');
  const profile = (optionQty: any): any => resolveUnitProfile(
    { id: 'e', unitName: 'Intercessor Squad', slot: u.slot, size: 5, mark: null, traits: [], optionQty, armory: [], powers: [], prayers: [], pacts: [], modelSizes: null } as any,
    u, { ...useArmyStore.getState(), data, traitPool: [] } as any, data);
  const counts = (r: any) => { const m = new Map<string, number>(); for (const g of r.weaponGroups) for (const w of g.weapons) m.set(w.name, g.countOverrides?.get(w.name) ?? g.count); return m; };
  const none = counts(profile({}));
  const one = counts(profile({ [gi]: { [ci]: 1 } }));
  ok(none.get('Bolt rifle - Bolt ammo') === 5, 'no swap: 5 Bolt rifles');
  ok(one.get('Bolt rifle - Bolt ammo') === 4 && one.get('Bolt rifle - Stalker ammo') === 4 && one.get('Bolt rifle - Assault ammo') === 4, 'one Heavy bolter: 4 Bolt rifles on every profile');
  ok(one.get('Heavy bolter') === 1, 'one Heavy bolter: 1x Heavy bolter');
  console.log(failed ? `${failed} FAILED` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
