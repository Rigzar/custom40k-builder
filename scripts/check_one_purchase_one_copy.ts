/**
 * One purchase puts one copy of the weapon in the unit (GH#366: a Seeker missile showed as two, because its sentence and its `effect.grants_weapons`
 * each counted it), and a datasheet's own number for an Armory item ("Can get up to 4 Seeker missiles from the Armory.") is the limit, shared by the
 * datasheet's counter and the Armory window.
 * Run: npx tsx scripts/check_one_purchase_one_copy.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { armoryBuyers, copyLimit, reachesEveryBuyer, surplusCopies } from '../src/engine/armoryCopies';
import { optionGroupCap } from '../src/engine/optionCaps';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const entry = (u: Any, armory: Any[] = [], optionQty: Any = {}, size = u.default_size ?? 1): Any => ({ id: 'x', unitName: u.name, slot: u.slot, size, optionQty, powers: [], traits: [], pacts: [], mark: '', armory });
  const live = (f: string, d: Any, e: Any, u: Any = d.units[e.unitName]) => resolveUnitProfile(e, u, { faction: f, archetype: '', legacy: '', traitPool: [], army: [e], engagement: 'pitched', pointLimit: 2000 } as Any, d) as Any;
  const buy = (n: number, itemName: string, section = 'equipment'): Any[] => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, itemName, source: 'General Armory', section, points: 5, isCharacter: false }));

  let items = 0;
  for (const f of Object.keys(L)) {
    const d: Any = await L[f](), units = (Object.values(d.units) as Any[]).filter(u => u.has_armory_access || u.is_character || u.is_vehicle);
    for (const section of ['equipment', 'daemon_weapons']) for (const it of (d.armory_general?.[section] ?? []) as Any[]) {
      if (!it.effect?.grants_weapons?.length && !/\bgains? (?:an?|the)\b/i.test(it.desc ?? '')) continue;
      for (const u of units.filter(x => (it.category === 'vehicle') === !!x.is_vehicle)) {
        const e = entry(u, buy(1, it.name, section)), bought = [...(live(f, d, e, u).boughtWeapons as Map<string, number>)];
        if (!bought.length) continue;
        const want = reachesEveryBuyer(e.armory[0], it, u) ? Math.max(1, armoryBuyers(u, e)) : 1;
        items++;
        for (const [w, n] of bought) if (n !== want) ok(false, `${f}: one ${it.name} on ${u.name} is ${n} ${w}, not ${want}`);
        break;
      }
    }
  }
  ok(items >= 30, `${items} items that give a weapon, one copy each`);

  const tau: Any = await L['tau_empire'](), S = 'Seeker missile', shown = (d: Any, f: string, e: Any, w: string) => {
    const g = live(f, d, e).weaponGroups.find((x: Any) => x.weapons.some((r: Any) => r.name === w)); return g?.countOverrides?.get(w) ?? g?.count ?? 0; };
  for (const n of [1, 2]) ok(shown(tau, 'tau_empire', entry(tau.units['Devilfish'], buy(n, S)), S) === n, `Devilfish with ${n} bought shows ${n}`);
  ok(shown(tau, 'tau_empire', entry(tau.units['Sun Shark Bomber'], buy(1, S)), S) === 3, 'Sun Shark Bomber: its 2 and the one bought are 3');
  const item = (d: Any, n: string) => d.armory_general.equipment.find((a: Any) => a.name === n);
  const limit = (d: Any, u: string, n: string, qty: Any = {}, size = 1) => copyLimit(item(d, n), d.units[u], entry(d.units[u], [], qty, size));
  ok(limit(tau, 'Devilfish', S) === 2, 'Devilfish: 2, the limit of the item');
  ok(limit(tau, 'Barracuda Air Superiority Fighter', S) === 4, 'Barracuda: 4, the number of its datasheet');
  const over = (n: number) => surplusCopies(entry(tau.units['Barracuda Air Superiority Fighter'], buy(n, S)), tau.units['Barracuda Air Superiority Fighter'], tau);
  ok(over(4).length === 0 && over(5)[0]?.max === 4, 'Barracuda: the army check takes 4 and refuses 5');

  const sm: Any = await L['space_marines'](), I = 'Ironclad Dreadnought', H = 'Hunter-killer missile', u = sm.units[I], gi = u.option_groups.findIndex((g: Any) => /Hunter-killer missiles from the Armory/.test(g.header));
  const cap = (e: Any) => optionGroupCap(u, e, u.option_groups[gi], sm, []);
  ok(limit(sm, I, H) === 2 && limit(sm, I, H, { [gi]: { 0: 1 } }) === 1 && limit(sm, I, H, { [gi]: { 0: 2 } }) === 0, 'Ironclad: 2 in all, whichever window they come from');
  ok(cap(entry(u)) === 2 && cap(entry(u, buy(1, H))) === 1 && cap(entry(u, [], {}, 2)) === 4, 'Ironclad: its own counter goes by the same 2 per Dreadnought');
  const three = surplusCopies(entry(u, buy(1, H), { [gi]: { 0: 2 } }), u, sm)[0];
  ok(three?.n === 3 && three.max === 2, 'Ironclad: a saved list with 3 is told 3 of 2');
  console.log(fails ? `${fails} FAILED` : 'all passed');
  process.exit(fails ? 1 : 0);
})();
