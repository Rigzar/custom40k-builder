/** What the crash screen sends to a PUBLIC issue: enough to reproduce the crash, never the player's texts, never a draft book.
 *    npx tsx scripts/check_crash_report.ts */
import { FACTION_LOADERS } from '../src/data/loaders';
import { CATEGORIES } from '../src/data/factionCatalog';
import { buildCrashReport, isDraftList } from '../src/lib/crashReport';
const fails: string[] = []; const ok = (c: unknown, m: string) => { if (!c) fails.push(m); };
(async () => {
  let drafts = 0, open = 0;
  for (const f of CATEGORIES.flatMap(c => c.factions)) {
    const load = (FACTION_LOADERS as Record<string, () => Promise<{ faction: string }>>)[f.key];
    if (!load) continue;
    const name = (await load()).faction;   // the store keeps this name, which is not always the catalogue's
    ok(isDraftList({ faction: name, army: [] }) === !!f.alpha, `${f.key} ("${name}") must ${f.alpha ? '' : 'not '}be treated as a draft`);
    if (f.alpha) { drafts++; ok(isDraftList({ faction: 'Orks', army: [{ factionSource: f.key }] }), `a unit from ${f.key} makes the list a draft`); } else open++;
  }
  ok(drafts >= 2 && open >= 19, `every book was looked at (${open} public, ${drafts} drafts)`);
  const e = new Error('x is `null` @someone');
  const state = { faction: 'Orks', armyName: 'SECRETNAME', pointLimit: 2000, army: [{ id: 'a', unitName: 'Boyz', customName: 'MYBOYZ', optionQty: {} }] };
  const r = buildCrashReport(e, 'at UnitCard', 'Boyz', state);
  ok(r.what.includes('"unitName":"Boyz"') && r.what.includes('at UnitCard'), 'the list and the place are in the report');
  ok(!/SECRETNAME|MYBOYZ/.test(JSON.stringify(r)), "the player's own names are not");
  ok(!r.what.includes('@') && r.what.split('```').length % 2 === 1, 'no mentions, and the code blocks stay closed');
  const draftName = 'Horus Heresy: Loyal Legions';
  const d = JSON.stringify(buildCrashReport(e, null, 'Praetor', { ...state, faction: draftName }));
  ok(!/Heresy|Praetor|Boyz/.test(d), 'a draft list sends the error alone');
  const big = buildCrashReport(e, null, 'x', { ...state, army: Array.from({ length: 900 }, (_, i) => ({ id: 'id' + i, unitName: 'Boyz', optionQty: { 0: { a: 1 } } })) });
  ok(big.what.length < 60000, 'the report fits in a GitHub issue');
  if (fails.length) { console.error('FAIL\n' + fails.join('\n')); process.exit(1); }
  console.log(`OK  ${open} public books, ${drafts} drafts kept out, player texts removed`);
  process.exit(0);
})();
