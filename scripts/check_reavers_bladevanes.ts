/**
 * Dark Eldar Reavers are "equipped with: Bladevanes" and, since the 2026-12-03 sheet, the Reavers tab has the weapon row.
 * The card must list it once; a unit that buys the Skybike (which grants Bladevanes from the Armory) must not list it twice.
 *   npx tsx scripts/check_reavers_bladevanes.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['dark_eldar']();
  const u = d.units['Reavers'];
  eq('the unit has the Bladevanes row', u.weapons.filter((w: Any) => w.name === 'Bladevanes').length, 1);
  const mk = (name: string): Any => ({ id: name + '1', unitName: name, slot: d.units[name].slot, size: d.units[name].default_size || 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  const st = (army: Any[]): Any => ({ army, traits: {}, traitPool: [], archetype: '', legacy: '', legacy2: '', legacy3: '', hqMark: '', engagement: 'pitched', pointLimit: 2000, faction: d.faction, alliedFaction: '', alliedArchetype: '', alliedLegacy: '', alliedTraitPool: [], alliedHqMark: '' });
  const item = mk('Reavers');
  const r: Any = resolveUnitProfile(item, u, st([item]), d);
  const names = (r.weaponGroups ?? []).flatMap((g: Any) => g.weapons.map((w: Any) => w.name));
  eq('the card shows Bladevanes exactly once', names.filter((n: string) => n === 'Bladevanes').length, 1);
  console.log('weapons on the card:', names.join(', '));
  process.exit(bad ? 1 : 0);
})();
