// Regression snapshots of the shared arithmetic (slot usage + validator messages, and every unit's resolved weapon rows).
//   node scripts/snap.cjs            compare with scripts/baselines/*, print what changed, exit 0
//   node scripts/snap.cjs --strict   same, exit 1 if anything changed (use when only code, not sheet data, changed)
//   node scripts/snap.cjs --update   rewrite the baselines (do this in the SAME commit as an intended change)
// A change in data/parsed (a sheet update) legitimately moves the baselines; a change in src/ that moves them is the one to read.
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const root = path.join(__dirname, '..');
const dir = path.join(__dirname, 'baselines');
const update = process.argv.includes('--update');
const strict = process.argv.includes('--strict');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'snap-'));
const run = (args, outFile) => {
  const r = spawnSync('npx', ['tsx', ...args], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 1 << 28 });
  if (r.status !== 0) { console.error('snapshot script failed', args.join(' '), (r.stderr || '').slice(-600)); process.exit(2); }
  if (outFile === null) return r.stdout;
};
const slotsNow = path.join(tmp, 'slots.json');
run(['scripts/snap_slots.ts', slotsNow]);
const profilesNow = spawnSync('npx', ['tsx', 'scripts/snap_profiles.ts'], { cwd: root, encoding: 'utf8', shell: process.platform === 'win32', maxBuffer: 1 << 28 });
if (profilesNow.status !== 0) { console.error('profiles snapshot failed', (profilesNow.stderr || '').slice(-600)); process.exit(2); }
const pairs = [['slots.json', fs.readFileSync(slotsNow, 'utf8')], ['profiles.txt', profilesNow.stdout]];
fs.mkdirSync(dir, { recursive: true });
let changed = 0;
for (const [name, now] of pairs) {
  const f = path.join(dir, name);
  if (update || !fs.existsSync(f)) { fs.writeFileSync(f + '.tmp', now); fs.renameSync(f + '.tmp', f); console.log('baseline written:', name); continue; }
  const before = fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n').split('\n');
  const after = now.replace(/\r\n/g, '\n').split('\n');
  const setB = new Set(before), setA = new Set(after);
  const removed = before.filter(l => !setA.has(l)), added = after.filter(l => !setB.has(l));
  if (!removed.length && !added.length) { console.log(`${name}: identical`); continue; }
  changed++;
  console.log(`${name}: ${removed.length} line(s) gone, ${added.length} new`);
  removed.slice(0, 8).forEach(l => console.log('  - ' + l.slice(0, 200)));
  added.slice(0, 8).forEach(l => console.log('  + ' + l.slice(0, 200)));
  if (removed.length > 8 || added.length > 8) console.log('  ... run with --update and `git diff` to see all');
}
if (strict && changed) process.exit(1);
