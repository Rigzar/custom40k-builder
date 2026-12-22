const fs = require('fs');
const path = require('path');

const DATA_DIR = 'C:/Users/Rigza/Desktop/handoff/custom40k-builder/data/parsed';
const files = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));

for (const file of files) {
  const data = JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), 'utf8'));
  const psykers = Object.entries(data.units || {}).filter(([, u]) => u.is_psyker || u.is_priest);
  const discCount = Object.keys(data.disciplines || {}).length;
  if (psykers.length > 0) {
    const tag = discCount > 0 ? '✓' : '⚠ NO DISCIPLINES';
    console.log(`${file}: ${psykers.length} psyker/priest(s) — ${discCount} disciplines ${tag}`);
  }
}
