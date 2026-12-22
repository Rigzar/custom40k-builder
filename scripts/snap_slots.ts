// Written to scripts/baselines/slots.json by `node scripts/snap.cjs --update`; compared by `node scripts/snap.cjs`.
// Snapshot of the shared slot arithmetic over every faction: free-slot adjustments and every validator message for
// (a) a kitchen-sink army (2 of every unit) and (b) each unit alone with one HQ. Run before/after a change and diff.
// (the validator messages carry random roster ids, so they are replaced by (id) before comparing)
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { writeFileSync } from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { validateArmy, computeFreeSlotAdjustments } from '../src/engine/validators';
import { getArchetypeRule } from '../src/engine/archetypes';
type Any = any;
const FACTIONS = ['chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus', 'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire', 'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins', 'leagues_of_votann', 'tyranids'];
const S = () => useArmyStore.getState();
const out: Record<string, Any> = {};
(async () => {
  for (const faction of FACTIONS) {
    let d: Any; try { d = await (FACTION_LOADERS as Any)[faction](); } catch { continue; }
    const names = Object.keys(d.units);
    const state = (build: (n: string) => void) => {
      S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(3000); build('');
      const st: Any = S(); const rule = getArchetypeRule(st.archetype, st.legacy, st.legacy2, st.legacy3);
      let free: Any; try { free = computeFreeSlotAdjustments(st.army, d, rule, st); } catch (e: Any) { free = 'THROW ' + e.message; }
      let msgs: Any; try { msgs = (validateArmy(st, d) as Any[]).map(i => `${i.type}: ${i.text}`.replace(/\([0-9a-f]{6}\)/g, '(id)')).sort(); } catch (e: Any) { msgs = ['THROW ' + e.message]; }
      return { free, msgs };
    };
    out[faction + ' :: kitchen-sink'] = state(() => { for (const n of names) { S().addUnit(n, d.units[n].slot); S().addUnit(n, d.units[n].slot); } });
    const hq = names.find(n => d.units[n].slot === 'HQ');
    for (const n of names) out[`${faction} :: ${n}`] = state(() => { if (hq) S().addUnit(hq, 'HQ'); S().addUnit(n, d.units[n].slot); S().addUnit(n, d.units[n].slot); });
  }
  writeFileSync(process.argv[2], JSON.stringify(out, null, 1)); console.log('wrote', Object.keys(out).length, 'scenarios');
  process.exit(0);
})();
