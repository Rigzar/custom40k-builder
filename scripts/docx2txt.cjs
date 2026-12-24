/**
 * Extract the text of a .docx. The rulebooks (Core Rules, Missions, Planetary Assault) are Word
 * files, not sheets, so the .ods tools do not reach them.
 *
 * A .docx is a zip; word/document.xml holds the body. Paragraph and table-cell boundaries become
 * newlines so rules stay on their own lines instead of running together.
 *
 * Usage: node scripts/docx2txt.cjs "Codex/Custom40k Missions.docx"
 */
const fs = require('fs');
const { CFB } = require('xlsx');

const file = process.argv[2];
if (!file) { console.error('usage: node scripts/docx2txt.cjs <file.docx>'); process.exit(1); }

// Read in memory, without PowerShell or unzip: the daily sheet watch runs this on Linux too.
const part = CFB.find(CFB.read(fs.readFileSync(file), { type: 'buffer' }), '/word/document.xml');
if (!part) { console.error(`${file} has no word/document.xml`); process.exit(1); }
const xml = Buffer.from(part.content).toString('utf8');
const text = xml
  .replace(/<w:tab[^>]*\/>/g, '\t')
  .replace(/<\/w:p>/g, '\n')
  .replace(/<\/w:tc>/g, ' · ')
  .replace(/<\/w:tr>/g, '\n')
  .replace(/<w:br[^>]*\/>/g, '\n')
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/[ \t]+\n/g, '\n')
  .replace(/\n{3,}/g, '\n\n');
process.stdout.write(text);
