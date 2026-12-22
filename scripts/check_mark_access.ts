/**
 * "I can't find a way to add marks of chaos to units" — DirtyHerbert, building a Dark Mechanicum
 * list. Dominic confirmed the reading: "All Mechanicus models may take those Marks, not just CSM."
 *
 * CANON, `Adeptus Mechanicus 1.3.ods` -> Army Customisation -> Dark Mechanicum, and word for word
 * the same line under Imperial Guard 1.8 -> Traitor Guard:
 *   "All units can purchase a Mark of Chaos (point cost per model and per Wound): +1 point Khorne,
 *    +1 point Slaanesh, +2 points Nurgle, +2 points Tzeentch. All vehicles can gain a Mark of
 *    Chaos: +10 points Khorne, +10 points Slaanesh, +10 points Nurgle, +10 points Tzeentch."
 *
 * The bug was never in the data or the maths. Pricing, the validator, the armoury tabs and the
 * resolver all handled `grantsMarkPurchase` correctly. The PICKER required `data.animosity` to be
 * non-empty, and `animosity.json` exists only for Chaos Space Marines and Chaos Daemons — every
 * other faction loads `{}`. So the two archetypes that exist to let a non-Chaos army buy Marks
 * could not show one button. Traitor Guard had it too and nobody had reported it.
 *
 * This asserts the ACCESS RULE and the PRICE on both archetypes, including the "per model and per
 * Wound" multiplication that is easy to get right for a 1-Wound model and wrong for anything else.
 *
 *   npx tsx scripts/check_mark_access.ts
 */
import { markAccess } from '../src/lib/markAccess';
import { getArchetypeRule } from '../src/engine/archetypes';
import { resolveUnit, computeUnitPoints } from '../src/engine/points';
import { resolveUnitProfile } from '../src/engine/resolver';
import { validateArmy } from '../src/engine/validators';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(58)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

const GODS = ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch'];

async function faction(key: string, name: string) {
  const mod: Any = await import(`../data/parsed/${key}/units/index`);
  return {
    faction: name, units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: [],
    // The real loader gives every faction but CSM/Chaos Daemons exactly this.
    animosity: {}, unit_versions: {},
  } as Any;
}

/** First unit in a slot that is (or is not) a vehicle, so the test names no unit by hand. */
function pick(data: Any, wantVehicle: boolean): Any {
  for (const u of Object.values<Any>(data.units)) {
    if (!!u.is_vehicle === wantVehicle && !u.locked_mark && u.models?.[0]) return u;
  }
  throw new Error('no suitable unit found');
}

async function main() {
  for (const [key, label, archetype] of [
    ['adeptus_mechanicus', 'Adeptus Mechanicus', 'Dark Mechanicum'],
    ['imperial_guard', 'Imperial Guard', 'Traitor Guard'],
  ] as const) {
    console.log(`\n${label} — ${archetype}`);
    const data = await faction(key, label);
    const rule = getArchetypeRule(archetype);
    check('the archetype grants the purchase', !!rule?.grantsMarkPurchase, true);

    const inf = pick(data, false);
    const veh = pick(data, true);

    // THE BUG: with the archetype chosen, a plain non-HQ unit must be offered the four gods.
    const a = markAccess(inf, data, rule, 'Troops', false, false);
    check(`${inf.name}: offered`, [a.show, a.marks], [true, GODS]);
    const v = markAccess(veh, data, rule, 'Heavy Support', false, false);
    check(`${veh.name} (vehicle): offered`, [v.show, v.marks], [true, GODS]);

    // Without the archetype the faction has no Marks at all — that part was never wrong and is
    // the half a careless widening would break.
    const none = markAccess(inf, data, getArchetypeRule(''), 'Troops', false, false);
    check(`${inf.name}: NOT offered with no archetype`, none.show, false);
    const hq = markAccess(inf, data, getArchetypeRule(''), 'HQ', false, false);
    check('an HQ is not offered one either, without the archetype', hq.show, false);

    // "point cost per model and per Wound", and vehicles a flat +10.
    const price = (u: Any, mark: string | null, size: number) => {
      const unit = resolveUnit({ unitName: u.name } as Any, data)!;
      const e: Any = { id: 'p', unitName: u.name, size, mark, optionQty: {}, armory: [],
                       traits: [], powers: [], prayers: [] };
      return computeUnitPoints(e, unit, archetype);
    };
    const wounds = parseInt(inf.models[0].stats.W ?? '1', 10) || 1;
    const size = inf.models[0].min;
    const base = price(inf, null, size);
    check(`${inf.name}: Khorne costs 1 x ${wounds}W x ${size} models`,
      price(inf, 'Khorne', size) - base, 1 * wounds * size);
    check(`${inf.name}: Nurgle costs 2 x ${wounds}W x ${size} models`,
      price(inf, 'Nurgle', size) - base, 2 * wounds * size);
    const vBase = price(veh, null, veh.models[0].min);
    check(`${veh.name}: any Mark costs a flat 10`,
      price(veh, 'Tzeentch', veh.models[0].min) - vBase, 10 * veh.models[0].min);
    check(`${veh.name}: Khorne costs the same flat 10`,
      price(veh, 'Khorne', veh.models[0].min) - vBase, 10 * veh.models[0].min);
  }

  // Offering the button is not the same as the Mark WORKING. Run one Dark Mechanicum entry all
  // the way through the resolver AND the validator — proving a change through one path and not
  // the other is how two regressions shipped on 2026-09-17.
  console.log('\nEnd to end: resolver and validator agree on a marked Dark Mechanicum unit');
  {
    const data = await faction('adeptus_mechanicus', 'Adeptus Mechanicus');
    const inf = pick(data, false);
    const unit = resolveUnit({ unitName: inf.name } as Any, data)!;
    const e: Any = { id: 'e2e', unitName: inf.name, size: inf.models[0].min, mark: 'Nurgle',
                     optionQty: {}, armory: [], traits: [], powers: [], prayers: [] };
    const state: Any = {
      archetype: 'Dark Mechanicum', legacy: '', legacy2: '', engagement: 'pitched',
      pointLimit: 3000, army: [e], traitPool: [], alliedFaction: null, alliedArchetype: '',
      alliedLegacy: '', alliedTraitPool: [], campaignTraitBonus: 0,
    };
    const rp: Any = resolveUnitProfile(e, unit, state, data);
    check('the resolver sees the chosen Mark', rp.effectiveMark, 'Nurgle');
    check('and does not treat it as forced', !!rp.markIsForced, false);

    const errors: Any[] = validateArmy(state, data) ?? [];
    const aboutMark = errors.filter((x: Any) => /mark/i.test(typeof x === 'string' ? x : x?.message ?? ''));
    check('the validator raises nothing about the Mark', aboutMark, []);
  }

  // A locked or archetype-forced Mark is not the player's to change, in any faction.
  console.log('\nLocked and forced Marks stay untouchable');
  const csm = await faction('chaos_space_marines', 'Chaos Space Marines');
  const any = pick(csm, false);
  check('forced mark: no picker', markAccess(any, csm, getArchetypeRule(''), 'HQ', true, true).show, false);
  check('locked mark: no picker',
    markAccess({ ...any, locked_mark: 'Nurgle' }, csm, getArchetypeRule(''), 'HQ', false, true).show, false);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
