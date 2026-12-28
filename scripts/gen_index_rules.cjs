// The "Special rules" block of every faction's Index tab -> the table in src/data/factionIndexRules.ts (army-wide rules for the Print view and
// src/engine/indexEffects.ts). Reads the live sheets fetched by scripts/fetch_codex.cjs (.codex-live/).
//
//   node scripts/gen_index_rules.cjs           say what differs, write nothing (exit 1 when something does)
//   node scripts/gen_index_rules.cjs --write   replace the table; the rest of the file is left alone
//
// A row "Name: text" is a rule. A row with no name belongs to the rule above it (the Judgement token table, the super-heavy damage chart, "Character
// models that join a unit pool their tokens together") and goes in `more`: those rows used to be dropped without a word.
//
// A codex prints some rules as a table on a tab of its own. A tab named like an Index rule ("Acts of Faith", "Ramshackle", "Canticles of the
// Omnissiah") is added to that rule's `more`; a tab named "<archetype> <Mark> <title>" ("Daemonkin Khorne Blood Tithe") goes in ARCHETYPE_TABLES.
// A tab of plain text under its own title that the Index does not name (the Daemons' "Animosity of the Gods", "Legendary Retinue") is a rule of its own.
// Found by name, so a new tab needs nothing here. Those tables were in no screen of the app until 2026-12-26.
const X = require('xlsx'), fs = require('fs');
const OUT = 'src/data/factionIndexRules.ts';
const BOOKS = {
  adeptus_custodes: 'Adeptus Custodes', adeptus_mechanicus: 'Adeptus Mechanicus', adeptus_sororitas: 'Adeptus Sororitas', assassins: 'Assassins', chaos_daemons: 'Chaos Daemons',
  chaos_space_marines: 'Chaos Space Marines', dark_eldar: 'Dark Eldar', eldar: 'Eldar', escalation: 'Escalation', genestealer_cults: 'Genestealer Cults', grey_knights: 'Grey Knights',
  harlequins: 'Harlequins', imperial_guard: 'Imperial Guard', imperial_navy: 'Imperial Navy', inquisition: 'Inquisition', knight_households: 'Knight Households',
  leagues_of_votann: 'Leagues of Votann', legion_of_the_damned: 'Legion of the Damned', necrons: 'Necrons', orks: 'Orks', space_marines: 'Space Marines', tau_empire: 'Tau Empire', tyranids: 'Tyranids',
};
const norm = s => s.toLowerCase().replace(/[^a-z0-9]/g, '');
/** The records of a table tab, a line each: "Name (Cost: ... Duration: ...): effect", with the headings and the introduction around them. */
function tabLines(sheet) {
  const rows = X.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim()));
  const recs = [], intro = [], grid = []; let group = '', open = [], pair = null, cols = null, axis = '';
  rows.forEach((r, i) => {
    const full = r.filter(Boolean); if (!full.length) return;
    const names = r.flatMap((c, k) => (c === 'Name:' ? [k] : []));
    if (names.length) {
      if (names[0] > 0 && r[0]) group = r[0];
      open = names.filter(k => r[k + 1]).map(k => ({ at: k, group, name: r[k + 1], fields: [] })); recs.push(...open);
    } else if (open.length) {
      for (const o of open) if (r[o.at] && r[o.at + 1]) o.fields.push([r[o.at].replace(/:$/, ''), r[o.at + 1]]);
    } else if (r[1] === 'Effect') pair = r[0];                                 // two plain columns: "Tally | Effect"
    else if (pair) recs.push({ group: '', name: `${pair} ${r[0]}`, fields: [['Effect', r[1]]] });
    else if (cols && r[1] && full.length > cols.length) grid.push(`${r[1]}: ${cols.map((c, k) => `${c} ${r[k + 2]}`).join(', ')}`);   // who against whom: Animosity of the Gods
    else if (!r[0] && !r[1] && full.length > 2) cols = r.slice(2).filter(Boolean);
    else if (i > 0 && full.length === 1 && r[0]) intro.push(full[0]);
    if (cols && r[0] && r[1] && grid.length === 1) grid.unshift(`${r[0]}: ${axis}`);
    if (!r[0] && !r[1] && full.length === 1) axis = full[0];
  });
  const groups = new Set(recs.map(x => x.group)); let last = '';
  const lines = recs.flatMap(x => {
    const effect = x.fields.find(([k]) => k === 'Effect')?.[1] ?? '', rest = x.fields.filter(([k]) => k !== 'Effect').map(([k, v]) => `${k}: ${v.replace(/\.$/, '')}`);
    const head = groups.size > 1 && x.group !== last ? [`${x.group}:`] : []; last = x.group;
    return [...head, `${x.name}${rest.length ? ` (${rest.join('; ')})` : ''}: ${effect}`];
  });
  return { intro: grid.length ? [intro[0], ...grid, ...intro.slice(1)] : intro, lines };
}
/** The units of a codex: "Henchman Warband" has a tab of text too, and it is on that unit's card. */
const units = slug => new Set(fs.readdirSync(`data/parsed/${slug}/units`, { recursive: true }).filter(p => p.endsWith('.json')).map(p => norm(JSON.parse(fs.readFileSync(`data/parsed/${slug}/units/${p}`, 'utf8')).name)));
const table = {}, archTables = {};
for (const [slug, name] of Object.entries(BOOKS)) {
  const file = `.codex-live/${slug}.ods`;
  if (!fs.existsSync(file)) { console.error(`missing ${file}: run node scripts/fetch_codex.cjs first`); process.exit(2); }
  const book = X.readFile(file), sheet = book.Sheets['Index'];
  const rows = X.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).replace(/\s+/g, ' ').trim()).filter(Boolean));
  const start = rows.findIndex(r => r.some(c => /^special rules$/i.test(c)));
  if (start < 0) { console.error(`${slug}: no "Special rules" block`); process.exit(2); }
  const list = [];
  for (const cells of rows.slice(start + 1)) {
    if (!cells.length) continue;
    if (/^experimental rules/i.test(cells[0])) break;                     // src/data/experimentalRules.ts
    if (/^(?:designer.?s note|\*)/i.test(cells[0])) continue;                // a note, and the footnote on Marks already in a profile
    const m = cells.length === 1 ? cells[0].match(/^([^:]{2,60}):\s*(.+)$/) : null;
    if (m) {
      const nm = m[1].replace(/\*+$/, '').trim();
      if (!list.some(x => x.name === nm)) list.push({ name: nm, text: m[2].trim(), more: [] });
    } else if (list.length) list[list.length - 1].more.push(cells.join(' – '));
    else { console.error(`${slug}: "${cells.join(' | ').slice(0, 80)}" belongs to no rule`); process.exit(2); }
  }
  const arch = fs.existsSync(`data/parsed/${slug}/archetypes.json`) ? JSON.parse(fs.readFileSync(`data/parsed/${slug}/archetypes.json`, 'utf8')).archetypes ?? [] : [];
  for (const tab of book.SheetNames) {
    const rule = list.find(r => norm(r.name) === norm(tab));
    if (rule) { const t = tabLines(book.Sheets[tab]); rule.more.push(...t.intro, ...t.lines); continue; }
    const a = arch.find(x => tab.startsWith(x.name + ' ')), m = a && tab.slice(a.name.length + 1).match(/^(Khorne|Nurgle|Slaanesh|Tzeentch) (.+)$/);
    if (m) { const t = tabLines(book.Sheets[tab]); (archTables[name] ??= []).push({ archetype: a.name, mark: m[1], name: m[2], lines: [...t.intro, ...t.lines] }); continue; }
    if (/^(Index|Army Customisation|.*Armory)$/i.test(tab.trim())) continue;   // data of the app: archetypes, Legacies, Traits, prices
    const cells = X.utils.sheet_to_json(book.Sheets[tab], { header: 1, raw: false, defval: '' }).flat().map(c => String(c).trim()).filter(Boolean);
    if (norm(cells[0] ?? '') !== norm(tab) || cells.some(c => /^(Name:|No\.|KEYWORDS|WEAPON|OPTIONS)$/.test(c)) || units(slug).has(norm(tab))) continue;
    const [text, ...more] = tabLines(book.Sheets[tab]).intro;
    if (text) list.push({ name: tab.trim(), text, more });
  }
  table[name] = list;
}
const body = Object.entries(table).filter(([, v]) => v.length)
  .map(([k, v]) => `  ${JSON.stringify(k)}: [\n${v.map(x => `    { name: ${JSON.stringify(x.name)}, text: ${JSON.stringify(x.text)}${x.more.length ? `, more: ${JSON.stringify(x.more)}` : ''} },`).join('\n')}\n  ],`).join('\n');
const raw = fs.readFileSync(OUT, 'utf8'), crlf = raw.includes('\r\n'), src = raw.replace(/\r\n/g, '\n');
const HEAD = 'export const FACTION_INDEX_RULES: Record<string, IndexRule[]> = {\n', at = src.indexOf(HEAD), end = src.indexOf('\n};', at);
if (at < 0 || end < 0) { console.error(`${OUT}: the table was not found`); process.exit(2); }
const HEAD2 = 'export const ARCHETYPE_TABLES: Record<string, ArchetypeTable[]> = {\n', at2 = src.indexOf(HEAD2), end2 = src.indexOf('\n};', at2);
if (at2 < end || end2 < 0) { console.error(`${OUT}: the archetype tables were not found`); process.exit(2); }
const body2 = Object.entries(archTables).map(([k, v]) => `  ${JSON.stringify(k)}: [\n${v.map(x => `    { archetype: ${JSON.stringify(x.archetype)}, mark: ${JSON.stringify(x.mark)}, name: ${JSON.stringify(x.name)}, lines: ${JSON.stringify(x.lines)} },`).join('\n')}\n  ],`).join('\n');
const next = src.slice(0, at + HEAD.length) + body + src.slice(end, at2 + HEAD2.length) + body2 + src.slice(end2);
if (next === src) { console.log(`OK: ${Object.values(table).flat().length} Index rules of ${Object.keys(table).length} books are the live ones`); process.exit(0); }
const have = new Set(src.split('\n')), want = new Set(next.split('\n'));
for (const l of src.split('\n')) if (!want.has(l)) console.log('- ' + l.trim().slice(0, 220));
for (const l of next.split('\n')) if (!have.has(l)) console.log('+ ' + l.trim().slice(0, 220));
if (!process.argv.includes('--write')) process.exit(1);
fs.writeFileSync(OUT + '.tmp', crlf ? next.replace(/\n/g, '\r\n') : next); fs.renameSync(OUT + '.tmp', OUT);
console.log('written');
