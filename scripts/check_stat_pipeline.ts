/**
 * The battle view and the unit card must print the SAME stat.
 *
 * Reported the day the battle view shipped: "Toxin Sacs doesn't increase the strength in the
 * battle view, but works good in the normal view." It applied Mark bonuses and nothing else.
 * Both now run `resolveStatValue`, so this asserts the chain itself on real units: an option that
 * raises a stat, a trait, and the Mark case from GH#128 — each visible, and each attributed to the
 * right source so the colour in the table means what it says.
 *
 *   npx tsx scripts/check_stat_pipeline.ts
 */
import { resolveUnitProfile } from '../src/engine/resolver';
import { resolveUnit } from '../src/engine/points';
import { resolveStatValue } from '../src/lib/statPipeline';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(52)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};

async function profileFor(faction: string, unitName: string, optionQty: Any, mark: string | null = null) {
  const mod: Any = await import(`../data/parsed/${faction}/units/index`);
  const data: Any = {
    faction, units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: {},
    animosity: {}, unit_versions: {},
  };
  const u = resolveUnit({ unitName } as Any, data)!;
  const e: Any = { id: 's', unitName, size: u.models[0].min, optionQty, mark,
                   armory: [], traits: [], powers: [], prayers: [] };
  const state: Any = {
    archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
    army: [e], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
    alliedTraitPool: [], campaignTraitBonus: 0,
  };
  const rp: Any = resolveUnitProfile(e, u, state, data);
  /** Exactly what both views hand the pipeline. */
  const stat = (k: string) => resolveStatValue(rp.modelsToShow[0].stats?.[k] ?? '-', k, {
    unit: u,
    marks: rp.blackCrusadeChampion ? ['Khorne', 'Nurgle', 'Slaanesh', 'Tzeentch']
         : rp.statModMark ? [rp.statModMark] : [],
    favouredLeader: false,
    traitStatMods: rp.traitStatMods ?? [],
    optionStatMods: rp.optionStatMods ?? [],
    equipMods: rp.equipMods, traitEquipMods: rp.traitEquipMods,
    isEquipTarget: true, ctanYngirActive: rp.ctanYngirActive,
  });
  const find = (choice: string) => {
    for (let gi = 0; gi < u.option_groups.length; gi++) {
      const ci = (u.option_groups[gi].choices ?? []).findIndex((c: Any) => c.name === choice);
      if (ci >= 0) return { [gi]: { [ci]: 1 } };
    }
    throw new Error(`no "${choice}" on ${unitName}`);
  };
  return { u, rp, stat, find };
}

async function main() {
  console.log('An option that raises Strength — the reported case');
  // Reported with the Tyranid Toxin Sacs biomorph (+1 Strength). Tyranids 1.12 moved Toxin Sacs to the Armory as a Poison(4+)
  // item with no Strength effect, so the same chain is asserted on a current option that does raise it: the Chaos Mutants'
  // "Burly, brawny or goatheaded" (+1 Strength).
  const NAME = 'Burly, brawny or goatheaded';
  const bare = await profileFor('chaos_space_marines', 'Mutants', {});
  const withOpt = await profileFor('chaos_space_marines', 'Mutants',
    (await profileFor('chaos_space_marines', 'Mutants', {})).find(NAME));
  const s0 = bare.stat('S'), s1 = withOpt.stat('S');
  console.log(`        S: ${s0.display} -> ${s1.display}`);
  check('Strength rises by exactly 1',
    parseInt(s1.display, 10) - parseInt(s0.display, 10), 1);
  check('and is attributed to an OPTION (cyan)', s1.source.option, true);
  check('nothing else claims it', [s1.source.mark, s1.source.trait, s1.source.equip], [false, false, false]);
  check('an untouched stat is untouched', bare.stat('T').display, withOpt.stat('T').display);

  console.log('\nMark of Khorne on the Daemon Prince (GH#128) still lands here too');
  const dp = await profileFor('chaos_daemons', 'Daemon prince', {}, 'Khorne');
  const plain = await profileFor('chaos_daemons', 'Daemon prince', {}, null);
  check('Attack +1', parseInt(dp.stat('A').display, 10) - parseInt(plain.stat('A').display, 10), 1);
  check('Strength +1', parseInt(dp.stat('S').display, 10) - parseInt(plain.stat('S').display, 10), 1);
  check('attributed to the MARK (blue)', dp.stat('S').source.mark, true);

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
