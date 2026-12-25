/**
 * What an archetype's text demands is what the app enforces, for the main army AND for an allied detachment. Found 2026-12-25 by reading every
 * archetype beside its rule: The Swift Blade let slow units in, Artillery Company let a Basilisk in, Obeisance Phalanx took a Skorpekh Lord for a
 * Lord, The Heroes Path took three Shadowseers, Krumpa Kompany asked nobody for Mega armor, Destroyer Cult asked no Cryptek for a Skorpekh body,
 * Taghmata counted Skitarii as Troops, Einhyr Guard refused a Grimnyr, and "gain Objective secured!" reached nobody.
 *   npx tsx scripts/check_archetype_text_effects.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { getArchetypeRule } from '../src/engine/archetypes';
import { dataForArchetype } from '../src/engine/archetypes/dataPatch';
import { detachmentUnits } from '../src/engine/catalogue';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';
import { resolveStatValue } from '../src/lib/statPipeline';

type Any = any;
let bad = 0, n = 0;
const ok = (c: boolean, msg: string) => { n++; if (!c) { bad++; console.log('  WRONG ' + msg); } };
const entry = (u: Any, extra: Any = {}): Any => ({ id: u.name + Math.random(), unitName: u.name, slot: u.slot, size: u.models.reduce((a: number, m: Any) => a + m.min, 0) || 1,
  optionQty: {}, armory: [], traits: [], powers: [], prayers: [], ...extra });
const arm = (itemName: string) => ({ id: itemName, itemName, source: 'Armory', section: 'equipment', points: 1, isCharacter: false });

(async () => {
  const L = FACTION_LOADERS as Any, cache: Any = {};
  const get = async (k: string) => (cache[k] ??= await L[k]());
  const base: Any = { traitPool: [], alliedTraitPool: [], traits: {}, legacy: '', legacy2: '', alliedLegacy: '', hqMark: 'Undivided', engagement: 'pitched', pointLimit: 2000 };
  /** What the validator says about these units, as the main army and as the ally of another one. */
  const said = async (f: string, archetype: string, units: Any[], re: RegExp, allied: Any = {}) => {
    const d = dataForArchetype({ ...(await get(f)), allied }, archetype);
    const army = units.map(([name, extra]) => entry(d.units[name] ?? Object.values<Any>(allied).map(a => a.units[name]).find(Boolean), extra));
    const main = validateArmy({ ...base, faction: f, archetype, army }, d, null as Any);
    const hostKey = f === 'imperial_guard' ? 'space_marines' : 'imperial_guard';
    const h = { ...(await get(hostKey)) };
    h.allied = { ...(h.allied ?? {}), [f]: d };
    const asAlly = army.map(e => ({ ...e, factionSource: f, nestedFaction: e.factionSource }));
    const ally = validateArmy({ ...base, faction: hostKey, archetype: '', alliedFaction: f, alliedArchetype: archetype, army: asAlly }, h, d);
    return [main, ally].map(items => items.filter((i: Any) => i.type === 'error' && re.test(i.text)).map((i: Any) => i.text));
  };
  const both = async (what: string, wrong: boolean, f: string, a: string, units: Any[], re: RegExp, allied?: Any) => {
    const [m, y] = await said(f, a, units, re, allied);
    ok(m.length > 0 === wrong, `${a}, main army: ${what}: ${m[0] ?? 'nothing said'}`);
    ok(y.length > 0 === wrong, `${a}, allied: ${what}: ${y[0] ?? 'nothing said'}`);
  };

  await both('a Defiler (slow, no transport) is refused', true, 'chaos_space_marines', 'The Swift Blade', [['Defiler']], /Movement/);
  await both('Legionnaires may ride', false, 'chaos_space_marines', 'The Swift Blade', [['Legionnaires']], /Movement/);
  await both('a Basilisk (12") is refused', true, 'imperial_guard', 'Artillery Company', [['Basilisk']], /Movement/);
  await both('an Infantry Squad stays', false, 'imperial_guard', 'Artillery Company', [['Infantry Squad']], /Movement/);
  await both('a Skorpekh Lord is not a Lord', true, 'necrons', 'Obeisance Phalanx', [['Skorpekh Lord']], /at least 1 Lord/);
  await both('a Lord is', false, 'necrons', 'Obeisance Phalanx', [['Lord']], /requires at least 1/);
  await both('a Cryptek without the Skorpekh body', true, 'necrons', 'Destroyer Cult', [['Cryptek']], /Skorpekh body/);
  await both('a Cryptek with it', false, 'necrons', 'Destroyer Cult', [['Cryptek', { armory: [arm('Skorpekh body')] }]], /must be equipped/);
  await both('Nobz without Mega armor', true, 'orks', 'Krumpa Kompany', [['Nobz']], /Mega armor/);
  await both('Nobz with Mega armor', false, 'orks', 'Krumpa Kompany', [['Nobz', { armory: [arm('Mega armor')] }]], /Mega armor/);
  await both('a Grimnyr beside a Kâhl is legal', false, 'leagues_of_votann', 'Einhyr Guard', [['Grimnyr'], ['Kâhl']], /Einhyr Guard/);
  await both('no Kâhl', true, 'leagues_of_votann', 'Einhyr Guard', [['Grimnyr']], /at least 1 Kâhl/);
  await both('three Shadowseers', true, 'harlequins', 'The Heroes Path', [['Shadowseer'], ['Shadowseer'], ['Shadowseer']], /at least 1 Solitaire/);
  await both('one of each', false, 'harlequins', 'The Heroes Path', [['Shadowseer'], ['Death Jester'], ['Solitaire']], /requires at least 1/);
  await both('no Succubus', true, 'dark_eldar', 'Coordinated Raid', [['Dracon'], ['Haemonculus']], /at least 1 Succubus/);

  // The 25%: what counts is said by the archetype.
  const troops = async (f: string, a: string, units: Any[], allied: Any = {}) => {
    const d = dataForArchetype({ ...(await get(f)), allied }, a);
    const army = units.map(([name, extra]) => entry(d.units[name] ?? Object.values<Any>(allied).map(x => x.units[name]).find(Boolean), extra));
    return validateArmy({ ...base, faction: f, archetype: a, army }, d, null as Any).map((i: Any) => i.text.match(/: (\d+) of the \d+ pts/)?.[1]).find(Boolean);
  };
  const titan = await get('legio_titanicus');
  ok(await troops('adeptus_mechanicus', 'Taghmata', [['Skitarii Rangers']], { legio_titanicus: titan }) === '0', 'Taghmata: Skitarii count towards the 25%');
  ok(+(await troops('adeptus_mechanicus', 'Taghmata', [['Tech-thralls', { factionSource: 'legio_titanicus' }]], { legio_titanicus: titan }))! > 0, 'Taghmata: Tech-thralls do not count');
  ok(await troops('adeptus_mechanicus', 'Servitor Maniple', [['Skitarii Vanguard']]) === '0', 'Servitor Maniple: Skitarii count');
  const hh = await get('horus_heresy');
  for (const [f, a, own] of [['space_marines', 'Legion SM', 'Intercessor Squad'], ['chaos_space_marines', 'Legion CSM', 'Legionnaires']]) {
    ok(+(await troops(f, a, [['Legion Tactical Squad', { factionSource: 'horus_heresy' }]], { horus_heresy: hh }))! > 0, `${a}: the Legion Tactical Squad does not count`);
    if ((await get(f)).units[own]) ok(await troops(f, a, [[own]], { horus_heresy: hh }) === '0', `${a}: ${own} counts`);
  }

  // Abilities given, once each, and never "Objective secured!" to an ally.
  const notes = async (f: string, a: string, name: string, extra: Any = {}, asAlly = false) => {
    const d = dataForArchetype(await get(f), a);
    const e = entry(d.units[name], asAlly ? { ...extra, factionSource: f } : extra);
    const state = asAlly ? { ...base, faction: 'imperial_guard', archetype: '', alliedFaction: f, alliedArchetype: a, army: [e] } : { ...base, faction: f, archetype: a, army: [e] };
    const data = asAlly ? { ...(await get('imperial_guard')), allied: { [f]: d } } : d;
    return (resolveUnitProfile(e, d.units[name], state, data) as Any).injectedRuleNotes as string[];
  };
  for (const [f, a, unit] of [['space_marines', '1st Company', 'Honor Guard'], ['imperial_guard', 'Tempestus Scions', 'Captain'], ['orks', 'Krumpa Kompany', 'Boss'], ['necrons', 'Canoptek Court', 'Canoptek Wraiths'], ['tau_empire', 'Kroot Hunting Pack', 'Kroot Farstalkers']]) {
    ok((await notes(f, a, unit)).filter(x => /objective secured/i.test(x)).length === 1, `${a}: ${unit} has no "Objective secured!"`);
    if (f !== 'imperial_guard') ok(!(await notes(f, a, unit, {}, true)).some(x => /objective secured/i.test(x)), `allied ${a}: ${unit} has "Objective secured!"`);
  }
  ok(!(await notes('necrons', 'Canoptek Court', 'Cryptek')).includes('Objective secured!'), 'Canoptek Court: a Cryptek is no <Canoptek> unit');
  ok(['Infiltrate', 'Hunter', 'Stealth'].every(await notes('harlequins', 'The Heroes Path', 'Solitaire').then(x => (a: string) => x.includes(a))), 'The Heroes Path: the Solitaire lacks its abilities');
  ok(!(await notes('harlequins', 'The Heroes Path', 'Great Harlequin')).includes('Hunter'), 'The Heroes Path: the Great Harlequin is no HQ');
  ok((await notes('orks', 'Gretchin Revolutionary Committee', 'Banna Wava')).includes('Mob'), 'Gretchin Revolutionary Committee: the Banna Wava is a Grot');

  // Jungle Fighters: a save worse by 1, and the Heavy flamer beside the Lascannon.
  const ig = await get('imperial_guard'), jungle = dataForArchetype(ig, 'Jungle Fighters');
  const sv = (name: string) => { const u = jungle.units[name], e = entry(u), p: Any = resolveUnitProfile(e, u, { ...base, faction: 'imperial_guard', archetype: 'Jungle Fighters', army: [e] } as Any, jungle);
    return resolveStatValue(u.models[0].stats.SV, 'SV', { unit: u, marks: [], favouredLeader: false, traitStatMods: p.traitStatMods, equipMods: p.equipMods, traitEquipMods: p.traitEquipMods, optionStatMods: [], isEquipTarget: false } as Any).display; };
  ok(sv('Infantry Squad') === '6+' && sv('Preacher') === '-', `Jungle Fighters: saves ${sv('Infantry Squad')} and ${sv('Preacher')}`);
  let beside = 0;
  for (const u of Object.values<Any>(jungle.units)) u.option_groups.forEach((g: Any, gi: number) => {
    const had = ig.units[u.name].option_groups[gi];
    if (u.is_vehicle || !had.choices.some((c: Any) => c.name === 'Lascannon')) { ok(JSON.stringify(g) === JSON.stringify(had), `Jungle Fighters changed ${u.name}: ${g.header}`); return; }
    beside++;
    const ci = g.choices.findIndex((c: Any) => c.name === 'Heavy flamer');
    ok(ci >= 0 && g.choices[ci].points === 5 && u.weapons.some((w: Any) => w.name === 'Heavy flamer'), `Jungle Fighters: ${u.name} has no Heavy flamer for +5`);
    ok(had.choices.every((c: Any, i: number) => g.choices[i].name === c.name), `Jungle Fighters moved the choices of ${u.name}`);
    const cost = (e: Any) => computeUnitPoints(e, u, 'Jungle Fighters', 'Imperial Guard', 2000, '');
    if (g.constraint.type === 'one') ok(cost(entry(u, { optionQty: { [gi]: { [ci]: 1 } } })) - cost(entry(u)) === 5, `Jungle Fighters: the Heavy flamer of ${u.name} does not cost 5`);
  });
  ok(beside >= 6, `Jungle Fighters: only ${beside} lists offer a Lascannon`);
  ok(dataForArchetype(jungle, '').units['Infantry Squad'] === ig.units['Infantry Squad'], 'leaving Jungle Fighters does not give the datasheet back');

  // LIIVI opens the Vindicare and no other Assassin.
  const eldar = { ...(await get('eldar')), allied: { assassins: await get('assassins') } };
  const open = (a: string) => detachmentUnits(eldar, { ...base, faction: 'eldar', archetype: a, army: [] }, getArchetypeRule(a), []).Elites.filter((x: Any) => x.factionSource === 'assassins').map((x: Any) => x.name).join();
  ok(open('LIIVI') === 'Vindicare' && open('') === '', `LIIVI opens "${open('LIIVI')}", no archetype opens "${open('')}"`);

  console.log(bad ? `${bad} wrong of ${n}` : `OK  ${n} archetype rules hold for the main army and the ally`);
  process.exit(bad ? 1 : 0);
})();
