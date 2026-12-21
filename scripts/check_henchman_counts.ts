/** Henchman Warband: each weapon counts the specialists that carry it, never the whole warband (DemonGyro, Discord 2026-12-06).
 *  Compared as a SET (row order is the sheet's, not a rule). Also: with no Jokaero Weaponsmith no Jokaero weapon may appear, whatever case the sheet spells it in.
 *  The Missionary's Eviscerator (+6) is not expected: the sheet has no weapon profile for it on this datasheet (Known Issue ki-inq-henchman-eviscerator-profile-missing-01).
 *  npx tsx scripts/check_henchman_counts.ts */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnit } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
console.warn = () => {};
const want: Record<string, string> = {
  base: 'Arco flail=1, Chainsword=1, Las pistol=4, Paired shock chargers=2, Power sword=1',
  buy: 'Arco flail=1, Chainsword=1, Heavy bolter=1, Las pistol=4, Paired shock chargers=1, Power sword=1, Shock charger=1',
};
(async () => {
  let bad = 0;
  for (const fac of ['inquisition', 'imperial_navy']) {
    for (const mode of ['base', 'buy']) {
      const d: any = await (FACTION_LOADERS as any)[fac]();
      const S = () => useArmyStore.getState();
      S().clearArmy(); S().setData(d); S().setPointLimit(3000);
      S().addUnit('Henchman Warband', 'Troops');
      const id = S().army[0].id;
      for (const [n, q] of Object.entries({ Acolyte: 3, Servitor: 2, Missionary: 1, 'Arco-flagellant': 1, Crusader: 1 })) S().updateModelSize(id, n, q);
      if (mode === 'buy') { S().setOptionQty(id, 1, '__inline', 1); S().setOptionQty(id, 2, 0, 1); }
      const e = S().army[0]; const u = resolveUnit(e, S().data!)!;
      const r: any = resolveUnitProfile(e, u, S() as any, S().data!);
      const got = r.weaponGroups.flatMap((g: any) => g.weapons.map((w: any) => `${w.name}=${g.countOverrides?.get(w.name) ?? g.count}`)).sort().join(', ');
      if (/jokaero/i.test(got)) { bad++; console.log('FAIL', fac, mode, 'lists a Jokaero weapon with no Jokaero in the warband:', got); }
      if (got !== want[mode]) { bad++; console.log('FAIL', fac, mode, '\n  got ', got, '\n  want', want[mode]); }
    }
  }
  console.log(bad ? bad + ' FAILED' : 'ok');
  process.exit(bad ? 1 : 0);
})();
