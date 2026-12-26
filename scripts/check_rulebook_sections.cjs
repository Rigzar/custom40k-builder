/**
 * The rulebook summaries we write by hand (the wiki's Core Rules and Missions pages, the Field Manual, the table export) cannot be generated, so
 * nothing noticed when the rulebook moved on: on 2026-12-26 the wiki page still told the Flyer and Strength D rules of many versions ago.
 * This keeps a fingerprint of every section of the two rulebooks as they were when those texts were last compared with them. When a section changes,
 * this fails and names it together with the texts to re-read; after re-reading them, run it with --update.
 *
 * It also compares the Allied Matrix (src/data/alliedMatrixTable.ts) with the rulebook's table, cell by cell.
 *
 *   node scripts/check_rulebook_sections.cjs            compare
 *   node scripts/check_rulebook_sections.cjs --update   the texts have been re-read: keep the new fingerprints
 *
 * The two ability lists of the Core Rules are left out: those texts are generated (gen_core_rules.cjs, check_core_rules_drift.ts).
 */
const fs = require('fs');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { CFB } = require('xlsx');

const BASE = 'scripts/baselines/rulebook_sections.json';
const BOOKS = {
  'Core Rules': {
    file: 'Codex/Custom40k Core Rules.docx',
    review: ['wiki/src/pages/rules/index.astro', 'src/components/CheatSheetModal.tsx', 'src/data/ttsGame.ts'],
    generated: /Model abilities|Weapon abilities/i,
  },
  Missions: {
    file: 'Codex/Custom40k Missions.docx',
    review: ['wiki/src/pages/missions/index.astro', 'src/utils/engagementText.ts', 'src/engine/skirmishRules.ts', 'src/data/ttsGame.ts'],
  },
};
if (!Object.values(BOOKS).every(b => fs.existsSync(b.file))) { console.log('no local rulebooks, nothing to compare'); process.exit(0); }

const decode = s => s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
/** [heading path, text] of every section, down to Heading 3; deeper headings are part of the text. */
function sections(file) {
  const xml = Buffer.from(CFB.find(CFB.read(fs.readFileSync(file), { type: 'buffer' }), '/word/document.xml').content).toString('utf8');
  const path = []; const out = new Map(); let at = '(start)';
  for (const [p] of xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)) {
    const text = decode(p.replace(/<w:instrText[\s\S]*?<\/w:instrText>/g, '')).trim();
    const level = Number((p.match(/<w:pStyle w:val="Heading(\d)"/) || [])[1] || 9);
    if (!text) continue;
    if (level <= 3) { path.length = level - 1; path[level - 1] = text; at = path.filter(Boolean).join(' > '); if (!out.has(at)) out.set(at, ''); }
    else out.set(at, (out.get(at) || '') + '\n' + text);
  }
  out.delete('(start)');   // title, version and table of contents
  return out;
}
const finger = s => crypto.createHash('sha1').update(s.toLowerCase().replace(/[^a-z0-9+\-<>=×]+/g, ' ').trim()).digest('hex').slice(0, 12);

const now = {};
for (const [book, b] of Object.entries(BOOKS)) {
  now[book] = {};
  for (const [name, text] of sections(b.file)) if (!b.generated?.test(name)) now[book][name] = finger(text);
}
if (process.argv.includes('--update')) {
  fs.writeFileSync(BASE, JSON.stringify(now, null, 1) + '\n');
  console.log('kept', Object.entries(now).map(([b, s]) => `${b}: ${Object.keys(s).length} sections`).join(', '));
}
const kept = JSON.parse(fs.readFileSync(BASE, 'utf8'));
let bad = 0;
for (const [book, b] of Object.entries(BOOKS)) {
  const a = kept[book] || {}, c = now[book];
  const rows = [...Object.keys(c).filter(k => !(k in a)).map(k => `new:     ${k}`), ...Object.keys(a).filter(k => !(k in c)).map(k => `gone:    ${k}`),
    ...Object.keys(c).filter(k => k in a && a[k] !== c[k]).map(k => `changed: ${k}`)];
  if (rows.length) { bad += rows.length; console.log(`${book}: re-read ${b.review.join(', ')} for\n  ${rows.join('\n  ')}`); }
  for (const f of b.review) if (!fs.existsSync(f)) { bad++; console.log(`${book}: ${f} is on the list of texts to re-read and does not exist`); }
}

// ── the Allied Matrix, cell by cell ──
const lines = execFileSync('node', ['scripts/docx2txt.cjs', BOOKS['Core Rules'].file], { encoding: 'utf8', maxBuffer: 1 << 25 }).split('\n').map(l => l.replace(/[·¹²³]/g, '').trim());
const table = fs.readFileSync('src/data/alliedMatrixTable.ts', 'utf8');
const ours = {};
for (const [, row, cells] of table.matchAll(/^ {2}(\w+): \{ ((?:\w+:'[GYR]',? ?)+)\}/gm)) { ours[row] = {}; for (const [, c, v] of cells.matchAll(/(\w+):'([GYR])'/g)) ours[row][c] = v; }
const codes = Object.keys(ours);
const start = lines.findIndex((l, i) => l === codes[0] && lines.slice(i, i + 40).filter(Boolean)[1] === codes[1]);
const words = lines.slice(start, start + 1200).filter(Boolean);
const head = words.slice(0, codes.length);
let cells = 0;
if (start < 0 || head.join() !== codes.join()) { bad++; console.log('Allied Matrix: the columns of the rulebook are not ours:', head.join(' ')); }
else head.forEach((row, r) => {
  const at = codes.length + r * (codes.length + 1);
  if (words[at] !== row && words[at] !== `${row}s`) { bad++; console.log(`Allied Matrix: expected the row ${row}, found ${words[at]}`); return; }
  head.forEach((col, c) => { cells++; const v = (words[at + 1 + c] || '').toUpperCase(); if (v !== ours[row][col]) { bad++; console.log(`Allied Matrix ${row} with ${col}: rulebook ${v}, ours ${ours[row][col]}`); } });
});
console.log(bad ? `${bad} difference(s)` : `all ok: ${Object.values(now).reduce((n, s) => n + Object.keys(s).length, 0)} rulebook sections as last read, ${cells} cells of the Allied Matrix`);
process.exit(bad ? 1 : 0);
