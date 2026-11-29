/**
 * A mark the datasheet fixes (`locked_mark`: Rubric Marines = Tzeentch, Plague Marines = Nurgle...) must show up as a keyword,
 * exactly like a mark the player picks (DemonGyro, Discord 2026-11-24: the keyword was "Thousand Sons", never "Tzeentch").
 *   npx tsx scripts/check_locked_mark_keyword.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { effectiveKeywords } from '../src/engine/keywords';
type Any = any;

(async () => {
  const bad: string[] = [];
  let locked = 0, free = 0;
  for (const [fk, load] of Object.entries<Any>(FACTION_LOADERS as Any)) {
    let d: Any; try { d = await load(); } catch { continue; }
    for (const [name, u] of Object.entries<Any>(d.units ?? {})) {
      const kws = effectiveKeywords(u, { unitName: name, mark: null } as Any, null);
      const lm = u.locked_mark ? String(u.locked_mark).toLowerCase() : null;
      if (lm) {
        locked++;
        if (!kws.includes(lm)) bad.push(`${fk}/${name}: locked mark ${u.locked_mark} is not a keyword`);
      } else {
        free++;
        // A unit with no fixed mark must not gain a god keyword on its own.
        for (const god of ['tzeentch', 'nurgle', 'khorne', 'slaanesh']) {
          if (kws.includes(god) && !(u.keywords ?? []).some((k: string) => k.toLowerCase() === god)) {
            bad.push(`${fk}/${name}: gained ${god} without a locked mark`);
          }
        }
      }
    }
  }
  console.log(`${locked} units with a fixed mark, ${free} without`);
  if (locked < 20) bad.push(`only ${locked} locked-mark units found, the check did not look at the data it should`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  every fixed mark is a keyword, nothing else gained one');
})();
