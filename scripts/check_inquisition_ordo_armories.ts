/**
 * Inquisition's three Ordo armouries are LEGACY armouries, not general ones.
 *
 * `Inquisition 1.4.ods` ships "Ordo Hereticus Armory", "Ordo Malleus Armory" and "Ordo Xenos
 * Armory" as their own sheets, each granted by its own Legacy. Our data had flattened all 22 items
 * into `general.json`, so every Inquisition army could buy every one of them with NO Legacy chosen.
 * Unlike the eight factions that gate with an "X only." line, the separation here WAS the sheet —
 * there was nothing for a text gate to read, so the files had to exist.
 *
 *   npx tsx scripts/check_inquisition_ordo_armories.ts
 */
import { readFileSync } from 'fs';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(56)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};
const j = (p: string) => JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''));
const count = (a: Any) => ['weapons', 'equipment', 'daemon_weapons'].reduce((n, s) => n + (a[s] ?? []).length, 0);

const ORDOS = ['Ordo Hereticus', 'Ordo Malleus', 'Ordo Xenos'];
const gen = j('data/parsed/inquisition/armory/general.json');
const arch = j('data/parsed/inquisition/archetypes.json');

let moved = 0;
for (const o of ORDOS) {
  const file = `data/parsed/inquisition/armory/legion_${o.toLowerCase().replace(/ /g, '_')}.json`;
  const a = j(file);
  moved += count(a);
  check(`${o} has its own file`, a.name, `${o} Armory`);
  const legacy = (arch.legacies as Any[]).find(l => l.name === o);
  check(`${o}'s Legacy points at it`, legacy?.armory_key, o);
  // None of its items may still be sitting in the general armoury.
  const names = new Set(['weapons', 'equipment', 'daemon_weapons'].flatMap(s => (a[s] ?? []).map((i: Any) => i.name)));
  const leaked = ['weapons', 'equipment', 'daemon_weapons']
    .flatMap(s => (gen[s] ?? []).map((i: Any) => i.name)).filter((n: string) => names.has(n));
  check(`${o}'s items are no longer in general`, leaked, []);
}
check('22 items in total, as the sheets have', moved, 22);
// Ordo Minoris borrows ONE item from any of the three; that is a different mechanism and is logged.
check('Ordo Minoris deliberately has no armory_key',
  (arch.legacies as Any[]).find(l => l.name === 'Ordo Minoris')?.armory_key ?? null, null);

console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
process.exit(ok ? 0 : 1);
