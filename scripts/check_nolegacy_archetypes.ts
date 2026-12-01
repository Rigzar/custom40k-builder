/**
 * GH#324: every archetype whose sheet says "May not select a Legacy" must carry `noLegacy: true` in the engine,
 * otherwise the Legacy picker is still offered (Brood Brothers and Gue'vesa were missing it).
 * npx tsx scripts/check_nolegacy_archetypes.ts
 */
import * as fs from 'fs';
import * as path from 'path';
import { getArchetypeRule } from '../src/engine/archetypes/index';

let failed = 0, seen = 0;
function walk(d: string) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { walk(p); continue; }
    if (f.name !== 'archetypes.json') continue;
    const j = JSON.parse(fs.readFileSync(p, 'utf8'));
    for (const a of j.archetypes ?? []) {
      if (!/(may not|cannot|can't)\s+(select|take|choose)[^.\n]*legacy/i.test(a.desc ?? '')) continue;
      seen++;
      const ok = getArchetypeRule(a.name)?.noLegacy === true;
      console.log((ok ? 'PASS ' : 'FAIL ') + p.split('parsed')[1] + ' | ' + a.name);
      if (!ok) failed++;
    }
  }
}
walk('data/parsed');
if (seen < 11) { console.log('FAIL the scan found only ' + seen + ' archetypes (expected 11+): the regex or the folder moved'); failed++; }
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
