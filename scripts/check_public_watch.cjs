/** The sheet watch opens a PUBLIC issue and its fingerprint file is in a PUBLIC repository: neither may contain an unpublished draft book.
 *    node scripts/check_public_watch.cjs */
const fs = require('fs');
const path = require('path');
process.chdir(path.join(__dirname, '..'));
const alpha = [...fs.readFileSync('src/data/factionCatalog.ts', 'utf8').matchAll(/key: '([^']+)'[^}]*alpha: true/g)].map(m => m[1]);
const keys = Object.keys(JSON.parse(fs.readFileSync('scripts/baselines/sheet_rows.json', 'utf8')));
const list = fs.readFileSync('scripts/fetch_codex.cjs', 'utf8');
let secret = {};
try { secret = JSON.parse(fs.readFileSync('scripts/_secret_sheets.json', 'utf8')); } catch { /* not on GitHub, by design */ }
const bad = [];
if (!alpha.length || keys.length < 25) bad.push('nothing to check: the catalogue or the fingerprint file was not read');
for (const k of [...alpha, ...Object.keys(secret)]) {
  if (keys.includes(k)) bad.push(`${k} is in the fingerprint file`);
  if (new RegExp(`^\\s*${k}:\\s*\\[`, 'm').test(list)) bad.push(`${k} is in the public sheet list`);
}
for (const [id] of Object.values(secret)) if (list.includes(id)) bad.push('the address of a draft sheet is in the public list');
bad.forEach(b => console.log('  FAIL', b));
console.log(bad.length ? `${bad.length} failure(s)` : `OK, ${keys.length} public documents, ${alpha.length} drafts kept out`);
process.exit(bad.length ? 1 : 0);
