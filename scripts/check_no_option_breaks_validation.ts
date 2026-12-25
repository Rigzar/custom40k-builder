/**
 * Resolving and validating are two separate code paths (the resolver builds the unit card, the validator builds the error list), so an
 * option can resolve correctly and still make the validator complain about a perfectly legal list, or the reverse (the Theyn of the
 * Hearthkyn Skyriggers resolved fine and the validator never saw it). This guard buys EVERY option choice of EVERY unit, one at a time, on
 * an otherwise empty list with a generous points limit, and fails on a NEW error the validator prints only because of that purchase.
 * Errors that only appear because the list has one unit and nothing else (missing mandatory slots, Troops minimums) exist in both runs and
 * cancel out. Today's exceptions are in scripts/baselines/option_validation.txt.
 *   npx tsx scripts/check_no_option_breaks_validation.ts            compare with the baseline
 *   npx tsx scripts/check_no_option_breaks_validation.ts --update   accept today's list (read it first)
 */
const mem: Record<string, string> = {};
(globalThis as any).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; }, removeItem: (k: string) => { delete mem[k]; } };
(globalThis as any).document = { documentElement: {}, addEventListener() {} }; (globalThis as any).window = { addEventListener() {} };
console.warn = () => {}; console.error = () => {};
import fs from 'node:fs';
import path from 'node:path';
import { FACTION_LOADERS } from '../src/data/loaders';
import { useArmyStore } from '../src/store/army';
import { rowsForGroup } from '../src/engine/swapPool';
import { validateArmy } from '../src/engine/validators';
type Any = any;
const S = () => useArmyStore.getState();
// What a single option bought on its own legitimately asks for next (a minimum number of picks, a prerequisite pick, a squad size) or what an
// army of one unit always lacks (a share of Troops, a minimum of Troops): not a symptom of anything.
const EXPECTED = /— pick #, # selected|needs one of .* selected first|# swaps?, only # allowed for squad|pts required \(#% of|Need at least # Troops|must be taken together/i;
const mask = (t: string) => t.replace(/\([0-9a-f]{6}\)/g, '(id)').replace(/\d+/g, '#');
(async () => {
  const found: string[] = []; let n = 0;
  for (const [faction, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const [uname, unit] of Object.entries<Any>(d.units)) {
      const groups: Any[] = unit.option_groups ?? [];
      const run = (q: Any, gate?: () => void, rows?: string[] | null) => {
        S().clearArmy(); S().setData(d); S().setEngagement('pitched'); S().setPointLimit(4000); if (gate) gate();
        S().addUnit(uname, unit.slot); const e0: Any = S().army[0]; if (!e0) throw new Error('addUnit failed');
        // An option for the Attack Bike needs an Attack Bike in the squad: the rows it is written for start with one model.
        for (const row of rows ?? []) if (S().army[0].modelSizes?.[row] === 0) S().updateModelSize(e0.id, row, 1, unit);
        if (q) S().updateUnit(e0.id, { optionQty: q } as Any);
        return new Set((validateArmy(S() as Any, d) as Any[]).filter(i => i.type === 'error').map(i => mask(i.text)));
      };
      const pre: Any = {}; groups.forEach((g, k) => { if (g.variant_link && !(g.choices ?? []).length) pre[k] = { __inline: 1 }; });
      groups.forEach((g, gi) => {
        if ((g.choices ?? []).length && (g.choices as Any[]).every((c: Any) => /^(Undivided|Khorne|Nurgle|Slaanesh|Tzeentch)$/i.test(c.name))) return;
        const gateOf = (c?: Any) => () => {
          if (g.requires_trait) useArmyStore.setState({ traitPool: [g.requires_trait] } as Any);
          const arch = g.requires_archetype ?? c?.requires_archetype; if (arch) S().setArchetype(arch);
          const leg = g.requires_legacy ?? c?.requires_legacy; if (leg) S().setLegacy(leg);
        };
        const items: Array<[string, Any, Any]> = (g.choices ?? []).length
          ? (g.choices as Any[]).map((c, ci) => [c.name, { [gi]: { [ci]: 1 } }, c] as [string, Any, Any])
          : [];
        for (const [label, q, c] of items) {
          n++;
          try {
            const gate = gateOf(c);
            const before = run(Object.keys(pre).length ? pre : null, gate, rowsForGroup(unit, g));
            const after = run({ ...pre, ...q }, gate, rowsForGroup(unit, g));
            for (const e of after) if (!before.has(e) && !EXPECTED.test(e)) found.push(`${faction} | ${uname} | g${gi} ${label} :: ${e.slice(0, 160)}`);
          } catch (ex: Any) { found.push(`${faction} | ${uname} | g${gi} ${label} :: THROWS ${String(ex.message).slice(0, 100)}`); }
        }
      });
    }
  }
  const lines = [...new Set(found)].sort();
  console.log(`bought ${n} option choices: ${lines.length} make the validator print a new error`);
  const BASE = path.join(process.cwd(), 'scripts', 'baselines', 'option_validation.txt');
  if (process.argv.includes('--update')) { fs.writeFileSync(BASE, lines.join('\n') + (lines.length ? '\n' : '')); console.log('baseline written'); process.exit(0); }
  const known = new Set((fs.existsSync(BASE) ? fs.readFileSync(BASE, 'utf8').split(/\r?\n/) : []).filter(Boolean));
  const fresh = lines.filter(l => !known.has(l));
  for (const l of [...known].filter(l => !lines.includes(l))) console.log('FIXED (remove from the baseline): ' + l);
  for (const l of fresh) console.log('NEW ' + l);
  console.log(fresh.length ? `\n${fresh.length} new` : '\nno new validator errors from a single option');
  process.exit(fresh.length ? 1 : 0);
})();
