/**
 * A weapon bought from the Armory is tagged `fromArmory` on the rows the card, the print and the battle view draw, and a
 * weapon the datasheet already lists is not. The Core Rules treat the two apart (a model fires all its datasheet weapons OR one
 * Armory weapon; only one Armory weapon gives extra attacks) - Sophtym, Discord 2026-12-03.
 *   npx tsx scripts/check_armory_weapon_tag.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { resolveUnitProfile } from '../src/engine/resolver';

console.warn = () => {};
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };

(async () => {
  const data: Any = await (FACTION_LOADERS as Any)['chaos_space_marines']();
  const u = data.units['Chaos Lieutenant'];
  const own = new Set(u.weapons.map((w: Any) => w.name));
  const arm: Any = (data.armory_general.weapons as Any[]).find(w => !w.profiles?.length && !own.has(w.name) && w.range);
  ok(!!arm, `an Armory weapon the Lieutenant does not own exists (${arm?.name})`);

  const mk = (armory: Any[]): Any => ({ id: 'x', unitName: 'Chaos Lieutenant', slot: u.slot, size: 1, mark: null, traits: [], optionQty: {}, armory, powers: [], prayers: [], pacts: [] });
  const rowsOf = (item: Any) => {
    const rp: Any = resolveUnitProfile(item, u, { ...useArmyStore.getState(), data, army: [item], traitPool: [] } as Any, data);
    return (rp.weaponGroups as Any[]).flatMap(g => g.weapons as Any[]);
  };

  const bare = rowsOf(mk([]));
  ok(bare.length > 0 && bare.every(w => !w.fromArmory), 'no purchase: no row is tagged');

  const bought = rowsOf(mk([{ id: 'a', itemName: arm.name, source: 'General', section: 'weapons', points: 5, isCharacter: true }]));
  const tagged = bought.filter(w => w.fromArmory).map(w => w.name);
  ok(tagged.length > 0 && tagged.every(n => n === arm.name || n.startsWith(arm.name + ' - ')), `the bought ${arm.name} is tagged (${tagged.join(', ')})`);
  ok(bought.filter(w => own.has(w.name)).every(w => !w.fromArmory), 'the datasheet weapons stay untagged');

  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
