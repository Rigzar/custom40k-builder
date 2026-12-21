// node scripts/_audit_all_i18n.mjs  (run `npm run build` first)
// Full sweep: every page of dist/ against its English twin in each language. A long visible line that is IDENTICAL
// to the English one is "untranslated" (names of weapons/units legitimately stay English, so look at the lines, not only the %).
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const walk = (d, o = []) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p, o) : o.push(p); } return o; };
const LANGS = process.argv[2] ? [process.argv[2]] : ['de', 'es', 'ru', 'ja'];
const SKIP = new Set(['de', 'es', 'ru', 'ja', '_astro']);
const stripTags = html => {
  const low = html.toLowerCase(); let out = '', i = 0;
  while (i < html.length) {
    if (html[i] !== '<') { out += html[i++]; continue; }
    const block = low.startsWith('<script', i) ? 'script' : low.startsWith('<style', i) ? 'style' : null;
    const end = block ? low.indexOf('</' + block, i) : i;
    const close = html.indexOf('>', end < 0 ? i : end);
    if (close < 0) break;
    i = close + 1; out += '\n';
  }
  return out;
};
const ENT = { '#38': '&', amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' };
const lines = h => stripTags(h).replace(/&(#38|amp|quot|#39|lt|gt);/g, (m, k) => ENT[k]).split('\n').map(s => s.trim()).filter(s => s.length > 25 && /[a-z]{4}/i.test(s));

const enPages = readdirSync('dist').filter(n => !SKIP.has(n)).flatMap(n => { const p = join('dist', n); return statSync(p).isDirectory() ? walk(p) : [p]; }).filter(f => f.endsWith('.html'));
const kind = r => { const s = r.split('/').filter(Boolean); if (s[0] !== 'factions') return s[0] || 'home'; return s.length <= 2 ? 'factions-index' : s.length === 3 ? 'faction:' + s[2] : s.length === 4 ? 'unit-list' : 'unit-page'; };

for (const l of LANGS) {
  const per = new Map(); const freq = new Map(); let miss = 0, pages = 0, longTotal = 0, same = 0;
  for (const f of enPages) {
    const rel = f.slice('dist'.length).replace(/\\/g, '/');
    const tr = join('dist', l, rel);
    if (!existsSync(tr)) { miss++; console.log(l, 'MISSING PAGE', rel); continue; }
    const a = lines(readFileSync(f, 'utf8')), b = new Set(lines(readFileSync(tr, 'utf8')));
    const s = a.filter(x => b.has(x)); pages++; longTotal += a.length; same += s.length;
    const k = kind(rel.replace(/\/index\.html$/, ''));
    const agg = per.get(k) ?? { pages: 0, long: 0, same: 0 }; agg.pages++; agg.long += a.length; agg.same += s.length; per.set(k, agg);
    for (const x of new Set(s)) freq.set(x, (freq.get(x) ?? 0) + 1);
  }
  console.log(`\n===== ${l}: ${pages} pages, missing ${miss}, long lines ${longTotal}, identical to English ${same} (${(100 * same / Math.max(1, longTotal)).toFixed(1)}%)`);
  for (const [k, v] of [...per.entries()].sort((x, y) => y[1].same - x[1].same).slice(0, 8)) console.log('  ', k.padEnd(28), 'pages', String(v.pages).padStart(4), 'identical', String(v.same).padStart(5), '/', String(v.long).padStart(6), (100 * v.same / Math.max(1, v.long)).toFixed(0) + '%');
  if (process.argv[3] === 'all') { console.log('  ALL distinct identical lines:'); for (const [x, n] of [...freq.entries()].sort((p, q) => q[1] - p[1])) console.log('   ', String(n).padStart(4), 'x', x.slice(0, 200)); continue; }
  console.log('  most common identical lines:');
  for (const [x, n] of [...freq.entries()].sort((p, q) => q[1] - p[1]).slice(0, 12)) console.log('   ', String(n).padStart(4), 'x', x.slice(0, 140));
}
