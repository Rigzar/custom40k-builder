import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
const walk=(d,o=[])=>{for(const n of readdirSync(d)){const p=join(d,n);statSync(p).isDirectory()?walk(p,o):o.push(p)}return o};
const files=walk('dist').filter(f=>f.endsWith('.html'));
// The visible text of a page, read character by character (no regex "sanitising": a <script> or <style> block is skipped whole, every tag is a line break).
const vis=html=>{const low=html.toLowerCase();let out='',i=0;while(i<html.length){if(html[i]!=='<'){out+=html[i++];continue}
  const block=low.startsWith('<script',i)?'script':low.startsWith('<style',i)?'style':null;const end=block?low.indexOf('</'+block,i):i;
  const close=html.indexOf('>',end<0?i:end);if(close<0)break;i=close+1;out+='\n'}return out};
const pats={undefined:/\bundefined\b/,NaN:/\bNaN\b/,object:/\[object/,braces:/\{\{|\}\}/,dunder:/__[a-z_]+__/,nullword:/\bnull\b/,amp:/&amp;amp;|&#38;#|&amp;#/,ptsMinus:/\bpts\b.*\bundefined/,emptyParen:/\(\s*\)/,dblspace:/ {3,}\S/};
const hits={};
for(const f of files){const t=vis(readFileSync(f,'utf8'));
 for(const [k,re] of Object.entries(pats)){ if(k==='dblspace'||k==='emptyParen') continue; const m=t.match(re); if(m){(hits[k]??=[]).push(f.replace('dist','')+'  ⟶ '+t.slice(Math.max(0,m.index-40),m.index+50).replace(/\s+/g,' '))}}}
for(const [k,v] of Object.entries(hits)){console.log('\n##',k,v.length);v.slice(0,6).forEach(x=>console.log('  ',x))}
// tiny pages
const small=files.filter(f=>vis(readFileSync(f,'utf8')).replace(/\s+/g,' ').length<700).map(f=>f.replace('dist',''));
console.log('\n## very small pages',small.length);small.slice(0,25).forEach(x=>console.log('  ',x));
