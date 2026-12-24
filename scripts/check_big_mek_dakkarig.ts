/**
 * Orks 1.9: Big Mek Dakkarig. "Can not be selected without having a Big Mek in the army. Does not use up an HQ slot." One per Big Mek.
 * Also: it loads, is a Walker vehicle with vehicle equipment, takes one Kustom job (Walker list) and its weapons resolve.
 *   npx tsx scripts/check_big_mek_dakkarig.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeFreeSlotAdjustments, validateArmy } from '../src/engine/validators';
import { resolveUnitProfile } from '../src/engine/resolver';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['orks']();
  const u = d.units['Big Mek Dakkarig'];
  eq('the unit exists in the HQ list', [!!u, d.slot_to_units['HQ'].includes('Big Mek Dakkarig')], [true, true]);
  eq('Walker vehicle, 250 points, vehicle equipment', [u.unit_type, u.is_vehicle, u.min_cost, u.has_armory_access], ['Walker', true, 250, true]);
  eq('weapons from the sheet', u.weapons.map((w: Any) => w.name), ['Blitzkannon', 'Multi-busta launcha']);
  const kj = u.option_groups.find((g: Any) => /kustom job/i.test(g.header));
  eq('one Kustom job, the Walker list (no transport or non-walker jobs)', kj.choices.map((c: Any) => c.name), ['Da Booma', 'More Dakka', 'Press the Button', 'Shokka Hull', 'Stompamatic Pistons']);

  const mk = (name: string, i: number): Any => ({ id: name + i, unitName: name, slot: d.units[name].slot, size: 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  const st = (army: Any[]): Any => ({ army, traits: {}, traitPool: [], archetype: '', legacy: '', legacy2: '', legacy3: '', hqMark: '', engagement: 'pitched', pointLimit: 2000, faction: d.faction, alliedFaction: '', alliedArchetype: '', alliedLegacy: '', alliedTraitPool: [], alliedHqMark: '' });
  const rule: Any = getArchetypeRule('') ?? {};
  const free = (army: Any[]) => computeFreeSlotAdjustments(army, d, rule, st(army)).hq;
  eq('Big Mek + Dakkarig: one HQ slot is free', free([mk('Big Mek', 0), mk('Big Mek Dakkarig', 1)]), 1);
  eq('Dakkarig without a Big Mek: nothing is free', free([mk('Boss', 0), mk('Big Mek Dakkarig', 1)]), 0);
  eq('two Dakkarigs, one Big Mek: only one is free', free([mk('Big Mek', 0), mk('Big Mek Dakkarig', 1), mk('Big Mek Dakkarig', 2)]), 1);
  const refused = (army: Any[]) => (validateArmy(st(army), d) as Any[]).some(i => i.type === 'error' && /Dakkarig: can not be selected without Big Mek/.test(i.text));
  eq('a Dakkarig without a Big Mek is refused, with one it is fine', [refused([mk('Boss', 0), mk('Big Mek Dakkarig', 1)]), refused([mk('Big Mek', 0), mk('Big Mek Dakkarig', 1)])], [true, false]);

  const item = mk('Big Mek Dakkarig', 9);
  const r: Any = resolveUnitProfile(item, u, { ...st([item]) }, d);
  eq('the card shows both weapons', (r.weaponGroups ?? []).flatMap((g: Any) => g.weapons.map((w: Any) => w.name)).sort(), ['Blitzkannon', 'Multi-busta launcha']);
  process.exit(bad ? 1 : 0);
})();
