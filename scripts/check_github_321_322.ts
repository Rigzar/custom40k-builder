/**
 * GitHub #321 / #322 (Sophtym, 2026-11-28), through the validator the app really runs:
 *  #321 a Changecaster that Daemonkin brings into a CSM army, with Interdimensional Knowledge, may hold a power of a general discipline
 *       (the validator used to read the CSM disciplines for it, so its own Discipline of Change was "not accessible" too);
 *  #322 Whiteshields: a Platoon Command Squad and the squads linked to it are ONE Troops choice for the "one other Troops per Conscript Platoon" cap.
 *   npx tsx scripts/check_github_321_322.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy, getSlotUsage } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
import { resolveUnitProfile } from '../src/engine/resolver';
import { GENERAL_DISCIPLINES } from '../src/data/generalDisciplines';
type Any = any;
let bad = 0;
const eq = (l: string, a: unknown, b: unknown) => { if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('FAIL', l, JSON.stringify(a), '!=', JSON.stringify(b)); } else console.log('ok  ', l); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const baseState = (army: Any[], archetype: string, faction: string): Any => ({
    army, traits: {}, traitPool: [], archetype, legacy: '', legacy2: '', legacy3: '', hqMark: '', engagement: 'pitched', pointLimit: 3000,
    faction, alliedFaction: null, alliedArchetype: '', alliedLegacy: '', alliedTraitPool: [], alliedHqMark: '', campaignTraitBonus: 0,
  });

  // ── #321 ──
  const csm: Any = await L['chaos_space_marines']();
  const cd: Any = await L['chaos_daemons']();
  csm.allied = { ...(csm.allied ?? {}), chaos_daemons: { slot_to_units: cd.slot_to_units, units: cd.units, armory_general: cd.armory_general, armory_marks: cd.armory_marks, armory_legions: cd.armory_legions } };
  const genDisc = Object.keys(GENERAL_DISCIPLINES).find(d => d !== 'General' && GENERAL_DISCIPLINES[d].some((p: Any) => p.name !== 'Smite'))!;
  const genPower = GENERAL_DISCIPLINES[genDisc].find((p: Any) => p.name !== 'Smite')!.name;
  const changeDisc = Object.keys(cd.disciplines).find(d => /change/i.test(d) && !/only/i.test(d)) ?? Object.keys(cd.disciplines).find(d => /change/i.test(d))!;
  const changePower = (cd.disciplines[changeDisc][0] as Any).name;
  const mkCc = (powers: Any[], ik: boolean): Any => ({
    id: 'cc', unitName: 'Changecaster', slot: 'Elites', size: 1, optionQty: {}, mark: 'Tzeentch', factionSource: 'chaos_daemons',
    armory: ik ? [{ id: 'ik', itemName: 'Interdimensional Knowledge', source: 'Mark of Tzeentch', section: 'equipment', points: 10, isCharacter: true }] : [], traits: [], powers, prayers: [], pacts: [],
  });
  const psyErrors = (powers: Any[], ik: boolean) =>
    validateArmy(baseState([mkCc(powers, ik)], 'Daemonkin', csm.faction), csm, null)
      .filter((f: Any) => f.type === 'error' && /cannot access|not a psyker|discipline/i.test(String(f.text)));
  console.log('disciplines:', genDisc, '/', genPower, '|', changeDisc, '/', changePower);
  eq('Changecaster (Daemonkin) holds a power of its own discipline of Change', psyErrors([{ disciplineName: changeDisc, powerName: changePower }], false).length, 0);
  eq('Changecaster (Daemonkin) with Interdimensional Knowledge may hold a general power', psyErrors([{ disciplineName: genDisc, powerName: genPower }], true).length, 0);

  // ── #322 ──
  const ig: Any = await L['imperial_guard']();
  const unit = (id: string, unitName: string, extra: Any = {}): Any => ({ id, unitName, slot: ig.units[unitName].slot, size: ig.units[unitName].models?.[0]?.min ?? 1, optionQty: {}, armory: [], traits: [], powers: [], prayers: [], pacts: [], ...extra });
  const troopErrors = (army: Any[]) => validateArmy(baseState(army, 'Whiteshields', ig.faction), ig, null).filter((f: Any) => f.type === 'error' && /Whiteshields|Troop/i.test(String(f.text)) && /other Troop/i.test(String(f.text)));
  const platoon = [
    unit('cip', 'Conscript Infantry Platoon'),
    unit('pcs', 'Platoon Command Squad'),
    unit('is1', 'Infantry Squad', { platoonId: 'pcs' }), unit('is2', 'Infantry Squad', { platoonId: 'pcs' }),
  ];
  eq('Whiteshields: a PCS with two linked Infantry Squads is one other Troops choice', troopErrors(platoon).length, 0);
  eq('the same squads NOT linked are three other choices (one per Conscript Platoon is exceeded)', troopErrors(platoon.map(u => ({ ...u, platoonId: undefined }))).length > 0, true);

  // ── Warbuggy: the crewed guns keep the sheet's names, and the counts still attach (ki-warbuggy-grot-gunner-names-01) ──
  const orks: Any = await L['orks']();
  const wb = orks.units['Warbuggy'];
  const names = wb.option_groups.flatMap((g: Any) => g.choices.map((c: Any) => c.name));
  for (const n of ['Squig launcha with Grot Gunner', 'Shokk rifle with Grot Gunner', 'Big shoota with Grot Gunner', 'Twin-linked big shoota with Grot Gunner']) eq(`Warbuggy option "${n}"`, names.includes(n), true);
  const wbItem = (optionQty: Any): Any => ({ id: 'w', unitName: 'Warbuggy', slot: wb.slot, size: 1, optionQty, mark: null, armory: [], traits: [], powers: [], prayers: [], pacts: [] });
  const wbState = (item: Any): Any => ({ ...baseState([item], '', orks.faction) });
  const crewedIdx = wb.option_groups[2].choices.findIndex((c: Any) => c.name === 'Big shoota with Grot Gunner');
  const smallIdx = wb.option_groups[1].choices.findIndex((c: Any) => c.name === 'Big shoota');
  const both = wbItem({ 1: { [smallIdx]: 1 }, 2: { [crewedIdx]: 1 } });
  const pf: Any = resolveUnitProfile(both, wb, wbState(both), orks);
  eq('a small Big shoota plus a crewed one is two Big shootas', pf.weaponGroups.flatMap((g: Any) => g.weapons.filter((w: Any) => w.name === 'Big shoota').map((w: Any) => g.countOverrides?.get(w.name) ?? g.count)), [2]);

  // ── Entourage with Daemons nested in a Chaos Space Marines ally (DemonGyro, Discord 2026-11-28): the Herald is free next to a Greater Daemon of its god ──
  const smData: Any = await L['space_marines']();
  const nestData: Any = { ...smData, allied: { chaos_space_marines: { faction: csm.faction, slot_to_units: csm.slot_to_units, units: csm.units, allied: { chaos_daemons: { slot_to_units: cd.slot_to_units, units: cd.units } }, armory_general: csm.armory_general, armory_marks: csm.armory_marks, armory_legions: csm.armory_legions } } };
  const ne = (id: string, unitName: string, extra: Any = {}): Any => ({ id, unitName, slot: 'HQ', size: 1, optionQty: {}, mark: null, armory: [], traits: [], powers: [], prayers: [], pacts: [], ...extra });
  const nested = (id: string, n: string) => ne(id, n, { factionSource: 'chaos_space_marines', nestedFaction: 'chaos_daemons' });
  const hqAllied = (army: Any[]) => getSlotUsage(army, nestData, 'HQ', getArchetypeRule('') as Any, 'chaos_space_marines', true, 'pitched');
  for (const [g, h] of [['Great Unclean One', 'Poxbringer'], ['Keeper of Secrets', 'Infernal Enrapturess'], ['Bloodthirster', 'Bloodmaster'], ['Lord of Change', 'Changecaster']]) eq(`nested ally: ${g} + ${h} = 1 HQ`, hqAllied([nested('g', g), nested('h', h)]), 1);
  eq('nested ally: a Herald of another god is not free', hqAllied([nested('g', 'Bloodthirster'), nested('h', 'Poxbringer')]), 2);
  eq('nested ally: a lone Herald is 1 HQ', hqAllied([nested('h', 'Poxbringer')]), 1);
  const ownRule: Any = getArchetypeRule('Daemonkin');
  const own = (id: string, n: string) => ne(id, n, { factionSource: 'chaos_daemons', ownArmy: true });
  const cdOwnData: Any = { ...csm, allied: { chaos_daemons: { slot_to_units: cd.slot_to_units, units: cd.units } } };
  eq('Daemonkin (own army): Great Unclean One + Poxbringer = 1 HQ', getSlotUsage([own('g', 'Great Unclean One'), own('h', 'Poxbringer')], cdOwnData, 'HQ', ownRule, undefined, false, 'pitched'), 1);

  process.exit(bad ? 1 : 0);
})();
