/**
 * Migration map for src/engine/textLimits.ts. For every datasheet sentence the reader understands (unique / cap / free slot) it asks the
 * real engine whether the sentence is ENFORCED today, by building the army that breaks it. A line marked "NOT ENFORCED" is a rule that is
 * printed and does nothing; a line marked "per-unit code" is covered by an older hand-written function that can move to the reader once
 * both agree (add the unit to TEXT_DRIVEN, delete the function, rerun scratch snapshot diff). Report only: it never fails.
 *   npx tsx scripts/check_text_limits_shadow.ts
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy, computeFreeSlotAdjustments } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
import { textLimitsOf, textDriven } from '../src/engine/textLimits';
type Any = any;
const FACTIONS = ['chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus', 'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire', 'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins', 'leagues_of_votann', 'tyranids'];
const S = () => useArmyStore.getState();
const total = (f: Any) => (f.hq ?? 0) + (f.elites ?? 0) + (f.fa ?? 0) + (f.hs ?? 0);
(async () => {
  const rows: string[] = [];
  const tally: Record<string, number> = {};
  for (const faction of FACTIONS) {
    let d: Any; try { d = await (FACTION_LOADERS as Any)[faction](); } catch { continue; }
    const fresh = () => { S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(3000); };
    const hq = Object.entries<Any>(d.units).find(([, u]) => u.slot === 'HQ')?.[0];
    const free = () => { const st: Any = S(); return computeFreeSlotAdjustments(st.army, d, getArchetypeRule(st.archetype, st.legacy, st.legacy2, st.legacy3), st); };
    const sink = (skip: string | null) => { fresh(); for (const [n, u] of Object.entries<Any>(d.units)) { if (n === skip) continue; S().addUnit(n, u.slot); S().addUnit(n, u.slot); } return total(free()); };
    for (const [name, unit] of Object.entries<Any>(d.units)) {
      for (const lim of textLimitsOf(unit)) {
        let verdict: string;
        if (lim.kind === 'free') verdict = sink(null) !== sink(name) ? 'enforced' : 'NOT ENFORCED';
        else {
          fresh(); if (lim.kind === 'cap' && hq) S().addUnit(hq, 'HQ'); S().addUnit(name, unit.slot); S().addUnit(name, unit.slot);
          verdict = (validateArmy(S() as Any, d) as Any[]).some(i => i.type === 'error' && i.text.includes(name)) ? 'enforced' : 'NOT ENFORCED';
        }
        const by = textDriven(d.faction, name, lim.kind) ? 'text reader' : verdict === 'enforced' ? 'per-unit code' : '-';
        tally[`${lim.kind}/${verdict}`] = (tally[`${lim.kind}/${verdict}`] ?? 0) + 1;
        rows.push(`${lim.kind.padEnd(6)} ${verdict.padEnd(13)} ${by.padEnd(13)} ${faction} / ${name}`);
      }
    }
  }
  console.log(rows.sort().join('\n')); console.log('\n' + Object.entries(tally).sort().map(([k, v]) => `${v}  ${k}`).join('\n'));
  process.exit(0);
})();
