/**
 * GH#347-350 (Sororitas, one reporter, one session): four faces of "a rule the sheet states was read as something else".
 *   #347 The Holy Trinity priced and applied its three traits to the Crusaders only (a has_veteran_abilities gate, a Chaos Space Marine test).
 *   #348 Rites of Fire's range increase lived as a sentence; the weapon rows never changed.
 *   #349 A ward save granted "as long as she is within 3" of a mission objective" printed as the model's flat save (Dogmata 5+, really 6+).
 *   #350 "They do not pay points for any army traits" (Geminae Superia, Bound by Faith) was never read.
 * Run: npx tsx scripts/check_sororitas_gh347_350.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { legacyAllowedInSkirmish } from '../src/engine/skirmishRules';
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { wardSave } from '../src/lib/wardSave';
import { wardSaveIn } from '../src/engine/equipMods';
import { paysNoTraitPoints } from '../src/engine/textLimits';
import { validateArmy } from '../src/engine/validators';
type Any = any;
let fails = 0;
const ok = (c: boolean, m: string) => { if (!c) { fails++; console.log('FAIL', m); } else console.log('ok  ', m); };

(async () => {
  const L: Any = FACTION_LOADERS;
  const sor: Any = await L['adeptus_sororitas']();

  // #349
  ok(wardSave({ abilities: sor.units['Dogmata'].abilities }) === 6, 'Dogmata ward is 6+ (Shield of Faith), not the 5+ it has near an objective');
  ok(wardSave({ abilities: sor.units['Dogmata on Throne of Condemnation'].abilities }) === 6, 'Dogmata on Throne ward is 6+');
  ok(wardSaveIn('The Dogmata gets a 5+ ward saving throw as long as she is within 3" of a mission objective.') === null, 'a ward "as long as ... within 3" of an objective" is not a flat save');
  ok(wardSaveIn('The unit gains a 5+ ward saving throw while within 6" of a mission objective.') === null, 'a ward "while within 6"" is not a flat save');
  ok(wardSaveIn('The model gains a 6+ ward save against ranged attacks.') === null, 'a ward "against ranged attacks" is not a flat save');
  ok(wardSaveIn('The model gains a 5+ ward save. A Charge against its unit is a Disorderly Charge unless the unit is already in melee.') === 5, 'a plain grant is not tainted by the NEXT sentence');
  ok(wardSaveIn('The model receives the <Wildork> keyword and a 6+ ward saving throw. Melee hit rolls against vehicles receive a +1 bonus.') === 6, 'Wildork keeps its 6+');
  ok(wardSaveIn('Ward(4+)') === 4, 'Ward(4+) still read');

  // #348 (and Tau Blacklight Markers, the same shape)
  const rangeOf = async (fk: string, unit: string, trait: string, optionQty: Any, weapon: RegExp) => {
    const d: Any = await L[fk](); const u = d.units[unit];
    const at = (withTrait: boolean) => {
      const item: Any = { id: 'x', unitName: unit, slot: u.slot, size: u.default_size ?? 5, optionQty, armory: [], traits: withTrait ? [{ name: trait, points: 0 }] : [], powers: [], prayers: [], pacts: [] };
      const state: Any = { army: [item], traits: {}, traitPool: withTrait ? [trait] : [], archetype: null, legacy: null, legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null };
      const r: Any = resolveUnitProfile(item, u, state, d);
      return (r.weaponGroups ?? []).flatMap((g: Any) => g.weapons).filter((w: Any) => weapon.test(w.name)).map((w: Any) => `${w.name} ${w.range}`).join(' ; ');
    };
    return [at(false), at(true)];
  };
  let [b, w] = await rangeOf('adeptus_sororitas', 'Battle Sisters Squad', 'Rites of Fire', { 0: { 0: 1, 2: 1 } }, /flamer/i);
  ok(b === 'Flamer 9" ; Heavy flamer 9"' && w === 'Flamer 12" ; Heavy flamer 15"', `Rites of Fire: Flamer +3", Heavy flamer +6" (${b} -> ${w})`);
  [b, w] = await rangeOf('adeptus_sororitas', 'Dogmata on Throne of Condemnation', 'Rites of Fire', {}, /heavy flamer/i);
  ok(w === 'Twin heavy flamer 15"', `a Twin heavy flamer is a heavy flamer (${w})`);
  [b, w] = await rangeOf('tau_empire', 'Pathfinder Team', 'Blacklight Markers', {}, /markerlight/i);
  ok(b === 'Markerlight 36"' && w === 'Markerlight 48"', `Blacklight Markers: Markerlight +12" (${b} -> ${w})`);

  // #347, #350
  const priced = (names: string[]) => {
    const s = useArmyStore.getState() as Any;
    return Object.fromEntries(s.army.map((e: Any) => [e.unitName, computeUnitPoints(e, sor.units[e.unitName], s.archetype, sor.faction, s.pointLimit, s.legacy)]));
  };
  const build = () => { const st = useArmyStore.getState() as Any; st.clearArmy(); st.setData(sor); st.setEngagement('pitched'); st.setPointLimit(2500);
    for (const n of ['Living Saint', 'Geminae Superia', 'Battle Sisters Squad']) st.addUnit(n, sor.units[n].slot); return st; };
  const base: Any = priced([]); build(); const none: Any = priced([]);
  let st = build(); st.setTraitPool(['Rites of Fire', 'Shield of Aversion']);
  let p: Any = priced([]);
  ok(p['Geminae Superia'] === none['Geminae Superia'], `Geminae Superia pay nothing for army traits (${none['Geminae Superia']} -> ${p['Geminae Superia']})`);
  ok(p['Battle Sisters Squad'] === none['Battle Sisters Squad'] + 3 + 5, 'Battle Sisters still pay 3 + 5 for the two traits');
  st = build(); st.setLegacy('The Holy Trinity');
  const s: Any = useArmyStore.getState(); p = priced([]);
  ok(s.traitPool.length === 3, 'Holy Trinity sets its three traits');
  ok(p['Battle Sisters Squad'] === none['Battle Sisters Squad'] + 10, `Holy Trinity: a non-character unit pays a flat 10 (${none['Battle Sisters Squad']} -> ${p['Battle Sisters Squad']})`);
  ok(p['Living Saint'] === none['Living Saint'], 'Holy Trinity: a character pays nothing');
  ok(p['Geminae Superia'] === none['Geminae Superia'], 'Holy Trinity: Geminae Superia still pay nothing (Bound by Faith)');
  ok(s.army.find((e: Any) => e.unitName === 'Battle Sisters Squad').traits.length === 3, 'Holy Trinity: the squad carries all three traits');

  // The Legacy names the Traits, so no action may change them: battle type, hand edit, archetype (the pool used to depend on the order of the clicks)
  const pool = () => (useArmyStore.getState() as Any).traitPool as string[];
  const act = () => useArmyStore.getState() as Any;
  act().setTraitPool(['Shield of Aversion']); ok(pool().length === 3 && !pool().includes('Shield of Aversion'), 'Holy Trinity: a hand edit does not change the three traits');
  act().setEngagement('skirmish'); ok(pool().length === 3, 'Holy Trinity: Skirmish does not silently drop two of them');
  { const errs = (validateArmy(act(), sor) as Any[]).filter(i => i.type === 'error').map(i => i.text);
    ok(errs.some(t => /Holy Trinity.*not available in Skirmish/.test(t)), 'Holy Trinity in Skirmish is refused (author, 2026-12-24)');
    ok(!errs.some(t => /trait/i.test(t)), 'and it is not also reported as too many traits'); }
  ok(!legacyAllowedInSkirmish(sor, 'The Holy Trinity') && sor.legacies.filter((l: Any) => l.name !== 'The Holy Trinity').every((l: Any) => legacyAllowedInSkirmish(sor, l.name)), 'only The Holy Trinity is barred');
  ok(!legacyAllowedInSkirmish({ legacies: [{ name: 'X', desc: "Something. Can't be selected in Skirmish games." }] } as Any, 'X') && legacyAllowedInSkirmish({ legacies: [{ name: 'X', desc: 'One marker in Skirmish.' }] } as Any, 'X'), 'the phrase in the sheet bars a Legacy, a mention of Skirmish does not');
  act().setEngagement('pitched'); ok(pool().length === 3, 'Holy Trinity: three traits again in Pitched Battle');
  act().setArchetype(sor.archetypes[0].name); ok(pool().length === 3, `Holy Trinity: changing archetype (${sor.archetypes[0].name}) keeps them`);
  act().setArchetype(''); act().setLegacy(''); ok(pool().length === 0, 'leaving the Holy Trinity clears what it set');

  // an ALLIED Sororitas detachment with the Legacy: the same three traits and the same price
  const ig: Any = await L['imperial_guard']();
  act().clearArmy(); act().setData(ig); act().setEngagement('pitched'); act().setPointLimit(3000);
  act().setAlliedFaction('adeptus_sororitas'); act().setAlliedData(sor);
  for (const n of ['Battle Sisters Squad', 'Geminae Superia']) act().addUnit(n, sor.units[n].slot, 'adeptus_sororitas');
  const allied = (n: string) => act().army.find((e: Any) => e.unitName === n).traits as Any[];
  const sum = (n: string) => allied(n).reduce((t: number, x: Any) => t + x.points, 0);
  act().setAlliedLegacy('The Holy Trinity');
  ok(act().alliedTraitPool.length === 3 && allied('Battle Sisters Squad').length === 3 && sum('Battle Sisters Squad') === 10, 'allied Holy Trinity: three traits, 10 points on the squad');
  ok(sum('Geminae Superia') === 0, 'allied Holy Trinity: Geminae Superia pay nothing');
  ok(act().traitPool.length === 0, "allied Holy Trinity does not touch the main army's traits");
  act().setAlliedTraitPool(['Shield of Aversion']); ok(act().alliedTraitPool.length === 3, 'allied Holy Trinity: a hand edit does not change them');
  act().setAlliedLegacy(''); ok(act().alliedTraitPool.length === 0 && allied('Battle Sisters Squad').length === 0, 'leaving it clears the allied traits');

  // the reader finds exactly the one datasheet that says it
  const holders: string[] = [];
  for (const [fk, load] of Object.entries<Any>(L)) { let d: Any; try { d = await load(); } catch { continue; } for (const [n, u] of Object.entries<Any>(d.units ?? {})) if (paysNoTraitPoints(u)) holders.push(`${fk}/${n}`); }
  ok(holders.length === 1 && holders[0] === 'adeptus_sororitas/Geminae Superia', `only the Geminae Superia say it (${holders.join(', ')})`);

  console.log(fails ? `\n${fails} FAILED` : '\nall pass');
  process.exit(fails ? 1 : 0);
})();
