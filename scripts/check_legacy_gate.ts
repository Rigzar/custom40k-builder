/**
 * A Legacy's unique relics belong to that Legacy.
 *
 * FOUND 2026-09-19 in the faction coverage audit. Eight factions keep EVERY Legacy armoury in one
 * file and separate the items with a line in each item's own text — "Dread Host only.", "Forge
 * World Metalica only.", "Order of the Bloody Rose only.", "Alaitoc only.", "Ymyr Conglomerate
 * only." Every Legacy carries the same `armory_key`, so the tab loaded the whole file, and
 * `filterArmoryList` only ever filtered unit type and armour compatibility. Pick League of Warriors
 * and you could buy the Ymyr Conglomerate relic.
 *
 * The mapping is derived from each Legacy's own description, never hand-written per faction.
 *
 *   npx tsx scripts/check_legacy_gate.ts
 */
import { legacyItemAllowed, legacyArmouryName } from '../src/lib/legacyGate';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join } from 'path';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(58)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

function main() {
  console.log('The armoury name comes out of the Legacy text');
  check('Votann', legacyArmouryName({ desc: 'The army has access to the Ymyr Conglomerate armory.' } as Any), 'Ymyr Conglomerate');
  check('AdMech', legacyArmouryName({ desc: 'The army has access to the Metalica Armory and the "Tribute" canticle.' } as Any), 'Metalica');
  // The richer wording five factions use — it must win over the shorter pattern, which would
  // otherwise return the SHARED armoury ("Order") instead of the sub-faction.
  check('Sororitas', legacyArmouryName({ desc: 'The army has access to equipment from the Order of the Valorous Heart in the Order Armory.' } as Any), 'Order of the Valorous Heart');
  check('Eldar', legacyArmouryName({ desc: 'The army has access to equipment from the Alaitoc Craftworld in the Craftworld Armory.' } as Any), 'Alaitoc Craftworld');
  check('Orks', legacyArmouryName({ desc: 'The army has access to equipment from the Goff in the Clan Armory.' } as Any), 'Goff');
  check('a Legacy that grants no armoury', legacyArmouryName({ desc: 'Something else entirely.' } as Any), null);

  console.log('\nGates that are not a Legacy armoury must pass through');
  {
    const legacies = [
      { name: 'League of Warriors', desc: 'The army has access to the Kronus Hegemony armory.' },
      { name: 'League of Magnates', desc: 'The army has access to the Ymyr Conglomerate armory.' },
    ];
    const allowed = legacyItemAllowed(legacies as Any, ['League of Warriors']);
    check('"Psyker only." is left alone', allowed({ name: 'x', desc: 'Unique. Psyker only.' } as Any), true);
    check('"One use only." is left alone', allowed({ name: 'x', desc: 'One use only.' } as Any), true);
    check('an ungated item is left alone', allowed({ name: 'x', desc: 'A plain relic.' } as Any), true);
    check('the active League\'s relic is offered', allowed({ name: 'x', desc: 'Unique. Kronus Hegemony only.' } as Any), true);
    check('another League\'s relic is NOT', allowed({ name: 'x', desc: 'Unique. Ymyr Conglomerate only.' } as Any), false);
    // The real Votann item carries THREE clauses; reading only the first is what hid this.
    check('an item with several clauses is read in full',
      allowed({ name: 'x', desc: 'Unique. Psyker only. Ymyr Conglomerate only.' } as Any), false);
  }

  console.log('\nAcross the eight factions built this way');
  let factions = 0, gatedItems = 0, leaks = 0;
  for (const f of readdirSync('data/parsed')) {
    const dir = join('data/parsed', f);
    let arch: Any;
    try { arch = JSON.parse(readFileSync(join(dir, 'archetypes.json'), 'utf8').replace(/^﻿/, '')); } catch { continue; }
    const legacies = (arch.legacies ?? []).filter((l: Any) => legacyArmouryName(l));
    if (legacies.length < 2) continue;
    const adir = join(dir, 'armory');
    if (!existsSync(adir)) continue;

    let sawGate = false;
    for (const file of readdirSync(adir)) {
      let a: Any;
      try { a = JSON.parse(readFileSync(join(adir, file), 'utf8').replace(/^﻿/, '')); } catch { continue; }
      const items = ['weapons', 'equipment', 'daemon_weapons'].flatMap(s => a[s] ?? []);
      for (const l of legacies) {
        const allowed = legacyItemAllowed(legacies, [l.name]);
        for (const it of items) {
          const text = `${it.abilities ?? ''} ${it.desc ?? ''}`;
          if (!/\bonly\./.test(text)) continue;
          const mine = new RegExp(`${legacyArmouryName(l)!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+only\\.`, 'i').test(text);
          const other = legacies.some((o: Any) => o.name !== l.name
            && new RegExp(`${legacyArmouryName(o)!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+only\\.`, 'i').test(text));
          if (!mine && !other) continue;       // gated to something that is not a Legacy armoury
          sawGate = true; gatedItems++;
          if (other && !mine && allowed(it)) leaks++;
        }
      }
    }
    if (sawGate) factions++;
  }
  console.log(`  ${factions} factions gate relics this way, ${gatedItems} legacy-item pairs checked`);
  check('no relic of another Legacy is offered', leaks, 0);
  check('the pattern is still found in several factions', factions >= 6, true);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
