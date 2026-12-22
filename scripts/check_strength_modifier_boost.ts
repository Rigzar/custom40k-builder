/**
 * A +1 Strength enhancement must work on a weapon whose Strength is printed as a MODIFIER.
 *
 * GH#134: "When I add Tomb World Relic +1 Strength to a Skorpekh Lord's melee weapon, the strength
 * remains at +2." Melee weapons usually print "+2" — two above the wielder's own Strength — and
 * every place that applied a Strength delta guarded on `/^\d+$/`, which "+2" fails. So the
 * enhancement silently did nothing on exactly the weapons people buy it for. 103 weapons across
 * five factions alone print Strength this way.
 *
 * "U", "x2", "D" and "T" resolve against the model rather than being a number on the profile, so
 * they are deliberately left alone — asserted here too, because a looser rule would corrupt them.
 *
 *   npx tsx scripts/check_strength_modifier_boost.ts
 */
import { addStrength } from '../src/engine/resolver';

const CASES: Array<[string, number, string]> = [
  ['+2', 1, '+3'],   // the Skorpekh Lord's melee weapon, the reported case
  ['+1', 1, '+2'],
  ['+4', 2, '+6'],
  ['4', 1, '5'],     // a plain number still works
  ['9', 1, '10'],
  ['U', 1, '+1'],    // U is the wielder's Strength, so U with +1 is "+1" (TeCrisis, 2026-11-07)
  ['x2', 1, 'x2'],
  ['D', 1, 'D'],
  ['T', 1, 'T'],
  ['*', 1, '*'],
];

const fails: string[] = [];
for (const [s, delta, want] of CASES) {
  const got = addStrength(s, delta);
  if (got !== want) fails.push(`addStrength("${s}", ${delta}) = "${got}", want "${want}"`);
}

for (const f of fails) console.log('  ' + f);
if (fails.length) { console.error(`\nFAIL: ${fails.length} problem(s).`); process.exit(1); }
console.log(`OK — ${CASES.length} Strength values add correctly, modifiers included and model-resolved ones untouched.`);
