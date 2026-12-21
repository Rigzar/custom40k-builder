// node scripts/_audit_page_i18n.mjs <lang> <path>...   e.g. de factions/space_marines/armory
// Prints the long visible lines of a built page that are identical to the English page.
import { readFileSync } from 'node:fs';
const stripTags = html => { const low = html.toLowerCase(); let out = '', i = 0; while (i < html.length) { if (html[i] !== '<') { out += html[i++]; continue; } const block = low.startsWith('<script', i) ? 'script' : low.startsWith('<style', i) ? 'style' : null; const end = block ? low.indexOf('</' + block, i) : i; const close = html.indexOf('>', end < 0 ? i : end); if (close < 0) break; i = close + 1; out += '\n'; } return out; };
const ENT = { '#38': '&', amp: '&', quot: '"', '#39': "'", lt: '<', gt: '>' };
const lines = h => stripTags(h).replace(/&(#38|amp|quot|#39|lt|gt);/g, (m, k) => ENT[k]).split('\n').map(s => s.trim()).filter(s => s.length > 25 && /[a-z]{4}/i.test(s));
const [lang, ...paths] = process.argv.slice(2);
for (const p of paths) {
  const a = lines(readFileSync(`dist/${p}/index.html`, 'utf8')), b = new Set(lines(readFileSync(`dist/${lang}/${p}/index.html`, 'utf8')));
  const same = a.filter(x => b.has(x));
  console.log(`\n## ${lang}/${p}: ${same.length}/${a.length} identical`);
  same.slice(0, 14).forEach(x => console.log('   ', x.slice(0, 170)));
}
