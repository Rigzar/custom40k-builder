/**
 * The wiki is rebuilt when, and only when, something it is made of changed since the LIVE wiki was built (wiki/scripts/should-skip-build.sh).
 * It once compared only the last commit of a push, which is always the version banner: four pushes in a row never reached the wiki.
 *
 *   node scripts/check_wiki_rebuild.cjs
 */
const { spawnSync, execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const root = path.join(__dirname, '..');
let bad = 0;
const ok = (c, what) => { if (!c) { bad++; console.log('FAIL', what); } };

// A small repository with the real script and the real list, so the answer does not depend on this clone's history (CI clones one commit).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wiki-rebuild-'));
const git = (...a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const put = (f, s) => { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), s); };
const commit = msg => { git('add', '-A'); git('-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg); return git('rev-parse', 'HEAD'); };
const skipped = sha => spawnSync('sh', ['scripts/should-skip-build.sh'], { cwd: path.join(dir, 'wiki'), env: { ...process.env, VERCEL_GIT_PREVIOUS_SHA: sha } }).status === 0;
try {
  git('init', '-q'); git('config', 'core.autocrlf', 'false');
  for (const f of ['should-skip-build.sh', 'vendor.mjs']) put('wiki/scripts/' + f, fs.readFileSync(path.join(root, 'wiki/scripts', f), 'utf8').replace(/\r/g, ''));
  put('src/types/data.ts', '1'); put('src/data/changelog.ts', '1'); put('data/parsed/orks/armory/general.json', '1'); put('src/data/abilityTexts.es.json', '1');
  const live = commit('live wiki');
  ok(skipped(live), 'nothing changed: the build is skipped');
  put('src/data/changelog.ts', '2'); const banner = commit('banner');
  ok(skipped(live), 'only the banner changed: the build is skipped');
  put('data/parsed/orks/armory/general.json', '2'); commit('a price'); put('src/data/changelog.ts', '3'); const last = commit('banner again');
  ok(!skipped(live), 'a price changed two commits ago and the last commit is the banner: the wiki is built');
  ok(skipped(last), 'after that build, nothing is left to publish');
  put('src/data/abilityTexts.es.json', '2'); commit('a translation');
  ok(!skipped(last), 'a translated text alone rebuilds the wiki');
  put('wiki/src/pages/x.astro', '1'); const w = commit('wiki page');
  ok(!skipped(git('rev-parse', 'HEAD^')), 'a page of the wiki itself rebuilds it');
  ok(!skipped(''), 'no known live commit: build');
  ok(!skipped('0123456789012345678901234567890123456789'), 'a live commit older than the clone: build');
  ok(w && banner, 'commits');
} finally { fs.rmSync(dir, { recursive: true, force: true }); }

// Every path the wiki copies is in the list, and exists.
const list = execFileSync('node', [path.join(root, 'wiki/scripts/vendor.mjs'), '--list'], { cwd: path.join(root, 'wiki'), encoding: 'utf8' }).trim().split('\n');
for (const p of list) ok(fs.existsSync(path.join(root, p)), `wiki/scripts/vendor.mjs copies ${p}, which does not exist`);
ok(list.length > 30 && list.includes('data/parsed/orks') && list.includes('src/data/armoryColumns.ts'), 'the list names the data the wiki is built from');
console.log(bad ? `FAIL ${bad}` : `all ok: ${list.length} paths trigger a rebuild of the wiki`);
process.exit(bad ? 1 : 0);
