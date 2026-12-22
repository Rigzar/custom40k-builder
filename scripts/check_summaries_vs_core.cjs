/**
 * The owed job from `ki-core-rules-docx-is-four-versions-stale-01`: walk the SUMMARIES against the
 * Core Rules document entry by entry, rather than only the passages a version diff pointed at.
 *
 * There are three copies of every rule in this repo, and only one of them has ever been checked:
 *   1. `src/data/coreRules.ts`  -- the glossary. Checked by `_tmp_glossary_vs_core.cjs`, and the
 *      Field Manual is generated from it, so the Field Manual rides along.
 *   2. `wiki/src/pages/rules/index.astro` -- 105 ability cards. Its existing check compares the
 *      ROSTER of names only and says so in its own header. The TEXT has never been compared.
 *   3. `src/components/CheatSheetModal.tsx` -- three languages, prose, not per-ability.
 *
 * This covers (2), which is the large one. It does NOT diff prose: a card is meant to be shorter
 * than the rule. It checks the thing a summary is not allowed to get wrong --
 *
 *   EVERY NUMBER AND DICE EXPRESSION IN THE DOCUMENT'S VERSION MUST SURVIVE INTO THE CARD.
 *
 * A card may drop a sentence; it may not drop a 6+, a 3", a 1D3 or a -1, and it certainly may not
 * carry a different one. That is where a stale summary shows itself, and it is machine-checkable
 * where "is this a fair summary" is not.
 *
 *   node scripts/check_summaries_vs_core.cjs [core.txt]
 *
 * Exits 1 if any card is missing a value the document states.
 */
const { readFileSync } = require('fs');
const { execSync } = require('child_process');

const DOC = process.argv[2];
const doc = (DOC ? readFileSync(DOC, 'utf8')
  : execSync('node scripts/docx2txt.cjs "Codex/Custom40k Core Rules.docx"',
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 })).split('\n').map((l) => l.replace(/\r$/, ''));

const page = readFileSync('wiki/src/pages/rules/index.astro', 'utf8');

/** Ability name as written on a card, reduced to something comparable with a document heading. */
const bare = (s) => s
  .replace(/&amp;/g, '&').replace(/&rsquo;|&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&minus;/g, '-').replace(/&Prime;|&quot;/g, '"')
  .replace(/[−–—]/g, '-')   // the cards use a real minus sign, the document a hyphen
  .replace(/\s*\((?:-?[xX]\+?|\d+)\)\s*$/, '')
  .toLowerCase().replace(/[^a-z0-9 &'"+-]/g, ' ').replace(/\s+/g, ' ').trim();

/** Where the two ability lists live in the document. */
const at = (re, from) => doc.findIndex((l, i) => i >= from && re.test(l.trim()));
const rulesStart = at(/^Special Rules$/, 1000);
const weaponsStart = at(/^Weapon abilities$/, rulesStart);
const listEnd = at(/^Army Organization$/, weaponsStart);
if (rulesStart < 0 || weaponsStart < 0 || listEnd < 0) throw new Error('document layout not recognised');

/**
 * Document entries: a heading is a short line followed by at least one longer line, inside the two
 * ability sections. Its body runs to the next heading. Sub-headings the rules use as scaffolding
 * ("Limitations", "Ranged Combat", ...) stay part of the body they belong to.
 */
const SCAFFOLD = /^(Limitations?|Ranged Combat|Close Combat|Melee Combat|Shooting|Movement|Effect|Passengers?|When (not )?engaged in melee|Automatic Rule|Transport Interaction|Model abilities|Weapon abilities)$/i;

const entries = new Map();
let current = null;
for (let i = rulesStart + 1; i < listEnd; i++) {
  const line = doc[i].trim();
  if (!line) continue;
  const looksLikeHeading = line.length <= 42 && !/[.:;]$/.test(line) && !SCAFFOLD.test(line);
  // A heading is normally followed by a longer line -- but some rules open straight onto a
  // scaffold word ("Objective secured!" then "Effect"), and requiring the longer line swallowed
  // those into the PREVIOUS rule's body, which is how four cards silently went unchecked.
  const next = doc[i + 1] ? doc[i + 1].trim() : '';
  if (looksLikeHeading && next && (next.length > line.length || SCAFFOLD.test(next))) {
    current = { name: line, body: [] };
    entries.set(bare(line), current);
  } else if (current) {
    current.body.push(line);
  }
}

/** Every number-like token that a summary must not lose. */
const values = (s) => {
  const out = new Set();
  const norm = s.replace(/[−–—]/g, '-').replace(/[“”]/g, '"').replace(/″|”/g, '"');
  // "1D6" and "D6" are the same die. The document prefers the first spelling and the summaries
  // prefer the second, so normalise -- otherwise every dice rule is reported as a loss and the
  // report is noise rather than a finding.
  for (const m of norm.matchAll(/\b\d*[dD]\d+\b/g)) out.add(m[0].toUpperCase().replace(/^1D/, 'D'));
  for (const m of norm.matchAll(/[-+]?\d+(?:\.\d+)?\s*(?:"|″|%)/g)) out.add(m[0].replace(/\s+/g, ''));
  for (const m of norm.matchAll(/\b\d+\+/g)) out.add(m[0]);                            // 4+
  for (const m of norm.matchAll(/(?<![\w.])[-+]\s?\d+(?![\d"%+])/g)) out.add(m[0].replace(/\s+/g, ''));
  return out;
};

/** Cards on the wiki page. */
const cards = [];
for (const m of page.matchAll(/<div class="ability-name">([^<]+)<\/div>\s*<p>([\s\S]*?)<\/p>/g)) {
  cards.push({ name: m[1].trim(), text: m[2].replace(/<[^>]+>/g, ' ') });
}

let problems = 0;
let checked = 0;
const unmatched = [];

for (const card of cards) {
  const entry = entries.get(bare(card.name));
  if (!entry) { unmatched.push(card.name); continue; }
  checked++;

  const want = values(entry.body.join(' '));
  const have = values(card.text);
  // "X+"/"x" placeholders: a card written as "X+" legitimately stands for the document's "4+".
  const placeholder = /\b[xX]\+?\b/.test(card.name) || /\b[xX]\+?\b/.test(card.text);
  const missing = [...want].filter((v) => !have.has(v) && !(placeholder && /^\d+\+$/.test(v)));

  if (missing.length) {
    problems++;
    console.log(`\n${card.name}  -- document states ${missing.join(', ')} and the card does not`);
    console.log(`   doc : ${entry.body.join(' ').slice(0, 220)}`);
    console.log(`   card: ${card.text.replace(/\s+/g, ' ').trim().slice(0, 220)}`);
  }
}

console.log(`\n${cards.length} cards · ${checked} matched to a document entry · ${problems} with a value the document states and the card does not`);
if (unmatched.length) {
  console.log(`no document entry (faction/supplement rules, expected): ${unmatched.length}`);
  console.log(`   ${unmatched.join(', ')}`);
}
process.exitCode = problems ? 1 : 0;
