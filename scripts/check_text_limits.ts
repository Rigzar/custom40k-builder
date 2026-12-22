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
import { textLimitsOf, pointsCap } from '../src/engine/textLimits';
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
  { // game-size caps: "For every 500 points of game size" floors, "For each STARTED 500 points" rounds up
    const unit = (header: string, name: string): Any => ({ name, option_groups: [{ header, choices: [] }] });
    const a = textLimitsOf(unit('For every 500 points of game size, one Abominant may be included in the army that does not take up an Elite slot.', 'Abominant'))[0] as Any;
    ok(a?.kind === 'free' && a.slot === 'elites' && a.anchor.points === 500 && a.anchor.started === false, 'GSC wording parses as a points anchor, not started');
    ok(pointsCap(a.anchor, 2750) === 5 && pointsCap(a.anchor, 3000) === 6, '"every 500 points" floors: 2750 -> 5, 3000 -> 6');
    const p = textLimitsOf(unit('For each started 500 points game size, one Plasmacyte may be taken without using up an Elite slot.', 'Plasmacyte'))[0] as Any;
    ok(p?.kind === 'free' && p.anchor.started === true && pointsCap(p.anchor, 2750) === 6, '"each started 500 points" rounds up: 2750 -> 6');
    const d = await load('genestealer_cults');
    fresh(d); S().setPointLimit(1000); for (let i = 0; i < 3; i++) S().addUnit('Abominant', 'Elites');
    ok(free(d).elites === 2, 'GSC at 1000 pts, 3 Abominants: 2 are free (1 per 500 points)');
    S().setPointLimit(1500); ok(free(d).elites === 3, 'at 1500 pts all 3 are free'); }
  { // named-unit anchors in the four wordings the sheets use
    const t = (h: string, n: string) => (textLimitsOf({ name: n, option_groups: [{ header: h, choices: [] }] } as Any)[0] ?? {}) as Any;
    ok(t('For each Magos, Archmagos, or Tech-Priest selection, one Servitor squad may be selected that does not occupy an Elite slot.', 'Servitors').anchor?.units?.length === 3, 'Servitors: three anchors, "squad" ignored in the subject');
    ok(t('For every unit of Commander or Ethereal, one Sub-Commander unit may be taken without using a HQ slot.', 'Sub-Commander').slot === 'hq', 'Sub-Commander wording parses');
    ok(t('1 unit of Ethereal Guard can be taken for each Ethereal. Does not occupy an HQ slot.', 'Ethereal Guard').anchor?.units?.[0] === 'Ethereal', 'Ethereal Guard wording parses');
    ok(t('For every Cryptek you may select a unit of Cryptothralls that take up no Elite-slot.', 'Cryptothralls').slot === 'elites', 'Cryptothralls wording parses');
    ok(t('For every Master Shaper or unit of Kroot Carnivores, one Kroot Shaper may be taken without using an Elite slot.', 'Kroot Shaper').anchor?.units?.join('|') === 'Master Shaper|Kroot Carnivores', 'Kroot Shaper: "unit of" is dropped from the anchor');
    ok(t('For every unit of Kroot Carnivores, one unit of Krootox Riders may be taken without using a Heavy Support slot.', 'Krootox Riders').slot === 'hs', 'Krootox Riders: "one unit of X" subject');
    const d = await load('tau_empire'); fresh(d); S().addUnit('Kroot Master Shaper', 'HQ'); S().addUnit('Kroot Shaper', 'Elites');
    ok(free(d).elites === 1, '"Master Shaper" in the sentence counts the unit "Kroot Master Shaper"'); }
  console.log(failures ? `\n${failures} FAILED` : '\nall passed');
  process.exit(failures ? 1 : 0);
})();
