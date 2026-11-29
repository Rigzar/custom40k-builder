import { readFileSync, existsSync } from 'node:fs';
// The visible text of a page, read character by character (no regex "sanitising": a <script> or <style> block is skipped whole, every tag is a line break).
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
// One pass over the entities, so "&amp;#38;" can never be decoded twice.
const ENT = { '#38': '&', amp: '&', quot: '"', '#39': "'" };
const strip = h => stripTags(h).replace(/&(#38|amp|quot|#39);/g, (m, k) => ENT[k]).split('\n').map(s=>s.trim()).filter(s=>s.length>25 && /[a-z]{4}/i.test(s));
const pages = ['', 'rules', 'missions', 'glossary', 'factions', 'factions/space_marines', 'factions/space_marines/archetypes', 'factions/space_marines/armory', 'factions/space_marines/psychic', 'factions/space_marines/hq/captain', 'factions/orks', 'glossary/ward', 'factions/tyranids/units'];
for (const l of ['de','es','ru','ja']) {
  for (const p of pages) {
    const en = 'dist/' + p + (p?'/':'') + 'index.html', tr = 'dist/' + l + '/' + p + (p?'/':'') + 'index.html';
    if (!existsSync(en) || !existsSync(tr)) { console.log(l, p || '/', 'MISSING', !existsSync(en)?'en':'', !existsSync(tr)?'tr':''); continue; }
    const a = strip(readFileSync(en,'utf8')), b = new Set(strip(readFileSync(tr,'utf8')));
    const same = a.filter(s => b.has(s));
    console.log(l, (p||'/').padEnd(40), 'long lines', String(a.length).padStart(4), 'untranslated', String(same.length).padStart(4), (100*same.length/Math.max(1,a.length)).toFixed(0)+'%');
  }
}
