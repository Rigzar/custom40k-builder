/**
 * Alpha factions (the Horus Heresy books) are visible only to admins and Servitors. Proves an ordinary player is offered none of them
 * by the faction step or by the allied detachment picker of ANY faction, and that no screen builds a faction list of its own without
 * asking (2026-12-25: the allied picker and the Blood Ravens "I.O.U" pool both did, and players saw the draft books).
 * Engine rules may name an alpha faction (an archetype has to say which book it opens): they are not a list a player picks from. This
 * check used to complain about those too, so it was always red and a real leak looked like the usual noise.
 *   npx tsx scripts/check_alpha_visibility.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { CATEGORIES, visibleCategories, isAlphaFaction } from '../src/data/factionCatalog';
import { getAlliableWith } from '../src/data/alliedMatrix';

let f = 0;
const alphaKeys = CATEGORIES.flatMap(c => c.factions).filter(x => x.alpha).map(x => x.key);
if (alphaKeys.length < 2) { f++; console.log('  WRONG no alpha factions in the catalogue, the probe measures nothing'); }
const plain = visibleCategories(false).flatMap(c => c.factions).map(x => x.key);
for (const k of alphaKeys) {
  if (plain.includes(k)) { f++; console.log('  WRONG an ordinary player sees ' + k); }
  if (!visibleCategories(true).flatMap(c => c.factions).some(x => x.key === k)) { f++; console.log('  WRONG an admin or Servitor does not see ' + k); }
  if (!isAlphaFaction(k)) { f++; console.log('  WRONG isAlphaFaction(' + k + ') is false'); }
}
if (visibleCategories(false).some(c => c.factions.length === 0)) { f++; console.log('  WRONG an empty category is shown'); }
const nonAlpha = CATEGORIES.flatMap(c => c.factions).filter(x => !x.alpha).length;
if (plain.length !== nonAlpha) { f++; console.log(`  WRONG ordinary player sees ${plain.length} factions, expected ${nonAlpha}`); }
// the allied detachment picker, for every faction in the catalogue
let offered = 0, adminOffered = 0;
for (const { key } of CATEGORIES.flatMap(c => c.factions)) {
  const allies = getAlliableWith(key, undefined, false).map(o => o.key);
  offered += allies.length;
  for (const k of allies) if (alphaKeys.includes(k)) { f++; console.log(`  WRONG an ordinary ${key} player is offered ${k} as an ally`); }
  adminOffered += getAlliableWith(key, undefined, true).filter(o => alphaKeys.includes(o.key)).length;
}
if (!offered || !adminOffered) { f++; console.log('  WRONG the allied probe measures nothing'); }
// a screen that walks every loader or every faction name is a second, ungated list: it has to go through the catalogue's gate
const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : /\.(ts|tsx)$/.test(e.name) ? [path.join(d, e.name)] : []);
const ENUMERATES = /Object\.(?:keys|entries|values)\((?:FACTION_LOADERS|loaders|FACTION_NAMES)\b/;
let walked = 0;
for (const file of [...walk('src/components'), 'src/App.tsx']) {
  if (/AdminPanel\.tsx$/.test(file)) continue;   // admins only
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!ENUMERATES.test(line)) continue;
    walked++;
    if (line.includes('.find((') || line.includes('canSeeFaction(')) continue;   // .find = turning ONE name back into its key
    f++; console.log(`  WRONG ${file} lists every faction without canSeeFaction: ${line.trim().slice(0, 120)}`);
  }
}
if (!walked) { f++; console.log('  WRONG the screen scan found nothing to look at'); }
console.log(f ? `\n${f} FAILURE(S)` : `\nOK  ${alphaKeys.length} alpha factions hidden from ordinary players`);
process.exit(f ? 1 : 0);
