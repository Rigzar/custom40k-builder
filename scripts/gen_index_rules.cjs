// The "Special rules" block of every faction's Index tab -> the table in src/data/factionIndexRules.ts (army-wide rules for the Print view and
// src/engine/indexEffects.ts). Reads the live sheets fetched by scripts/fetch_codex.cjs (.codex-live/).
//
//   node scripts/gen_index_rules.cjs           say what differs, write nothing (exit 1 when something does)
//   node scripts/gen_index_rules.cjs --write   replace the table; the rest of the file is left alone
//
// A row "Name: text" is a rule. A row with no name belongs to the rule above it (the Judgement token table, the super-heavy damage chart, "Character
// models that join a unit pool their tokens together") and goes in `more`: those rows used to be dropped without a word.
const X = require('xlsx'), fs = require('fs');
const OUT = 'src/data/factionIndexRules.ts';
const BOOKS = {
  adeptus_custodes: 'Adeptus Custodes', adeptus_mechanicus: 'Adeptus Mechanicus', adeptus_sororitas: 'Adeptus Sororitas', assassins: 'Assassins', chaos_daemons: 'Chaos Daemons',
  chaos_space_marines: 'Chaos Space Marines', dark_eldar: 'Dark Eldar', eldar: 'Eldar', genestealer_cults: 'Genestealer Cults', grey_knights: 'Grey Knights',
  harlequins: 'Harlequins', imperial_guard: 'Imperial Guard', imperial_navy: 'Imperial Navy', inquisition: 'Inquisition', knight_households: 'Knight Households',
  leagues_of_votann: 'Leagues of Votann', legion_of_the_damned: 'Legion of the Damned', necrons: 'Necrons', orks: 'Orks', space_marines: 'Space Marines', tau_empire: 'Tau Empire', tyranids: 'Tyranids',
};
const table = {};
for (const [slug, name] of Object.entries(BOOKS)) {
  const file = `.codex-live/${slug}.ods`;
  if (!fs.existsSync(file)) { console.error(`missing ${file}: run node scripts/fetch_codex.cjs first`); process.exit(2); }
  const sheet = X.readFile(file).Sheets['Index'];
  const rows = X.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c).replace(/\s+/g, ' ').trim()).filter(Boolean));
  const start = rows.findIndex(r => r.some(c => /^special rules$/i.test(c)));
  if (start < 0) { console.error(`${slug}: no "Special rules" block`); process.exit(2); }
  const list = [];
  for (const cells of rows.slice(start + 1)) {
    if (!cells.length) continue;
    if (/^experimental rules/i.test(cells[0])) break;                     // src/data/experimentalRules.ts
    if (/^designer.?s note|^\*/i.test(cells[0])) continue;                // a note, and the footnote on Marks already in a profile
    const m = cells.length === 1 ? cells[0].match(/^([^:]{2,60}):\s*(.+)$/) : null;
    if (m) {
      const nm = m[1].replace(/\*+$/, '').trim();
      if (!list.some(x => x.name === nm)) list.push({ name: nm, text: m[2].trim(), more: [] });
    } else if (list.length) list[list.length - 1].more.push(cells.join(' – '));
    else { console.error(`${slug}: "${cells.join(' | ').slice(0, 80)}" belongs to no rule`); process.exit(2); }
  }
  table[name] = list;
}
const body = Object.entries(table).filter(([, v]) => v.length)
  .map(([k, v]) => `  ${JSON.stringify(k)}: [\n${v.map(x => `    { name: ${JSON.stringify(x.name)}, text: ${JSON.stringify(x.text)}${x.more.length ? `, more: ${JSON.stringify(x.more)}` : ''} },`).join('\n')}\n  ],`).join('\n');
const raw = fs.readFileSync(OUT, 'utf8'), crlf = raw.includes('\r\n'), src = raw.replace(/\r\n/g, '\n');
const HEAD = 'export const FACTION_INDEX_RULES: Record<string, IndexRule[]> = {\n', at = src.indexOf(HEAD), end = src.indexOf('\n};', at);
if (at < 0 || end < 0) { console.error(`${OUT}: the table was not found`); process.exit(2); }
const next = src.slice(0, at + HEAD.length) + body + src.slice(end);
if (next === src) { console.log(`OK: ${Object.values(table).flat().length} Index rules of ${Object.keys(table).length} books are the live ones`); process.exit(0); }
const have = new Set(src.split('\n')), want = new Set(next.split('\n'));
for (const l of src.split('\n')) if (!want.has(l)) console.log('- ' + l.trim().slice(0, 220));
for (const l of next.split('\n')) if (!have.has(l)) console.log('+ ' + l.trim().slice(0, 220));
if (!process.argv.includes('--write')) process.exit(1);
fs.writeFileSync(OUT + '.tmp', crlf ? next.replace(/\n/g, '\r\n') : next); fs.renameSync(OUT + '.tmp', OUT);
console.log('written');
