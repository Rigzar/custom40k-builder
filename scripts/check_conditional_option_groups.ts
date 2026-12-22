/**
 * Guard: "If no Heavy weapons team is formed, another Guardsman may be equipped with a Special
 * weapon."
 *
 * Imperial Guard 1.8.ods, Index row 35 ("Weapon team crews") and the Infantry Squad / Conscript
 * Infantry Platoon sheets. The second Special-weapon group EXISTS in our data and its header
 * states the condition IN WORDS -- and nothing enforced it, so a squad could form the Heavy
 * weapons team AND take the extra Special weapon on top.
 *
 * Found by `scripts/audit_faction_rule_coverage.cjs` while reading the "Weapon team crews" army
 * rule: the rule itself is fine, the CONDITION attached to it was decoration.
 *
 * The check is driven by the header wording, not a hand-written unit list, so a third datasheet
 * carrying the same sentence is covered the day it appears. Two have it today.
 *
 *   npx tsx scripts/check_conditional_option_groups.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy } from '../src/engine/validators';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['imperial_guard']();

  const sheets = Object.entries<Any>(d.units).filter(([, u]) =>
    (u.option_groups ?? []).some((g: Any) => /if no heavy weapons team is formed/i.test(g.header ?? '')));
  if (sheets.length < 2) fail(`only ${sheets.length} datasheets carry the conditional Special weapon group; there were 2`);

  const base: Any = {
    traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null,
    engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
  };
  const errs = (item: Any) => {
    const res: Any = validateArmy({ ...base, army: [item] }, d, d);
    return ((res?.items ?? res ?? []) as Any[])
      .filter(i => /only available if no Heavy weapons team/i.test(String(i.text ?? '')));
  };

  for (const [name, u] of sheets) {
    const groups: Any[] = u.option_groups ?? [];
    const teamIdx = groups.findIndex(g => /form a heavy weapons team/i.test(g.header ?? ''));
    const condIdx = groups.findIndex(g => /if no heavy weapons team is formed/i.test(g.header ?? ''));
    if (teamIdx < 0) { fail(`${name}: has the conditional group but no Heavy weapons team group to condition on`); continue; }
    const mk = (team: boolean, extra: boolean): Any => {
      const optionQty: Any = {};
      if (team) optionQty[teamIdx] = { 0: 1 };
      if (extra) optionQty[condIdx] = { 0: 1 };
      return { id: 'x', unitName: name, slot: u.slot, size: u.default_size ?? 1, optionQty,
        armory: [], traits: [], powers: [], prayers: [], pacts: [] };
    };
    // The three legal shapes must stay legal, and only the fourth is the illegal one.
    if (errs(mk(false, false)).length) fail(`${name}: taking neither is legal and was flagged`);
    if (errs(mk(true, false)).length) fail(`${name}: a Heavy weapons team alone is legal and was flagged`);
    if (errs(mk(false, true)).length) fail(`${name}: the extra Special weapon with NO team is exactly what the rule allows, and it was flagged`);
    if (!errs(mk(true, true)).length) fail(`${name}: a Heavy weapons team AND the extra Special weapon was NOT flagged`);
  }

  console.log(`\n${sheets.length} datasheets carry the conditional Special-weapon group: ${sheets.map(([n]) => n).join(', ')}`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
