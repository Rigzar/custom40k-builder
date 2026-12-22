// Runs every scripts/check_*.ts|cjs and compares the result with scripts/guards.baseline.json.
//   node scripts/run_guards.cjs                 run all, exit 1 on a NEW failure (CI)
//   node scripts/run_guards.cjs --only name     run the guards whose file name contains "name"
//   node scripts/run_guards.cjs --write-baseline  rewrite the baseline from this run (review the diff!)
//   GUARD_JOBS=6 sets how many run at once (default 4)
// The baseline lists guards that are KNOWN to fail (a sheet the author still has to fix) and guards that need files
// that are not in the repository (Codex/*.ods): those are skipped in CI, never silently passed locally.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const BASE = path.join(__dirname, 'guards.baseline.json');
const baseline = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : { known_failing: {}, needs_local_files: {} };
const args = process.argv.slice(2);
const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
const write = args.includes('--write-baseline');
const inCI = !!process.env.CI;
const jobs = Math.max(1, Number(process.env.GUARD_JOBS || 4));
const hasCodex = fs.existsSync(path.join(__dirname, '..', 'Codex'));

// `also_run` in the baseline lists guards whose file name does not start with check_ (the translation tests).
let files = [...fs.readdirSync(__dirname).filter(f => /^check_.*\.(ts|cjs)$/.test(f)), ...(baseline.also_run || [])].sort();
if (only) files = files.filter(f => f.includes(only));

const results = [];
function runOne(f) {
  return new Promise(resolve => {
    const isTs = f.endsWith('.ts');
    const cmd = isTs ? 'npx' : 'node';
    const a = isTs ? ['tsx', path.join('scripts', f)] : [path.join('scripts', f)];
    const t0 = Date.now();
    const p = spawn(cmd, a, { shell: process.platform === 'win32', cwd: path.join(__dirname, '..') });
    let out = '';
    p.stdout.on('data', d => (out += d)); p.stderr.on('data', d => (out += d));
    const timer = setTimeout(() => p.kill(), 240000);
    p.on('close', code => {
      clearTimeout(timer);
      const last = out.split('\n').map(x => x.trim()).filter(Boolean).pop() || '';
      resolve({ f, code, last: last.replace(/\s+/g, ' ').slice(0, 170), ms: Date.now() - t0 });
    });
  });
}

(async () => {
  const queue = files.filter(f => {
    if (inCI && baseline.needs_local_files[f]) { results.push({ f, skipped: true, why: baseline.needs_local_files[f] }); return false; }
    if (!inCI && !hasCodex && baseline.needs_local_files[f]) { results.push({ f, skipped: true, why: baseline.needs_local_files[f] }); return false; }
    return true;
  });
  let i = 0;
  await Promise.all(Array.from({ length: jobs }, async () => {
    while (i < queue.length) { const f = queue[i++]; const r = await runOne(f); results.push(r); process.stdout.write(r.code === 0 ? '.' : 'F'); }
  }));
  console.log('');
  const ran = results.filter(r => !r.skipped);
  const failing = ran.filter(r => r.code !== 0);
  const newFail = failing.filter(r => !baseline.known_failing[r.f]);
  const nowPass = ran.filter(r => r.code === 0 && baseline.known_failing[r.f]);
  const skipped = results.filter(r => r.skipped);
  if (write) {
    const kf = {}; for (const r of failing) kf[r.f] = baseline.known_failing[r.f] || r.last;
    fs.writeFileSync(BASE + '.tmp', JSON.stringify({ known_failing: kf, needs_local_files: baseline.needs_local_files }, null, 2) + '\n');
    fs.renameSync(BASE + '.tmp', BASE);
    console.log('baseline written:', Object.keys(kf).length, 'known failing');
    return;
  }
  console.log(`${ran.length} guards ran, ${ran.length - failing.length} passed, ${failing.length} failed (${failing.length - newFail.length} already known), ${skipped.length} skipped`);
  for (const r of nowPass) console.log(`NOW PASSES (remove from the baseline): ${r.f}`);
  for (const r of skipped) console.log(`skipped ${r.f}: ${r.why}`);
  for (const r of newFail) console.log(`NEW FAILURE ${r.f} (exit ${r.code}) :: ${r.last}`);
  if (newFail.length) process.exit(1);
  console.log('no new failures');
})();
