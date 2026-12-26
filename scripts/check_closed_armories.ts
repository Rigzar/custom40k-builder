/**
 * What a unit bought stays legal only while its army still opens the Armory it came from. Found 2026-12-26: in eleven codices a relic of one Legacy stayed
 * on the unit, paid and without a word, after changing to another; the Ulthwé, Goff and Evil Sunz relics were open to every Craftworld and Clan.
 * For every codex and both detachments: whatever the window sells is accepted, and is reported once the choice that opened it is gone. The Armory lent
 * by an archetype (Ynnari for Dark Eldar, Traitor Guard ...) and the Daemon weapon of "Path of Damnation" follow the same rule.
 *   npx tsx scripts/check_closed_armories.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
import { FACTION_LOADERS } from '../src/data/loaders';
import { archetypeArmorySource, closedPurchases } from '../src/engine/closedArmory';
import { getArchetypeRule } from '../src/engine/archetypes';
import { legionArmoryKeys } from '../src/engine/legionArmories';
import { stateFor } from '../src/engine/detachment';
import { legacyItemAllowed } from '../src/lib/legacyGate';
import { useArmyStore } from '../src/store/army';
import { validateArmy } from '../src/engine/validators';

type Any = any;
const S = () => useArmyStore.getState() as Any, L = FACTION_LOADERS as Any;
console.warn = () => {};
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; if (bad < 40) console.log('  WRONG ' + msg); } };
const HOST: Record<string, string> = { imperial_guard: 'space_marines' };

/** An army of `key`, or a host army with `key` as its ally; one unit that may buy. */
async function army(key: string, ally: boolean, unitName?: string) {
  const d = await L[key](); S().clearArmy();
  if (ally) { const host = HOST[key] ?? 'imperial_guard'; S().setData(await L[host]()); S().setAlliedFaction(key); S().setAlliedData(d); } else S().setData(d);
  const codex = () => (ally ? S().alliedData : S().data);
  const u: Any = unitName ? codex().units[unitName] : Object.values(codex().units).find((x: Any) => x.has_armory_access && x.is_character && !x.is_vehicle) ?? Object.values(codex().units).find((x: Any) => x.has_armory_access);
  if (!u) return null;   // nobody buys in this codex (Assassins)
  S().addUnit(u.name, u.slot, ally ? key : undefined);
  const side = ally ? 'setAllied' : 'set', id = S().army[0].id;
  return {
    codex, legacy: (l: string) => S()[side + 'Legacy'](l), archetype: (a: string) => S()[side + 'Archetype'](a), traits: (t: string[]) => S()[side + 'TraitPool'](t), side: ally ? 'ally' : 'main',
    entry: () => S().army[0], unit: u,
    buy: (source: string, section: string, itemName: string) => S().addArmoryItem(id, { id: String(Math.random()), source, section, itemName, points: 1, isCharacter: true }),
    empty: () => S().updateUnit(id, { armory: [] }),
    closed: () => closedPurchases(S().army[0], S(), S().data).map((a: Any) => a.itemName),
    told: () => validateArmy(S(), S().data, S().alliedData).filter((x: Any) => /can no longer be bought/.test(x.text)).length,
  };
}

(async () => {
  for (const key of Object.keys(L)) for (const ally of [false, true]) {
    const at = `${key}${ally ? ' as an ally' : ''}`;
    const a = await army(key, ally);
    if (!a?.entry()) continue;
    const c = a.codex();
    // Its own General Armory is never closed.
    for (const sec of ['weapons', 'equipment']) for (const i of c.armory_general[sec]) a.buy('General', sec, i.name);
    ok(a.closed().length === 0, `${at}: the General Armory is reported closed: ${a.closed().slice(0, 4).join(', ')}`); a.empty();
    const withArmory = c.legacies.filter((l: Any) => l.armory_key && c.armory_legions[l.armory_key] && !/Sundered/.test(l.name));   // there every unit has a Legion of its own
    for (const [i, l] of withArmory.entries()) {
      a.legacy(l.name); a.empty();
      const own = stateFor(a.entry(), S(), S().data);
      const allowed = legacyItemAllowed(c.legacies, [l.name]), other = withArmory[(i + 1) % withArmory.length], otherAllows = legacyItemAllowed(c.legacies, [other.name]);
      const sold = legionArmoryKeys(a.entry(), own, a.codex()).flatMap(k => ['weapons', 'equipment'].flatMap(sec => c.armory_legions[k][sec].map((x: Any) => ({ k, sec, x })))).filter(s => allowed(s.x));
      ok(sold.length > 0, `${at}, ${l.name}: opens no Armory`);
      for (const s of sold) a.buy(s.k, s.sec, s.x.name);
      ok(a.closed().length === 0, `${at}, ${l.name}: sells and reports as closed: ${a.closed().slice(0, 4).join(', ')}`);
      if (other === l) continue;
      a.legacy(other.name);
      const stays = sold.filter(s => s.k === other.armory_key && otherAllows(s.x)).map(s => s.x.name), gone = [...new Set(sold.map(s => s.x.name))].filter(x => !stays.includes(x)), shut = a.closed();
      ok(gone.every(x => shut.includes(x)), `${at}: after ${l.name} -> ${other.name} nothing says ${gone.filter(x => !shut.includes(x)).slice(0, 5).join(', ')} has to go`);
      ok(a.told() === (shut.length ? 1 : 0), `${at}: the army check does not report it`);
    }
  }
  // No relic marked for one Legacy is open to all of them.
  for (const [key, item, mine, others] of [['eldar', 'Fate Reader', 'Foresight of the Damned', 'Fieldcraft'], ['orks', 'Proper Killy', 'Goff', ''], ['orks', 'Fasta Than Yooz', 'Evil Sunz', '']] as const) {
    const d = await L[key](), arm = Object.values(d.armory_legions).flatMap((x: Any) => [...x.weapons, ...x.equipment]).find((x: Any) => x.name === item);
    const opens = d.legacies.filter((l: Any) => legacyItemAllowed(d.legacies, [l.name])(arm)).map((l: Any) => l.name);
    ok(opens.length === 1 && (!others || (opens[0] === mine && opens[0] !== others)), `${key}: ${item} (${arm?.desc}) is open to ${opens.join(', ')}`);
  }
  // An Armory an archetype opens.
  for (const key of Object.keys(L)) { const d = await L[key]();
    for (const { name } of d.archetypes ?? []) { const rule = getArchetypeRule(name), from = rule?.armoryOnlyFaction; if (!from || !L[from]) continue;
      for (const ally of [false, true]) {
        const a = (await army(key, ally))!; a.archetype(name); const lent = await L[from](); S().injectArchetypeArmory(lent, !!rule.grantsMarkPurchase, a.side);
        a.buy(archetypeArmorySource(name, lent.faction), 'equipment', lent.armory_general.equipment[0].name);
        ok(a.closed().length === 0, `${key}, ${name}: what it lends is reported closed`);
        a.archetype(''); S().injectArchetypeArmory(null, false, a.side);
        ok(a.closed().length === 1 && a.told() === 1, `${key}${ally ? ' (ally)' : ''}: ${lent.armory_general.equipment[0].name} of ${lent.faction} stays legal without ${name}`);
      } } }
  // Ynnari, whose Armory is printed in the Eldar codex.
  for (const key of ['eldar', 'dark_eldar']) for (const ally of [false, true]) {
    const a = (await army(key, ally))!, ynnari = (await L.eldar()).armory_legions.Ynnari; a.archetype('Ynnari'); S().injectLegionArmory('Ynnari', ynnari, a.side);
    ok(legionArmoryKeys(a.entry(), stateFor(a.entry(), S(), S().data), a.codex()).includes('Ynnari'), `${key}${ally ? ' (ally)' : ''}: Ynnari does not open its Armory`);
    for (const i of ynnari.equipment) a.buy('Ynnari', 'equipment', i.name);
    ok(a.closed().length === 0, `${key}${ally ? ' (ally)' : ''}: the Ynnari Armory is reported closed: ${a.closed().join(', ')}`);
    a.archetype(''); ok(a.closed().length === ynnari.equipment.length, `${key}${ally ? ' (ally)' : ''}: Ynnari items stay legal without the archetype`);
  }
  // Path of Damnation: "One model of the army must gain the "Demon weapon" equipment".
  const chaos = await L.chaos_space_marines(), demands = () => validateArmy(S(), S().data, S().alliedData).filter((x: Any) => x.type === 'error' && /Path of Damnation: one model/.test(x.text)).length;
  for (const ally of [false, true]) {
    const at = `Path of Damnation${ally ? ' (ally)' : ''}`, a = (await army('space_marines', ally, 'Lieutenant'))!, was = a.codex().armory_general;
    a.traits(['Path of Damnation']); S().injectDaemonWeapon(chaos, a.side);
    const abilities = [chaos.armory_general, ...Object.values(chaos.armory_marks)].flatMap((x: Any) => x.daemon_weapons ?? []);
    ok(a.codex().armory_general.daemon_weapons.length === abilities.length && abilities.length > 10, `${at}: sells ${a.codex().armory_general.daemon_weapons?.length} abilities, the Chaos Armories have ${abilities.length}`);
    ok(demands() === 1, `${at}: nobody has the Daemon weapon and nothing says so`);
    a.buy('General', 'equipment', 'Daemon weapon'); a.buy('General', 'daemon_weapons', 'Dark');
    ok(demands() === 0 && a.closed().length === 0, `${at}: the one Daemon weapon is not accepted`);
    S().addUnit('Lieutenant', 'HQ', ally ? 'space_marines' : undefined);
    S().addArmoryItem(S().army[1].id, { id: 'second', source: 'General', section: 'equipment', itemName: 'Daemon weapon', points: 0, isCharacter: true });
    ok(demands() === 1, `${at}: a second Daemon weapon is accepted`);
    a.traits([]); S().injectDaemonWeapon(null, a.side);
    ok(a.codex().armory_general === was && a.closed().length === 2, `${at}: without the Trait the army still sells it, or what was bought stays legal`);
  }
  console.log(bad ? `${bad} wrong of ${n}` : `OK  ${n} checks: what an Armory sold is reported once it closes, in every codex and both detachments`);
  process.exit(bad ? 1 : 0);
})();
