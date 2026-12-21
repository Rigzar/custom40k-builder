/**
 * The limit sentences a datasheet prints as a line with nothing to pick are read by ONE module (src/engine/textLimits.ts):
 *   Custodes Shield-Captain "Only one Shield-Captain per army." -> a second copy is an error
 *   Dark Eldar Court of the Archon / Kabalite Trueborn "For every ... selection, the army may include one X unit." -> one per HQ
 *   Imperial Guard Preacher "...one Preacher may be selected that does not occupy an Elite slot." -> a free Elite slot per HQ
 * and an archetype that lifts the cap (Dark Eldar "Trueborn Raid") still lifts it.
 *   npx tsx scripts/check_text_limits.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy, computeFreeSlotAdjustments } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
let failures = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) failures++; };
const S = () => useArmyStore.getState();
const load = (f: string) => (FACTION_LOADERS as Any)[f]() as Promise<Any>;
const fresh = (d: Any) => { S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(3000); };
const errs = (d: Any, re: RegExp) => (validateArmy(S() as Any, d) as Any[]).filter(i => i.type === 'error' && re.test(i.text)).map(i => i.text);
const free = (d: Any) => { const st: Any = S(); return computeFreeSlotAdjustments(st.army, d, getArchetypeRule(st.archetype, st.legacy, st.legacy2, st.legacy3), st); };
(async () => {
  { const d = await load('adeptus_custodes'); fresh(d);
    S().addUnit('Shield-Captain', 'HQ'); ok(errs(d, /Shield-Captain: only 1/).length === 0, 'one Shield-Captain is fine');
    S().addUnit('Shield-Captain', 'HQ'); ok(errs(d, /Shield-Captain: only 1/).length === 1, 'a second Shield-Captain is an error');
    fresh(d); S().addUnit('Shield-Captain', 'HQ'); S().addUnit('Shield-Captain on Jetbike', 'HQ');
    ok(errs(d, /Shield-Captain: only 1 allowed per army \(have 2\)/).length === 1, 'Shield-Captain + Shield-Captain on Jetbike share ONE cap (have 2)');
    fresh(d); S().addUnit('Shield-Captain on Jetbike', 'HQ'); ok(errs(d, /only 1/).length === 0, 'a lone Shield-Captain on Jetbike is fine');
    S().addUnit('Shield-Captain on Jetbike', 'HQ'); ok(errs(d, /only 1/).length === 1, 'two Jetbikes break the same cap');
  }
  { const d = await load('dark_eldar');
    for (const unit of ['Kabalite Trueborn', 'Court of the Archon']) {
      fresh(d); S().addUnit('Dracon', 'HQ'); S().addUnit(unit, 'Elites');
      ok(errs(d, new RegExp(unit + ': you may include')).length === 0, `1 Dracon + 1 ${unit}: no cap error`);
      S().addUnit(unit, 'Elites'); ok(errs(d, new RegExp(unit + ': you may include')).length === 1, `1 Dracon + 2 ${unit}: over the cap`);
      S().addUnit('Haemonculus', 'HQ'); ok(errs(d, new RegExp(unit + ': you may include')).length === 0, `2 HQ + 2 ${unit}: within the cap`);
    }
    fresh(d); S().addUnit('Dracon', 'HQ'); S().addUnit('Kabalite Trueborn', 'Elites'); S().addUnit('Kabalite Trueborn', 'Elites');
    S().setArchetype('Trueborn Raid'); ok(errs(d, /Kabalite Trueborn: you may include/).length === 0, 'Trueborn Raid lifts the Trueborn cap'); }
  { const d = await load('imperial_guard'); fresh(d);
    const hq = Object.entries<Any>(d.units).find(([, u]) => u.slot === 'HQ')![0];
    S().addUnit(hq, 'HQ'); S().addUnit('Preacher', 'Elites'); ok(free(d).elites === 1, 'HQ + Preacher: one Elite slot is free');
    S().addUnit('Preacher', 'Elites'); ok(free(d).elites === 1, 'HQ + 2 Preachers: still only one is free');
    S().addUnit(hq, 'HQ'); ok(free(d).elites === 2, '2 HQ + 2 Preachers: both free'); }
  { const d = await load('imperial_guard');
    // Commissar: "For each Infantry type unit selection, one Commissar ... does not occupy an Elite slot" -> follows the Infantry selections, not the HQ count.
    const elites = (nInf: number, nCom: number) => { fresh(d); S().setPointLimit(2000); S().addUnit('Captain', 'HQ');
      for (let i = 0; i < nInf; i++) S().addUnit('Infantry Squad', 'Troops'); for (let i = 0; i < nCom; i++) S().addUnit('Commissar', 'Elites'); for (let i = 0; i < 25; i++) S().addUnit('Atlas', 'Elites');
      const t = (validateArmy(S() as Any, d) as Any[]).map(x => x.text).find(x => /^Elites over maximum/.test(x)) ?? ''; const m = t.match(/\((\d+)\/\d+\)/); return m ? Number(m[1]) : NaN; };
    ok(elites(0, 2) - elites(0, 0) === 2, 'no Infantry selection: 2 Commissars both occupy an Elite slot');
    ok(elites(1, 2) - elites(1, 0) === 1, '1 Infantry Squad: 1 of 2 Commissars is free');
    ok(elites(3, 3) - elites(3, 0) === 0, '3 Infantry Squads: 3 Commissars are all free (more than the HQ count)'); }
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
