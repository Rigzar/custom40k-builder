/** Whatever GitHub runs must be IN the repository. scripts/ is git-ignored, so a script that works on the maintainer's PC can be missing there:
 *  the first run of the daily sheet watch (2026-12-24) died because fetch_docs.cjs and docx2txt.cjs had never been added.
 *  Starts at the workflows and package.json and follows every script or data file they name, through the scripts those use.
 *    node scripts/check_ci_scripts_tracked.cjs */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
process.chdir(path.join(__dirname, '..'));

const tracked = new Set(execFileSync('git', ['ls-files', 'scripts'], { encoding: 'utf8' }).split('\n').map(s => s.trim()).filter(Boolean));
// Private on purpose, and its absence is handled by the script that reads it.
const OPTIONAL = new Set(['scripts/_secret_sheets.json']);

const uncomment = (file, s) => (/\.ya?ml$/.test(file) ? s.replace(/(^|\s)#.*$/gm, '$1')
  : /\.json$/.test(file) ? s : s.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:'"`])\/\/.*$/gm, '$1'));
const seen = new Map();
const queue = ['package.json', ...fs.readdirSync('.github/workflows').map(f => `.github/workflows/${f}`),
  ...[...tracked].filter(f => /^scripts\/check_[^/]*\.(ts|cjs)$/.test(f))].map(f => [f, '']);
const missing = [];
for (let next; (next = queue.pop());) {
  const [file, from] = next;
  if (seen.has(file)) continue;
  seen.set(file, from);
  if (file.startsWith('scripts/') && !tracked.has(file) && !OPTIONAL.has(file)) { missing.push(`${file}, used by ${from}`); continue; }
  if (!fs.existsSync(file) || (file.startsWith('scripts/') && file.endsWith('.json'))) continue;
  const code = uncomment(file, fs.readFileSync(file, 'utf8'));
  for (const m of code.matchAll(/scripts\/[\w./-]+?\.(?:cjs|mjs|js|tsx?|json)\b/g)) queue.push([m[0], file]);
  if (file.startsWith('scripts/')) for (const m of code.matchAll(/(?:from|require\(|import\()\s*['"](\.\.?\/[^'"]+)['"]/g)) {
    const p = path.posix.join(path.posix.dirname(file), m[1]);
    if (!p.startsWith('scripts/')) continue;
    queue.push([[p, `${p}.ts`, `${p}.cjs`, `${p}.json`].find(x => tracked.has(x) || (fs.existsSync(x) && fs.statSync(x).isFile())) ?? p, file]);
  }
}
for (const m of missing.sort()) console.log(`  FAIL not in the repository: ${m}`);
console.log(missing.length ? `\n${missing.length} FAILURE(S): git add -f them` : `OK  ${seen.size} files that GitHub runs or reads are all in the repository`);
process.exit(missing.length ? 1 : 0);
