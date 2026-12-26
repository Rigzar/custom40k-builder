/**
 * Nothing a player reads is written straight in English in the code: it goes through T('key') / say('key') / t('key'), so it exists in the
 * five languages, or it is a sheet's own text (localiseAbility / nm). Three sweeps over the syntax tree:
 *   1. the messages of the army check (`text:`),
 *   2. every other sentence the engine hands to a screen: a returned or pushed reason, note or message (why a unit is greyed out, which
 *      units take no slot). Those were in English in every language until 2026-12-26 because only `text:` was looked at,
 *   3. the words written in the screens (JSX text, title / placeholder / aria-label).
 * Allowed: the Horus Heresy alpha books and the alpha screens, not translated until they are final (baselines/untranslated_validator_messages.json,
 * by a piece of their text), a datasheet sentence the engine rewrites to read it ("... is equipped with"), the admin's own tools, and the legal page.
 */
const fs = require('fs'), path = require('path'), ts = require('typescript');
const root = path.join(__dirname, '..', 'src');
const ALPHA = JSON.parse(fs.readFileSync(path.join(__dirname, 'baselines', 'untranslated_validator_messages.json'), 'utf8'));
const walk = p => fs.readdirSync(p, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(p, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(p, e.name)] : []);
const rel = f => path.relative(root, f).replace(/\\/g, '/');
/** Not read by players: the Horus Heresy draft's own code, the data checks of the admin panel and the sheet comparer. */
const ENGINE_SKIP = /^engine\/(codex_horus_heresy\/|dataHealth\.ts|sourceCompare\.ts)/;
const SCREEN_SKIP = /^components\/(AdminPanel|RepeatedRulesTab|PointsCalculator|CodexReader|Campaign\w*|LegalModal)\.tsx$/;
let bad = 0, allowed = 0, seen = 0; const used = new Set();
function report(file, sf, node, what, said) {
  const ok = ALPHA.find(a => node.getText().includes(a));
  if (ok) { allowed++; used.add(ok); return; }
  bad++; console.log(`FAIL ${file}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${what}: ${said.replace(/\s+/g, ' ').slice(0, 130)}`);
}
const literal = n => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) ? n.text : ts.isTemplateExpression(n) ? n.head.text + n.templateSpans.map(x => ' # ' + x.literal.text).join('') : null;
const outOf = n => { let p = n.parent; while (p && (ts.isConditionalExpression(p) || ts.isParenthesizedExpression(p) || ts.isArrayLiteralExpression(p) || (ts.isBinaryExpression(p) && /^(\?\?|\|\||&&|\+)$/.test(p.operatorToken.getText())))) p = p.parent; return p; };
for (const f of [...walk(path.join(root, 'engine')), ...walk(path.join(root, 'components')), path.join(root, 'App.tsx')]) {
  const file = rel(f), tsx = f.endsWith('.tsx');
  if ((tsx ? SCREEN_SKIP : ENGINE_SKIP).test(file)) continue;
  seen++;
  const sf = ts.createSourceFile(f, fs.readFileSync(f, 'utf8'), ts.ScriptTarget.Latest, true, tsx ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const visit = n => {
    const said = literal(n), p = said === null ? null : outOf(n);
    if (said !== null && p) {
      const prop = ts.isPropertyAssignment(p) ? p.name.getText() : '';
      if (prop === 'text' && /[a-z]{3,}\s+[a-z]{2,}/i.test(said.replace(/ # /g, '#'))) report(file, sf, n, 'English message', said);
      else if (!tsx && /[a-z]{2,} [a-z]{2,} [a-z]{2,}/i.test(said) && /^[A-Z#" ]/.test(said)
        && (ts.isReturnStatement(p) || ts.isArrowFunction(p) || (ts.isCallExpression(p) && /\bpush$/.test(p.expression.getText())) || /^(notes?|reason|message|disabledReason)$/.test(prop))) report(file, sf, n, 'English sentence', said);
    }
    if (tsx && ts.isJsxText(n) && /[a-z]{3,}/i.test(n.text) && !/^(pts|alpha|codex|tts|rng|inv|test|json|custom40k-builder\.vercel\.app|→|↑|↓|·|:|\s|\(|\))+$/i.test(n.text.replace(/\s+/g, ' ').trim())) report(file, sf, n, 'English text on a screen', n.text.trim());
    if (tsx && ts.isJsxAttribute(n) && /^(title|placeholder|aria-label|alt)$/.test(n.name.getText()) && n.initializer && ts.isStringLiteral(n.initializer) && /[a-z]{3,}/i.test(n.initializer.text) && !/^(Custom40k|Gitfinda|XXXX-XXXX-XXXX|Panel Inquisidor)$/.test(n.initializer.text)) report(file, sf, n, 'English label on a screen', n.initializer.text);
    ts.forEachChild(n, visit);
  };
  visit(sf);
}
for (const a of ALPHA) if (!used.has(a)) { bad++; console.log(`FAIL allowed text no longer exists, remove it from the list: ${a}`); }
if (seen < 140) { bad++; console.log(`FAIL only ${seen} files were read`); }
console.log(bad ? `FAIL ${bad} text(s)` : `all pass: every text a player reads is translated (${seen} files, ${allowed} alpha texts allowed)`);
process.exit(bad ? 1 : 0);
