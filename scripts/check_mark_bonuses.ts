/**
 * GH#128 — the Mark bonuses a Daemon Prince was not getting.
 *
 * The codex gives every marked model one bonus and "a character model OR MONSTROUS CREATURE"
 * a second one ADDITIONALLY. Two faults met here: the code tested `is_character` alone, and the
 * Daemon Prince is a Monstrous Creature that is not flagged a character.
 *
 * The other half of the rule matters just as much and is easy to break in the opposite direction:
 * a unit whose Mark is LOCKED already has the bonus printed in its stats, so it must receive
 * nothing — six of the seven monstrous Chaos Daemons units are in that group.
 *
 *   npx tsx scripts/check_mark_bonuses.ts
 */
import { markStatMods } from '../src/lib/markMods';
import { resolveUnitProfile } from '../src/engine/resolver';
import { resolveUnit } from '../src/engine/points';

type Any = any;
let ok = true;
const check = (label: string, got: Any, want: Any) => {
  const good = JSON.stringify(got) === JSON.stringify(want);
  ok = ok && good;
  console.log(`  ${good ? 'ok   ' : 'WRONG'} ${label.padEnd(54)} ${JSON.stringify(got)}`
    + (good ? '' : `  (expected ${JSON.stringify(want)})`));
};
const sorted = (m: Any[]) => m.map(x => `${x.stat}${x.delta > 0 ? '+' : ''}${x.delta}`).sort();

async function main() {
  console.log('The rule itself, straight from the table');
  const prince = { is_character: false, is_monster: true, is_vehicle: false };
  const grunt  = { is_character: false, is_monster: false, is_vehicle: false };
  const lord   = { is_character: true,  is_monster: false, is_vehicle: false };
  const tank   = { is_character: false, is_monster: false, is_vehicle: true };

  check('Khorne on a Monstrous Creature: BOTH', sorted(markStatMods('Khorne', prince)), ['A+1', 'S+1']);
  check('Khorne on a character: BOTH',          sorted(markStatMods('Khorne', lord)),   ['A+1', 'S+1']);
  check('Khorne on plain infantry: the first',  sorted(markStatMods('Khorne', grunt)),  ['A+1']);
  check('Khorne on a vehicle: neither',         sorted(markStatMods('Khorne', tank)),   []);
  check('Nurgle on a Monstrous Creature',       sorted(markStatMods('Nurgle', prince)), ['T+1', 'W+1']);
  check('Slaanesh on a Monstrous Creature',     sorted(markStatMods('Slaanesh', prince)), ['I+1', 'M+2']);
  check('Tzeentch changes no stat',             sorted(markStatMods('Tzeentch', prince)), []);
  check('no mark, no change',                   sorted(markStatMods(null, prince)),     []);

  console.log('\nThrough the engine, on the reported unit');
  const mod: Any = await import('../data/parsed/chaos_daemons/units/index');
  const data: Any = {
    faction: 'Chaos Daemons', units: mod.units, slot_to_units: mod.slot_to_units,
    armory_general: { name: '', weapons: [], equipment: [], daemon_weapons: [] },
    armory_marks: {}, armory_legions: {},
    archetypes: [], legacies: [], traits: [], disciplines: {}, prayers: [], pacts: {},
    animosity: {}, unit_versions: {},
  };
  const state: Any = {
    archetype: '', legacy: '', legacy2: '', engagement: 'pitched', pointLimit: 3000,
    army: [], traitPool: [], alliedFaction: null, alliedArchetype: '', alliedLegacy: '',
    alliedTraitPool: [], campaignTraitBonus: 0,
  };
  const modsFor = (unitName: string, mark: string | null) => {
    const u = resolveUnit({ unitName } as Any, data)!;
    const e: Any = { id: 'm', unitName, size: u.models[0].min, mark, optionQty: {},
                     armory: [], traits: [], powers: [], prayers: [] };
    const rp: Any = resolveUnitProfile(e, u, { ...state, army: [e] }, data);
    return { mods: markStatMods(rp.statModMark, u), locked: !!u.locked_mark };
  };

  const dp = modsFor('Daemon prince', 'Khorne');
  check('Daemon prince, Mark of Khorne chosen', sorted(dp.mods), ['A+1', 'S+1']);

  // Locked-mark units already carry the bonus in their printed stats — they must get nothing,
  // or the app would hand them the same bonus twice.
  for (const n of ['Bloodthirster', 'Great Unclean One', 'Keeper of Secrets', 'Lord of Change']) {
    const r = modsFor(n, null);
    check(`${n} (locked mark, already in its stats)`, [r.locked, sorted(r.mods)], [true, []]);
  }

  console.log(ok ? '\nAll checks passed.' : '\nSOME CHECKS FAILED.');
  process.exit(ok ? 0 : 1);
}
main();
