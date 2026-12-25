/**
 * Buys EVERY option choice of EVERY unit of EVERY faction, one at a time, through the real store and the real resolver, and reports
 * the ones that change neither the unit's points nor its resolved profile: an option that does nothing is the commonest kind of bug report
 * ("I took X and nothing happened": a Theyn that was a list entry instead of the inline form, an armory item whose weapon the sheet dropped).
 * Many dead entries are legitimate text lines ("only one per army", "1 per 5 models", the choice that is already the default), so today's
 * list is the baseline (scripts/baselines/dead_options.txt) and the guard fails only on a NEW dead option or a NEW error.
 *   npx tsx scripts/check_every_option_changes_something.ts              compare with the baseline
 *   npx tsx scripts/check_every_option_changes_something.ts --update     accept today's list (review the diff first)
 *   npx tsx scripts/check_every_option_changes_something.ts <faction>    one faction, no comparison
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { rowsForGroup } from '../src/engine/swapPool';
import { resolveUnit, computeUnitPoints, effectiveArchetypeFor, factionForEntry, effectiveLegacyFor } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
type Any = any;
const FACTIONS = ['chaos_space_marines', 'chaos_daemons', 'space_marines', 'imperial_guard', 'adeptus_mechanicus', 'adeptus_custodes', 'adeptus_sororitas', 'grey_knights', 'inquisition', 'tau_empire', 'necrons', 'orks', 'eldar', 'dark_eldar', 'genestealer_cults', 'harlequins', 'leagues_of_votann', 'tyranids'];
const S = () => useArmyStore.getState();
const snap = (p: Any) => JSON.stringify(p, (k, v) => (k === 'pts' ? undefined : v));
(async () => {
  const dead: string[] = [], errs: string[] = []; let n = 0;
  const only = process.argv.slice(2).find(a => !a.startsWith('--'));
  for (const faction of FACTIONS) {
    if (only && only !== faction) continue;
    let d: Any; try { d = await (FACTION_LOADERS as Any)[faction](); } catch { continue; }
    for (const [uname, unit] of Object.entries<Any>(d.units)) {
      const groups: Any[] = unit.option_groups ?? [];
      const run = (q: Any, gate?: () => void, rows?: string[] | null) => {
        S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(4000); if (gate) gate();
        S().addUnit(uname, unit.slot); const e0: Any = S().army[0]; if (!e0) throw new Error('addUnit failed');
        // An option for the Attack Bike needs an Attack Bike in the squad: the rows it is written for start with one model.
        for (const row of rows ?? []) if (S().army[0].modelSizes?.[row] === 0) S().updateModelSize(e0.id, row, 1, unit);
        if (q) S().updateUnit(e0.id, { optionQty: q } as Any);
        const e: Any = S().army[0]; const u = resolveUnit(e, S().data!)!;
        const st: Any = S(); const pts = computeUnitPoints(e, u, effectiveArchetypeFor(e, st), factionForEntry(e, st.data!), st.pointLimit, effectiveLegacyFor(e, st));
        return { pts, snap: snap(resolveUnitProfile(e, u, st, st.data!)) };
      };
      let base: Any; try { base = run(null); } catch (ex: Any) { errs.push(`${faction} | ${uname} | base: ${String(ex.message).slice(0, 70)}`); continue; }
      const pre: Any = {}; groups.forEach((g, k) => { if (g.variant_link && !(g.choices ?? []).length) pre[k] = { __inline: 1 }; });
      groups.forEach((g, gi) => {
        // A group (or a choice) that only exists under an army trait, an archetype or a legacy is probed WITH that gate switched on, otherwise the
        // resolver drops it before it can do anything and the probe proves nothing.
        const gateOf = (c?: Any) => () => {
          const trait = g.requires_trait; if (trait) useArmyStore.setState({ traitPool: [trait] } as Any);
          const arch = g.requires_archetype ?? c?.requires_archetype; if (arch) S().setArchetype(arch);
          const leg = g.requires_legacy ?? c?.requires_legacy; if (leg) S().setLegacy(leg);
        };
        // The Mark of Chaos picker is not bought through optionQty (the card stores the mark on the entry), so probing it here proves nothing.
        if ((g.choices ?? []).length && (g.choices as Any[]).every(c => /^(Undivided|Khorne|Nurgle|Slaanesh|Tzeentch)$/i.test(c.name))) return;
        // an inline group (no choices): the toggle itself
        const items: Array<[string, Any]> = (g.choices ?? []).length ? (g.choices as Any[]).map((c, ci) => [c.name, { [gi]: { [ci]: 1 } }] as [string, Any]) : [['(inline) ' + String(g.header).slice(0, 50), { [gi]: { __inline: 1 } }]];
        for (const [label, q] of items) {
          n++;
          try {
            const ci0 = (g.choices ?? []).findIndex((c: Any) => c.name === label); const gate = gateOf(ci0 >= 0 ? g.choices[ci0] : undefined);
            const b = run(pre[gi] ? q : { ...pre, ...q }, gate, rowsForGroup(unit, g)); const a = run(pre[gi] ? null : (Object.keys(pre).length ? pre : null), gate, rowsForGroup(unit, g));
            if (a.pts === b.pts && a.snap === b.snap) dead.push(`${faction} | ${uname} | g${gi} ${label}`);
          } catch (ex: Any) { errs.push(`${faction} | ${uname} | g${gi} ${label}: ${String(ex.message).slice(0, 70)}`); }
        }
      });
    }
  }
  const lines = [...dead.map(x => 'DEAD ' + x), ...errs.map(x => 'ERROR ' + x)].sort();
  console.log(`probed ${n} option choices: ${dead.length} change nothing, ${errs.length} errors`);
  if (only) { console.log(lines.join('\n')); process.exit(0); }
  const fs = await import('node:fs'); const path = await import('node:path');
  const BASE = path.join(process.cwd(), 'scripts', 'baselines', 'dead_options.txt');
  if (process.argv.includes('--update')) { fs.writeFileSync(BASE, lines.join('\n') + '\n'); console.log('baseline written'); process.exit(0); }
  const known = new Set((fs.existsSync(BASE) ? fs.readFileSync(BASE, 'utf8').split(/\r?\n/) : []).filter(Boolean));
  const fresh = lines.filter(l => !known.has(l)); const fixed = [...known].filter(l => !lines.includes(l));
  for (const l of fixed) console.log('NOW CHANGES SOMETHING (remove from the baseline): ' + l);
  for (const l of fresh) console.log('NEW ' + l);
  console.log(fresh.length ? `\n${fresh.length} new` : '\nno new dead options');
  process.exit(fresh.length ? 1 : 0);
})();
