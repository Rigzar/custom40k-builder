/**
 * Have the authors changed a public sheet or rules document since the app was last brought up to date with it?
 *
 * `fetch_codex.cjs` answers that on a PC that holds the Codex/ copies. GitHub does not have them, so what we have already read is kept as
 * a short fingerprint of every row, tab by tab, in scripts/baselines/sheet_rows.json. A row that is not there is new or edited, and its text is
 * shown; the fingerprint itself carries no rules text.
 *
 *   node scripts/watch_sheets.cjs                     download everything, print what changed (exit 1 when something did)
 *   node scripts/watch_sheets.cjs --report <file>     also write it as Markdown (the daily job on GitHub opens an issue with it)
 *   node scripts/watch_sheets.cjs --cached            reuse the copies already in .codex-live/
 *   node scripts/watch_sheets.cjs --update [keys...]  mark the LOCAL Codex/ copies as read: run it when a sheet's changes are in the app
 *
 * The sheet list is the one written in fetch_codex.cjs. The unpublished drafts are not in it, and must never be: the issue is public.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const X = require('xlsx');
process.chdir(path.join(__dirname, '..'));

const BASE = 'scripts/baselines/sheet_rows.json';
const CACHE = '.codex-live';
const args = process.argv.slice(2);
const opt = n => args.includes(n);
const reportFile = opt('--report') ? args[args.indexOf('--report') + 1] : null;
const only = args.filter(a => !a.startsWith('--') && a !== reportFile);

/** [key, google id, local name, kind]. Read from the text of the two download scripts, so nothing kept outside the repository can get in. */
const sheets = [...fs.readFileSync('scripts/fetch_codex.cjs', 'utf8').matchAll(/^\s*([a-z_]+):\s*\['([A-Za-z0-9_-]+)',\s*'([^']+)'\]/gm)].map(m => [m[1], m[2], m[3], 'spreadsheets']);
const docs = [...fs.readFileSync('scripts/fetch_docs.cjs', 'utf8').matchAll(/id: '([^']+)', local: 'Codex\/([^']+)'/g)].map(m => [m[2].replace(/\.docx$/, ''), m[1], m[2], 'document']);
const all = [...sheets, ...docs].filter(s => !only.length || only.includes(s[0]));
const ext = kind => (kind === 'document' ? 'docx' : 'ods');
const linkOf = (id, kind) => `https://docs.google.com/${kind === 'document' ? 'document' : 'spreadsheets'}/d/${id}/edit`;

const squash = s => String(s).replace(/\s+/g, ' ').trim();
const mark = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 7);

/** { tab: [row text] }, in the sheet's order. Spacing is not a change. */
function read(file, kind) {
  if (kind === 'document') {
    const text = execFileSync('node', ['scripts/docx2txt.cjs', file], { encoding: 'utf8', maxBuffer: 1 << 26 });
    return { text: text.split('\n').map(squash).filter(Boolean) };
  }
  const wb = X.readFile(file);
  return Object.fromEntries(wb.SheetNames.map(n => [n.trim(), X.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', blankrows: false, raw: false })
    .map(r => squash(r.map(squash).join(' | ').replace(/( \| )+$/, ''))).filter(r => r && !/^[| ]+$/.test(r))]));
}
const prints = tabs => Object.fromEntries(Object.entries(tabs).map(([t, rows]) => [t, rows.map(mark).join(' ')]));
const save = data => fs.writeFileSync(BASE, '{\n' + Object.keys(data).sort().map(k => ` ${JSON.stringify(k)}: {\n` +
  Object.keys(data[k]).map(t => `  ${JSON.stringify(t)}: ${JSON.stringify(data[k][t])}`).join(',\n') + '\n }').join(',\n') + '\n}\n');

const download = ([key, id, , kind]) => new Promise(done => {
  const dest = path.join(CACHE, `${key}.${ext(kind)}`);
  if (opt('--cached') && fs.existsSync(dest)) return done(dest);
  const part = dest + '.part';
  execFile('curl', ['-sL', '--retry', '3', '--retry-all-errors', '--max-time', '90', '-o', part, `https://docs.google.com/${kind}/d/${id}/export?format=${ext(kind)}`], () => {
    const good = fs.existsSync(part) && fs.readFileSync(part).subarray(0, 2).toString('latin1') === 'PK';
    if (good) fs.renameSync(part, dest); else fs.rmSync(part, { force: true });
    done(good ? dest : null);
  });
});

async function main() {
  const known = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
  if (opt('--update')) {
    for (const [key, , local, kind] of all) {
      const f = path.join('Codex', local);
      if (!fs.existsSync(f)) { console.log(`  no local copy: Codex/${local}`); process.exitCode = 1; continue; }
      known[key] = prints(read(f, kind));
    }
    save(known);
    return console.log(`${all.length} documents marked as read.`);
  }

  fs.mkdirSync(CACHE, { recursive: true });
  const files = new Map(), queue = [...all];
  await Promise.all(Array.from({ length: 5 }, async () => { for (let s; (s = queue.shift());) files.set(s[0], await download(s)); }));

  const out = [], failed = [];
  for (const [key, id, , kind] of all) {
    const file = files.get(key);
    if (!file) { failed.push(key); continue; }
    const tabs = read(file, kind), old = known[key] ?? {};
    const lines = [];
    for (const [t, rows] of Object.entries(tabs)) {
      if (!(t in old)) { lines.push({ t, note: 'new tab', rows: rows.slice(0, 3) }); continue; }
      const before = new Map(); for (const h of old[t].split(' ').filter(Boolean)) before.set(h, (before.get(h) ?? 0) + 1);
      const fresh = rows.filter(r => { const h = mark(r), n = before.get(h) ?? 0; if (n) before.set(h, n - 1); return !n; });
      const gone = [...before.values()].reduce((a, b) => a + b, 0);
      if (fresh.length || gone) lines.push({ t, note: `${fresh.length} new or edited, ${gone} old no longer there`, rows: fresh });
    }
    for (const t of Object.keys(old)) if (!(t in tabs)) lines.push({ t, note: 'tab removed', rows: [] });
    if (lines.length) out.push({ key, link: linkOf(id, kind), lines });
  }

  const clip = r => (r.length > 300 ? r.slice(0, 300) + '…' : r).replace(/[`@]/g, '');
  const md = out.map(b => `### [${b.key}](${b.link})\n` + b.lines.map(l => `- **${l.t}**: ${l.note}` + l.rows.slice(0, 12).map(r => `\n  - \`${clip(r)}\``).join('') +
    (l.rows.length > 12 ? `\n  - and ${l.rows.length - 12} more` : '')).join('\n')).join('\n\n');
  console.log(out.length ? md : `No changes in ${all.length - failed.length} documents.`);
  if (failed.length) console.log(`Could not be downloaded: ${failed.join(', ')}`);
  if (reportFile) fs.writeFileSync(reportFile, out.length ? md.slice(0, 60000) + '\n' : '');
  // A sheet that stops downloading (moved, no longer public) must not look like "no changes".
  process.exitCode = failed.length ? 2 : out.length ? 1 : 0;
}
main();
