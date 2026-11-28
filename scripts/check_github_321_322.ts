/**
 * GitHub #321 / #322 (Sophtym, 2026-11-28), through the validator the app really runs:
 *  #321 a Changecaster that Daemonkin brings into a CSM army, with Interdimensional Knowledge, may hold a power of a general discipline
 *       (the validator used to read the CSM disciplines for it, so its own Discipline of Change was "not accessible" too);
 *  #322 Whiteshields: a Platoon Command Squad and the squads linked to it are ONE Troops choice for the "one other Troops per Conscript Platoon" cap.
 *   npx tsx scripts/check_github_321_322.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy } from '../src/engine/validators';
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

  process.exit(bad ? 1 : 0);
})();
