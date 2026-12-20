// GH#343: a weapon an army Trait hands over (IG Heavy Infantry -> Krak grenades) must not carry the
// Armory's purchase restriction ("Only for Bikes"); that note is only meaningful when BOUGHT.
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
console.warn = () => {};
(async () => {
  const data: any = await (FACTION_LOADERS as any).imperial_guard();
  const u = data.units['Infantry Squad'];
  const krak = (traits: string[]) => {
    const r: any = resolveUnitProfile(
      { id: 'e', unitName: 'Infantry Squad', slot: u.slot, size: u.models?.[0]?.min ?? 10, mark: null, traits: traits.map(n => ({ name: n })), optionQty: {}, armory: [], powers: [], prayers: [], pacts: [], modelSizes: null } as any,
      u, { ...useArmyStore.getState(), data, traitPool: [] } as any, data);
    return r.weaponGroups.flatMap((g: any) => g.weapons).filter((w: any) => /krak/i.test(w.name));
  };
  const bad: string[] = [];
  if (krak([]).length) bad.push('Krak grenades appear without the trait');
  const rows = krak(['Heavy Infantry']);
  if (rows.length !== 1) bad.push(`Heavy Infantry gives ${rows.length} Krak grenade rows, expected 1`);
  else if (/only for/i.test(rows[0].abilities ?? '')) bad.push(`Krak grenades from Heavy Infantry say "${rows[0].abilities}"`);
  else if (rows[0].s !== '6' || rows[0].ap !== '-2') bad.push(`Krak profile changed: S${rows[0].s} AP${rows[0].ap}`);
  if (bad.length) { console.log('PROBLEMS\n' + bad.join('\n')); process.exit(1); }
  console.log('OK  Heavy Infantry hands over Krak grenades without the "Only for Bikes" purchase note');
  process.exit(0);
})();
