/**
 * Sheets of 2026-12-24: Space Marines 1.22 (Assault Squad options), Knight Households 1.2 (abilities that sat in the unit type line),
 * Orks 1.10 (how long a Waaagh! lasts) and Core Rules 1.51 (Haywire).
 * Run: npx tsx scripts/check_sheets_2026_12_24.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { dropMissingChoices } from '../src/utils/armoryGuard';
import { lookupRuleGeneric } from '../src/data/coreRules';
import { validateArmy } from '../src/engine/validators';
import { itemFamily } from '../src/engine/itemFamilies';
import { allowsMultipleCopies, parseEquipMods } from '../src/engine/equipMods';
type Any = any;
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const sm: Any = await L['space_marines']();
  const u: Any = sm.units['Assault Squad'];
  const state: Any = { faction: 'Space Marines', archetype: '', legacy: '', traitPool: [], army: [], engagement: 'pitched', pointLimit: 2000 };
  const entry = (optionQty: Any, size = 10): Any => ({ id: 'a', unitName: u.name, slot: u.slot, size, optionQty, armory: [], traits: [], pacts: [], mark: null, modelSizes: { 'Assault Marine': size - 1, 'Assault Marine Sergeant': 1 } });
  const pts = (e: Any) => computeUnitPoints(e, u, '', 'Space Marines', 2000);
  const base = pts(entry({}));
  ok(base === 440, `ten Assault Marines cost 440 (${base})`);
  ok(pts(entry({ 2: { 0: 2 } })) === base + 6, 'two Flamers cost 3 each');
  ok(pts(entry({ 2: { 1: 2 }, 4: { 0: 2 } })) === base + 44, 'two Plasma pistols and two Eviscerators cost 11 each');
  ok(pts(entry({ 1: { 0: 6 }, 2: { 1: 2 }, 4: { 0: 2 } })) === base + 50, 'the six remaining models pay 1 each for the Heavy bolt pistol');
  const names = JSON.stringify(resolveUnitProfile(entry({ 2: { 1: 2 }, 4: { 0: 2 } }), u, { ...state, army: [] }, sm).weapons ?? resolveUnitProfile(entry({ 2: { 1: 2 }, 4: { 0: 2 } }), u, state, sm));
  ok(/Plasma pistol/.test(names) && /Eviscerator/.test(names), 'both weapons reach the resolved profile');
  const old = dropMissingChoices(entry({ 2: { 0: 1, 2: 1 }, 3: { __inline: 1 } }), u);
  ok(JSON.stringify(old.optionQty) === '{"2":{"0":1},"3":{"__inline":1}}', 'a saved pick of a choice the sheet no longer prints is dropped, the rest stays');
  const healthy = entry({ 2: { 0: 1 } });
  ok(dropMissingChoices(healthy, u) === healthy, 'a healthy entry is returned untouched');

  const kh: Any = await L['knight_households']();
  for (const n of ['Men-at-Arms', 'Royal Guard']) {
    ok(kh.units[n].unit_type === 'Infantry', `${n}: unit type is only Infantry`);
    ok(/Deflect, Parry/.test(kh.units[n].abilities.join(' ')), `${n}: Deflect and Parry are abilities`);
  }
  // The class, not just the two units: an ability name inside a unit type line is lost to every reader of either field.
  const TYPES = /^(infantry|jump pack|jump pack infantry|bike|jet ?bike|cavalry|beast|vehicle|walker|flyer|monster|monstrous creature|character|character model|super-heavy .*|gargantuan .*|open|fast|tank|artillery|swarm|skimmer|hover|transport|fortification|building|immobile|open-topped)$/i;
  const odd: string[] = [];
  for (const k of Object.keys(L)) { if (/horus|draft|legio/i.test(k)) continue; const d: Any = await L[k](); for (const x of Object.values(d.units) as Any[]) for (const t of String(x.unit_type ?? '').split(/,\s*/)) { const known = lookupRuleGeneric(t); if (t && !TYPES.test(t) && known && /deflect|parry|bodyguard|stealth|infiltrat|scout|fearless|deep strike|ambush|counter/i.test(t)) odd.push(`${k}/${x.name}: ${t}`); } }
  ok(odd.length === 0, `no ability is written inside a unit type line (${odd.join('; ')})`);

  ok(/end of the next battle round/.test(lookupRuleGeneric('Waaagh!')?.description ?? ''), 'Waaagh! lasts to the end of the next battle round');
  ok(/without any AT/.test(lookupRuleGeneric('Haywire')?.description ?? ''), 'Haywire: the penetrating hit has no AT from the weapon');
  // Dreadnought: the third swap of the sheet, with its two profiles
  const dr: Any = sm.units['Dreadnought'];
  const dn = JSON.stringify(resolveUnitProfile({ id: 'd', unitName: 'Dreadnought', slot: 'Elites', size: 1, optionQty: { 0: { 0: 1 }, 1: { 2: 1 } }, armory: [], traits: [], pacts: [], mark: null } as Any, dr, state, sm));
  ok(/Dreadfire flamer - Melta/.test(dn) && /Dreadfire flamer - Heavy flamer/.test(dn), 'Dreadnought: the Dreadfire flamer brings both profiles');

  // "Can not be taken together with other plagues" / "Limit one crest per model"
  const errors = (d: Any, faction: string, archetype: string, army: Any[]) => validateArmy({ ...state, faction, archetype, army }, d).filter((x: Any) => x.type === 'error').map((x: Any) => x.text).join(' | ');
  const hq = (d: Any, name: string, mark: string | null, armory: string[], id = name): Any => ({ id, unitName: name, slot: d.units[name].slot, size: 1, optionQty: {}, powers: [], traits: [], pacts: [], mark, armory: armory.map((itemName, i) => ({ id: id + i, itemName, section: 'equipment', pts: 0, source: '' })) });
  const csm: Any = await L['chaos_space_marines']();
  const plagues = (csm.armory_marks ? JSON.stringify(csm.armory_marks) : JSON.stringify(csm)).match(/other plagues/g)?.length ?? 0;
  ok(plagues >= 5, `five plagues exclude each other (${plagues})`);
  const family = (desc: string) => itemFamily({ name: 'x', desc } as Any);
  ok(family('Can not be taken together with other plagues.') === 'plague' && family('Limit one crest per model.') === 'crest' && family('Unique.') === null, 'the family is read from the sentence');
  const lov: Any = await L['leagues_of_votann']();
  const lovHq = Object.values(lov.units).find((x: Any) => x.slot === 'HQ' && x.has_armory_access) as Any;
  ok(/only one crest per model/.test(errors(lov, 'Leagues of Votann', '', [hq(lov, lovHq.name, null, ['Rampart crest', 'Weavefield crest'])])), 'two crests on one model are an error');
  ok(!/only one crest/.test(errors(lov, 'Leagues of Votann', '', [hq(lov, lovHq.name, null, ['Weavefield crest'])])), 'one crest is fine');

  // Abaddon's Chosen: four different Marks, the fifth HQ is free
  const lord = (i: number, m: string | null) => hq(csm, 'Chaos Lieutenant', m, [], 'l' + i);
  const ab = (marks: Array<string | null>) => /four HQ selections must each/.test(errors(csm, 'Chaos Space Marines', "Abaddon's Chosen", marks.map((m, i) => lord(i, m))));
  ok(!ab(['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch']), 'four Lords with the four Marks are legal');
  ok(!ab(['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch', 'Khorne']), 'a fifth HQ may repeat a Mark');
  ok(!ab(['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch', null]), 'a fifth HQ may go without a Mark');
  ok(ab(['Khorne', 'Nurgle', 'Slaanesh', 'Slaanesh']), 'four HQs with only three Marks are an error');
  ok(ab(['Khorne', 'Khorne', null]), 'two HQs that do not count are an error');

  const ig: Any = await L['imperial_guard']();
  const relic = [...JSON.stringify(ig).matchAll(/"name":"Regimental artefact".*?"desc":"(.*?[^\\])"/g)].map(m => m[1]);
  ok(relic.length > 0 && relic.every(allowsMultipleCopies), 'Regimental artefact can be taken multiple times');
  ok(parseEquipMods([{ name: 'Living vehicle', desc: 'The model gains the "Living vehicle" weapon and a WS value of 4+, unless it already has one.' }] as Any).statSets.WS === '4+', 'Living vehicle gives WS 4+');
  console.log(fails ? `${fails} FAILED` : 'all pass');
  process.exit(fails ? 1 : 0);
})();
