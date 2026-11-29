/**
 * A mark the datasheet fixes (`locked_mark`: Rubric Marines = Tzeentch, Plague Marines = Nurgle...) must show up as a keyword,
 * exactly like a mark the player picks (DemonGyro, Discord 2026-11-24: the keyword was "Thousand Sons", never "Tzeentch").
 *   npx tsx scripts/check_locked_mark_keyword.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { effectiveKeywords, isItemRequirementsBlocked } from '../src/engine/keywords';
import { getArchetypeRule } from '../src/engine/archetypes';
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
  // The Black Legion Heavy bolter ("Only for models with the Mark of Khorne") through the real gate: a model that has the mark by default
  // (Khorne Berzerkers), by choice, or from a cult archetype may take it; one without the mark, or with another god's, may not.
  {
    const csm: Any = await (FACTION_LOADERS as Any).chaos_space_marines();
    const arm: Any = csm.armory_legions?.['Black Legion'];
    const hb: Any = (arm?.weapons ?? []).find((w: Any) => w.name === 'Heavy bolter' && /Mark of Khorne/i.test(w.abilities ?? ''));
    if (!hb) bad.push('Black Legion "Heavy bolter ... Mark of Khorne" not found');
    else if (!hb.requires_keywords?.length) bad.push('the Mark of Khorne Heavy bolter has no gate');
    else {
      const rule = (n: string) => getArchetypeRule(n);
      const cases: Array<[string, string, string | null, string | null, boolean]> = [
        // unit, label, chosen mark, archetype, may buy
        ['Khorne Berzerkers', 'Berzerkers (mark by default)', null, null, true],
        ['Chaos Space Marines', 'Marine, no mark', null, null, false],
        ['Chaos Space Marines', 'Marine, chose Khorne', 'Khorne', null, true],
        ['Chaos Space Marines', 'Marine, chose Nurgle', 'Nurgle', null, false],
        ['Chaos Space Marines', 'Marine under the Khorne cult archetype', null, 'Blood for the Blood God!', true],
        ['Plague Marines', 'Plague Marines (Nurgle by default)', null, null, false],
      ];
      for (const [uname, label, mark, arch, may] of cases) {
        const u: Any = csm.units[uname];
        if (!u) { bad.push(`${uname} not found`); continue; }
        const kws = effectiveKeywords(u, { unitName: uname, mark } as Any, arch ? rule(arch) : null);
        const blocked = isItemRequirementsBlocked(hb, kws);
        if (blocked === may) bad.push(`${label}: Heavy bolter ${blocked ? 'blocked' : 'open'}, expected ${may ? 'open' : 'blocked'}`);
      }
    }
  }
  console.log(`${locked} units with a fixed mark, ${free} without`);
  if (locked < 20) bad.push(`only ${locked} locked-mark units found, the check did not look at the data it should`);
  if (bad.length) { console.log(bad.join('\n')); console.log(`FAIL (${bad.length})`); process.exit(1); }
  console.log('OK  every fixed mark is a keyword, nothing else gained one');
})();
