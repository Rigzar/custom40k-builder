/**
 * One text per rule. What the app explains on hover or tap, prints and exports is the text of the rulebook or of the codex:
 *  - a rule on a codex's Index tab is told with the Index text (never a shortened copy written by hand), in the five languages;
 *  - a Core rule is told with the rulebook's text (coreRules.generated.json);
 *  - and neither has a second translation in ruleDescriptions.<lang>.json, which would be shown in its place.
 *
 *   npx tsx scripts/check_rules_one_text.ts
 */
import { readFileSync } from 'node:fs';
import * as C from '../src/data/coreRules';
import { FACTION_INDEX_RULES } from '../src/data/factionIndexRules';

let bad = 0; const ok = (c: boolean, what: string) => { if (!c) { bad++; console.log('FAIL', what); } };
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9+]+/g, ' ').trim();
const index = new Map<string, string>();
for (const r of Object.values(FACTION_INDEX_RULES).flat()) { const k = r.name.trim().toLowerCase(); if (!index.has(k)) index.set(k, r.text); }

let told = 0;
for (const [key, entry] of Object.entries(C.RULES)) {
  ok(!!entry.description.trim(), `"${key}" has no text`);
  const sheet = index.get(key);
  // The Core Rules' own rules an Index repeats for its army (Ward, Fearless ...) keep the rulebook's text.
  if (!sheet || key in C.CORE_MODEL_ABILITIES || key in C.CORE_WEAPON_ABILITIES) continue;
  told++;
  ok(flat(entry.description).startsWith(flat(sheet)), `"${key}" is not told in the words of the Index: ${entry.description.slice(0, 90)}`);
  for (const lang of ['de', 'es', 'ru', 'ja']) {
    C.setRuleLanguage('en'); const en = C.indexWorded(key)!.split('\n');
    C.setRuleLanguage(lang); const lines = C.lookupRule(entry.name)!.description.split('\n');
    lines.forEach(l => ok(!en.includes(l) || l.trim().split(/\s+/).length < 5, `"${key}" has a line without its ${lang} translation: ${l.slice(0, 90)}`));
  }
  C.setRuleLanguage('en');
}
ok(told >= 34, `only ${told} rules are read from an Index, there were 34`);
for (const lang of ['es', 'ru', 'ja']) for (const k of Object.keys(JSON.parse(readFileSync(`src/data/ruleDescriptions.${lang}.json`, 'utf8'))))
  ok(!C.indexWorded(k), `ruleDescriptions.${lang}.json translates "${k}" a second time`);
ok(/from the HQ slot/.test(C.lookupRule('Mark of Tzeentch')!.description), 'Mark of Tzeentch: a Character model FROM THE HQ SLOT becomes a psyker');
ok(/Kerrunch/.test(C.lookupRule('Ramshackle')!.description), 'Ramshackle carries its table');
console.log(bad ? `FAIL ${bad}` : `all ok: ${told} codex rules told in the words of their Index, in five languages`);
process.exit(bad ? 1 : 0);
