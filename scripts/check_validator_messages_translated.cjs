/**
 * Every message the army validator shows goes through T('key'), so it exists in the five languages. Forty-odd were written straight in
 * English in the code and a German or Japanese player read English in the middle of the list.
 * Allowed: the Horus Heresy alpha books, not translated until their author calls a part final (listed by a piece of their text).
 */
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..', 'src', 'engine');
const files = ['validators.ts', ...fs.readdirSync(path.join(root, 'validation')).filter(f => f.endsWith('.ts')).map(f => 'validation/' + f)];
const ALPHA = JSON.parse(fs.readFileSync(path.join(__dirname, 'baselines', 'untranslated_validator_messages.json'), 'utf8'));
let bad = 0, allowed = 0; const used = new Set();
for (const f of files) {
  const src = fs.readFileSync(path.join(root, f), 'utf8').split(/\r?\n/);
  src.forEach((line, i) => {
    const m = /\btext:\s*(.*)$/.exec(line);
    if (!m || /^\s*(\/\/|\*)/.test(line)) return;
    const value = m[1].trim() || (src[i + 1] ?? '').trim();
    // a literal with a real word in it, outside ${...}
    const lit = [...value.matchAll(/`((?:\\.|[^`])*)`|'((?:\\.|[^'])*)'|"((?:\\.|[^"])*)"/g)].map(x => (x[1] ?? x[2] ?? x[3]).replace(/\$\{[^}]*\}/g, ' '));
    if (/^T\(/.test(value) || !lit.some(t => /[a-z]{3,}\s+[a-z]{2,}/i.test(t))) return;
    const ok = ALPHA.find(a => value.includes(a));
    if (ok) { allowed++; used.add(ok); return; }
    bad++; console.log(`FAIL ${f}:${i + 1} English text in the code: ${value.slice(0, 140)}`);
  });
}
for (const a of ALPHA) if (!used.has(a)) { bad++; console.log(`FAIL allowed message no longer exists, remove it from the list: ${a}`); }
console.log(bad ? `FAIL ${bad} message(s)` : `all pass: every validator message is translated (${allowed} alpha-book messages allowed)`);
process.exit(bad ? 1 : 0);
