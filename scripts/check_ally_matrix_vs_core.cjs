/**
 * Guard: our Allied Matrix must be the Core Book's table, cell for cell.
 *
 * Core Rules 1.264, "Allies": a 17x17 grid of G / Y / R. It decides what a player may FIELD, so it
 * is the list builder's to get right -- unlike the consequences printed underneath it (auras,
 * which transport may carry whom, the Desperate Allies Leadership test), which happen at the table
 * and are correctly prose in the wiki. Seven archetypes REWRITE a row of this table; those have
 * their own guard, check_ally_matrix_overrides.ts. This asserts the base grid.
 *
 * WATCH THE COLUMN PATTERN. The first version of this check reported 13 wrong cells, every one of
 * them in the SM column -- which is what a broken pattern looks like, not broken data. `SM` with
 * no left boundary matches inside `CSM:'R'`, so the SM column was reading CSM's value on every
 * row. Our matrix was right all along.
 *
 *   node scripts/check_ally_matrix_vs_core.cjs ["<core rules text dump>"]   (no argument: reads Codex/Custom40k Core Rules.docx)
 */
const fs = require('fs');
// With no argument it extracts the text itself from Codex/Custom40k Core Rules.docx (scripts/docx2txt.cjs), so it can run in a sweep.
const dump = process.argv[2];
const text = dump
  ? fs.readFileSync(dump, 'utf8')
  : require('child_process').execSync('node scripts/docx2txt.cjs "Codex/Custom40k Core Rules.docx"', { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const lines = text.split('\n').map(l => l.replace(/\r$/, ''));

const start = lines.findIndex((l, i) => l.trim() === 'Allies' && /Allied Matrix/.test(lines[i + 1] ?? ''));
if (start < 0) { console.error('could not find the Allies section in the dump'); process.exit(2); }

const cell = l => { const m = l.match(/^\s*·\s*(.+?)\s*$/); return m ? m[1] : null; };
const clean = s => s.replace(/[¹²³]/g, '');
/** the dump labels the Ork row "Orks"; our file keys it "Ork" */
const ourKey = s => (clean(s) === 'Orks' ? 'Ork' : clean(s));

// 18 codices since Core Rules 1.35 added the Imperial Navy (IN); the 1.264 table had 17.
const N = 18;
let i = start + 2;
const header = [];
while (i < lines.length && header.length < N) { const c = cell(lines[i]); if (c) header.push(c); i++; }

const rows = {};
while (i < lines.length && Object.keys(rows).length < N) {
  const label = lines[i].trim();
  if (!label || cell(lines[i])) { i++; continue; }
  const vals = [];
  let j = i + 1;
  while (j < lines.length && vals.length < N) {
    const c = cell(lines[j]);
    if (c === null) break;
    if (/^[GYR]$/i.test(c)) vals.push(c.toUpperCase());   // Core Rules 1.35 prints one lowercase y (Imperial Navy x Chaos Daemons)
    j++;
  }
  if (vals.length === N) { rows[label] = vals; i = j; } else { i++; }
}

const ours = fs.readFileSync('src/data/alliedMatrix.ts', 'utf8');
let bad = 0, checked = 0, notFound = [];
console.log(`core table parsed: ${Object.keys(rows).length} rows x ${header.length} columns`);

for (const [rowLabel, vals] of Object.entries(rows)) {
  const key = ourKey(rowLabel);
  const rowRe = new RegExp(String.raw`(^|\n)\s*['"]?${key}['"]?\s*:\s*\{([^}]*)\}`, 'm');
  const m = ours.match(rowRe);
  if (!m) { notFound.push(`${rowLabel} (looked for "${key}")`); continue; }
  const body = m[2];
  header.forEach((col, k) => {
    const c = ourKey(col);
    // (^|[^A-Za-z]) is load-bearing: without it, SM matches inside CSM.
    const cm = body.match(new RegExp(String.raw`(^|[^A-Za-z])${c}\s*:\s*['"]([GYR])['"]`));
    if (!cm) { notFound.push(`${rowLabel} x ${c} (column missing)`); return; }
    checked++;
    if (cm[2] !== vals[k]) { bad++; console.log(`  WRONG ${rowLabel} x ${c}: core says ${vals[k]}, ours says ${cm[2]}`); }
  });
}
notFound.forEach(n => console.log(`  MISSING ${n}`));
console.log(`\n${checked} cells compared, ${bad} wrong, ${notFound.length} not found`);
process.exit(bad === 0 && notFound.length === 0 ? 0 : 1);
