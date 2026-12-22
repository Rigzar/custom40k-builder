/**
 * Guard: "If one model of the unit is equipped with this weapon, all models of the unit gain X."
 *
 * Grey Knights 1.3.ods, Index row 10: "Nemesis warding stave: If one model of the unit is
 * equipped with this weapon, all models of the unit gain 'Parry'." TWELVE Grey Knights datasheets
 * may buy the stave and it granted nothing whatsoever.
 *
 * Found by `scripts/audit_faction_rule_coverage.cjs`, which lists the documented faction rules
 * whose NAME appears nowhere the engine could act on them -- the generalisation of how a player
 * found the Eldar Webway strike unbuyable. Being named proves nothing; not being named proves the
 * rule cannot fire, and that is the direction worth auditing.
 *
 * THE CONTROL IS THE POINT. "Equipped with" means issued by the loadout line or taken as an
 * option -- NOT merely having the weapon's profile PRINTED on the datasheet, which every buyable
 * weapon does. A version that granted Parry to anyone whose card shows the stave would look
 * correct in the app and be wrong on eleven of these twelve sheets.
 *
 *   npx tsx scripts/check_weapon_grants_unit_ability.ts
 */
import { FACTION_LOADERS } from '../src/data/loaders';
import { resolveUnitProfile } from '../src/engine/resolver';

type Any = any;
let failures = 0;
const fail = (m: string) => { failures++; console.log('  WRONG ' + m); };

const WEAPON = 'Nemesis warding stave';
const GRANTS = 'Parry';

const abilityPool = (rp: Any): string[] =>
  [...(rp.abilities ?? []), ...(rp.injectedAbilities ?? []), ...(rp.injectedRuleNotes ?? []),
   ...(rp.optionAbilities ?? []), ...(rp.traitAbilities ?? [])]
    .map((a: Any) => typeof a === 'string' ? a : (a?.name ?? ''));

(async () => {
  const d: Any = await (FACTION_LOADERS as Any)['grey_knights']();

  /** Every datasheet that can take the stave as an option, and where it sits. */
  const takers: { name: string; gi: number; ci: number }[] = [];
  for (const [name, u] of Object.entries<Any>(d.units)) {
    (u.option_groups ?? []).forEach((g: Any, gi: number) =>
      (g.choices ?? []).forEach((c: Any, ci: number) => {
        if (new RegExp(WEAPON, 'i').test(c.name ?? '')) takers.push({ name, gi, ci });
      }));
  }
  if (takers.length < 10) fail(`only ${takers.length} Grey Knights datasheets offer the ${WEAPON}; the sheet has 12`);

  const state = (army: Any[]): Any => ({
    army, traits: {}, traitPool: [], archetype: null, legacy: null, legacy2: null,
    hqMark: null, engagement: 'pitched', pointLimit: 2000, alliedFaction: null, alliedArchetype: null,
  });

  let granted = 0, leaked = 0;
  for (const t of takers) {
    const u: Any = d.units[t.name];
    const mk = (on: boolean): Any => ({
      id: 'x', unitName: t.name, slot: u.slot, size: u.default_size ?? 1,
      optionQty: on ? { [t.gi]: { [t.ci]: 1 } } : {},
      armory: [], traits: [], powers: [], prayers: [], pacts: [],
    });
    const off = resolveUnitProfile(mk(false), u, state([mk(false)]), d);
    const on = resolveUnitProfile(mk(true), u, state([mk(true)]), d);
    const hasOff = abilityPool(off).some(a => new RegExp(GRANTS, 'i').test(a));
    const hasOn = abilityPool(on).some(a => new RegExp(GRANTS, 'i').test(a));
    // A datasheet whose own ability line already states Parry is not evidence either way.
    const innate = (u.abilities ?? []).some((a: Any) => new RegExp(GRANTS, 'i').test(String(a)));
    if (!hasOn) fail(`${t.name}: bought the ${WEAPON} and the unit does not gain ${GRANTS}`);
    else granted++;
    if (hasOff && !innate) { fail(`${t.name}: has ${GRANTS} WITHOUT taking the ${WEAPON} — printing a weapon's profile is not being equipped with it`); leaked++; }
  }

  console.log(`\n${takers.length} Grey Knights datasheets offer the ${WEAPON}`);
  console.log(`  gain ${GRANTS} when it is taken : ${granted}`);
  console.log(`  have ${GRANTS} without taking it: ${leaked}`);
  console.log(failures === 0 ? '\nALL OK' : `\n${failures} FAILURES`);
  process.exit(failures === 0 ? 0 : 1);
})();
