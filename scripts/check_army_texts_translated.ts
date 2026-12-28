/**
 * Every army rule, table and order the screens print exists in German, Spanish, Russian and Japanese: the Index rules with their tables (Acts of
 * Faith, Canticles, Animosity ...), the Daemonkin tables, the orders of the Guard's officers and the description of every archetype, Legacy and
 * Trait. Asked through the function the screens use. The Horus Heresy alpha books wait until they are final. Headings that are only proper names
 * stay as they are.
 */
import { FACTION_INDEX_RULES, ARCHETYPE_TABLES } from '../src/data/factionIndexRules';
import { IG_INFANTRY_ORDERS, IG_VEHICLE_ORDERS, IG_LEGACY_ORDERS } from '../src/engine/codex_imperial_guard/officerOrders';
import { localiseAbility, setRuleLanguage } from '../src/data/coreRules';
import { readFileSync, readdirSync, existsSync } from 'fs';
const all = new Map<string, string>();
const add = (text: string | undefined | null, where: string) => { if (text && /[a-z]{3,} [a-z]{2,}/.test(text) && !all.has(text)) all.set(text, where); };
for (const [f, rules] of Object.entries(FACTION_INDEX_RULES)) for (const r of rules) { add(r.text, `${f} / ${r.name}`); for (const m of r.more ?? []) add(m, `${f} / ${r.name}`); }
for (const t of Object.values(ARCHETYPE_TABLES).flat(2) as any[]) for (const l of t.lines ?? []) add(l, `table ${t.name}`);
for (const o of [...IG_INFANTRY_ORDERS, ...IG_VEHICLE_ORDERS, ...IG_LEGACY_ORDERS] as any[]) { add(o.when, `order ${o.name}`); add(o.effect, `order ${o.name}`); }
for (const f of readdirSync('data/parsed').filter(d => !/^(?:horus_heresy|legio_titanicus)/.test(d))) {
  const p = `data/parsed/${f}/archetypes.json`;
  if (existsSync(p)) for (const x of Object.values(JSON.parse(readFileSync(p, 'utf8'))).flat() as any[]) add(/ draft$/.test(x?.name ?? '') ? null : x?.desc, `${f} / ${x?.name}`);
}
/** The words that stay in English inside a translated text are the game's own names, so an unchanged text is an untranslated one. */
const isProper = (t: string) => t.replace(/:$/, '').trim().split(' ').every((w, i, all) => {
  const link = /^(?:of|the|and|to|in|for|a)$/;
  return (i > 0 && link.test(w)) || /^[A-Z][\w'’-]*$/.test(w) || (/^[A-Z][\w'’-]*,$/.test(w) && link.test(all[i + 1] ?? ''));
});
let bad = 0;
for (const lang of ['de', 'es', 'ru', 'ja'] as const) {
  setRuleLanguage(lang);
  for (const [text, where] of all) if (localiseAbility(text) === text && !isProper(text)) { bad++; if (bad < 40) console.log(`FAIL ${lang} ${where}: ${text.replace(/\s+/g, ' ').slice(0, 120)}`); }
}
if (all.size < 500) { bad++; console.log(`FAIL only ${all.size} texts were read`); }
console.log(bad ? `FAIL ${bad}` : `all pass: ${all.size} army texts are translated in four languages`);
process.exit(bad ? 1 : 0);
