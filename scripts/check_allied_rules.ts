/**
 * Guard: the two things the Core Book's "Allies" section hands the LIST BUILDER, besides the
 * matrix itself (which has its own guard, check_ally_matrix_vs_core.cjs).
 *
 * Core Rules 1.264, Allies:
 *   1. "Allies use their own Army Organization Plan (AOP), which includes: 0-1 HQ / 1-2 Troops /
 *      0-1 Elite* / 0-1 Fast Attack* / 0-1 Heavy Support* / 0-T Transports", and "Allies cannot
 *      select a second AOC after filling all available slots." Fortifications, Flyers and Lords of
 *      War are absent from that list, so an allied detachment gets none.
 *   2. "Allying with the same faction ... Both parts are considered as one army, so 'Unique'
 *      equipment or 'once per army' upgrades can still only be taken once."
 *
 * The second is asserted through the REAL validator rather than by reading the loop, and with both
 * controls, because the first three versions of this probe silently measured nothing: `resolveUnit`
 * sends an allied entry to `data.allied[factionSource]`, and a hand-built FactionData with no
 * `allied` map returns undefined for every allied unit, so the check skipped them and "no error"
 * looked like a bug in the engine. The one-copy and two-in-primary controls are what caught that.
 *
 *   npx tsx scripts/check_allied_rules.ts
 */
import { ALLIED_AOP } from '../src/engine/engagements';
import { FACTION_LOADERS } from '../src/data/loaders';
import { validateArmy } from '../src/engine/validators';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

/** Exactly what the Core Book's allied AOP list says. [0,3] on Dedicated Transport is the same
 *  placeholder the main AOP uses: the real cap is the dynamic one-per-Infantry-selection rule,
 *  applied in validators.ts via countInfantrySelections(..., true). */
const CORE_ALLIED_AOP: Record<string, [number, number]> = {
  HQ: [0, 1],
  Troops: [1, 2],
  Elites: [0, 1],
  'Fast Attack': [0, 1],
  'Heavy Support': [0, 1],
  'Dedicated Transport': [0, 3],
  Fortifications: [0, 0],
  Flyers: [0, 0],
  'Lords of War': [0, 0],
};

(async () => {
  // ── 1. the allied mini-AOP ────────────────────────────────────────────────
  for (const [slot, want] of Object.entries(CORE_ALLIED_AOP)) {
    const got = (ALLIED_AOP as Any)[slot];
    if (!got) { fail(`ALLIED_AOP has no entry for "${slot}"`); continue; }
    if (got[0] !== want[0] || got[1] !== want[1])
      fail(`ALLIED_AOP["${slot}"] is [${got}], the Core Book says [${want}]`);
  }
  for (const slot of Object.keys(ALLIED_AOP as Any))
    if (!(slot in CORE_ALLIED_AOP)) fail(`ALLIED_AOP has an extra slot "${slot}" the Core Book does not list`);

  // ── 2. unique / once-per-army spans both detachments ──────────────────────
  const data: Any = await (FACTION_LOADERS as Any)['chaos_daemons']();
  data.allied = { chaos_daemons: data };   // what loaders.ts builds in the app
  const unique: Any = Object.values<Any>(data.units).find((u: Any) =>
    (u.option_groups ?? []).some((g: Any) => g.is_unique_per_army && !g.variant_link && g.constraint?.type === 'unique_upgrade'));
  if (!unique) { fail('no unique-per-army unit found to test with'); }
  else {
    const mk = (id: string, allied: boolean): Any => ({
      id, unitName: unique.name, size: unique.default_size ?? 1, optionQty: {}, armory: [],
      traits: [], powers: [], prayers: [], pacts: [], ...(allied ? { factionSource: 'chaos_daemons' } : {}),
    });
    const base: Any = {
      traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null, hqMark: null,
      engagement: 'pitched', pointLimit: 3000, alliedFaction: 'chaos_daemons', alliedArchetype: null,
    };
    const errs = (army: Any[]) => {
      const res: Any = validateArmy({ ...base, army }, data, data);
      return ((res?.items ?? res ?? []) as Any[]).filter(i => /only 1 allowed per army/i.test(String(i.text ?? '')));
    };
    if (errs([mk('a', false)]).length) fail(`control: ONE ${unique.name} in the primary should be legal`);
    if (!errs([mk('a', false), mk('b', false)]).length) fail(`control: TWO ${unique.name} in the primary should be flagged — the probe is measuring nothing`);
    if (!errs([mk('a', false), mk('b', true)]).length) fail(`${unique.name} once in the primary and once in the ALLIED detachment is not flagged, but both parts are one army`);
  }

  console.log(`\nallied AOP slots checked: ${Object.keys(CORE_ALLIED_AOP).length}`);
  console.log(`unique-across-detachments: tested with "${unique?.name ?? '?'}" plus both controls`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
