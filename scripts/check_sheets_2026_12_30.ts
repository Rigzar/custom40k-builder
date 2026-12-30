/**
 * Sheets of 2026-12-30: Adeptus Sororitas 1.6, Eldar 1.18, Harlequins (Great Harlequin, Solitaire), Imperial Navy 1.4, Inquisition 1.7, and the
 * tick boxes that are one printed list ("May be upgraded to one of the following: Priest, Psyker").
 * Run: npx tsx scripts/check_sheets_2026_12_30.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';
import { takenFromSameList } from '../src/engine/optionCaps';
type Any = any;
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const entry = (d: Any, name: string, optionQty: Any = {}, id = name): Any => ({ id, unitName: name, slot: d.units[name].slot, size: 1, optionQty, powers: [], armory: [], traits: [], pacts: [], mark: null });
  const state = (faction: string, army: Any[] = []): Any => ({ faction, archetype: '', legacy: '', traitPool: [], army, engagement: 'pitched', pointLimit: 2000 });
  const errors = (d: Any, faction: string, army: Any[]) => validateArmy(state(faction, army), d).filter((x: Any) => x.type === 'error').map((x: Any) => x.text).join(' | ');
  const live = (d: Any, faction: string, e: Any) => resolveUnitProfile(e, d.units[e.unitName], state(faction, [e]), d) as Any;

  const h: Any = await L['harlequins'](), GH = 'Great Harlequin';
  const gi = h.units[GH].option_groups.findIndex((g: Any) => /^May receive one of the following upgrades/.test(g.header));
  const at = (n: string) => h.units[GH].option_groups[gi].choices.findIndex((c: Any) => c.name === n);
  const gh = (n?: string, id?: string) => entry(h, GH, n ? { [gi]: { [at(n)]: 1 } } : {}, id);
  const cost = (e: Any) => computeUnitPoints(e, h.units[GH], '', 'Harlequins', 2000);
  ok(h.units[GH].models[0].stats.I === '6' && h.units['Solitaire'].models[0].stats.I === '6', 'Great Harlequin and Solitaire have Initiative 6');
  for (const n of ['Prince of Light', 'Queen of Shards', 'Veiled King']) ok(cost(gh(n)) === cost(gh()) + 5, `${n} costs 5`);
  const text = (n?: string) => JSON.stringify(live(h, 'Harlequins', gh(n)));
  const plain = live(h, 'Harlequins', gh());
  const rows = (p: Any) => (p.weaponGroups ?? p.weapons ?? []).flatMap((g: Any) => g.weapons ?? [g]);
  ok(!rows(plain).some((w: Any) => w.name === 'Shard strike'), 'no Shard strike before it is bought');
  ok(rows(live(h, 'Harlequins', gh('Queen of Shards'))).some((w: Any) => w.name === 'Shard strike' && /Extra Attack\(5\)/.test(w.abilities)), 'Queen of Shards brings the Shard strike');
  // What an upgrade adds to a weapon is kept beside the printed profile and joined to it by every screen.
  const king = live(h, 'Harlequins', gh('Veiled King')), has = (n: string) => (king.weaponTraitMap.get(n) ?? []).includes('Poison(2+)');
  ok(rows(king).some((w: Any) => w.range === '-') && rows(king).every((w: Any) => has(w.name) === (w.range === '-')), 'Veiled King: Poison(2+) on every melee weapon and not on the grenades');
  ok(/Furious Charge/.test(text('Prince of Light')), 'Prince of Light: Furious Charge is on the card');

  const inq: Any = await L['inquisition'](), I = 'Inquisitor', psy = 0, pri = 1;
  const u: Any = inq.units[I];
  ok(/psyker/.test(u.option_groups[psy].header) && /priest/.test(u.option_groups[pri].header), 'saved lists still find the psyker and the priest in their old places');
  ok(!!takenFromSameList(u, entry(inq, I, { [psy]: { __inline: 1 } }), pri), 'a psyker closes the priest');
  ok(!!takenFromSameList(u, entry(inq, I, { [pri]: { __inline: 1 } }), psy), 'a priest closes the psyker');
  ok(!takenFromSameList(u, entry(inq, I, { 2: { __inline: 1 } }), psy), 'the Inquisitor Lord closes neither');
  const both = errors(inq, 'Inquisition', [entry(inq, I, { [psy]: { __inline: 1 }, [pri]: { __inline: 1 } })]), one = errors(inq, 'Inquisition', [entry(inq, I, { [psy]: { __inline: 1 } })]);
  ok(/only one of these upgrades/.test(both) && !/only one of these upgrades/.test(one), 'a list saved with both is told, a list with one is not');
  const two = errors(inq, 'Inquisition', [entry(inq, I, {}, 'a'), entry(inq, I, { 2: { __inline: 1 } }, 'b')]);
  ok(/Inquisitor/.test(two) && two.length > errors(inq, 'Inquisition', [entry(inq, I)]).length, `an Inquisitor and an Inquisitor Lord together are one too many (${two.slice(0, 120)})`);

  const nav: Any = await L['imperial_navy']();
  const rt = (o: Any, id: string) => entry(nav, 'Rogue Trader', o, id);
  ok(/Rogue Trader/.test(errors(nav, 'Imperial Navy', [rt({}, 'a'), rt({ 1: { __inline: 1 } }, 'b')])), 'a Rogue Trader and a Majoris together are one too many');

  const e: Any = await L['eldar']();
  ok(!e.units['Wraithseer'].has_armory_access, 'the Wraithseer has no Armory');
  const gear = (x: Any) => ({ ...entry(e, x), armory: [{ id: 'g', itemName: e.armory_general.equipment.find((i: Any) => !i.category).name, source: 'General', section: 'equipment', points: 1 }] });
  ok(/may not buy from the Armory/.test(errors(e, 'Eldar', [gear('Wraithseer')])) && !/Armory/.test(errors(e, 'Eldar', [gear('Autarch')])), 'gear left on a saved Wraithseer is reported, on an Autarch it is not');
  // The same question for every datasheet: whoever has a way into the Armory keeps its gear, whoever has none is told.
  const { closedPurchases, mayBuyGear } = await import('../src/engine/closedArmory');
  const wrong: string[] = [];
  for (const k of Object.keys(L)) {
    const d: Any = await L[k](), item = [...d.armory_general.equipment, ...d.armory_general.weapons].find((i: Any) => !i.category), section = d.armory_general.equipment.includes(item) ? 'equipment' : 'weapons';
    if (item) for (const [key, x] of Object.entries(d.units) as Any[]) {
      const one: Any = { ...entry(d, key), armory: [{ id: 'g', itemName: item.name, source: 'General', section, points: 1 }] };
      const access = x.has_armory_access || x.champion_has_armory || x.armory_model_types?.length;
      if (access && closedPurchases(one, { ...state(d.faction ?? k, [one]) }, d).length) wrong.push(`${k}: ${x.name}`);
      if (!access && !mayBuyGear(one, x) && !closedPurchases(one, { ...state(d.faction ?? k, [one]) }, d).length) wrong.push(`${k}: ${x.name} (silent)`);
    }
  }
  ok(wrong.length === 0, `no datasheet with Armory access is told to give its gear back (${wrong.slice(0, 6).join('; ')})`);
  ok(e.units['Yncarne'].abilities.join(' ').includes('Greater Daemon,'), 'Yncarne: Greater Daemon');
  ok(/same activation/.test(e.units['Support Weapons'].abilities.join(' ')) && !/\+1 AT/.test(e.units['Support Weapons'].abilities.join(' ')), 'Vibro cannons: +1 Strength in the same activation, no AT');
  ok(/Wraithblades or Wraithguard/.test(e.units['Spiritseer'].abilities.join(' ')), 'Spiritseer: Spirit Guide');
  const s: Any = await L['adeptus_sororitas']();
  ok(/first Rally phase/.test(s.units['Living Saint'].abilities.join(' ')), 'Living Saint: the new Pious');
  console.log(fails ? `${fails} FAILED` : 'all ok');
  process.exit(fails ? 1 : 0);
})();
