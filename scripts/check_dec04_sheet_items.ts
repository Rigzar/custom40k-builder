/**
 * 2026-12-04 sheets (Custodes 1.9, Orks 1.9, Space Marines 1.17), through the real resolver:
 *  - the Kill Rig can take a Kustom job like the Hunta Rig (its option_groups used to be empty);
 *  - the Death Watch "Digital weapons" is a melee WEAPON (S2, AP-4, D1, Extra Attack(1)) and shows up tagged as an Armory weapon;
 *  - the Armory Hand flamer / Pyre pistol are Pistol 2, Strength 3.
 *   npx tsx scripts/check_dec04_sheet_items.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeUnitPoints } from '../src/engine/points';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
const prof = (data: Any, item: Any) => resolveUnitProfile(item, data.units[item.unitName], { ...useArmyStore.getState(), data, army: [item], traitPool: [] } as Any, data) as Any;
const allWeapons = (rp: Any): Any[] => (rp.weaponGroups ?? []).flatMap((g: Any) => g.weapons);

(async () => {
  const orks: Any = await (FACTION_LOADERS as Any)['orks']();
  const kr = orks.units['Kill Rig'];
  const gi = kr.option_groups.findIndex((g: Any) => /Kustom job/i.test(g.header));
  ok(gi >= 0, 'Kill Rig has a "Can get one Kustom job" group');
  if (gi >= 0) {
    const ci = kr.option_groups[gi].choices.findIndex((c: Any) => c.name === 'More Dakka');
    const base: Any = { id: 'k', unitName: 'Kill Rig', slot: kr.slot, size: 1, mark: null, traits: [], optionQty: {}, armory: [], powers: [], prayers: [], pacts: [] };
    const withJob: Any = { ...base, optionQty: { [gi]: { [ci]: 1 } } };
    const a = prof(orks, base), b = prof(orks, withJob);
    ok(!JSON.stringify(a.optionAbilities ?? []).includes('More Dakka') && JSON.stringify(b.optionAbilities ?? []).includes('More Dakka'), 'taking More Dakka puts the ability on the Kill Rig');
    const pa = computeUnitPoints(base, kr, '', 'Orks', 1000), pb = computeUnitPoints(withJob, kr, '', 'Orks', 1000);
    ok(pb - pa === 15, `More Dakka costs 15 (got ${pb - pa})`);
  }

  // Every ORK VEHICLE that prints "Can get one Kustom job" must list the jobs (Battle Fortress had the line and no choices: DemonGyro, Discord).
  for (const [n, un] of Object.entries<Any>(orks.units)) {
    if (!un.is_vehicle) continue;
    const g = (un.option_groups ?? []).find((x: Any) => /Kustom job/i.test(x.header));
    if (g) ok(g.choices.length > 0, `${n} (vehicle) lists its Kustom jobs`);
  }

  // Unwise removed the line from the Kommandos datasheet (2026-12-04): no empty Kustom job group is left on it.
  ok(!(orks.units['Kommandos'].option_groups ?? []).some((x: Any) => /Kustom job/i.test(x.header)), 'Kommandos has no Kustom job group');

  const sm: Any = await (FACTION_LOADERS as Any)['space_marines']();
  const u = sm.units['Lieutenant'];
  const sel = (itemName: string, source: string, section: string) => ({ id: itemName, itemName, source, section, points: 5, isCharacter: true });
  const item: Any = { id: 'l', unitName: 'Lieutenant', slot: u.slot, size: 1, mark: null, traits: [], optionQty: {}, powers: [], prayers: [], pacts: [],
    armory: [sel('Digital weapons', 'Death Watch Armory', 'weapons'), sel('Hand flamer', 'General', 'weapons')] };
  const w = allWeapons(prof(sm, item));
  const dw = w.find(x => x.name === 'Digital weapons'), hf = w.find(x => x.name === 'Hand flamer');
  ok(!!dw && dw.type === 'Melee' && dw.ap === '-4' && /Extra Attack\(1\)/.test(dw.abilities ?? ''), 'Digital weapons resolves as a melee weapon with Extra Attack(1)');
  ok(!!dw?.fromArmory, 'Digital weapons is tagged as an Armory weapon');
  ok(!!hf && hf.type === 'Pistol 2' && String(hf.s) === '3', `Hand flamer is Pistol 2, S3 (got ${hf?.type} S${hf?.s})`);

  const ig: Any = await (FACTION_LOADERS as Any)['imperial_guard']();
  const pl = ig.units['Penal Legion Squad'];
  ok(JSON.stringify(pl.option_groups[0].choices.map((c: Any) => [c.name, c.points])) === JSON.stringify([['Close combat weapon and Las pistol', 1], ['Lasgun', 2]]), 'Penal Legion upgrades carry the sheet names and prices');
  const plItem = (ci: number): Any => ({ id: 'p', unitName: 'Penal Legion Squad', slot: pl.slot, size: 10, mark: null, traits: [], optionQty: { 0: { [ci]: 10 } }, armory: [], powers: [], prayers: [], pacts: [] });
  ok(allWeapons(prof(ig, plItem(1))).some(w => w.name === 'Lasgun') && allWeapons(prof(ig, plItem(0))).some(w => w.name === 'Las pistol'), 'Penal Legion: each upgrade still hands over its weapons');

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
