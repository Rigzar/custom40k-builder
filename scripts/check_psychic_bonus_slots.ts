/**
 * Guard: armoury items that buy a psyker EXTRA POWERS.
 *
 * Three items in the game hand a model additional power picks, and each states its own number:
 *
 *   Psychic training            (Chaos Daemons general)   +1, "can be taken multiple times"
 *   Baleful tome                (CHAOS SPACE MARINES general, not Daemons -- this guard
 *                                assumed the wrong faction first, because the comment
 *                                beside it in PsychicModal says only "General armoury")  +1
 *   Interdimensional Knowledge  (CD Mark of Tzeentch, 10 pts)
 *       "The model may pick 2 ADDITIONAL psychic powers from any general psychic discipline."
 *
 * The third was counted as NONE -- bought, paid for, changed nothing. Found by
 * `scripts/audit_faction_rule_coverage.cjs` while reading the Chaos Daemons "General disciplines
 * via armory grants" note.
 *
 * THE NUMBER IS THE POINT: it is 2, not 1, so a guard that merely checked "the item is mentioned
 * somewhere" would have passed on a one-slot fix. This asserts the arithmetic on the real source.
 *
 * STILL OPEN, deliberately not built here: "Magical boon" (same armoury, 5 pts) reads "The model
 * can manifest 1 more psychic power per activation than usual. If it did not know any psychic
 * powers before, it can pick 1." The first half is table action. The SECOND half would make a
 * NON-psyker into one via an armoury purchase, and `effectivePsyker` has no armoury source at all
 * -- it is `unit.is_psyker || isTzeentchPsyker || isOptionalPsyker`. That needs the psyker-mode
 * machinery rather than a slot count, so it is logged instead of half-built.
 *
 *   npx tsx scripts/check_psychic_bonus_slots.ts
 */
import * as fs from 'fs';
import { FACTION_LOADERS } from '../src/data/loaders';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

/** Comments stripped: this file's own prose names the items it greps for. */
const code = (p: string) => fs.readFileSync(p, 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1 ');

(async () => {
  // ── the items exist, and say what we think they say ────────────────────────
  const d: Any = await (FACTION_LOADERS as Any)['chaos_daemons']();
  const pools: Any[] = [d.armory_general, ...Object.values<Any>(d.armory_marks ?? {}), ...Object.values<Any>(d.armory_legions ?? {})];
  const find = (name: string) => {
    for (const p of pools) {
      const hit = [...(p?.weapons ?? []), ...(p?.equipment ?? []), ...(p?.daemon_weapons ?? [])]
        .find((a: Any) => a.name === name);
      if (hit) return hit;
    }
    return null;
  };

  const inter = find('Interdimensional Knowledge');
  if (!inter) fail('Chaos Daemons: "Interdimensional Knowledge" is in no armoury pool');
  else if (!/\b2\b[^.]*additional psychic powers/i.test(String(inter.desc)))
    fail(`Interdimensional Knowledge no longer says it grants 2 additional powers: "${String(inter.desc).slice(0, 90)}"`);

  if (!find('Psychic training')) fail('Chaos Daemons: "Psychic training" is in no armoury pool');
  // Baleful tome is a CHAOS SPACE MARINES item, not a Daemons one -- the comment beside it in
  // PsychicModal says only "General armoury" and this guard first assumed the wrong faction.
  const csm: Any = await (FACTION_LOADERS as Any)['chaos_space_marines']();
  const csmHas = [...(csm.armory_general?.weapons ?? []), ...(csm.armory_general?.equipment ?? [])]
    .some((a: Any) => a.name === 'Baleful tome');
  if (!csmHas) fail('Chaos Space Marines: "Baleful tome" is not in the general armoury');

  const boon = find('Magical boon');
  if (!boon) fail('Chaos Daemons: "Magical boon" is in no armoury pool');
  else if (!/did not know any psychic powers before/i.test(String(boon.desc)))
    fail('Magical boon no longer carries the "knew none before" clause — the open question above may be resolved or gone');

  // ── and the modal counts them, with the right arithmetic ───────────────────
  const modal = code('src/components/PsychicModal.tsx');
  const bonusLine = (modal.match(/const bonusPowerSlots = [^;]+;/) ?? [])[0] ?? '';
  if (!bonusLine) fail('PsychicModal.tsx: no bonusPowerSlots line at all');
  else {
    if (!/psychicTrainingCount/.test(bonusLine)) fail('bonusPowerSlots no longer counts Psychic training');
    if (!/balefulTomeCount/.test(bonusLine)) fail('bonusPowerSlots no longer counts Baleful tome');
    if (!/interdimensionalCount/.test(bonusLine))
      fail('bonusPowerSlots does not count Interdimensional Knowledge, so buying it grants no extra picks');
    else if (!/interdimensionalCount\s*\*\s*2/.test(bonusLine))
      fail(`Interdimensional Knowledge must add TWO slots, not one: "${bonusLine.trim()}"`);
  }
  if (!/itemName === 'Interdimensional Knowledge'/.test(modal))
    fail('PsychicModal.tsx: nothing counts copies of Interdimensional Knowledge');

  console.log('\nExtra-power items: Psychic training +1 and Interdimensional Knowledge +2 (Chaos Daemons), Baleful tome +1 (Chaos Space Marines)');
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
