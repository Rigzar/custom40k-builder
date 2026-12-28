/**
 * Every tab of every codex sheet reaches the app: it is a unit, an armoury, a list of powers, the Index, the Army Customisation, or a table that
 * src/data/factionIndexRules.ts prints with its rule. Four Daemonkin tables and the Acts of Faith were in the sheets and on no screen until
 * 2026-12-26: no data check sees that, because nothing was wrong in the data that was there. Reads the downloaded sheets (.codex-live).
 */
const X = require('xlsx'), fs = require('fs'), path = require('path');
const norm = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '').replace(/s$/, '');
const walk = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(p, e.name)) : /\.json$/.test(e.name) ? [path.join(p, e.name)] : []);
/** Tabs that are no rules of an army, or that the app holds under another name (each one looked at by hand). */
const KNOWN = JSON.parse(fs.readFileSync(path.join(__dirname, 'baselines', 'sheet_tabs_known.json'), 'utf8'));
const tables = fs.readFileSync('src/data/factionIndexRules.ts', 'utf8');
/** The rules and tables printed for one codex: its block of FACTION_INDEX_RULES and of ARCHETYPE_TABLES. */
const tablesOf = slug => new Set([...tables.matchAll(/^  "([^"]+)": \[\r?\n([\s\S]*?)^  \],/gm)].filter(m => norm(m[1]) === norm(slug)).flatMap(m => [...m[2].matchAll(/\bname: "([^"]+)"/g)].map(x => norm(x[1]))));
/** Lists every codex shares or that live in code: the general disciplines, the orders of the Guard's officers. */
const shared = new Set(['src/data/generalDisciplines.ts', 'src/engine/codex_imperial_guard/officerOrders.ts'].flatMap(f => [...fs.readFileSync(f, 'utf8').matchAll(/name: (?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)].map(m => norm((m[1] ?? m[2]).replace(/\\/g, '')))));
let bad = 0, tabs = 0, books = 0; const used = new Set();
for (const slug of [...fs.readdirSync('data/parsed').filter(d => fs.existsSync(`.codex-live/${d}.ods`) && !/^(?:horus_heresy|legio_titanicus)/.test(d)), 'escalation']) {
  books++;
  const names = new Set(), inTables = tablesOf(slug);
  // The Escalation supplement's Lords of War live in the codex of the army that fields them.
  for (const f of slug === 'escalation' ? walk('data/parsed').filter(p => /lords_of_war/.test(p)) : walk(`data/parsed/${slug}`)) {
    names.add(norm(path.basename(f, '.json')));
    const collect = (o, depth) => { if (Array.isArray(o)) o.forEach(x => collect(x, depth)); else if (o && typeof o === 'object') { if (typeof o.name === 'string') names.add(norm(o.name)); if (depth < 3) for (const [k, v] of Object.entries(o)) { names.add(norm(k)); collect(v, depth + 1); } } };
    collect(JSON.parse(fs.readFileSync(f, 'utf8')), 0);
  }
  const book = X.readFile(`.codex-live/${slug}.ods`);
  for (const tab of book.SheetNames) {
    tabs++;
    const key = `${slug}/${tab}`;
    if (KNOWN[key] || KNOWN[tab]) { used.add(KNOWN[key] ? key : tab); continue; }
    const n = norm(tab);
    if (names.has(n) || inTables.has(n) || [...inTables].some(t => t.length > 5 && n.endsWith(t))) continue;
    // Filed under another name in the app ("Disciplines of Chaos", "Guard Orders", "Tau Drones"): each thing the tab names must be there.
    const rows = X.utils.sheet_to_json(book.Sheets[tab], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).trim()));
    const named = rows.some(r => r.includes('Name:')) ? rows.flatMap(r => r.flatMap((c, k) => c === 'Name:' && r[k + 1] ? [r[k + 1]] : []))
      : rows.slice(1).filter(r => r[0] && r.filter(Boolean).length > 1 && !/^(name|no\.|weapons?|equipment|vehicle upgrades|points?.*|.*:)$/i.test(r[0]) && !/^- /.test(r[0])).map(r => r[0].replace(/\s*[ᵀᴳ*]+$/, ''));
    const lost = named.filter(x => !names.has(norm(x)) && !shared.has(norm(x)) && !inTables.has(norm(x)));
    if (named.length && !lost.length) continue;
    bad++; console.log(`FAIL ${slug}: the tab "${tab}" is on no screen of the app${named.length ? ` (missing ${lost.length} of ${named.length}: ${lost.slice(0, 6).join(', ')})` : ''}`);
  }
}
for (const k of Object.keys(KNOWN)) if (!used.has(k)) { bad++; console.log(`FAIL known tab no longer exists, remove it from the list: ${k}`); }
if (books < 20) { bad++; console.log(`FAIL only ${books} sheets were read`); }
console.log(bad ? `FAIL ${bad}` : `all pass: ${tabs} tabs of ${books} sheets are in the app`);
process.exit(bad ? 1 : 0);
