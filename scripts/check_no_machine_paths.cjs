/** No tracked script may carry a path from one person's computer ("C:/Users/<name>/..."): it works on that disk and fails everywhere else, which is
 *  how check_all_psykers.cjs went red only in CI (Linux). Build paths from __dirname instead.
 *    node scripts/check_no_machine_paths.cjs */
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const files = execSync('git ls-files scripts src', { cwd: root, encoding: 'utf8' }).split('\n').filter(f => /\.(cjs|mjs|js|ts|tsx)$/.test(f))
  .filter(f => fs.existsSync(path.join(root, f)));   // a file deleted and not committed yet is still in the list
const RE = /[A-Za-z]:[\\/]+Users[\\/]+[A-Za-z0-9._-]+[\\/]/;
let bad = 0;
for (const f of files) {
  if (f === 'scripts/check_no_machine_paths.cjs') continue;
  const lines = fs.readFileSync(path.join(root, f), 'utf8').split('\n');
  lines.forEach((l, i) => { if (RE.test(l)) { bad++; console.log(`  ${f}:${i + 1}: ${l.trim().slice(0, 120)}`); } });
}
console.log(bad ? `\n${bad} machine path(s)` : 'OK  no script carries a path from one computer');
process.exit(bad ? 1 : 0);
