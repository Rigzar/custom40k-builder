/**
 * The .docx twin of `fetch_codex.cjs`: pull the three Custom40k RULES DOCUMENTS from their live
 * Google Docs and say, per document, whether our copy in `Codex/` is identical.
 *
 * This exists because on 2026-09-19 Rigzar challenged a rule I had quoted and the copy I had
 * checked it against was two versions behind (1.262 against the live 1.264). `fetch_codex.cjs`
 * only pulls the faction SHEETS, so the documents had no way of being noticed as stale -- the
 * blind spot was structural, not an oversight. Run it alongside fetch_codex before any rules work.
 *
 *   node scripts/fetch_docs.cjs            # report only
 *   node scripts/fetch_docs.cjs --write    # also replace the local copies that differ
 *
 * Comparison is on the EXTRACTED TEXT, not the .docx bytes: Google re-exports a docx differently
 * every time (zip timestamps, revision ids), so byte equality would report a change on every run.
 */
const { execFileSync } = require('child_process');
const { copyFileSync, mkdtempSync, readdirSync } = require('fs');
const { basename, join } = require('path');
const { tmpdir } = require('os');

const DOCS = [
  { id: '1esGABcinqtJ40YaxdZRPh1G3iCcYFs48AMJD1J-OwjI', local: 'Codex/Custom40k Core Rules.docx' },
  { id: '1up7Lx6sCSEWbxxf8FN2oWnscpA2v7LDFixcuz-JfMYo', local: 'Codex/Custom40k Missions.docx' },
  { id: '1HZf14XkF4ZLX-gcl3kidVyCeL1jZXXRf5yCOotWx1_8', local: 'Codex/Custom40k Planetary Assault.docx' },
];

const write = process.argv.includes('--write');
const tmp = mkdtempSync(join(tmpdir(), 'c40k-docs-'));

/** Extracted text of a .docx, via the same converter the audits use. */
const text = (path) =>
  execFileSync(process.execPath, ['scripts/docx2txt.cjs', path], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });

/** First "Rules version x.y" in the text, for the one-line report. */
const version = (s) => (s.match(/Rules version\s+([\d.]+)/) ?? [, '?'])[1];

/** The rulebooks there are at the start; none appears or goes while this runs. */
let here = new Set();
try { here = new Set(readdirSync('Codex')); } catch { /* no Codex folder: every one is missing */ }
let stale = 0;

for (const { id, local } of DOCS) {
  const dest = join(tmp, id + '.docx');
  try {
    execFileSync('curl', ['-sL', '--max-time', '120', '-o', dest, `https://docs.google.com/document/d/${id}/export?format=docx`], { stdio: 'pipe' });
  } catch {
    console.log(`  FETCH FAILED  ${local}`);
    stale++;
    continue;
  }

  const live = text(dest);
  if (!here.has(basename(local))) {
    console.log(`  MISSING LOCALLY  ${local}  (live is ${version(live)})`);
    if (write) copyFileSync(dest, local);
    stale++;
    continue;
  }

  const ours = text(local);
  if (ours === live) {
    console.log(`  identical     ${local}  (${version(ours)})`);
  } else {
    const a = ours.split('\n');
    const b = live.split('\n');
    console.log(`  DIFFERS       ${local}  ours ${version(ours)} -> live ${version(live)}  ` +
      `(${a.length} -> ${b.length} lines)`);
    if (write) {
      copyFileSync(dest, local);
      console.log(`                replaced. Diff the extracted text before trusting any rule.`);
    }
    stale++;
  }
}

process.exitCode = stale ? 1 : 0;
