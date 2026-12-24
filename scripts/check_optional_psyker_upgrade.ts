/**
 * Guard: a unit that BECOMES a psyker by buying an upgrade must be able to pick powers.
 *
 * Tau Empire 1.4.ods -> Army Customisation, Kroot Hunting Pack: "One Kroot Master Shaper may be
 * upgraded to be a Shaman for +10 points. A Kroot Shaman is a Psyker and can cast 1 power and deny
 * 1 power per battle round. It knows two powers from either the Biomancy or Divination
 * disciplines."
 *
 * The +10 was charged and the unit did turn into a psyker, and NO POWER PICKER EVER OPENED:
 * `UnitCard` gated the whole psychic section on the FACTION having disciplines of its own, and the
 * Tau have none. The Shaman's pool is Biomancy and Divination, which live in GENERAL_DISCIPLINES
 * and are not part of FactionData at all.
 *
 * Measured across every faction the app can load: the Kroot Master Shaper is the ONLY unit in the
 * game whose sole pool is the general list, which is why nothing else ever showed the symptom.
 *
 *   npx tsx scripts/check_optional_psyker_upgrade.ts
 */
import { source } from './_sources';
import * as fs from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';
import { computeUnitPoints } from '../src/engine/points';
import { GENERAL_DISCIPLINES } from '../src/data/generalDisciplines';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

/** Comments stripped: this file's own prose names what it greps for. */
const code = (p: string) => source(p)
  .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

(async () => {
  // ── the engine half ────────────────────────────────────────────────────────
  const d: Any = await (FACTION_LOADERS as Any)['tau_empire']();
  const name = 'Kroot Master Shaper';
  const u: Any = d.units[name];
  if (!u) { fail('Tau: no Kroot Master Shaper'); }
  else {
    // Tau 1.4+: the Shaman is a CHOICE in the Master Shaper's "May be upgraded to one of the following" list (+5), not an inline +10 group.
    let gi = -1, ci = -1;
    (u.option_groups ?? []).forEach((g: Any, i: number) => (g.choices ?? []).forEach((c: Any, j: number) => { if (/^shaman$/i.test(c.name)) { gi = i; ci = j; } }));
    if (gi < 0) fail('the Shaman upgrade option is gone from the Kroot Master Shaper');
    else {
      if (u.option_groups[gi].choices[ci].points !== 5) fail(`the Shaman upgrade costs ${u.option_groups[gi].choices[ci].points}, the sheet says 5`);
      const mk = (on: boolean): Any => ({
        id: 'x', unitName: name, slot: u.slot, size: u.default_size ?? 1,
        optionQty: on ? { [gi]: { [ci]: 1 } } : {},
        armory: [], traits: [], powers: [], prayers: [], pacts: [],
      });
      const st = (item: Any): Any => ({
        army: [item], traits: {}, traitPool: [], archetype: 'Kroot Hunting Pack', legacy: null,
        legacy2: null, hqMark: null, engagement: 'pitched', pointLimit: 2000,
        alliedFaction: null, alliedArchetype: null,
      });
      const off: Any = resolveUnitProfile(mk(false), u, st(mk(false)), d);
      const on: Any = resolveUnitProfile(mk(true), u, st(mk(true)), d);
      if (off.effectivePsyker) fail('the Kroot Master Shaper is a psyker WITHOUT the Shaman upgrade');
      if (!on.effectivePsyker) fail('taking the Shaman upgrade does not make the unit a psyker');
      const delta = computeUnitPoints(mk(true), u, 'Kroot Hunting Pack', d.faction, 2000)
                  - computeUnitPoints(mk(false), u, 'Kroot Hunting Pack', d.faction, 2000);
      if (delta !== 5) fail(`the Shaman upgrade charges ${delta} points, the sheet says 5`);
    }
    // The pools it is promised must exist.
    for (const disc of ['Biomancy', 'Divination']) {
      if (!Object.keys(GENERAL_DISCIPLINES).some(k => k.toLowerCase().includes(disc.toLowerCase())))
        fail(`GENERAL_DISCIPLINES has no ${disc} for the Shaman to know powers from`);
    }
    if (Object.keys(d.disciplines ?? {}).length > 0)
      console.log('  note: the Tau now have faction disciplines of their own; this guard\'s premise has changed');
  }

  // ── the render half, which is where it actually failed ─────────────────────
  const card = code('src/components/UnitCard.tsx');
  if (!/GENERAL_DISCIPLINES/.test(card))
    fail('UnitCard.tsx: the psychic section still ignores the general disciplines, so a psyker whose only pool is that list sees nothing');

  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
